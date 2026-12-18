import { ACOUSTIC_THRESHOLDS, AcousticTag, WordFeatures, splitUnits } from './dictation-grader';

export type Difficulty = 'gap' | 'full';

export interface BlankRange {
    start: number;
    end: number;
}

export type GapPart = { t: 'text'; text: string } | { t: 'masked' } | { t: 'blank'; i: number; unit: number; pre: string; post: string };

export interface Weakness {
    words: Set<string>;
    acoustic: Set<AcousticTag>;
}

export interface SegmentLayout {
    units: string[];
    given: Set<number>;
    masked: Set<number>;
    spelled: BlankRange[];
}

export const GAP_RATIO = 0.5;
const MAX_CONSECUTIVE = 2;
const LETTER_CHAIN = /^(?:[A-Za-z0-9]-)+(?:[A-Za-z0-9]|double|triple)$/i;

export const coreOf = (unit: string): string => unit.replace(/^[^\p{L}\p{N}£$€]+|[^\p{L}\p{N}%]+$/gu, '');

export const wordKey = (unit: string): string =>
    coreOf(unit)
        .toLowerCase()
        .replace(/[’']s$/, '');

export function findSpelledRanges(units: string[]): BlankRange[] {
    const ranges: BlankRange[] = [];
    let i = 0;
    while (i < units.length) {
        const core = coreOf(units[i]);
        if (!LETTER_CHAIN.test(core) || core.split('-').length < 3) {
            i += 1;
            continue;
        }
        let end = i;
        while (/-(double|triple)$/i.test(coreOf(units[end])) && end + 1 < units.length) end += 1;
        ranges.push({ start: i, end });
        i = end + 1;
    }
    return ranges;
}

export function spelledLetters(text: string): string {
    let out = '';
    let repeat = 1;
    for (const piece of text.split(/[\s-]+/)) {
        const clean = piece.replace(/[^\p{L}\p{N}]/gu, '');
        if (!clean) continue;
        if (/^double$/i.test(clean)) repeat = 2;
        else if (/^triple$/i.test(clean)) repeat = 3;
        else {
            out += clean[0].repeat(repeat - 1) + clean;
            repeat = 1;
        }
    }
    return out;
}

export function buildLayout(text: string, features: WordFeatures[]): SegmentLayout {
    const units = splitUnits(text);
    const spelled = findSpelledRanges(units);
    const spelledText = spelled.map((range) => spelledLetters(units.slice(range.start, range.end + 1).join(' ')).toLowerCase());
    const inSpelled = new Set<number>();
    spelled.forEach((range) => {
        for (let i = range.start; i <= range.end; i += 1) inSpelled.add(i);
    });
    const given = new Set<number>();
    const masked = new Set<number>();
    units.forEach((unit, i) => {
        if (inSpelled.has(i) || !features[i]?.name) return;
        const key = wordKey(unit).replace(/[^\p{L}\p{N}]/gu, '');
        if (key && spelledText.some((letters) => letters.includes(key))) masked.add(i);
        else given.add(i);
    });
    return { units, given, masked, spelled };
}

const hash = (a: number, b: number, c: number): number => (((a * 73856093) ^ (b * 19349663) ^ (c * 83492791)) >>> 0) % 1000;

const acousticOf = (features: WordFeatures[], i: number): AcousticTag[] => {
    const word = features[i];
    if (!word) return [];
    const tags: AcousticTag[] = [];
    if (word.durMs < ACOUSTIC_THRESHOLDS.shortWordMs) tags.push('short_word');
    if (word.rmsRelDb < ACOUSTIC_THRESHOLDS.weakEnergyDb) tags.push('weak_energy');
    if (word.linkedNext || features[i - 1]?.linkedNext) tags.push('linked_speech');
    if (word.finalStop) tags.push('final_stop');
    return tags;
};

export function chooseBlanks(layout: SegmentLayout, features: WordFeatures[], weakness: Weakness, seed: [number, number]): BlankRange[] {
    const { units, given, masked, spelled } = layout;
    const inSpelled = new Set<number>();
    spelled.forEach((range) => {
        for (let i = range.start; i <= range.end; i += 1) inSpelled.add(i);
    });
    const candidates: (BlankRange & { score: number })[] = spelled.map((range) => ({ ...range, score: 100 }));
    units.forEach((unit, i) => {
        if (inSpelled.has(i) || given.has(i) || masked.has(i) || !coreOf(unit)) return;
        let score = 0;
        if (weakness.words.has(wordKey(unit))) score += 5;
        if (/\d/.test(unit)) score += 4;
        if (features[i]?.cls === 'content') score += 2;
        for (const tag of acousticOf(features, i)) score += weakness.acoustic.has(tag) ? 3 : 0.5;
        candidates.push({ start: i, end: i, score: score + hash(seed[0], seed[1], i) / 1000 });
    });
    if (candidates.length === 0) {
        const fallback = units.findIndex((unit) => coreOf(unit));
        return fallback < 0 ? [] : [{ start: fallback, end: fallback }];
    }
    const wanted = Math.max(1, Math.round(candidates.length * GAP_RATIO));
    const hidden = new Set<number>();
    const chosen: BlankRange[] = [];
    const runLength = (from: number, step: number): number => {
        let count = 0;
        for (let i = from; hidden.has(i); i += step) count += 1;
        return count;
    };
    for (const item of candidates.sort((a, b) => b.score - a.score || a.start - b.start)) {
        if (chosen.length >= wanted) break;
        const isSpelled = inSpelled.has(item.start);
        if (!isSpelled && runLength(item.start - 1, -1) + 1 + runLength(item.end + 1, 1) > MAX_CONSECUTIVE) continue;
        for (let i = item.start; i <= item.end; i += 1) hidden.add(i);
        chosen.push({ start: item.start, end: item.end });
    }
    return chosen.sort((a, b) => a.start - b.start);
}

export function buildParts(layout: SegmentLayout, blanks: BlankRange[]): GapPart[] {
    const parts: GapPart[] = [];
    let blankIndex = 0;
    let i = 0;
    while (i < layout.units.length) {
        const blank = blanks.find((range) => range.start === i);
        if (blank) {
            const first = layout.units[blank.start];
            const last = layout.units[blank.end];
            parts.push({
                t: 'blank',
                i: blankIndex,
                unit: blank.start,
                pre: first.match(/^[^\p{L}\p{N}£$€]*/u)?.[0] ?? '',
                post: last.match(/[^\p{L}\p{N}%]*$/u)?.[0] ?? '',
            });
            blankIndex += 1;
            i = blank.end + 1;
            continue;
        }
        parts.push(layout.masked.has(i) ? { t: 'masked' } : { t: 'text', text: layout.units[i] });
        i += 1;
    }
    return parts;
}

export const givenNames = (layout: SegmentLayout): string[] => Array.from(new Set(Array.from(layout.given, (i) => coreOf(layout.units[i]))));
