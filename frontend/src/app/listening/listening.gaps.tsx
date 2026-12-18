'use client';

import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import styles from './listening.module.css';
import type { GapPart, Mark } from './listening.types';

interface Props {
    parts: GapPart[];
    values: string[];
    marks: Mark[] | null;
    hint: string | null;
    focusKey: string;
    onChange: (index: number, value: string) => void;
    onSubmit: () => void;
}

const hintFor = (hint: string | null, unit: number): string | undefined => {
    const word = hint?.split(' ')[unit];
    return word ? word.replace(/^[^A-Za-z0-9À-ÿ]+|[^A-Za-z0-9À-ÿ·]+$/g, '') : undefined;
};

export default function GapSentence({ parts, values, marks, hint, focusKey, onChange, onSubmit }: Props) {
    const t = useTranslations('listening');
    const first = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
        const timer = window.setTimeout(() => first.current?.focus(), 80);
        return () => window.clearTimeout(timer);
    }, [focusKey]);

    const markClass = (index: number): string => {
        const mark = marks?.[index];
        if (!mark) return '';
        if (mark.kind === 'ok') return styles.gapOk;
        if (mark.kind === 'near') return styles.gapNear;
        return styles.gapWrong;
    };

    return (
        <p className={styles.gapSentence}>
            {parts.map((part, position) => {
                if (part.t === 'text') return <span key={position}>{part.text} </span>;
                if (part.t === 'masked') {
                    return (
                        <span key={position} className={styles.gapMasked} title={t('gap.masked')}>
                            •••{' '}
                        </span>
                    );
                }
                const value = values[part.i] ?? '';
                const placeholder = hintFor(hint, part.unit);
                return (
                    <span key={position}>
                        {part.pre}
                        <input
                            ref={part.i === 0 ? first : undefined}
                            className={`${styles.gapInput} ${markClass(part.i)}`}
                            style={{ width: `${Math.min(Math.max(value.length, placeholder?.length ?? 0, 5), 24) + 2}ch` }}
                            value={value}
                            placeholder={placeholder}
                            maxLength={80}
                            spellCheck={false}
                            autoComplete="off"
                            autoCorrect="off"
                            autoCapitalize="off"
                            aria-label={t('gap.blank', { n: part.i + 1 })}
                            onChange={(event) => onChange(part.i, event.target.value)}
                            onKeyDown={(event) => {
                                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                                    event.preventDefault();
                                    onSubmit();
                                }
                            }}
                        />
                        {part.post}{' '}
                    </span>
                );
            })}
        </p>
    );
}
