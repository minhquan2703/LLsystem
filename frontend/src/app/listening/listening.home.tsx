'use client';

import { useMemo, useState } from 'react';
import { useUrlState } from '@/utils/use.url.state';
import { Button, Empty, Input } from 'antd';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import styles from './listening.module.css';
import type { LessonListItem, ListeningProfile } from './listening.types';

const SECTIONS = [1, 2, 3, 4] as const;

const formatDuration = (ms: number): string => {
    const minutes = Math.max(1, Math.round(ms / 60000));
    return `${minutes} min`;
};

interface Props {
    lessons: LessonListItem[];
    profile: ListeningProfile | null;
}

export default function ListeningHome({ lessons, profile }: Props) {
    const t = useTranslations('listening');
    const { params, replace } = useUrlState();
    const requested = Number(params.get('section'));
    const section = requested >= 1 && requested <= 4 ? requested : null;
    const setSection = (value: number | null) => replace({ section: value });
    const [query, setQuery] = useState('');

    const filtered = useMemo(() => {
        const keyword = query.trim().toLowerCase();
        return lessons.filter((lesson) => (section === null || lesson.section === section) && (!keyword || lesson.title.toLowerCase().includes(keyword)));
    }, [lessons, section, query]);

    const resumable = lessons.find((lesson) => lesson.progress.status === 'in_progress');
    const hasProfile = profile !== null && profile.segmentsFinished > 0;

    return (
        <div className={styles.page}>
            <header className={styles.homeHeader}>
                <h1 className={styles.title}>{t('home.title')}</h1>
            </header>

            {resumable && (
                <Link href={`/listening/${resumable.id}`} className={styles.resume}>
                    <span>
                        <strong>{t('home.resume')}</strong>
                        <span className={styles.resumeTitle}>{resumable.title}</span>
                    </span>
                    <span className={styles.resumeMeta}>{t('home.progress', { done: resumable.progress.finished, total: resumable.segmentCount })} →</span>
                </Link>
            )}

            {hasProfile && profile && (
                <section className={styles.block}>
                    <h2 className={styles.h2}>{t('home.profileTitle')}</h2>
                    <p className={styles.muted}>
                        {t('home.profileStats', {
                            sessions: profile.sessionsCompleted,
                            words: profile.wordsHeard,
                            accuracy: Math.round(profile.overallAccuracy * 100),
                        })}
                    </p>
                    {profile.byDifficulty.length > 0 && (
                        <p className={styles.muted}>
                            {profile.byDifficulty.map((item) => `${t(`difficulty.${item.difficulty}`)}: ${Math.round(item.accuracy * 100)}%`).join(' · ')}
                        </p>
                    )}
                    {profile.insights.length > 0 ? (
                        <ul className={styles.insights}>
                            {profile.insights.slice(0, 4).map((insight) => (
                                <li key={insight.code}>{t(`insight.${insight.code}` as Parameters<typeof t>[0], insight.params)}</li>
                            ))}
                        </ul>
                    ) : (
                        <p className={styles.muted}>{t('home.profileEmpty')}</p>
                    )}
                    {profile.topMistakes.length > 0 && (
                        <div className={styles.chips}>
                            {profile.topMistakes.slice(0, 8).map((item) => (
                                <span key={item.word} className={styles.chip}>
                                    {item.word}
                                    {item.count > 1 && <em> ×{item.count}</em>}
                                </span>
                            ))}
                        </div>
                    )}
                </section>
            )}

            <div className={styles.filters}>
                <div className={styles.filterChips} role="group" aria-label={t('home.filterSection')}>
                    <button type="button" className={`${styles.filterChip} ${section === null ? styles.filterChipActive : ''}`} onClick={() => setSection(null)}>
                        {t('home.all')}
                    </button>
                    {SECTIONS.map((value) => (
                        <button
                            key={value}
                            type="button"
                            className={`${styles.filterChip} ${section === value ? styles.filterChipActive : ''}`}
                            onClick={() => setSection(value)}
                        >
                            {t('home.section', { n: value })}
                        </button>
                    ))}
                </div>
                <Input.Search
                    allowClear
                    placeholder={t('home.search')}
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    className={styles.search}
                    maxLength={80}
                />
            </div>

            {lessons.length === 0 && <Empty description={t('home.empty')} />}
            {lessons.length > 0 && filtered.length === 0 && <Empty description={t('home.noMatch')} />}

            <ul className={styles.lessonList}>
                {filtered.map((lesson) => {
                    const progress = lesson.progress;
                    return (
                        <li key={lesson.id} className={styles.lessonRow}>
                            <div className={styles.lessonMain}>
                                <span className={styles.lessonTitle}>{lesson.title}</span>
                                <span className={styles.lessonMeta}>
                                    {t('home.section', { n: lesson.section })} · {t('home.sentences', { n: lesson.segmentCount })} · {t('home.words', { n: lesson.wordCount })} ·{' '}
                                    {formatDuration(lesson.durationMs)}
                                </span>
                            </div>
                            <div className={styles.lessonSide}>
                                {progress.status === 'completed' && progress.lastAccuracy !== null && (
                                    <span className={styles.badgeDone}>
                                        {t('home.completed', { accuracy: Math.round(progress.lastAccuracy * 100) })}
                                    </span>
                                )}
                                {progress.status === 'in_progress' && (
                                    <span className={styles.badgeProgress}>{t('home.progress', { done: progress.finished, total: lesson.segmentCount })}</span>
                                )}
                                <Link href={`/listening/${lesson.id}`}>
                                    <Button type={progress.status === 'in_progress' ? 'primary' : 'default'}>
                                        {progress.status === 'in_progress' ? t('home.continue') : progress.status === 'completed' ? t('home.again') : t('home.start')}
                                    </Button>
                                </Link>
                            </div>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}
