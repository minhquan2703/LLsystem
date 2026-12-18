import { JobQueueService } from './job-queue.service';

describe('JobQueueService', () => {
    let jobRepo: { create: jest.Mock; save: jest.Mock; update: jest.Mock };
    let dataSource: { query: jest.Mock };
    let config: { get: jest.Mock };
    let service: JobQueueService;

    const job = (over: Record<string, any> = {}) => ({
        id: 1,
        type: 'test.echo',
        payload: { x: 1 },
        status: 'processing',
        attempts: 1,
        maxAttempts: 3,
        ...over,
    });

    beforeEach(() => {
        jobRepo = {
            create: jest.fn((v) => v),
            save: jest.fn(async (v) => ({ id: 7, ...v })),
            update: jest.fn(async () => undefined),
        };
        dataSource = { query: jest.fn() };
        config = { get: jest.fn(() => undefined) };
        service = new JobQueueService(jobRepo as any, dataSource as any, config as any);
    });

    it('enqueue tạo việc pending với số lần thử tối đa mặc định là 3', async () => {
        const saved = await service.enqueue('test.echo', { a: 1 });
        expect(jobRepo.save).toHaveBeenCalled();
        expect(saved).toMatchObject({ type: 'test.echo', status: 'pending', attempts: 0, maxAttempts: 3, payload: { a: 1 } });
    });

    it('enqueue hỗ trợ trì hoãn', async () => {
        const before = Date.now();
        const saved = await service.enqueue('test.echo', {}, { delaySeconds: 60, maxAttempts: 5 });
        expect(saved.maxAttempts).toBe(5);
        expect(saved.runAt.getTime()).toBeGreaterThanOrEqual(before + 59_000);
    });

    it('claimNext đọc được cả hai dạng kết quả của driver', async () => {
        dataSource.query.mockResolvedValueOnce([job()]);
        expect((await service.claimNext())?.id).toBe(1);
        dataSource.query.mockResolvedValueOnce([[job({ id: 2 })], 1]);
        expect((await service.claimNext())?.id).toBe(2);
        dataSource.query.mockResolvedValueOnce([]);
        expect(await service.claimNext()).toBeNull();
    });

    it('processOne trả về false khi hàng đợi rỗng', async () => {
        dataSource.query.mockResolvedValueOnce([]);
        expect(await service.processOne()).toBe(false);
    });

    it('việc thành công được đánh dấu done', async () => {
        const handle = jest.fn(async () => undefined);
        service.register('test.echo', handle);
        dataSource.query.mockResolvedValueOnce([job()]);
        expect(await service.processOne()).toBe(true);
        expect(handle).toHaveBeenCalledWith({ x: 1 });
        expect(jobRepo.update).toHaveBeenCalledWith(1, expect.objectContaining({ status: 'done' }));
    });

    it('việc lỗi lần đầu được xếp lại với thời gian chờ tăng dần', async () => {
        service.register('test.echo', async () => {
            throw new Error('boom');
        });
        dataSource.query.mockResolvedValueOnce([job({ attempts: 1 })]);
        const before = Date.now();
        await service.processOne();
        const [, patch] = jobRepo.update.mock.calls[0];
        expect(patch.status).toBe('pending');
        expect(patch.lastError).toBe('boom');
        expect(patch.runAt.getTime()).toBeGreaterThanOrEqual(before + 29_000); //30s ở lần thử đầu

        jobRepo.update.mockClear();
        dataSource.query.mockResolvedValueOnce([job({ attempts: 2 })]);
        const before2 = Date.now();
        await service.processOne();
        expect(jobRepo.update.mock.calls[0][1].runAt.getTime()).toBeGreaterThanOrEqual(before2 + 59_000); //60s ở lần thứ hai
    });

    it('hết số lần thử thì failed và gọi onFinalFailure', async () => {
        const onFinalFailure = jest.fn();
        service.register(
            'test.echo',
            async () => {
                throw new Error('hỏng hẳn');
            },
            { onFinalFailure },
        );
        dataSource.query.mockResolvedValueOnce([job({ attempts: 3, maxAttempts: 3 })]);
        await service.processOne();
        expect(jobRepo.update).toHaveBeenCalledWith(1, expect.objectContaining({ status: 'failed', lastError: 'hỏng hẳn' }));
        expect(onFinalFailure).toHaveBeenCalledWith({ x: 1 }, expect.any(Error));
    });

    it('loại việc chưa có handler thì failed', async () => {
        dataSource.query.mockResolvedValueOnce([job({ type: 'khong.co' })]);
        await service.processOne();
        expect(jobRepo.update).toHaveBeenCalledWith(1, expect.objectContaining({ status: 'failed' }));
    });

    it('recoverStuck trả về số việc được khôi phục', async () => {
        dataSource.query.mockResolvedValueOnce([{ id: 4 }, { id: 5 }]);
        expect(await service.recoverStuck(0)).toBe(2);
    });
});
