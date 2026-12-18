'use client'

import Link from 'next/link';
import { Button, Card, Empty, Progress, Space, Tag, Typography } from 'antd';
import styles from './profile.module.css';

const { Title, Text } = Typography;

export interface IWeaknessEntry {
    key: string;
    score: number;
    weakness: number;
    observations: number;
    reliable: boolean;
}

export interface IProfile {
    speaking: IWeaknessEntry[];
    vocabTopics: IWeaknessEntry[];
    vocabSenses: (IWeaknessEntry & { senseId: number; lemma: string | null; gloss: string | null })[];
    updatedAt: string | null;
}

export interface IRecommendations {
    speaking: { criterion: string; suggestedPart: number; score: number; reliable: boolean } | null;
    vocab: { topic: string | null; topicScore: number | null; reliable: boolean; dueCount: number };
}

const CRITERION_LABEL: Record<string, string> = {
    fluency: 'Trôi chảy',
    lexical: 'Từ vựng',
    grammar: 'Ngữ pháp',
    pronunciation: 'Phát âm',
};

const CRITERION_TIP: Record<string, string> = {
    fluency: 'Luyện Part 2: cố nói liên tục 1–2 phút, hạn chế ngắt nghỉ dài.',
    lexical: 'Luyện Part 3: dùng từ đồng nghĩa và cụm từ thay vì lặp từ.',
    grammar: 'Luyện Part 1: trả lời bằng câu hoàn chỉnh, thử thêm một mệnh đề phụ.',
    pronunciation: 'Luyện Part 1 và nghe lại bản ghi âm để chú ý trọng âm và ngữ điệu.',
};

//điểm càng thấp càng yếu: đỏ dưới 50%, cam dưới 70%, xanh từ 70%
const scoreColor = (score: number): string => (score < 0.5 ? '#cf1322' : score < 0.7 ? '#d46b08' : '#389e0d');

function WeaknessBars({ entries, label }: { entries: IWeaknessEntry[]; label?: (key: string) => string }) {
    if (entries.length === 0) {
        return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có dữ liệu" />;
    }
    return (
        <div className={styles.bars}>
            {entries.map(entry => (
                <div key={entry.key} className={styles.barRow}>
                    <div className={styles.barHead}>
                        <Text strong style={{ textTransform: label ? undefined : 'capitalize' }}>{label ? label(entry.key) : entry.key}</Text>
                        <Text type="secondary" className={styles.barMeta}>
                            {Math.round(entry.score * 100)}% · {entry.observations} lần
                            {!entry.reliable && <Tag className={styles.fewTag}>ít dữ liệu</Tag>}
                        </Text>
                    </div>
                    <Progress percent={Math.round(entry.score * 100)} showInfo={false} strokeColor={scoreColor(entry.score)} size="small" />
                </div>
            ))}
        </div>
    );
}

export default function ProfileView({ profile, recommendations }: { profile: IProfile | null; recommendations: IRecommendations | null }) {
    const hasData = !!profile && (profile.speaking.length > 0 || profile.vocabTopics.length > 0);
    const speakingRec = recommendations?.speaking;
    const vocabRec = recommendations?.vocab;

    return (
        <div className={styles.container}>
            <Title level={2} className={styles.title}>Hồ sơ học tập</Title>

            <Card title="Gợi ý luyện tập tiếp theo" className={styles.card}>
                {!hasData && !(vocabRec && vocabRec.dueCount > 0) ? (
                    <Text type="secondary">Hãy hoàn thành vài lượt luyện nói hoặc phiên từ vựng để hệ thống đưa ra gợi ý.</Text>
                ) : (
                    <Space direction="vertical" size={12} style={{ width: '100%' }}>
                        {speakingRec && (
                            <div>
                                <Text strong>Luyện nói: </Text>
                                <Text>
                                    tiêu chí yếu nhất là {CRITERION_LABEL[speakingRec.criterion] ?? speakingRec.criterion}. {CRITERION_TIP[speakingRec.criterion]}
                                </Text>
                                <div className={styles.action}>
                                    <Link href="/speaking"><Button type="primary" size="small">Luyện Part {speakingRec.suggestedPart}</Button></Link>
                                </div>
                            </div>
                        )}
                        {vocabRec && (
                            <div>
                                <Text strong>Từ vựng: </Text>
                                <Text>
                                    {vocabRec.topic ? <>chủ đề yếu nhất là <Tag style={{ textTransform: 'capitalize' }}>{vocabRec.topic}</Tag></> : 'chưa có chủ đề yếu'}
                                    {vocabRec.dueCount > 0 && <> · có <b>{vocabRec.dueCount}</b> nghĩa đến hạn ôn</>}
                                </Text>
                                <div className={styles.action}>
                                    <Link href="/vocab-practice"><Button type="primary" size="small">Luyện từ vựng</Button></Link>
                                </div>
                            </div>
                        )}
                    </Space>
                )}
            </Card>

            <div className={styles.grid}>
                <Card title="Kỹ năng nói theo tiêu chí IELTS" className={styles.card}>
                    <WeaknessBars entries={profile?.speaking ?? []} label={key => CRITERION_LABEL[key] ?? key} />
                </Card>
                <Card title="Từ vựng theo chủ đề" className={styles.card}>
                    <WeaknessBars entries={(profile?.vocabTopics ?? []).slice(0, 8)} />
                </Card>
            </div>

            <Card title="Nghĩa từ hay sai nhất" className={styles.card}>
                {profile && profile.vocabSenses.length > 0 ? (
                    <div className={styles.senseList}>
                        {profile.vocabSenses.slice(0, 6).map(sense => (
                            <div key={sense.senseId} className={styles.senseRow}>
                                <div>
                                    <Text strong>{sense.lemma ?? `#${sense.senseId}`}</Text>
                                    {sense.gloss && <Text type="secondary" className={styles.gloss}> — {sense.gloss}</Text>}
                                </div>
                                <Tag color={sense.score < 0.5 ? 'red' : sense.score < 0.7 ? 'orange' : 'green'}>
                                    {Math.round(sense.score * 100)}%
                                </Tag>
                            </div>
                        ))}
                    </div>
                ) : (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có dữ liệu" />
                )}
            </Card>
        </div>
    );
}
