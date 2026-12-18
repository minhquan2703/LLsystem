import { PersonalizationService, updateEma } from './personalization.service';

type Row = { userId: string; dimension: string; key: string; score: number; observations: number; updatedAt: Date };

//kho dữ liệu giả trong bộ nhớ, đủ dùng cho findOne / save / create / find
const makeRepo = () => {
    const rows: Row[] = [];
    return {
        rows,
        create: (v: any) => v,
        findOne: async ({ where }: any) => rows.find((r) => r.userId === where.userId && r.dimension === where.dimension && r.key === where.key) ?? null,
        find: async ({ where }: any) => rows.filter((r) => r.userId === where.userId),
        save: async (v: Row) => {
            if (!rows.includes(v)) rows.push({ ...v, updatedAt: new Date() });
            return v;
        },
    };
};

describe('PersonalizationService', () => {
    let profileRepo: ReturnType<typeof makeRepo>;
    let service: PersonalizationService;
    const jobQueue = { register: jest.fn() };
    const senseRepo = { find: jest.fn(async () => []) };
    const progressRepo = { count: jest.fn(async () => 5) };

    beforeEach(() => {
        profileRepo = makeRepo();
        service = new PersonalizationService(profileRepo as any, progressRepo as any, senseRepo as any, jobQueue as any);
    });

    it('trung bình động theo hàm mũ', () => {
        expect(updateEma(null, 0.8)).toBe(0.8);
        expect(updateEma(0.5, 1)).toBeCloseTo(0.3 * 1 + 0.7 * 0.5, 10);
    });

    it('đăng ký handler cho hai loại việc khi khởi động', () => {
        service.onModuleInit();
        expect(jobQueue.register).toHaveBeenCalledWith('profile.speaking', expect.any(Function));
        expect(jobQueue.register).toHaveBeenCalledWith('profile.vocab', expect.any(Function));
    });

    it('ghi nhận điểm nói theo từng tiêu chí và chuẩn hóa về 0–1', async () => {
        await service.applySpeaking({ userId: 'u1', bands: { fluency: 4.5, lexical: 6, grammar: 7.5, pronunciation: 9 } });
        const f = profileRepo.rows.find((r) => r.key === 'fluency');
        expect(f?.score).toBeCloseTo(0.5, 6);
        expect(profileRepo.rows).toHaveLength(4);
    });

    it('tiêu chí yếu nhất đứng đầu hồ sơ và được gợi ý Part tương ứng', async () => {
        await service.applySpeaking({ userId: 'u1', bands: { fluency: 4.5, lexical: 6, grammar: 7.5, pronunciation: 9 } });
        const profile = await service.getProfile('u1');
        expect(profile.speaking[0].key).toBe('fluency');
        expect(profile.speaking[0].reliable).toBe(false); //mới 1 lần quan sát

        const rec = await service.getRecommendations('u1');
        expect(rec.speaking).toMatchObject({ criterion: 'fluency', suggestedPart: 2 });
        expect(rec.vocab.dueCount).toBe(5);
    });

    it('từ vựng: cập nhật theo chủ đề và nghĩa, quan sát lặp lại làm tăng số lần quan sát', async () => {
        await service.applyVocab({ userId: 'u1', items: [{ senseId: 11, quality: 1, topics: ['health', 'health'] }] });
        await service.applyVocab({ userId: 'u1', items: [{ senseId: 11, quality: 5, topics: ['health'] }] });
        await service.applyVocab({ userId: 'u1', items: [{ senseId: 12, quality: 5, topics: ['education'] }] });
        const health = profileRepo.rows.find((r) => r.dimension === 'vocab_topic' && r.key === 'health');
        expect(health?.observations).toBe(2); //chủ đề trùng trong cùng một nghĩa chỉ tính một lần
        expect(health?.score).toBeCloseTo(0.3 * 1 + 0.7 * 0.2, 6);

        const profile = await service.getProfile('u1');
        expect(profile.vocabTopics[0].key).toBe('health'); //yếu hơn education
        const rec = await service.getRecommendations('u1');
        expect(rec.vocab.topic).toBe('health');
    });

    it('người dùng chưa có dữ liệu thì không có gợi ý nói', async () => {
        const rec = await service.getRecommendations('nguoi-moi');
        expect(rec.speaking).toBeNull();
        expect(rec.vocab.topic).toBeNull();
    });
});
