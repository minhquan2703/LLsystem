'use client';

import { useState } from 'react';
import { Button, message } from 'antd';
import { RedoOutlined, SoundOutlined } from '@ant-design/icons';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { handleListeningFullAudioAction, handleListeningRestartAction } from '@/utils/actions';
import { DiffView, UnitText } from './listening.diff';
import styles from './listening.module.css';
import type { AcousticStat, SummaryResponse } from './listening.types';

const MIN_ACOUSTIC_EXPOSURES = 5;

const formatDuration = (ms: number): string => {
    const totalSeconds = Math.round(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return minutes > 0 ? `${minutes}:${String(seconds).padStart(2, '0')}` : `${seconds}s`;
};

const percent = (value: number): number => Math.round(value * 100);

function AcousticBars({ stats }: { stats: AcousticStat[] }) {
    const t = useTranslations('listening');
    const visible = stats.filter((stat) => stat.exposures >= MIN_ACOUSTIC_EXPOSURES);
    if (visible.length === 0) return <p className={styles.muted}>{t('summary.acousticEmpty')}</p>;
    return (
        <ul className={styles.bars}>
            {visible.map((stat) => (
                <li key={stat.tag}>
                    <div className={styles.barLabel}>
                        <span>{t(`acoustic.${stat.tag}.label`)}</span>
                        <span>
                            {stat.misses}/{stat.exposures} · {percent(stat.missRate)}%
                        </span>
                    </div>
                    <div className={styles.meter}>
                        <div className={styles.meterFill} style={{ width: `${percent(stat.missRate)}%` }} />
                    </div>
                    <p className={styles.barHint}>{t(`acoustic.${stat.tag}.hint`)}</p>
                </li>
            ))}
        </ul>
    );
}

export default function DictationSummaryView({ data, lessonId }: { data: SummaryResponse; lessonId: number }) {
    const t = useTranslations('listening');
    const summary = data.summary;
    const [restarting, setRestarting] = useState(false);
    const [fullUrl, setFullUrl] = useState<string | null>(null);
    const [loadingAudio, setLoadingAudio] = useState(false);

    const restart = async () => {
        setRestarting(true);
        const res = await handleListeningRestartAction(lessonId);
        if (typeof res?.statusCode === 'number' && res.statusCode >= 400) {
            message.error(t('error.generic'));
            setRestarting(false);
            return;
        }
        window.location.assign(`/listening/${lessonId}`);
    };

    const loadFullAudio = async () => {
        setLoadingAudio(true);
        const res = await handleListeningFullAudioAction(data.session.id);
        setLoadingAudio(false);
        if (!res?.data?.url) {
            message.error(t('error.generic'));
            return;
        }
        setFullUrl(res.data.url);
    };

    const accuracy = percent(summary.overallAccuracy);
    const tone = accuracy >= 85 ? styles.scoreOk : accuracy >= 60 ? styles.scoreNear : styles.scoreBad;
    const totalErrors = summary.opCounts.spelling + summary.opCounts.homophone + summary.opCounts.substitution + summary.opCounts.missing;

    return (
        <div className={styles.page}>
            <div className={styles.topbar}>
                <Link href="/listening" className={styles.back}>
                    {t('actions.backToList')}
                </Link>
            </div>
            <h1 className={styles.title}>{data.lesson.title}</h1>

            <section className={styles.summaryHero}>
                <div
                    className={styles.ring}
                    style={{ background: `conic-gradient(var(--ring-color) ${accuracy * 3.6}deg, var(--line) 0deg)` }}
                    data-tone={accuracy >= 85 ? 'ok' : accuracy >= 60 ? 'near' : 'bad'}
                >
                    <div className={styles.ringInner}>
                        <span className={`${styles.ringValue} ${tone}`}>{accuracy}%</span>
                        <span className={styles.ringLabel}>{t('summary.accuracy')}</span>
                    </div>
                </div>
                <dl className={styles.stats}>
                    <div>
                        <dt>{t('summary.firstTry')}</dt>
                        <dd>
                            {summary.perfectFirstTry}/{summary.segmentCount}
                        </dd>
                    </div>
                    <div>
                        <dt>{t('summary.fixed')}</dt>
                        <dd>{summary.perfectAfterRetry}</dd>
                    </div>
                    <div>
                        <dt>{t('summary.revealed')}</dt>
                        <dd>{summary.revealedCount}</dd>
                    </div>
                    <div>
                        <dt>{t('summary.replays')}</dt>
                        <dd>{summary.totalReplays}</dd>
                    </div>
                    <div>
                        <dt>{t('summary.time')}</dt>
                        <dd>{formatDuration(summary.totalTimeMs)}</dd>
                    </div>
                    <div>
                        <dt>{t('summary.words')}</dt>
                        <dd>
                            {summary.correctWords}/{summary.totalWords}
                        </dd>
                    </div>
                </dl>
            </section>

            <div className={styles.actions}>
                <Button type="primary" icon={<RedoOutlined />} loading={restarting} onClick={() => void restart()}>
                    {t('summary.restart')}
                </Button>
                <Link href="/listening">
                    <Button>{t('summary.otherLessons')}</Button>
                </Link>
                {!fullUrl && (
                    <Button icon={<SoundOutlined />} loading={loadingAudio} onClick={() => void loadFullAudio()}>
                        {t('summary.listenFull')}
                    </Button>
                )}
            </div>
            {fullUrl && <audio className={styles.fullAudio} controls src={fullUrl} preload="metadata" />}

            <section className={styles.block}>
                <h2 className={styles.h2}>{t('summary.whyTitle')}</h2>
                <AcousticBars stats={summary.acoustic} />
            </section>

            {totalErrors > 0 && (
                <section className={styles.block}>
                    <h2 className={styles.h2}>{t('summary.typesTitle')}</h2>
                    <ul className={styles.typeList}>
                        {summary.opCounts.missing > 0 && <li>{t('summary.type.missing', { n: summary.opCounts.missing })}</li>}
                        {summary.opCounts.substitution > 0 && <li>{t('summary.type.substitution', { n: summary.opCounts.substitution })}</li>}
                        {summary.opCounts.spelling > 0 && <li>{t('summary.type.spelling', { n: summary.opCounts.spelling })}</li>}
                        {summary.opCounts.homophone > 0 && <li>{t('summary.type.homophone', { n: summary.opCounts.homophone })}</li>}
                        {summary.errorTags.map((stat) => (
                            <li key={stat.tag}>{t(`tag.${stat.tag}.summary`, { n: stat.count })}</li>
                        ))}
                    </ul>
                </section>
            )}

            {summary.topMistakes.length > 0 && (
                <section className={styles.block}>
                    <h2 className={styles.h2}>{t('summary.mistakesTitle')}</h2>
                    <div className={styles.chips}>
                        {summary.topMistakes.map((item) => (
                            <span key={item.word} className={styles.chip}>
                                {item.word}
                                {item.count > 1 && <em> ×{item.count}</em>}
                            </span>
                        ))}
                    </div>
                </section>
            )}

            <section className={styles.block}>
                <h2 className={styles.h2}>{t('summary.transcriptTitle')}</h2>
                <ol className={styles.transcript}>
                    {summary.segments.map((segment) => (
                        <li key={segment.idx}>
                            <details>
                                <summary>
                                    <span className={styles.transcriptScore} data-perfect={segment.accuracy >= 1}>
                                        {percent(segment.accuracy)}%
                                    </span>
                                    <UnitText text={segment.text} status={segment.unitStatus} />
                                </summary>
                                <DiffView diff={segment.diff} />
                                <p className={styles.muted}>
                                    {t('summary.segmentMeta', { attempts: segment.attempts, replays: segment.replayCount })}
                                    {segment.revealed ? ` · ${t('summary.revealedTag')}` : ''}
                                </p>
                            </details>
                        </li>
                    ))}
                </ol>
            </section>
        </div>
    );
}
