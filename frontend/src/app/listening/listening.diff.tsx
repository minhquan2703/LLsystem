'use client';

import { Tooltip } from 'antd';
import { useTranslations } from 'next-intl';
import styles from './listening.module.css';
import type { AcousticTag, DiffEntry, Mark, UnitStatus } from './listening.types';

const joinClasses = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

export function MarksView({ marks }: { marks: Mark[] }) {
    const t = useTranslations('listening');
    return (
        <p className={styles.marks} aria-label={t('marks.aria')}>
            {marks.map((mark, index) => {
                if (mark.kind === 'gap') {
                    return (
                        <span key={index} className={styles.markGap} title={t('marks.gap')}>
                            ▢
                        </span>
                    );
                }
                const className = joinClasses(
                    styles.mark,
                    mark.kind === 'ok' && styles.markOk,
                    mark.kind === 'near' && styles.markNear,
                    mark.kind === 'wrong' && styles.markWrong,
                    mark.kind === 'extra' && styles.markExtra,
                );
                const title = mark.kind === 'near' ? t('marks.near') : mark.kind === 'wrong' ? t('marks.wrong') : mark.kind === 'extra' ? t('marks.extra') : undefined;
                return (
                    <span key={index} className={className} title={title}>
                        {mark.text}
                    </span>
                );
            })}
        </p>
    );
}

function AcousticHint({ tags }: { tags: AcousticTag[] }) {
    const t = useTranslations('listening');
    if (tags.length === 0) return null;
    const text = tags.map((tag) => t(`acoustic.${tag}.reason`)).join(' · ');
    return (
        <Tooltip title={text}>
            <span className={styles.acousticDot} aria-label={text}>
                ◔
            </span>
        </Tooltip>
    );
}

export function DiffView({ diff }: { diff: DiffEntry[] }) {
    const t = useTranslations('listening');
    return (
        <p className={styles.diff}>
            {diff.map((entry, index) => {
                const reasonTags = entry.tags.map((tag) => t(`tag.${tag}.short`)).join(' · ');
                const acoustic = entry.op !== 'match' && entry.ax ? <AcousticHint tags={entry.ax} /> : null;
                if (entry.op === 'match') {
                    return (
                        <span key={index} className={joinClasses(styles.token, styles.tokenOk)}>
                            {entry.expected}
                        </span>
                    );
                }
                if (entry.op === 'missing') {
                    return (
                        <span key={index} className={joinClasses(styles.token, styles.tokenMissing)} title={reasonTags || t('diff.missing')}>
                            {entry.expected}
                            {acoustic}
                        </span>
                    );
                }
                if (entry.op === 'extra') {
                    return (
                        <span key={index} className={joinClasses(styles.token, styles.tokenExtra)} title={t('diff.extra')}>
                            {entry.typed}
                        </span>
                    );
                }
                const near = entry.op === 'spelling';
                return (
                    <span
                        key={index}
                        className={joinClasses(styles.token, near ? styles.tokenNear : styles.tokenWrong)}
                        title={[t(`diff.${entry.op}`), reasonTags].filter(Boolean).join(' · ')}
                    >
                        <s className={styles.typed}>{entry.typed}</s>
                        <b className={styles.expected}>{entry.expected}</b>
                        {acoustic}
                    </span>
                );
            })}
        </p>
    );
}

export function UnitText({ text, status }: { text: string; status: UnitStatus[] }) {
    const units = text.trim().split(/\s+/);
    return (
        <p className={styles.answerLine}>
            {units.map((unit, index) => (
                <span
                    key={index}
                    className={joinClasses(
                        styles.unit,
                        status[index] === 'wrong' && styles.unitWrong,
                        status[index] === 'near' && styles.unitNear,
                    )}
                >
                    {unit}{' '}
                </span>
            ))}
        </p>
    );
}
