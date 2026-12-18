export type DiffOp = 'match' | 'spelling' | 'homophone' | 'substitution' | 'missing' | 'extra';
export type ErrorTag = 'article' | 'function_word' | 'inflection_s' | 'inflection_ed' | 'number' | 'proper_noun' | 'spelled_letters';
export type AcousticTag = 'short_word' | 'weak_energy' | 'linked_speech' | 'final_stop';
export interface WordFeatures {
    t: string;
    start: number;
    end: number;
    durMs: number;
    gapAfterMs: number;
    rmsRelDb: number;
    f0RelSt: number | null;
    cls: 'function' | 'content';
    nPhones: number;
    finalStop: boolean;
    linkedNext: boolean;
    lastPhone: string;
    name?: boolean;
}
export interface DiffEntry {
    op: DiffOp;
    expected?: string;
    typed?: string;
    unit?: number;
    tags: ErrorTag[];
    ax?: AcousticTag[];
}
export type UnitStatus = 'ok' | 'near' | 'wrong';
export interface GradeResult {
    accuracy: number;
    correct: number;
    total: number;
    isPerfect: boolean;
    diff: DiffEntry[];
    unitStatus: UnitStatus[];
}
export type MarkKind = 'ok' | 'near' | 'wrong' | 'extra' | 'gap';
export interface Mark {
    kind: MarkKind;
    text?: string;
}
export const ACOUSTIC_THRESHOLDS = {
    shortWordMs: 150,
    weakEnergyDb: -3,
};
const MAX_TYPED_TOKENS = 250;
const FUNCTION_WORDS = new Set(
    `a an the and or but if so than that this these those of to in on at by for from with about into over after before
    between under as is are was were be been being am do does did have has had will would can could shall should may
    might must i you he she it we they me him her us them my your his its our their mine yours hers ours theirs there
    here not no nor too very just also then when where who whom whose which what how why because while until since
    through during without within upon off up down out some any each every`.split(/\s+/),
);
const ARTICLES = new Set(['a', 'an', 'the']);
const UNITS: Record<string, number> = {
    zero: 0,
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
    eleven: 11,
    twelve: 12,
    thirteen: 13,
    fourteen: 14,
    fifteen: 15,
    sixteen: 16,
    seventeen: 17,
    eighteen: 18,
    nineteen: 19,
};
const TENS: Record<string, number> = {
    twenty: 20,
    thirty: 30,
    forty: 40,
    fifty: 50,
    sixty: 60,
    seventy: 70,
    eighty: 80,
    ninety: 90,
};
const SCALES: Record<string, number> = { hundred: 100, thousand: 1000, million: 1000000 };
const ORDINAL_UNITS: Record<string, number> = {
    first: 1,
    second: 2,
    third: 3,
    fourth: 4,
    fifth: 5,
    sixth: 6,
    seventh: 7,
    eighth: 8,
    ninth: 9,
    tenth: 10,
    eleventh: 11,
    twelfth: 12,
    thirteenth: 13,
    fourteenth: 14,
    fifteenth: 15,
    sixteenth: 16,
    seventeenth: 17,
    eighteenth: 18,
    nineteenth: 19,
    twentieth: 20,
    thirtieth: 30,
    fortieth: 40,
    fiftieth: 50,
};
const DIGIT_WORDS: Record<string, string> = {
    zero: '0',
    oh: '0',
    one: '1',
    two: '2',
    three: '3',
    four: '4',
    five: '5',
    six: '6',
    seven: '7',
    eight: '8',
    nine: '9',
};
const CONTRACTION_WORDS: Record<string, string[]> = {
    cant: ['can', 'not'],
    cannot: ['can', 'not'],
    wont: ['will', 'not'],
    shant: ['shall', 'not'],
    dont: ['do', 'not'],
    doesnt: ['does', 'not'],
    didnt: ['did', 'not'],
    isnt: ['is', 'not'],
    arent: ['are', 'not'],
    wasnt: ['was', 'not'],
    werent: ['were', 'not'],
    havent: ['have', 'not'],
    hasnt: ['has', 'not'],
    hadnt: ['had', 'not'],
    wouldnt: ['would', 'not'],
    couldnt: ['could', 'not'],
    shouldnt: ['should', 'not'],
    mustnt: ['must', 'not'],
    im: ['i', 'am'],
    ive: ['i', 'have'],
    youre: ['you', 'are'],
    theyre: ['they', 'are'],
    weve: ['we', 'have'],
    theyve: ['they', 'have'],
    youve: ['you', 'have'],
    thats: ['that', 'is'],
    whats: ['what', 'is'],
    lets: ['let', 'us'],
    alright: ['all', 'right'],
    okay: ['okay'],
    ok: ['okay'],
};
const IS_CONTRACTION_HOSTS = new Set(['it', 'that', 'there', 'here', 'what', 'who', 'he', 'she', 'where', 'how', 'when']);
const SPELLING_VARIANTS: Record<string, string> = {
    color: 'colour',
    colors: 'colours',
    colored: 'coloured',
    colorful: 'colourful',
    favorite: 'favourite',
    favorites: 'favourites',
    behavior: 'behaviour',
    neighbor: 'neighbour',
    neighbors: 'neighbours',
    neighborhood: 'neighbourhood',
    honor: 'honour',
    labor: 'labour',
    humor: 'humour',
    flavor: 'flavour',
    harbor: 'harbour',
    rumor: 'rumour',
    center: 'centre',
    centers: 'centres',
    meter: 'metre',
    meters: 'metres',
    kilometer: 'kilometre',
    kilometers: 'kilometres',
    centimeter: 'centimetre',
    centimeters: 'centimetres',
    liter: 'litre',
    liters: 'litres',
    theater: 'theatre',
    theaters: 'theatres',
    fiber: 'fibre',
    gray: 'grey',
    program: 'programme',
    programs: 'programmes',
    traveling: 'travelling',
    traveled: 'travelled',
    traveler: 'traveller',
    travelers: 'travellers',
    canceled: 'cancelled',
    canceling: 'cancelling',
    jewelry: 'jewellery',
    defense: 'defence',
    offense: 'offence',
    catalog: 'catalogue',
    dialog: 'dialogue',
    analyze: 'analyse',
    analyzed: 'analysed',
    analyzing: 'analysing',
    paralyze: 'paralyse',
    percent: 'percent',
    mom: 'mum',
    moms: 'mums',
    aluminum: 'aluminium',
    pajamas: 'pyjamas',
    skeptical: 'sceptical',
    airplane: 'aeroplane',
    km: 'kilometres',
    kms: 'kilometres',
    kg: 'kilograms',
    cm: 'centimetres',
    mm: 'millimetres',
};
const IZE_SUFFIX = /^(.{3,})(iz)(e|es|ed|ing|ation|ations)$/;
const HOMOPHONE_SETS: string[][] = [
    ['there', 'their', 'theyre'],
    ['to', 'too', 'two'],
    ['for', 'four', 'fore'],
    ['no', 'know'],
    ['hear', 'here'],
    ['write', 'right'],
    ['new', 'knew'],
    ['by', 'buy', 'bye'],
    ['one', 'won'],
    ['see', 'sea'],
    ['weather', 'whether'],
    ['your', 'youre'],
    ['whole', 'hole'],
    ['peace', 'piece'],
    ['week', 'weak'],
    ['wait', 'weight'],
    ['flour', 'flower'],
    ['meet', 'meat'],
    ['principal', 'principle'],
    ['stationary', 'stationery'],
    ['accept', 'except'],
    ['affect', 'effect'],
    ['then', 'than'],
    ['its', 'its'],
    ['allowed', 'aloud'],
    ['brake', 'break'],
    ['great', 'grate'],
    ['hour', 'our'],
    ['mail', 'male'],
    ['plain', 'plane'],
    ['sail', 'sale'],
    ['son', 'sun'],
    ['tail', 'tale'],
    ['wear', 'where', 'ware'],
    ['which', 'witch'],
    ['wood', 'would'],
    ['sight', 'site', 'cite'],
    ['course', 'coarse'],
    ['bare', 'bear'],
    ['die', 'dye'],
    ['eight', 'ate'],
    ['fair', 'fare'],
    ['heal', 'heel'],
    ['made', 'maid'],
    ['pair', 'pear', 'pare'],
    ['road', 'rode'],
    ['steal', 'steel'],
    ['threw', 'through'],
    ['waste', 'waist'],
    ['whose', 'whos'],
];
const HOMOPHONE_INDEX = new Map<string, Set<number>>();
HOMOPHONE_SETS.forEach((set, index) => {
    for (const word of set) {
        if (!HOMOPHONE_INDEX.has(word)) HOMOPHONE_INDEX.set(word, new Set());
        HOMOPHONE_INDEX.get(word)!.add(index);
    }
});
interface Tok {
    norm: string;
    orig: string;
    display: string;
    unit: number;
    proper?: boolean;
    letters?: boolean;
}
export function splitUnits(text: string): string[] {
    return text
        .trim()
        .split(/\s+/)
        .filter((u) => u.length > 0);
}
const NUMBER_WORD_SET = new Set([...Object.keys(UNITS), ...Object.keys(TENS), ...Object.keys(SCALES), ...Object.keys(ORDINAL_UNITS)]);
function unitPieces(rawUnit: string): string[] {
    let s = rawUnit
        .normalize('NFKC')
        .replace(/[’‘`´]/g, "'")
        .replace(/[“”]/g, '"')
        .replace(/&/g, ' and ');
    s = s.replace(/^[^\p{L}\p{N}£$€]+/u, '').replace(/[^\p{L}\p{N}%]+$/u, '');
    if (!s) return [];
    if (/^(?:\p{L}\.){2,}\p{L}?$/u.test(s)) s = s.replace(/\./g, '');
    s = s.replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1');
    s = s.replace(/(\d):(?=\d)/g, '$1 ').replace(/\//g, ' ');
    s = s.replace(/%/g, ' percent ');
    s = s.replace(/[£$€]/g, '');
    s = s.replace(/-+/g, (match, offset: number, whole: string) => {
        const left =
            whole
                .slice(0, offset)
                .toLowerCase()
                .match(/[a-z]+$/)?.[0] ?? '';
        const right =
            whole
                .slice(offset + match.length)
                .toLowerCase()
                .match(/^[a-z]+/)?.[0] ?? '';
        const leftIsTens = left in TENS;
        const rightIsUnit = right in UNITS || right in ORDINAL_UNITS;
        return leftIsTens && rightIsUnit ? ' ' : '';
    });
    s = s.replace(/(\p{L})[.,;:!?]+(?=\p{L})/gu, '$1 ');
    s = s.replace(/[^\p{L}\p{N}'. ]/gu, ' ');
    s = s.replace(/(?<!\d)\.|\.(?!\d)/g, ' ');
    return s
        .toLowerCase()
        .split(/\s+/)
        .map((p) => p.replace(/^'+|'+$/g, ''))
        .filter((p) => p.length > 0);
}
function expandPiece(piece: string): string[] {
    if (CONTRACTION_WORDS[piece]) return CONTRACTION_WORDS[piece];
    if (!piece.includes("'")) return [piece];
    if (piece === "won't") return ['will', 'not'];
    if (piece === "can't") return ['can', 'not'];
    if (piece === "shan't") return ['shall', 'not'];
    if (piece === "let's") return ['let', 'us'];
    if (piece === "o'clock") return ['oclock'];
    if (piece.endsWith("n't")) return [piece.slice(0, -3), 'not'];
    const parts = piece.split("'");
    if (parts.length === 2) {
        const [head, tail] = parts;
        if (tail === 'll') return [head, 'will'];
        if (tail === 're') return [head, 'are'];
        if (tail === 've') return [head, 'have'];
        if (tail === 'm') return [head, 'am'];
        if (tail === 'd') return [head, 'would'];
        if (tail === 's' && IS_CONTRACTION_HOSTS.has(head)) return [head, 'is'];
    }
    return [piece.replace(/'/g, '')];
}
function canonicalSpelling(word: string): string {
    if (SPELLING_VARIANTS[word]) return SPELLING_VARIANTS[word];
    const m = word.match(IZE_SUFFIX);
    if (m) return `${m[1]}is${m[3]}`;
    return word;
}
function isProperCandidate(units: string[], index: number, orig: string): boolean {
    const raw = units[index].replace(/^[^\p{L}]+/u, '');
    if (!raw || !/^\p{Lu}/u.test(raw)) return false;
    if (orig === 'i' || orig.startsWith("i'")) return false;
    if (index === 0) return false;
    const prev = units[index - 1];
    return !/[.?!]["”')\]]*$/.test(prev);
}
function tokenize(text: string): {
    toks: Tok[];
    units: string[];
} {
    const units = splitUnits(text);
    const toks: Tok[] = [];
    units.forEach((unit, u) => {
        const pieces = unitPieces(unit);
        const isSpelledLetters = /^(?:\p{L}-){2,}\p{L}[^\p{L}]*$/u.test(unit);
        pieces.forEach((piece) => {
            for (const word of expandPiece(piece)) {
                toks.push({
                    norm: canonicalSpelling(word),
                    orig: word,
                    display: word,
                    unit: u,
                    proper: isProperCandidate(units, u, word),
                    letters: isSpelledLetters,
                });
            }
        });
        const mine = toks.filter((t) => t.unit === u);
        if (mine.length === 1) mine[0].display = unit.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    });
    return { toks, units };
}
function ordinalSuffix(n: number): string {
    const mod100 = n % 100;
    if (mod100 >= 11 && mod100 <= 13) return 'th';
    switch (n % 10) {
        case 1:
            return 'st';
        case 2:
            return 'nd';
        case 3:
            return 'rd';
        default:
            return 'th';
    }
}
interface NumberRead {
    value: string;
    next: number;
}
function isDigitWord(w: string | undefined): boolean {
    return w !== undefined && (w === 'oh' || w === 'double' || w === 'triple' || w in DIGIT_WORDS);
}
function readDigitRun(words: string[], start: number): NumberRead | null {
    let out = '';
    let i = start;
    let count = 0;
    while (i < words.length) {
        const w = words[i];
        if ((w === 'double' || w === 'triple') && i + 1 < words.length && words[i + 1] in DIGIT_WORDS) {
            out += DIGIT_WORDS[words[i + 1]].repeat(w === 'double' ? 2 : 3);
            i += 2;
            count += 2;
            continue;
        }
        if (w in DIGIT_WORDS) {
            out += DIGIT_WORDS[w];
            i += 1;
            count += 1;
            continue;
        }
        break;
    }
    return count >= 2 ? { value: out, next: i } : null;
}
function readCardinal(
    words: string[],
    start: number,
):
    | (NumberRead & {
          tokens: number;
          ordinal: boolean;
      })
    | null {
    let i = start;
    let total = 0;
    let current = 0;
    let last: 'none' | 'unit' | 'teen' | 'tens' | 'hundred' | 'scale' = 'none';
    let consumed = 0;
    let ordinal = false;
    if ((words[i] === 'a' || words[i] === 'an') && (words[i + 1] === 'hundred' || words[i + 1] === 'thousand')) {
        current = 1;
        last = 'unit';
        i += 1;
        consumed += 1;
    }
    while (i < words.length) {
        const w = words[i];
        if (w === 'and' && (last === 'hundred' || last === 'scale') && i + 1 < words.length) {
            const n = words[i + 1];
            if (n in UNITS || n in TENS || n in ORDINAL_UNITS) {
                i += 1;
                consumed += 1;
                continue;
            }
            break;
        }
        const isOrdinal = w in ORDINAL_UNITS;
        const unitValue = isOrdinal ? ORDINAL_UNITS[w] : UNITS[w];
        if (unitValue !== undefined) {
            if (unitValue === 0 && consumed > 0) break;
            const isTeen = unitValue >= 10;
            const isTensOrdinal = isOrdinal && unitValue >= 20 && unitValue % 10 === 0;
            if (isTensOrdinal) {
                if (!(last === 'none' || last === 'hundred' || last === 'scale')) break;
                current += unitValue;
                last = 'tens';
            } else if (isTeen) {
                if (!(last === 'none' || last === 'hundred' || last === 'scale')) break;
                current += unitValue;
                last = 'teen';
            } else {
                if (!(last === 'none' || last === 'hundred' || last === 'scale' || last === 'tens')) break;
                current += unitValue;
                last = 'unit';
            }
            i += 1;
            consumed += 1;
            if (isOrdinal) {
                ordinal = true;
                break;
            }
            continue;
        }
        if (w in TENS) {
            if (!(last === 'none' || last === 'hundred' || last === 'scale')) break;
            current += TENS[w];
            last = 'tens';
            i += 1;
            consumed += 1;
            continue;
        }
        if (w === 'hundred') {
            if (!(last === 'unit' || last === 'teen') || current >= 100 || current === 0) break;
            current *= 100;
            last = 'hundred';
            i += 1;
            consumed += 1;
            continue;
        }
        if (w === 'thousand' || w === 'million') {
            if (!(last === 'unit' || last === 'teen' || last === 'tens' || last === 'hundred')) break;
            total += current * SCALES[w];
            current = 0;
            last = 'scale';
            i += 1;
            consumed += 1;
            continue;
        }
        break;
    }
    if (consumed === 0) return null;
    return { value: String(total + current), next: i, tokens: consumed, ordinal };
}
function numberize(toks: Tok[]): Tok[] {
    const words = toks.map((t) => t.norm);
    const out: Tok[] = [];
    let i = 0;
    while (i < toks.length) {
        const w = words[i];
        const maybeNumber =
            w in DIGIT_WORDS || w === 'oh' || w === 'double' || w === 'triple' || NUMBER_WORD_SET.has(w) || w === 'a' || w === 'an';
        if (!maybeNumber) {
            out.push(toks[i]);
            i += 1;
            continue;
        }
        let result: {
            value: string;
            next: number;
        } | null = null;
        let ordinal = false;
        if (isDigitWord(w) && isDigitWord(words[i + 1]) && w !== 'oh') {
            result = readDigitRun(words, i);
        } else if (w === 'oh' && isDigitWord(words[i + 1]) && words[i + 1] !== 'oh' && i + 2 <= words.length && isDigitWord(words[i + 2])) {
            result = readDigitRun(words, i);
        }
        if (!result) {
            const card = readCardinal(words, i);
            if (card) {
                result = { value: card.value, next: card.next };
                ordinal = card.ordinal;
                const first = Number(card.value);
                if (!ordinal && card.tokens === 1 && first >= 10 && first <= 20) {
                    let j = card.next;
                    let second = '';
                    if (words[j] === 'oh' && words[j + 1] in UNITS && UNITS[words[j + 1]] >= 1 && UNITS[words[j + 1]] <= 9) {
                        second = `0${UNITS[words[j + 1]]}`;
                        j += 2;
                    } else {
                        const next = readCardinal(words, j);
                        if (next && !next.ordinal && Number(next.value) >= 10 && Number(next.value) <= 99) {
                            second = next.value;
                            j = next.next;
                        }
                    }
                    if (second) result = { value: `${card.value}${second}`, next: j };
                }
            }
        }
        if (!result) {
            out.push(toks[i]);
            i += 1;
            continue;
        }
        let value = result.value;
        let next = result.next;
        if (!ordinal && words[next] === 'point' && isDigitWord(words[next + 1])) {
            let frac = '';
            let k = next + 1;
            while (k < words.length && words[k] in DIGIT_WORDS) {
                frac += DIGIT_WORDS[words[k]];
                k += 1;
            }
            if (frac) {
                value = `${value}.${frac}`;
                next = k;
            }
        }
        if (ordinal) value = `${value}${ordinalSuffix(Number(value))}`;
        const span = toks.slice(i, next);
        out.push({
            norm: value,
            orig: span.map((t) => t.orig).join(' '),
            display: span.map((t) => t.display).join(' '),
            unit: span[0].unit,
            proper: false,
            letters: false,
        });
        i = next;
    }
    return out;
}
function mergeLetterRuns(toks: Tok[]): Tok[] {
    const out: Tok[] = [];
    let i = 0;
    const single = (t: Tok) => /^\p{L}$/u.test(t.norm);
    while (i < toks.length) {
        if (single(toks[i])) {
            let j = i;
            while (j < toks.length && single(toks[j])) j += 1;
            if (j - i >= 3) {
                const span = toks.slice(i, j);
                out.push({
                    norm: span.map((t) => t.norm).join(''),
                    orig: span.map((t) => t.orig).join(''),
                    display: span.map((t) => t.display).join(''),
                    unit: span[0].unit,
                    proper: false,
                    letters: true,
                });
                i = j;
                continue;
            }
        }
        out.push(toks[i]);
        i += 1;
    }
    return out;
}
function prepare(text: string): {
    toks: Tok[];
    units: string[];
} {
    const { toks, units } = tokenize(text);
    return { toks: mergeLetterRuns(numberize(toks)), units };
}
export function editDistance(a: string, b: string): number {
    const n = a.length;
    const m = b.length;
    if (n === 0) return m;
    if (m === 0) return n;
    const d: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
    for (let i = 0; i <= n; i += 1) d[i][0] = i;
    for (let j = 0; j <= m; j += 1) d[0][j] = j;
    for (let i = 1; i <= n; i += 1) {
        for (let j = 1; j <= m; j += 1) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
                d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
            }
        }
    }
    return d[n][m];
}
function hasDigit(s: string): boolean {
    return /\d/.test(s);
}
export function isSpellingClose(expected: string, typed: string): boolean {
    if (expected === typed || hasDigit(expected) || hasDigit(typed)) return false;
    if (typed.length < 2) return false;
    const len = Math.max(expected.length, typed.length);
    const allowed = len <= 3 ? 0 : len <= 5 ? 1 : len <= 9 ? 2 : 3;
    return editDistance(expected, typed) <= allowed;
}
function isHomophone(expectedOrig: string, typedOrig: string): boolean {
    const a = HOMOPHONE_INDEX.get(expectedOrig);
    const b = HOMOPHONE_INDEX.get(typedOrig);
    if (!a || !b || expectedOrig === typedOrig) return false;
    for (const idx of a) if (b.has(idx)) return true;
    return false;
}
type Step =
    | {
          kind: 'diag';
          i: number;
          j: number;
      }
    | {
          kind: 'del';
          i: number;
          j: number;
      }
    | {
          kind: 'ins';
          i: number;
          j: number;
      }
    | {
          kind: 'merge';
          k: number;
          i: number;
          j: number;
      }
    | {
          kind: 'split';
          k: number;
          i: number;
          j: number;
      };
const NEAR_COST = 0.6;
const MAX_COMPOUND = 4;
function subCost(e: Tok, t: Tok): number {
    if (e.norm === t.norm) return 0;
    if (isSpellingClose(e.norm, t.norm) || isHomophone(e.orig, t.orig)) return NEAR_COST;
    return 1;
}
function align(exp: Tok[], typ: Tok[]): Step[] {
    const n = exp.length;
    const m = typ.length;
    const cost: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(Infinity));
    const back: (Step | null)[][] = Array.from({ length: n + 1 }, () => new Array<Step | null>(m + 1).fill(null));
    cost[0][0] = 0;
    const relax = (i: number, j: number, c: number, step: Step) => {
        if (c < cost[i][j] - 1e-9) {
            cost[i][j] = c;
            back[i][j] = step;
        }
    };
    for (let i = 0; i <= n; i += 1) {
        for (let j = 0; j <= m; j += 1) {
            if (i === 0 && j === 0) continue;
            if (i > 0 && j > 0) relax(i, j, cost[i - 1][j - 1] + subCost(exp[i - 1], typ[j - 1]), { kind: 'diag', i, j });
            if (i > 0) relax(i, j, cost[i - 1][j] + 1, { kind: 'del', i, j });
            if (j > 0) relax(i, j, cost[i][j - 1] + 1, { kind: 'ins', i, j });
            if (j > 0) {
                for (let k = 2; k <= MAX_COMPOUND && k <= i; k += 1) {
                    const joined = exp
                        .slice(i - k, i)
                        .map((t) => t.norm)
                        .join('');
                    if (joined === typ[j - 1].norm) relax(i, j, cost[i - k][j - 1], { kind: 'merge', k, i, j });
                }
            }
            if (i > 0) {
                for (let k = 2; k <= MAX_COMPOUND && k <= j; k += 1) {
                    const joined = typ
                        .slice(j - k, j)
                        .map((t) => t.norm)
                        .join('');
                    if (joined === exp[i - 1].norm) relax(i, j, cost[i - 1][j - k], { kind: 'split', k, i, j });
                }
            }
        }
    }
    const steps: Step[] = [];
    let i = n;
    let j = m;
    while (i > 0 || j > 0) {
        const step = back[i][j];
        if (!step) break;
        steps.push(step);
        if (step.kind === 'diag') {
            i -= 1;
            j -= 1;
        } else if (step.kind === 'del') {
            i -= 1;
        } else if (step.kind === 'ins') {
            j -= 1;
        } else if (step.kind === 'merge') {
            i -= step.k;
            j -= 1;
        } else {
            i -= 1;
            j -= step.k;
        }
    }
    return steps.reverse();
}
function isNumeric(norm: string): boolean {
    return /^\d+(?:\.\d+)?(?:st|nd|rd|th)?$/.test(norm);
}
function errorTags(expected: Tok, typed: Tok | undefined): ErrorTag[] {
    const tags: ErrorTag[] = [];
    const word = expected.orig;
    if (ARTICLES.has(word)) tags.push('article');
    else if (FUNCTION_WORDS.has(word)) tags.push('function_word');
    if (isNumeric(expected.norm)) tags.push('number');
    if (expected.proper) tags.push('proper_noun');
    if (expected.letters) tags.push('spelled_letters');
    if (typed) {
        const e = expected.norm;
        const t = typed.norm;
        if (/s$/.test(e) && !/ss$/.test(e) && (t === e.slice(0, -1) || t === e.slice(0, -2))) tags.push('inflection_s');
        if (/s$/.test(t) && !/ss$/.test(t) && (e === t.slice(0, -1) || e === t.slice(0, -2))) tags.push('inflection_s');
        if (/(ed|d)$/.test(e) && (t === e.slice(0, -2) || t === e.slice(0, -1) || t === `${e.slice(0, -2)}ing`)) tags.push('inflection_ed');
    }
    return Array.from(new Set(tags));
}
function acousticTags(unit: number, features?: WordFeatures[]): AcousticTag[] | undefined {
    if (!features || !features[unit]) return undefined;
    const f = features[unit];
    const prev = features[unit - 1];
    const tags: AcousticTag[] = [];
    if (f.durMs < ACOUSTIC_THRESHOLDS.shortWordMs) tags.push('short_word');
    if (f.rmsRelDb < ACOUSTIC_THRESHOLDS.weakEnergyDb) tags.push('weak_energy');
    if (f.linkedNext || prev?.linkedNext) tags.push('linked_speech');
    if (f.finalStop) tags.push('final_stop');
    return tags;
}
export function gradeDictation(expectedText: string, typedText: string, features?: WordFeatures[]): GradeResult {
    const { toks: exp, units } = prepare(expectedText);
    const { toks: typ } = prepare(typedText);
    const typedLimited = typ.length > MAX_TYPED_TOKENS ? typ.slice(0, MAX_TYPED_TOKENS) : typ;
    const steps = align(exp, typedLimited);
    const diff: DiffEntry[] = [];
    let correct = 0;
    for (const step of steps) {
        if (step.kind === 'diag') {
            const e = exp[step.i - 1];
            const t = typedLimited[step.j - 1];
            const ax = acousticTags(e.unit, features);
            if (e.norm === t.norm) {
                correct += 1;
                diff.push({ op: 'match', expected: e.display, typed: t.display, unit: e.unit, tags: [], ax });
            } else {
                const op: DiffOp = isHomophone(e.orig, t.orig)
                    ? 'homophone'
                    : isSpellingClose(e.norm, t.norm)
                      ? 'spelling'
                      : 'substitution';
                diff.push({ op, expected: e.display, typed: t.display, unit: e.unit, tags: errorTags(e, t), ax });
            }
        } else if (step.kind === 'del') {
            const e = exp[step.i - 1];
            diff.push({
                op: 'missing',
                expected: e.display,
                unit: e.unit,
                tags: errorTags(e, undefined),
                ax: acousticTags(e.unit, features),
            });
        } else if (step.kind === 'ins') {
            const t = typedLimited[step.j - 1];
            diff.push({ op: 'extra', typed: t.display, tags: [] });
        } else if (step.kind === 'merge') {
            const span = exp.slice(step.i - step.k, step.i);
            correct += step.k;
            diff.push({
                op: 'match',
                expected: span.map((x) => x.display).join(' '),
                typed: typedLimited[step.j - 1].display,
                unit: span[0].unit,
                tags: [],
                ax: acousticTags(span[0].unit, features),
            });
        } else {
            const e = exp[step.i - 1];
            correct += 1;
            diff.push({
                op: 'match',
                expected: e.display,
                typed: typedLimited
                    .slice(step.j - step.k, step.j)
                    .map((x) => x.display)
                    .join(' '),
                unit: e.unit,
                tags: [],
                ax: acousticTags(e.unit, features),
            });
        }
    }
    const total = exp.length;
    const unitStatus: UnitStatus[] = units.map(() => 'ok');
    for (const entry of diff) {
        if (entry.unit === undefined || entry.op === 'match') continue;
        const current = unitStatus[entry.unit];
        const next: UnitStatus = entry.op === 'spelling' ? 'near' : 'wrong';
        if (current === 'wrong') continue;
        if (next === 'wrong' || current === 'ok') unitStatus[entry.unit] = next;
    }
    const noExtra = diff.every((d) => d.op !== 'extra');
    const accuracy = total === 0 ? (typedLimited.length === 0 ? 1 : 0) : Math.round((correct / total) * 10000) / 10000;
    return {
        accuracy,
        correct,
        total,
        isPerfect: total > 0 && correct === total && noExtra,
        diff,
        unitStatus,
    };
}
export function excludeUnits(grade: GradeResult, skipped: Set<number>): GradeResult {
    if (skipped.size === 0) return grade;
    const diff = grade.diff.filter((entry) => entry.unit === undefined || !skipped.has(entry.unit));
    const expected = diff.filter((entry) => entry.expected !== undefined);
    if (expected.length === 0) return grade;
    const dropped = grade.diff.filter((entry) => entry.unit !== undefined && skipped.has(entry.unit));
    const total = grade.total - dropped.length;
    const correct = grade.correct - dropped.filter((entry) => entry.op === 'match').length;
    return {
        diff,
        total,
        correct,
        accuracy: total <= 0 ? 0 : Math.round((correct / total) * 10000) / 10000,
        isPerfect: total > 0 && correct === total && diff.every((entry) => entry.op !== 'extra'),
        unitStatus: grade.unitStatus.map((status, unit) => (skipped.has(unit) ? 'ok' : status)),
    };
}
export interface GapAnswer {
    start: number;
    end: number;
    expected: string;
    typed: string;
}
export function gradeGaps(unitCount: number, answers: GapAnswer[], features?: WordFeatures[]): GradeResult & { marks: Mark[] } {
    const diff: DiffEntry[] = [];
    const marks: Mark[] = [];
    const unitStatus: UnitStatus[] = Array.from({ length: unitCount }, () => 'ok' as UnitStatus);
    let correct = 0;
    let total = 0;
    let perfect = answers.length > 0;
    for (const answer of answers) {
        const grade = gradeDictation(answer.expected, answer.typed);
        const ax = acousticTags(answer.start, features);
        const entries = grade.diff.map((entry) =>
            entry.expected === undefined ? entry : { ...entry, unit: answer.start, ax },
        );
        diff.push(...entries);
        correct += grade.correct;
        total += grade.total;
        const status: UnitStatus = grade.isPerfect ? 'ok' : entries.every((e) => e.op === 'match' || e.op === 'spelling') ? 'near' : 'wrong';
        for (let unit = answer.start; unit <= answer.end; unit += 1) unitStatus[unit] = status;
        perfect = perfect && grade.isPerfect;
        const empty = answer.typed.trim().length === 0;
        marks.push({ kind: grade.isPerfect ? 'ok' : empty ? 'gap' : status === 'near' ? 'near' : 'wrong', text: answer.typed });
    }
    return {
        diff,
        marks,
        unitStatus,
        correct,
        total,
        accuracy: total === 0 ? 0 : Math.round((correct / total) * 10000) / 10000,
        isPerfect: perfect,
    };
}
export function buildMarks(diff: DiffEntry[]): Mark[] {
    const marks: Mark[] = [];
    for (const entry of diff) {
        if (entry.op === 'match') marks.push({ kind: 'ok', text: entry.typed });
        else if (entry.op === 'spelling') marks.push({ kind: 'near', text: entry.typed });
        else if (entry.op === 'extra') marks.push({ kind: 'extra', text: entry.typed });
        else if (entry.op === 'missing') marks.push({ kind: 'gap' });
        else marks.push({ kind: 'wrong', text: entry.typed });
    }
    return marks;
}
export function buildHint(text: string): string {
    return splitUnits(text)
        .map((unit) => {
            let seen = false;
            return Array.from(unit)
                .map((ch) => {
                    if (!/[\p{L}\p{N}]/u.test(ch)) return ch;
                    if (!seen) {
                        seen = true;
                        return ch;
                    }
                    return '·';
                })
                .join('');
        })
        .join(' ');
}
export function countWords(text: string): number {
    return prepare(text).toks.length;
}
