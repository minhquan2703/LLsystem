import { WordFeatures, excludeUnits, gradeDictation, gradeGaps, splitUnits } from './dictation-grader';
import { Weakness, buildLayout, buildParts, chooseBlanks, findSpelledRanges, givenNames, spelledLetters } from './gap-selector';

const features = (text: string, names: string[] = [], patch: Record<number, Partial<WordFeatures>> = {}): WordFeatures[] =>
    splitUnits(text).map((unit, i) => ({
        t: unit,
        start: i * 300,
        end: i * 300 + 250,
        durMs: 300,
        gapAfterMs: 50,
        rmsRelDb: 0,
        f0RelSt: 0,
        cls: unit.length > 3 ? 'content' : 'function',
        nPhones: 3,
        finalStop: false,
        linkedNext: false,
        lastPhone: '',
        name: names.includes(unit.replace(/[^A-Za-z-]/g, '')),
        ...patch[i],
    }));

const none: Weakness = { words: new Set(), acoustic: new Set() };
const blankStarts = (text: string, names: string[] = [], weakness = none, patch = {}) => {
    const list = features(text, names, patch);
    return chooseBlanks(buildLayout(text, list), list, weakness, [1, 0]).map((range) => range.start);
};

describe('đánh vần', () => {
    it('gộp "double" vào cùng một cụm và đọc ra đúng chữ', () => {
        const units = splitUnits("It's P-A-R-G-E-double T-E-R. Yes");
        expect(findSpelledRanges(units)).toEqual([{ start: 1, end: 2 }]);
        expect(spelledLetters('P-A-R-G-E-double T-E-R.')).toBe('PARGETTER');
        expect(spelledLetters('B-A-double L.')).toBe('BALL');
    });

    it('che tên được đánh vần ngay trong câu, cho sẵn tên không đánh vần', () => {
        const text = 'Jamie lives on Ardleigh Road. A-R-D-L-E-I-G-H.';
        const layout = buildLayout(text, features(text, ['Jamie', 'Ardleigh']));
        expect([...layout.masked]).toEqual([3]);
        expect(givenNames(layout)).toEqual(['Jamie']);
        const parts = buildParts(layout, [{ start: 5, end: 5 }]);
        expect(parts[3]).toEqual({ t: 'masked' });
        expect(JSON.stringify(parts)).not.toMatch(/Ardleigh|A-R-D/);
    });
});

describe('chọn từ ẩn', () => {
    const text = 'the students will visit the museum on a sunny morning next week';

    it('ẩn khoảng một nửa, không quá 2 từ liền nhau và ổn định giữa các lần gọi', () => {
        const starts = blankStarts(text);
        expect(starts.length).toBeGreaterThanOrEqual(5);
        expect(starts.length).toBeLessThanOrEqual(7);
        expect(starts.some((s) => starts.includes(s + 1) && starts.includes(s + 2))).toBe(false);
        expect(blankStarts(text)).toEqual(starts);
    });

    it('không bao giờ ẩn tên riêng cho sẵn', () => {
        expect(blankStarts('My name is Jamie today', ['Jamie'])).not.toContain(3);
    });

    it('luôn ẩn phần đánh vần', () => {
        expect(blankStarts('It is H-A-R-D-I-E thanks very much indeed')).toContain(2);
    });

    it('ưu tiên từ từng nghe sai', () => {
        expect(blankStarts(text, [], { words: new Set(['a']), acoustic: new Set() })).toContain(7);
    });

    it('ưu tiên kiểu âm người học hay sót', () => {
        const patch = { 0: { durMs: 80 }, 4: { durMs: 80 } };
        const starts = blankStarts(text, [], { words: new Set(), acoustic: new Set(['short_word']) }, patch);
        expect(starts).toEqual(expect.arrayContaining([0, 4]));
    });
});

describe('chấm điền từ', () => {
    it('chỉ tính các ô trống và phân loại từng ô', () => {
        const result = gradeGaps(6, [
            { start: 1, end: 1, expected: 'morning', typed: 'morning' },
            { start: 3, end: 3, expected: 'available', typed: 'availble' },
            { start: 5, end: 5, expected: 'week', typed: '' },
        ]);
        expect(result.total).toBe(3);
        expect(result.correct).toBe(1);
        expect(result.marks.map((mark) => mark.kind)).toEqual(['ok', 'near', 'gap']);
        expect(result.unitStatus).toEqual(['ok', 'ok', 'ok', 'near', 'ok', 'wrong']);
        expect(result.isPerfect).toBe(false);
    });

    it('đúng hết thì là hoàn hảo, chấp nhận cách viết số', () => {
        expect(gradeGaps(2, [{ start: 0, end: 0, expected: '24', typed: 'twenty four' }]).isPerfect).toBe(true);
    });

    it('chép cả câu không bắt gõ tên cho sẵn', () => {
        const grade = excludeUnits(gradeDictation('My name is Jamie.', 'my name is'), new Set([3]));
        expect(grade.total).toBe(3);
        expect(grade.isPerfect).toBe(true);
        const typedAnyway = excludeUnits(gradeDictation('My name is Jamie.', 'my name is Jamy'), new Set([3]));
        expect(typedAnyway.isPerfect).toBe(true);
    });
});
