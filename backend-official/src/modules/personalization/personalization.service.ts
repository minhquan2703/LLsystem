import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThanOrEqual, Repository } from 'typeorm';
import { JobQueueService } from '@/modules/job-queue/job-queue.service';
import { UserWeaknessProfile, WeaknessDimension } from '@/modules/personalization/entities/user-weakness-profile.entity';
import { UserSenseProgress } from '@/modules/vocab-practice/entities/user-sense-progress.entity';
import { EnglishWordSense } from '@/modules/english-words/entities/english-word-sense.entity';

export const JOB_PROFILE_SPEAKING = 'profile.speaking';
export const JOB_PROFILE_VOCAB = 'profile.vocab';

//hệ số của trung bình động theo hàm mũ: quan sát mới chiếm 30%
export const EMA_ALPHA = 0.3;
//cần ít nhất ngần này lần quan sát thì mới coi là kết luận đáng tin
export const MIN_RELIABLE_OBSERVATIONS = 3;

export const SPEAKING_CRITERIA = ['fluency', 'lexical', 'grammar', 'pronunciation'] as const;
export type SpeakingCriterion = (typeof SPEAKING_CRITERIA)[number];

//tiêu chí yếu -> Part nên luyện để cải thiện
const SUGGESTED_PART: Record<SpeakingCriterion, number> = { fluency: 2, lexical: 3, grammar: 1, pronunciation: 1 };

export interface SpeakingProfilePayload {
    userId: string;
    bands: Record<SpeakingCriterion, number>;
}

export interface VocabProfilePayload {
    userId: string;
    items: { senseId: number; quality: number; topics: string[] }[];
}

export interface WeaknessEntry {
    key: string;
    score: number;
    weakness: number;
    observations: number;
    reliable: boolean;
}

//trung bình động theo hàm mũ; lần đầu lấy luôn giá trị quan sát
export const updateEma = (previous: number | null, observation: number, alpha: number = EMA_ALPHA): number =>
    previous === null ? observation : alpha * observation + (1 - alpha) * previous;

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

@Injectable()
export class PersonalizationService implements OnModuleInit {
    constructor(
        @InjectRepository(UserWeaknessProfile)
        private readonly profileRepo: Repository<UserWeaknessProfile>,
        @InjectRepository(UserSenseProgress)
        private readonly progressRepo: Repository<UserSenseProgress>,
        @InjectRepository(EnglishWordSense)
        private readonly senseRepo: Repository<EnglishWordSense>,
        private readonly jobQueue: JobQueueService,
    ) {}

    onModuleInit(): void {
        this.jobQueue.register(JOB_PROFILE_SPEAKING, (payload) => this.applySpeaking(payload as SpeakingProfilePayload));
        this.jobQueue.register(JOB_PROFILE_VOCAB, (payload) => this.applyVocab(payload as VocabProfilePayload));
    }

    applyObservation = async (userId: string, dimension: WeaknessDimension, key: string, value: number): Promise<void> => {
        const observation = clamp01(value);
        const existing = await this.profileRepo.findOne({ where: { userId, dimension, key } });
        if (existing) {
            existing.score = updateEma(existing.score, observation);
            existing.observations += 1;
            await this.profileRepo.save(existing);
            return;
        }
        await this.profileRepo.save(this.profileRepo.create({ userId, dimension, key, score: updateEma(null, observation), observations: 1 }));
    };

    applySpeaking = async (payload: SpeakingProfilePayload): Promise<void> => {
        for (const criterion of SPEAKING_CRITERIA) {
            const band = payload.bands?.[criterion];
            if (typeof band === 'number' && !Number.isNaN(band)) {
                await this.applyObservation(payload.userId, 'speaking_criterion', criterion, band / 9);
            }
        }
    };

    applyVocab = async (payload: VocabProfilePayload): Promise<void> => {
        for (const item of payload.items ?? []) {
            const value = item.quality / 5;
            await this.applyObservation(payload.userId, 'vocab_sense', String(item.senseId), value);
            for (const topic of new Set(item.topics ?? [])) {
                await this.applyObservation(payload.userId, 'vocab_topic', topic, value);
            }
        }
    };

    private toEntries = (rows: UserWeaknessProfile[]): WeaknessEntry[] =>
        rows
            .map((row) => ({
                key: row.key,
                score: Math.round(row.score * 1000) / 1000,
                weakness: Math.round((1 - row.score) * 1000) / 1000,
                observations: row.observations,
                reliable: row.observations >= MIN_RELIABLE_OBSERVATIONS,
            }))
            .sort((a, b) => b.weakness - a.weakness);

    getProfile = async (userId: string) => {
        const rows = await this.profileRepo.find({ where: { userId } });
        const speaking = this.toEntries(rows.filter((r) => r.dimension === 'speaking_criterion'));
        const vocabTopics = this.toEntries(rows.filter((r) => r.dimension === 'vocab_topic'));
        const senseEntries = this.toEntries(rows.filter((r) => r.dimension === 'vocab_sense')).slice(0, 10);

        //gắn từ gốc và nghĩa cho các nghĩa yếu nhất để hiển thị
        const senses = senseEntries.length
            ? await this.senseRepo.find({ where: { id: In(senseEntries.map((e) => Number(e.key))) }, relations: { word: true } })
            : [];
        const senseMap = new Map(senses.map((s) => [String(s.id), s]));
        const vocabSenses = senseEntries.map((e) => ({
            ...e,
            senseId: Number(e.key),
            lemma: senseMap.get(e.key)?.word?.lemma ?? null,
            gloss: senseMap.get(e.key)?.glossEn ?? null,
        }));

        const updatedAt = rows.reduce<Date | null>((latest, r) => (latest === null || r.updatedAt > latest ? r.updatedAt : latest), null);
        return { speaking, vocabTopics, vocabSenses, updatedAt };
    };

    getRecommendations = async (userId: string) => {
        const profile = await this.getProfile(userId);

        const weakestCriterion = profile.speaking[0] ?? null;
        const speaking = weakestCriterion
            ? {
                  criterion: weakestCriterion.key,
                  suggestedPart: SUGGESTED_PART[weakestCriterion.key as SpeakingCriterion] ?? 1,
                  score: weakestCriterion.score,
                  reliable: weakestCriterion.reliable,
              }
            : null;

        const weakestTopic = profile.vocabTopics[0] ?? null;
        const today = new Date();
        today.setHours(23, 59, 59, 999);
        const dueCount = await this.progressRepo.count({ where: { userId, nextReview: LessThanOrEqual(today) } });

        return {
            speaking,
            vocab: {
                topic: weakestTopic?.key ?? null,
                topicScore: weakestTopic?.score ?? null,
                reliable: weakestTopic?.reliable ?? false,
                dueCount,
            },
        };
    };
}
