import { buildHint, buildMarks, countWords, editDistance, gradeDictation, isSpellingClose, WordFeatures } from './dictation-grader';

const perfect = (expected: string, typed: string) => {
    const result = gradeDictation(expected, typed);
    expect(result.accuracy).toBe(1);
    expect(result.isPerfect).toBe(true);
    return result;
};

describe('dictation-grader — chuẩn hóa', () => {
    it('bỏ qua hoa/thường và dấu câu', () => {
        perfect('Good morning. World Tours. How can I help you?', 'good morning world tours how can i help you');
    });

    it('bỏ qua khoảng trắng thừa, xuống dòng, tab', () => {
        perfect('Good morning.', '  good\n\tmorning   ');
    });

    it('nháy cong = nháy thẳng', () => {
        perfect("I don't know", 'I don’t know');
    });

    it('"don\'t" = "do not" = "dont"', () => {
        perfect("I don't like it", 'I do not like it');
        perfect('I do not like it', "I don't like it");
        perfect("I don't like it", 'I dont like it');
        perfect("It can't be", 'it cannot be');
    });

    it('rút gọn "it\'s" = "it is" nhưng sở hữu cách giữ nguyên', () => {
        perfect("It's too hot", 'it is too hot');
        perfect("my children's list", 'my childrens list');
        const wrong = gradeDictation("my children's list", 'my children list');
        expect(wrong.accuracy).toBeLessThan(1);
    });

    it('Anh–Mỹ: colour/color, centre/center, kilometres/kilometers, -ise/-ize', () => {
        perfect('The colour of the centre', 'the color of the center');
        perfect('2,020 kilometres', '2020 kilometers');
        perfect('We organise it', 'we organize it');
    });

    it('"ok" = "okay", "alright" = "all right"', () => {
        perfect('OK. Fine.', 'okay fine');
        perfect('Is a mobile alright?', 'is a mobile all right');
        perfect('Is a mobile all right?', 'is a mobile alright');
    });

    it('từ có dấu gạch nối: self-drive / self drive / selfdrive', () => {
        perfect('self-drive tours', 'self drive tours');
        perfect('self-drive tours', 'selfdrive tours');
        perfect('self-drive tours', 'self-drive tours');
    });

    it('& = and, % = percent', () => {
        perfect('Tom and Jerry', 'Tom & Jerry');
        perfect('50 percent', '50%');
    });

    it('viết tắt a.m./p.m.', () => {
        perfect('at 9 a.m. sharp', 'at 9 am sharp');
    });
});

describe('dictation-grader — số', () => {
    it('chữ số và số viết bằng chữ tương đương', () => {
        perfect('twelve days', '12 days');
        perfect('12 days', 'twelve days');
        perfect('twenty-four', '24');
        perfect('Ardleigh Road is number 24, Ardleigh Road', 'ardleigh road is number twenty four ardleigh road');
    });

    it('số lớn, "and" kiểu Anh, "a hundred"', () => {
        perfect('two thousand and twenty kilometres', '2020 kilometres');
        perfect('one hundred and twenty-five', '125');
        perfect('a hundred pounds', '100 pounds');
        perfect('three hundred', '300');
        perfect('£525 per person', '525 per person');
        perfect('£525 per person', 'five hundred and twenty five per person');
        perfect('206 km', 'two hundred and six kilometres');
    });

    it('dấu phân cách hàng nghìn', () => {
        perfect('covers 2,020 kilometres', 'covers 2020 kilometres');
        perfect('covers 2020 kilometres', 'covers 2,020 kilometres');
    });

    it('năm kiểu "nineteen ninety" và "twenty twenty"', () => {
        perfect('in 1990', 'in nineteen ninety');
        perfect('in 2020', 'in twenty twenty');
        perfect('in 2005', 'in two thousand and five');
    });

    it('số thứ tự: 15th = fifteenth, 1st = first', () => {
        perfect('the 15th of March', 'the fifteenth of march');
        perfect('on the first floor', 'on the 1st floor');
        perfect('the twenty-first century', 'the 21st century');
    });

    it('số điện thoại đọc từng chữ số và gõ liền hoặc cách nhóm', () => {
        perfect("It's 07786643091.", 'it is 07786643091');
        perfect("It's 07786643091.", 'it is 07786 643091');
        perfect("It's 07786643091.", 'it is 0778 664 3091');
        perfect('zero seven double eight six', '07886');
    });

    it('thập phân', () => {
        perfect('two point five', '2.5');
    });

    it('sai một chữ số là SAI và gắn nhãn number', () => {
        const result = gradeDictation("It's 07786643091.", 'it is 07786643092');
        expect(result.accuracy).toBeLessThan(1);
        const wrong = result.diff.find((d) => d.op !== 'match');
        expect(wrong?.op).toBe('substitution');
        expect(wrong?.tags).toContain('number');
    });

    it('£429 gõ thành £492 là sai', () => {
        const result = gradeDictation("It's £429 per person", "it's 492 per person");
        expect(result.diff.filter((d) => d.op !== 'match')).toHaveLength(1);
    });

    it('từ "one"/"a" bình thường không bị nuốt thành số', () => {
        perfect('The first one begins in Los Angeles', 'the 1st 1 begins in los angeles');
        perfect('a good place', 'a good place');
        const r = gradeDictation('a good place', 'good place');
        expect(r.diff.find((d) => d.op === 'missing')?.tags).toContain('article');
    });
});

describe('dictation-grader — đánh vần', () => {
    it('A-R-D-L-E-I-G-H gõ theo ba cách', () => {
        perfect('A-R-D-L-E-I-G-H Road.', 'ARDLEIGH road');
        perfect('A-R-D-L-E-I-G-H Road.', 'A R D L E I G H road');
        perfect('A-R-D-L-E-I-G-H Road.', 'a-r-d-l-e-i-g-h road');
    });

    it('đánh vần sai một chữ cái là sai chính tả và gắn nhãn spelled_letters', () => {
        const r = gradeDictation('A-R-D-L-E-I-G-H Road.', 'ARDLEGH road');
        const wrong = r.diff.find((d) => d.op !== 'match');
        expect(wrong?.op).toBe('spelling');
        expect(wrong?.tags).toContain('spelled_letters');
    });

    it('mã bưu chính BH5 2OP', () => {
        perfect('Postcode? BH5 2OP', 'postcode bh5 2op');
        perfect('Postcode? BH5 2OP', 'postcode BH5 2OP');
    });
});

describe('dictation-grader — phân loại lỗi', () => {
    it('thiếu từ → missing', () => {
        const r = gradeDictation('I want some information', 'I want information');
        expect(r.diff.map((d) => d.op)).toEqual(['match', 'match', 'missing', 'match']);
        expect(r.correct).toBe(3);
        expect(r.total).toBe(4);
        expect(r.accuracy).toBe(0.75);
        expect(r.isPerfect).toBe(false);
    });

    it('thừa từ → extra, không làm tăng điểm nhưng làm mất "hoàn hảo"', () => {
        const r = gradeDictation('good morning', 'good good morning');
        expect(r.diff.some((d) => d.op === 'extra')).toBe(true);
        expect(r.accuracy).toBe(1);
        expect(r.isPerfect).toBe(false);
    });

    it('sai chính tả → spelling nhưng vẫn tính sai', () => {
        const r = gradeDictation('I read about you in the newspaper', 'I read about you in the newspapper');
        const wrong = r.diff.find((d) => d.op !== 'match');
        expect(wrong?.op).toBe('spelling');
        expect(r.accuracy).toBeLessThan(1);
        expect(r.unitStatus[6]).toBe('near');
    });

    it('nghe nhầm thành từ khác → substitution', () => {
        const r = gradeDictation('I want to hire a car', 'I want to buy a car');
        const wrong = r.diff.find((d) => d.op !== 'match');
        expect(wrong?.op).toBe('substitution');
        expect(wrong?.expected).toBe('hire');
        expect(wrong?.typed).toBe('buy');
        expect(r.unitStatus[3]).toBe('wrong');
    });

    it('từ đồng âm → homophone (their/there, to/two)', () => {
        const r = gradeDictation('I like their house', 'I like there house');
        expect(r.diff.find((d) => d.op !== 'match')?.op).toBe('homophone');
        const r2 = gradeDictation('I have two children', 'I have to children');
        expect(r2.diff.find((d) => d.op !== 'match')?.op).toBe('homophone');
    });

    it('mất đuôi -s / -ed gắn nhãn inflection', () => {
        const r = gradeDictation('The tours begin in Los Angeles', 'The tour begin in Los Angeles');
        expect(r.diff.find((d) => d.op !== 'match')?.tags).toContain('inflection_s');
        const r2 = gradeDictation('He visited the zoo', 'He visit the zoo');
        expect(r2.diff.find((d) => d.op !== 'match')?.tags).toContain('inflection_ed');
    });

    it('từ chức năng bị sót gắn nhãn function_word', () => {
        const r = gradeDictation('I want to include that', 'I want include that');
        expect(r.diff.find((d) => d.op === 'missing')?.tags).toContain('function_word');
    });

    it('tên riêng giữa câu gắn nhãn proper_noun, đầu câu thì không', () => {
        const r = gradeDictation('Then you drive to San Francisco', 'Then you drive to San Fransisco');
        expect(r.diff.find((d) => d.op !== 'match')?.tags).toContain('proper_noun');
        const r2 = gradeDictation('Andrea Brown. Thank you', 'Andrea Browne. Thank you');
        expect(r2.diff.find((d) => d.op !== 'match')?.tags).toContain('proper_noun');
        const r3 = gradeDictation('Hearst Castle is on that road', 'Hurst Castle is on that road');
        expect(r3.diff.find((d) => d.op !== 'match')?.tags).not.toContain('proper_noun');
    });

    it('viết liền hai từ ("in to" / "into") coi như đúng', () => {
        perfect('go into the room', 'go in to the room');
        perfect('go in to the room', 'go into the room');
    });

    it('thứ tự đảo ngược không gây lỗi crash và điểm < 1', () => {
        const r = gradeDictation('one two three four', 'four three two one');
        expect(r.accuracy).toBeLessThan(1);
    });
});

describe('dictation-grader — biên', () => {
    it('chuỗi rỗng: điểm 0, mọi từ missing', () => {
        const r = gradeDictation('good morning', '');
        expect(r.accuracy).toBe(0);
        expect(r.diff.every((d) => d.op === 'missing')).toBe(true);
    });

    it('chỉ dấu câu / emoji: coi như rỗng', () => {
        const r = gradeDictation('good morning', '... ??? 😀');
        expect(r.accuracy).toBe(0);
        expect(r.diff.every((d) => d.op === 'missing' || d.op === 'extra')).toBe(true);
    });

    it('gõ tiếng Việt có dấu → sai nhưng không crash', () => {
        const r = gradeDictation('good morning', 'xin chào các bạn');
        expect(r.accuracy).toBe(0);
    });

    it('HTML/ký tự đặc biệt không bị diễn giải', () => {
        const r = gradeDictation('good morning', '<script>alert(1)</script> good morning');
        expect(r.accuracy).toBe(1);
        expect(r.isPerfect).toBe(false);
    });

    it('chuỗi cực dài bị chặn ở số token tối đa và vẫn chấm nhanh', () => {
        const expected = Array.from({ length: 40 }, (_, i) => `word${i}`).join(' ');
        const typed = Array.from({ length: 5000 }, () => 'spam').join(' ');
        const started = Date.now();
        const r = gradeDictation(expected, typed);
        expect(Date.now() - started).toBeLessThan(2000);
        expect(r.accuracy).toBe(0);
    });

    it('một từ rất dài không làm tràn', () => {
        const r = gradeDictation('good morning', 'a'.repeat(100000));
        expect(r.accuracy).toBe(0);
    });

    it('đáp án rỗng', () => {
        expect(gradeDictation('', '').accuracy).toBe(1);
        expect(gradeDictation('', 'abc').accuracy).toBe(0);
    });

    it('unicode: NFC/NFD và ký tự toàn chiều rộng', () => {
        perfect('café', 'café');
        perfect('hello', 'ｈｅｌｌｏ');
    });

    it('ổn định: cùng đầu vào cho cùng đầu ra', () => {
        const a = gradeDictation('I want to hire a car', 'I wanna hire car');
        const b = gradeDictation('I want to hire a car', 'I wanna hire car');
        expect(a).toEqual(b);
    });
});

describe('dictation-grader — marks & hint', () => {
    it('marks không lộ đáp án nhưng cho biết chỗ thiếu/sai/gần đúng', () => {
        const r = gradeDictation('I want some information on tours', 'I want informations tour');
        const marks = buildMarks(r.diff);
        const serialized = JSON.stringify(marks);
        expect(serialized).not.toContain('some');
        expect(marks.some((m) => m.kind === 'gap')).toBe(true);
        expect(marks.some((m) => m.kind === 'near' || m.kind === 'wrong')).toBe(true);
        expect(marks[0]).toEqual({ kind: 'ok', text: 'I' });
    });

    it('buildHint giữ chữ cái đầu và dấu câu', () => {
        expect(buildHint('Good morning. World Tours.')).toBe('G··· m······. W···· T····.');
        expect(buildHint("It's 07786643091.")).toBe("I·'· 0··········.");
    });

    it('countWords đếm theo từ đã chuẩn hóa', () => {
        expect(countWords('Good morning. World Tours.')).toBe(4);
        expect(countWords("I don't know")).toBe(4); // do + not
        expect(countWords('')).toBe(0);
    });
});

describe('dictation-grader — đặc trưng âm học', () => {
    const feature = (t: string, durMs: number, extra: Partial<WordFeatures> = {}): WordFeatures => ({
        t,
        start: 0,
        end: durMs,
        durMs,
        gapAfterMs: 0,
        rmsRelDb: 0,
        f0RelSt: null,
        cls: 'content',
        nPhones: 3,
        finalStop: false,
        linkedNext: false,
        lastPhone: '',
        ...extra,
    });

    it('gắn cờ short_word / weak_energy / linked_speech / final_stop cho từ đáp án', () => {
        const features = [
            feature('I', 100, { linkedNext: true }),
            feature('want', 300, { finalStop: true }),
            feature('to', 90, { rmsRelDb: -6 }),
            feature('go', 280),
        ];
        const r = gradeDictation('I want to go', 'I want go', features);
        const missing = r.diff.find((d) => d.op === 'missing');
        expect(missing?.expected).toBe('to');
        expect(missing?.ax).toEqual(expect.arrayContaining(['short_word', 'weak_energy']));
        const want = r.diff.find((d) => d.expected === 'want');
        expect(want?.ax).toEqual(expect.arrayContaining(['final_stop', 'linked_speech']));
    });

    it('không có features thì không có ax', () => {
        const r = gradeDictation('I want to go', 'I want go');
        expect(r.diff.every((d) => d.ax === undefined)).toBe(true);
    });
});

describe('tiện ích', () => {
    it('editDistance có chuyển vị', () => {
        expect(editDistance('abc', 'abc')).toBe(0);
        expect(editDistance('abc', 'acb')).toBe(1);
        expect(editDistance('kitten', 'sitting')).toBe(3);
        expect(editDistance('', 'abc')).toBe(3);
    });

    it('isSpellingClose theo độ dài từ', () => {
        expect(isSpellingClose('newspaper', 'newspapper')).toBe(true);
        expect(isSpellingClose('cat', 'cut')).toBe(false); // từ ngắn: một ký tự đã là từ khác
        expect(isSpellingClose('hire', 'buy')).toBe(false);
        expect(isSpellingClose('525', '529')).toBe(false);
    });
});
