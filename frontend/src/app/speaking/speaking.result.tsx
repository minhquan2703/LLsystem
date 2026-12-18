'use client';
import { useEffect, useRef, useState } from 'react';
import { Button, Collapse, Spin, Typography } from 'antd';
import { RedoOutlined, UnorderedListOutlined } from '@ant-design/icons';
import { useTranslations } from 'next-intl';
import { handleGetSpeakingAttemptAction } from '@/utils/actions';
import PitchContourCard from './speaking.pitch-contour';
import AudioPlayer from './speaking.audio-player';
import VoiceprintSeal from './speaking.voiceprint-seal';
import styles from './page.module.css';

export function bandColor(band: number): string {
    if (band >= 7) {
        return '#1a7f3c';
    }
    if (band >= 6) {
        return '#14110d';
    }
    if (band >= 5) {
        return '#b06a00';
    }
    return '#d92b12';
}

//thang so sánh nPVI: 35 (rất syllable-timed) → 80 (rất stress-timed), gói mốc VN 45 và EN 65 vào giữa
const RHYTHM_SCALE_MIN = 35;
const RHYTHM_SCALE_MAX = 80;
//ngưỡng coi là gần bản ngữ — điểm giữa lệch về phía stress-timing tiếng Anh
const RHYTHM_NATIVE_THRESHOLD = 58;

function rhythmScalePosition(value: number): number {
    const percent = ((value - RHYTHM_SCALE_MIN) / (RHYTHM_SCALE_MAX - RHYTHM_SCALE_MIN)) * 100;
    return Math.min(100, Math.max(0, percent));
}

function RhythmSection({ rhythm }: { rhythm: ISpeakingProsodyRhythm }) {
    const translate = useTranslations('speaking');
    const nPVI = rhythm.nPVI as number;
    const nativeRef = rhythm.nativeRefNPVI;
    const isNativeLike = nPVI >= RHYTHM_NATIVE_THRESHOLD;

    return (
        <section className={styles.section}>
            <p className={styles.sectionLabel}>{translate('rhythm_title')}</p>

            <div className={styles.rhythmHeadline}>
                <span className={styles.rhythmValue} style={{ color: isNativeLike ? '#1a7f3c' : '#b06a00' }}>
                    {nPVI.toFixed(1)}
                </span>
                <span className={styles.metricLabel}>{translate('rhythm_npvi')}</span>
            </div>

            <div className={styles.rhythmScale}>
                <div className={styles.rhythmTrack}>
                    <span className={styles.rhythmMarkVn} style={{ left: `${rhythmScalePosition(45)}%` }} />
                    <span className={styles.rhythmMarkEn} style={{ left: `${rhythmScalePosition(nativeRef)}%` }} />
                    <span className={styles.rhythmMarkUser} style={{ left: `${rhythmScalePosition(nPVI)}%` }} />
                </div>
                <div className={styles.rhythmScaleLabels}>
                    <span>VN 45</span>
                    <span>EN {nativeRef}</span>
                </div>
            </div>

            <div className={styles.metricStrip} style={{ marginTop: 'var(--s-mid)' }}>
                {rhythm.percentV != null && (
                    <div className={styles.metric}>
                        <span className={styles.metricValue}>{rhythm.percentV.toFixed(1)}%</span>
                        <span className={styles.metricLabel}>{translate('rhythm_percent_v')}</span>
                    </div>
                )}
                {rhythm.varcoV != null && (
                    <div className={styles.metric}>
                        <span className={styles.metricValue}>{rhythm.varcoV.toFixed(1)}</span>
                        <span className={styles.metricLabel}>{translate('rhythm_varco_v')}</span>
                    </div>
                )}
            </div>

            <p style={{ marginTop: 'var(--s-mid)', marginBottom: 0 }}>
                {isNativeLike ? translate('rhythm_close') : translate('rhythm_syllable')}
            </p>
        </section>
    );
}

interface Props {
    attempt: ISpeakingAttempt;
    onRetry: () => void;
    onBack: () => void;
}

export default function SpeakingResult({ attempt, onRetry, onBack }: Props) {
    const translate = useTranslations('speaking');
    const { feedback, metrics } = attempt;
    const [liveAttempt, setLiveAttempt] = useState(attempt);
    const pollCountRef = useRef(0);
    const intonation = liveAttempt.prosody?.intonation;
    const alignmentWords = liveAttempt.prosody?.alignment?.words;

    //poll mỗi 3s tối đa 20 lần (60s) cho đến khi prosodyStatus = done | failed
    useEffect(() => {
        if (liveAttempt.prosodyStatus === 'done' || liveAttempt.prosodyStatus === 'failed') {
            return;
        }
        pollCountRef.current = 0;
        const intervalId = setInterval(async () => {
            pollCountRef.current += 1;
            if (pollCountRef.current >= 20) {
                clearInterval(intervalId);
                return;
            }
            const res = await handleGetSpeakingAttemptAction(liveAttempt.id);
            if (res?.data) {
                setLiveAttempt(res.data);
            }
        }, 3000);
        return () => clearInterval(intervalId);
    }, [liveAttempt.prosodyStatus, liveAttempt.id]);

    const criteria = [
        { title: translate('result_fluency'), value: attempt.bandFluency },
        { title: translate('result_lexical'), value: attempt.bandLexical },
        { title: translate('result_grammar'), value: attempt.bandGrammar },
        { title: translate('result_pronunciation'), value: attempt.bandPronunciation },
    ];

    const metricItems = [
        { label: translate('metric_wpm'), value: String(metrics.wordsPerMinute), suffix: null },
        { label: translate('metric_words'), value: String(metrics.wordCount), suffix: null },
        {
            label: translate('metric_pauses'),
            value: String(metrics.pauseCount),
            suffix: translate('metric_pause_seconds', { seconds: metrics.totalPauseSeconds }),
        },
        { label: translate('metric_long_pauses'), value: String(metrics.longPauseCount), suffix: null },
        { label: translate('metric_fillers'), value: String(metrics.fillerWordCount), suffix: null },
    ];

    return (
        <div>
            <div className={styles.verdict}>
                <div>
                    <p className={styles.sectionLabel}>{translate('result_overall')}</p>
                    <div className={styles.verdictNumber} style={{ color: bandColor(attempt.bandOverall) }}>
                        {attempt.bandOverall.toFixed(1)}
                    </div>
                </div>
                <VoiceprintSeal
                    contour={intonation?.pitchContour}
                    durationSeconds={liveAttempt.durationSeconds}
                    bandOverall={attempt.bandOverall}
                    size={96}
                />
            </div>

            <div className={styles.criteriaRow}>
                {criteria.map((criterion) => (
                    <div className={styles.criterion} key={criterion.title}>
                        <span className={styles.criterionLabel}>{criterion.title}</span>
                        <span className={styles.criterionValue} style={{ color: bandColor(criterion.value) }}>
                            {criterion.value.toFixed(1)}
                        </span>
                    </div>
                ))}
            </div>

            <section className={styles.section}>
                <p className={styles.sectionLabel}>{translate('metrics_title')}</p>
                <div className={styles.metricStrip}>
                    {metricItems.map((item) => (
                        <div className={styles.metric} key={item.label}>
                            <span className={styles.metricValue}>
                                {item.value}
                                {item.suffix && <span className={styles.metricSuffix}>{item.suffix}</span>}
                            </span>
                            <span className={styles.metricLabel}>{item.label}</span>
                        </div>
                    ))}
                </div>
            </section>

            <section className={styles.section}>
                <p className={styles.sectionLabel}>{translate('transcript_title')}</p>
                {attempt.audioUrl && <AudioPlayer src={attempt.audioUrl} />}
                <p className={styles.transcript}>{attempt.transcript}</p>
            </section>

            {feedback.corrections.length > 0 && (
                <section className={styles.section}>
                    <p className={styles.sectionLabel}>{translate('corrections_title')}</p>
                    {feedback.corrections.map((correction, index) => (
                        <div className={styles.correctionItem} key={index}>
                            <div>
                                <del className={styles.correctionQuote}>{correction.quote}</del>
                                {' → '}
                                <span className={styles.correctionSuggestion}>{correction.suggestion}</span>
                            </div>
                            <div className={styles.correctionIssue}>{correction.issue}</div>
                        </div>
                    ))}
                </section>
            )}

            {feedback.vocabularySuggestions.length > 0 && (
                <section className={styles.section}>
                    <p className={styles.sectionLabel}>{translate('vocab_title')}</p>
                    {feedback.vocabularySuggestions.map((suggestion, index) => (
                        <div className={styles.vocabRow} key={index}>
                            <span className={styles.correctionQuote}>{suggestion.original}</span>
                            {' → '}
                            <span className={styles.vocabBetter}>{suggestion.better}</span>
                        </div>
                    ))}
                </section>
            )}

            {feedback.pronunciationNotes.length > 0 && (
                <section className={styles.section}>
                    <p className={styles.sectionLabel}>{translate('pronunciation_title')}</p>
                    <ul className={styles.noteList}>
                        {feedback.pronunciationNotes.map((note, index) => (
                            <li key={index}>{note}</li>
                        ))}
                    </ul>
                </section>
            )}

            <section className={styles.section}>
                <div className={styles.twoCol}>
                    <div>
                        <p className={styles.sectionLabel}>{translate('strengths_title')}</p>
                        <ul className={styles.noteList}>
                            {feedback.strengths.map((strength, index) => (
                                <li key={index}>{strength}</li>
                            ))}
                        </ul>
                    </div>
                    <div className={styles.colRight}>
                        <p className={styles.sectionLabel}>{translate('improvements_title')}</p>
                        <ul className={styles.noteList}>
                            {feedback.improvements.map((improvement, index) => (
                                <li key={index}>{improvement}</li>
                            ))}
                        </ul>
                    </div>
                </div>
            </section>

            {feedback.modelAnswer && (
                <section className={styles.section}>
                    <Collapse
                        ghost
                        items={[{
                            key: 'model-answer',
                            label: <span className={styles.sectionLabel} style={{ margin: 0 }}>{translate('model_answer_title')}</span>,
                            children: <p className={styles.modelAnswer}>{feedback.modelAnswer}</p>,
                        }]}
                    />
                </section>
            )}

            <section className={styles.section}>
                <p className={styles.sectionLabel}>{translate('prosody_title')}</p>

                {(liveAttempt.prosodyStatus === 'pending' || liveAttempt.prosodyStatus === 'processing') && (
                    <span>
                        <Spin size="small" />
                        <Typography.Text type="secondary" style={{ marginLeft: 10 }}>
                            {translate('prosody_analyzing')}
                        </Typography.Text>
                    </span>
                )}

                {(liveAttempt.prosodyStatus === 'failed' || (liveAttempt.prosodyStatus === 'done' && !intonation)) && (
                    <Typography.Text type="secondary">{translate('prosody_failed')}</Typography.Text>
                )}

                {liveAttempt.prosodyStatus === 'done' && intonation && (
                    <>
                        <div className={styles.metricStrip}>
                            <div className={styles.metric}>
                                <span className={styles.metricValue}>{intonation.pitchRangeSemitones.toFixed(1)}</span>
                                <span className={styles.metricLabel}>{translate('prosody_pitch_range')}</span>
                            </div>
                            <div className={styles.metric}>
                                <span className={styles.metricValue}>{intonation.f0Std.toFixed(1)}</span>
                                <span className={styles.metricLabel}>{translate('prosody_f0_std')}</span>
                            </div>
                            <div className={styles.metric}>
                                <span className={styles.metricValue}>{Math.round(intonation.voicedRatio * 100)}%</span>
                                <span className={styles.metricLabel}>{translate('prosody_voiced_ratio')}</span>
                            </div>
                            <div className={styles.metric}>
                                <span className={styles.metricValue}>
                                    {intonation.terminalTone === 'falling'
                                        ? translate('prosody_terminal_falling')
                                        : intonation.terminalTone === 'rising'
                                        ? translate('prosody_terminal_rising')
                                        : translate('prosody_terminal_level')}
                                </span>
                                <span className={styles.metricLabel}>{translate('prosody_terminal_tone')}</span>
                            </div>
                        </div>

                        {liveAttempt.audioUrl && intonation.pitchContour && intonation.pitchContour.length > 0 && (
                            <div style={{ marginTop: 'var(--s-mid)' }}>
                                <PitchContourCard
                                    audioUrl={liveAttempt.audioUrl}
                                    durationSeconds={liveAttempt.durationSeconds}
                                    intonation={intonation}
                                    words={alignmentWords}
                                />
                            </div>
                        )}
                    </>
                )}
            </section>

            {liveAttempt.prosodyStatus === 'done' && liveAttempt.prosody?.rhythm?.nPVI != null && (
                <RhythmSection rhythm={liveAttempt.prosody.rhythm} />
            )}

            <div className={styles.actions}>
                <Button type="primary" icon={<RedoOutlined />} onClick={onRetry}>
                    {translate('try_again')}
                </Button>
                <Button icon={<UnorderedListOutlined />} onClick={onBack}>
                    {translate('pick_another')}
                </Button>
            </div>
        </div>
    );
}
