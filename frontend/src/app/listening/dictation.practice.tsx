'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Popover, Segmented, Skeleton, Switch, Tooltip, message } from 'antd';
import { ArrowLeftOutlined, BulbOutlined, EyeOutlined, KeyOutlined, ReloadOutlined, UndoOutlined } from '@ant-design/icons';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
    handleListeningAudioAction,
    handleListeningHintAction,
    handleListeningRevealAction,
    handleListeningStartSessionAction,
    handleListeningSubmitAction,
    handleListeningSummaryAction,
    handleListeningUpdateSessionAction,
} from '@/utils/actions';
import DictationSummaryView from './dictation.summary';
import GapSentence from './listening.gaps';
import { useUrlState } from '@/utils/use.url.state';
import { DiffView, MarksView, UnitText } from './listening.diff';
import { PLAYBACK_RATES, useSegmentAudio } from './listening.audio';
import styles from './listening.module.css';
import type { DiffEntry, DictationMode, Difficulty, Mark, SegmentView, SessionState, SubmitResponse, SummaryResponse, UnitStatus } from './listening.types';

type Panel =
    | { kind: 'marks'; marks: Mark[]; attemptNo: number }
    | {
          kind: 'final';
          accuracy: number;
          isPerfect: boolean;
          revealed: boolean;
          expectedText: string;
          diff: DiffEntry[];
          unitStatus: UnitStatus[];
      };

const MODE_KEY = 'listening.mode';
const DIFFICULTY_KEY = 'listening.difficulty';
const AUTO_ADVANCE_KEY = 'listening.autoAdvance';
const AUTO_ADVANCE_DELAY_MS = 1300;
const DRAFT_DEBOUNCE_MS = 300;

const readStorage = (key: string): string | null => {
    try {
        return window.localStorage.getItem(key);
    } catch {
        return null;
    }
};

const writeStorage = (key: string, value: string | null) => {
    try {
        if (value === null) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, value);
    } catch {
        return;
    }
};

const isFailure = (res: { statusCode?: number | string; data?: object | null } | undefined): boolean =>
    !res || (typeof res.statusCode === 'number' && res.statusCode >= 400) || res.data === undefined;

const errorCode = (res: { message?: string | string[] } | undefined): string => {
    const raw = Array.isArray(res?.message) ? res?.message[0] : res?.message;
    return typeof raw === 'string' ? raw : 'UNKNOWN';
};

const draftKey = (sessionId: number, segmentIdx: number) => `listening.draft.${sessionId}.${segmentIdx}`;

const readGapDraft = (sessionId: number, segment: SegmentView): string[] => {
    if (segment.pending?.difficulty === 'gap' && segment.pending.answers) return segment.pending.answers;
    try {
        const parsed: string[] | null = JSON.parse(readStorage(`${draftKey(sessionId, segment.idx)}.gap`) ?? '[]');
        return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
        return [];
    }
};

const panelFromSegment = (segment: SegmentView): Panel | null => {
    if (segment.result) {
        return {
            kind: 'final',
            accuracy: segment.accuracy ?? 0,
            isPerfect: (segment.accuracy ?? 0) >= 1 && segment.result.diff.every((entry) => entry.op !== 'extra'),
            revealed: segment.revealed,
            expectedText: segment.result.expectedText,
            diff: segment.result.diff,
            unitStatus: segment.result.unitStatus,
        };
    }
    if (segment.pending) return { kind: 'marks', marks: segment.pending.marks, attemptNo: segment.attempts };
    return null;
};

const formatTime = (seconds: number): string => {
    const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
    return `${Math.floor(safe / 60)}:${String(Math.floor(safe % 60)).padStart(2, '0')}`;
};

const tickClass = (segment: SegmentView): string => {
    if (!segment.finished) return segment.pending ? styles.tickPending : styles.tickIdle;
    if (segment.firstTryPerfect) return styles.tickPerfect;
    if ((segment.accuracy ?? 0) >= 1) return styles.tickFixed;
    if (segment.revealed) return styles.tickRevealed;
    return styles.tickMissed;
};

export default function DictationPractice({ lessonId }: { lessonId: number }) {
    const t = useTranslations('listening');
    const translateErrors = useTranslations('errors');
    const router = useRouter();

    const [data, setData] = useState<SessionState | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [idx, setIdx] = useState(0);
    const [typed, setTyped] = useState('');
    const [panels, setPanels] = useState<Record<number, Panel>>({});
    const [busy, setBusy] = useState(false);
    const [hints, setHints] = useState<Record<number, string>>({});
    const [summary, setSummary] = useState<SummaryResponse | null>(null);
    const [answers, setAnswers] = useState<string[]>([]);
    const [hintLoading, setHintLoading] = useState(false);
    const { params, push, replace } = useUrlState();
    const showSummary = Boolean(summary) && params.get('view') === 'summary';
    const [autoAdvance, setAutoAdvance] = useState(true);

    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const dataRef = useRef<SessionState | null>(null);
    const idxRef = useRef(0);
    const typedRef = useRef('');
    const panelsRef = useRef<Record<number, Panel>>({});
    const busyRef = useRef(false);
    const autoAdvanceRef = useRef(true);
    const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const ctrlSolo = useRef(false);
    const segmentStartedAt = useRef(Date.now());
    const sentReplays = useRef(0);
    const hintsUsed = useRef(0);
    const sentHints = useRef(0);
    const sessionIdRef = useRef(0);
    const answersRef = useRef<string[]>([]);

    dataRef.current = data;
    idxRef.current = idx;
    typedRef.current = typed;
    panelsRef.current = panels;
    busyRef.current = busy;
    autoAdvanceRef.current = autoAdvance;
    answersRef.current = answers;

    const fetchAudioUrl = useCallback(async (segmentIdx: number): Promise<string | null> => {
        const res = await handleListeningAudioAction(sessionIdRef.current, segmentIdx);
        return isFailure(res) ? null : (res.data?.url ?? null);
    }, []);
    const audio = useSegmentAudio({ fetchUrl: fetchAudioUrl });
    const audioRef = useRef(audio);
    audioRef.current = audio;

    const showError = useCallback(
        (code: string) => {
            const known = translateErrors.has(code as Parameters<typeof translateErrors>[0]);
            message.error(known ? translateErrors(code as Parameters<typeof translateErrors>[0]) : t('error.generic'));
        },
        [t, translateErrors],
    );

    const cancelAdvance = useCallback(() => {
        if (advanceTimer.current) {
            clearTimeout(advanceTimer.current);
            advanceTimer.current = null;
        }
    }, []);

    const enterSegment = useCallback(
        (state: SessionState, nextIdx: number, panelMap: Record<number, Panel>) => {
            const segment = state.segments[nextIdx];
            cancelAdvance();
            setIdx(nextIdx);
            const pendingText = segment.pending?.difficulty === 'full' ? segment.pending.typedText : null;
            const restored = pendingText ?? readStorage(draftKey(state.session.id, nextIdx)) ?? '';
            setTyped(segment.result ? '' : restored);
            setAnswers(segment.result ? [] : readGapDraft(state.session.id, segment));
            segmentStartedAt.current = Date.now();
            sentReplays.current = 0;
            hintsUsed.current = 0;
            sentHints.current = 0;
            sessionIdRef.current = state.session.id;
            void audioRef.current.load(nextIdx, !segment.finished);
            const upcoming = state.segments.findIndex((s, i) => i > nextIdx && !s.finished);
            if (upcoming >= 0) audioRef.current.prefetch(upcoming);
            if (!panelMap[nextIdx] && !segment.finished) {
                window.setTimeout(() => textareaRef.current?.focus(), 60);
            }
        },
        [cancelAdvance],
    );

    const bootstrap = useCallback(async () => {
        setLoadError(null);
        setData(null);
        const stored = readStorage(MODE_KEY);
        const mode: DictationMode | undefined = stored === 'immediate' || stored === 'revise' ? stored : undefined;
        const level: Difficulty = readStorage(DIFFICULTY_KEY) === 'full' ? 'full' : 'gap';
        const res = await handleListeningStartSessionAction(lessonId, mode, level);
        if (isFailure(res)) {
            if (res.statusCode === 401) {
                router.push('/auth/login');
                return;
            }
            setLoadError(errorCode(res));
            return;
        }
        const state = res.data as SessionState;
        const initialPanels: Record<number, Panel> = {};
        state.segments.forEach((segment) => {
            const panel = panelFromSegment(segment);
            if (panel) initialPanels[segment.idx] = panel;
        });
        setPanels(initialPanels);
        setData(state);
        sessionIdRef.current = state.session.id;
        enterSegment(state, Math.min(state.session.currentIdx, state.segments.length - 1), initialPanels);
    }, [enterSegment, lessonId, router]);

    useEffect(() => {
        const storedAdvance = readStorage(AUTO_ADVANCE_KEY);
        if (storedAdvance !== null) setAutoAdvance(storedAdvance === '1');
        if (new URL(window.location.href).searchParams.has('view')) replace({ view: null });
        void bootstrap();
        return () => {
            cancelAdvance();
            if (draftTimer.current) clearTimeout(draftTimer.current);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const goTo = useCallback(
        (nextIdx: number) => {
            const state = dataRef.current;
            if (!state || nextIdx < 0 || nextIdx >= state.segments.length || nextIdx === idxRef.current) return;
            enterSegment(state, nextIdx, panelsRef.current);
            void handleListeningUpdateSessionAction(sessionIdRef.current, { currentIdx: nextIdx });
        },
        [enterSegment],
    );

    const loadSummary = useCallback(async () => {
        const res = await handleListeningSummaryAction(sessionIdRef.current);
        if (isFailure(res)) {
            showError(errorCode(res));
            return;
        }
        audioRef.current.pause();
        setSummary(res.data as SummaryResponse);
        push({ view: 'summary' });
    }, [push, showError]);

    const nextTarget = useCallback((): number | null => {
        const state = dataRef.current;
        if (!state) return null;
        const total = state.segments.length;
        for (let step = 1; step <= total; step += 1) {
            const candidate = (idxRef.current + step) % total;
            if (!state.segments[candidate].finished) return candidate;
        }
        return null;
    }, []);

    const advance = useCallback(() => {
        cancelAdvance();
        const target = nextTarget();
        if (target === null) {
            void loadSummary();
            return;
        }
        goTo(target);
    }, [cancelAdvance, goTo, loadSummary, nextTarget]);

    const applyResponse = useCallback((segmentIdx: number, typedText: string, response: SubmitResponse) => {
        const panel: Panel =
            response.final && response.reveal
                ? {
                      kind: 'final',
                      accuracy: response.accuracy,
                      isPerfect: response.isPerfect,
                      revealed: response.revealed,
                      expectedText: response.reveal.expectedText,
                      diff: response.reveal.diff,
                      unitStatus: response.reveal.unitStatus,
                  }
                : { kind: 'marks', marks: response.marks ?? [], attemptNo: response.attemptNo };
        setPanels((previous) => ({ ...previous, [segmentIdx]: panel }));
        setData((previous) => {
            if (!previous) return previous;
            const segments = previous.segments.map((segment) => {
                if (segment.idx !== segmentIdx) return segment;
                return {
                    ...segment,
                    attempts: response.attemptNo,
                    finished: response.final,
                    revealed: response.revealed,
                    accuracy: response.final ? response.accuracy : null,
                    firstTryPerfect: segment.firstTryPerfect || (response.attemptNo === 1 && response.isPerfect),
                    pending: response.final
                        ? null
                        : {
                              marks: response.marks ?? [],
                              typedText,
                              difficulty: previous.session.difficulty,
                              answers: previous.session.difficulty === 'gap' ? answersRef.current : null,
                          },
                    result:
                        response.final && response.reveal
                            ? {
                                  expectedText: response.reveal.expectedText,
                                  diff: response.reveal.diff,
                                  unitStatus: response.reveal.unitStatus,
                                  correct: response.correct,
                                  total: response.total,
                                  typedText,
                              }
                            : null,
                };
            });
            return {
                ...previous,
                segments,
                session: { ...previous.session, status: response.progress.completed ? 'completed' : previous.session.status },
                progress: { ...previous.progress, finished: response.progress.finished, completed: response.progress.completed },
            };
        });
        if (response.final) {
            writeStorage(draftKey(sessionIdRef.current, segmentIdx), null);
            writeStorage(`${draftKey(sessionIdRef.current, segmentIdx)}.gap`, null);
        }
    }, []);

    const telemetry = useCallback(() => {
        const totalReplays = Math.max(audioRef.current.plays - 1, 0);
        const replayCount = Math.max(totalReplays - sentReplays.current, 0);
        const hintCount = Math.max(hintsUsed.current - sentHints.current, 0);
        return {
            replayCount: Math.min(replayCount, 1000),
            hintsUsed: Math.min(hintCount, 100),
            durationMs: Math.min(Math.max(Date.now() - segmentStartedAt.current, 0), 3_600_000),
            playbackRate: audioRef.current.rate,
            commit: () => {
                sentReplays.current = totalReplays;
                sentHints.current = hintsUsed.current;
                segmentStartedAt.current = Date.now();
            },
        };
    }, []);

    const handleFinalEffects = useCallback(
        (response: SubmitResponse) => {
            if (response.progress.completed) {
                window.setTimeout(() => void loadSummary(), 1600);
                return;
            }
            if (response.final && response.isPerfect && autoAdvanceRef.current) {
                cancelAdvance();
                advanceTimer.current = setTimeout(() => advance(), AUTO_ADVANCE_DELAY_MS);
            }
        },
        [advance, cancelAdvance, loadSummary],
    );

    const submit = useCallback(async () => {
        const state = dataRef.current;
        if (!state || busyRef.current) return;
        const segmentIdx = idxRef.current;
        if (state.segments[segmentIdx].finished) return;
        const isGap = state.session.difficulty === 'gap';
        const blanks = state.segments[segmentIdx].parts.filter((part) => part.t === 'blank').length;
        const filled = Array.from({ length: blanks }, (_, i) => (answersRef.current[i] ?? '').trim());
        const text = isGap ? filled.join(' | ') : typedRef.current.trim();
        if (isGap ? filled.every((item) => !item) : !text) {
            message.warning(t('input.empty'));
            textareaRef.current?.focus();
            return;
        }
        setBusy(true);
        const { commit, ...body } = telemetry();
        try {
            const res = await handleListeningSubmitAction(sessionIdRef.current, segmentIdx, { ...(isGap ? { answers: filled } : { typedText: text }), ...body });
            if (isFailure(res)) {
                if (res.statusCode === 401) {
                    router.push('/auth/login');
                    return;
                }
                showError(errorCode(res));
                return;
            }
            commit();
            const response = res.data as SubmitResponse;
            applyResponse(segmentIdx, text, response);
            handleFinalEffects(response);
            if (!response.final) window.setTimeout(() => textareaRef.current?.focus(), 40);
        } catch {
            message.error(t('error.network'));
        } finally {
            setBusy(false);
        }
    }, [applyResponse, handleFinalEffects, router, showError, t, telemetry]);

    const reveal = useCallback(async () => {
        const state = dataRef.current;
        if (!state || busyRef.current) return;
        const segmentIdx = idxRef.current;
        if (state.segments[segmentIdx].finished) return;
        setBusy(true);
        const { commit, ...body } = telemetry();
        try {
            const isGap = state.session.difficulty === 'gap';
            const blanks = state.segments[segmentIdx].parts.filter((part) => part.t === 'blank').length;
            const filled = Array.from({ length: blanks }, (_, i) => (answersRef.current[i] ?? '').trim());
            const text = isGap ? filled.join(' | ') : typedRef.current.trim();
            const answer = isGap ? { answers: filled } : text ? { typedText: text } : {};
            const res = await handleListeningRevealAction(sessionIdRef.current, segmentIdx, { ...answer, ...body });
            if (isFailure(res)) {
                showError(errorCode(res));
                return;
            }
            commit();
            const response = res.data as SubmitResponse;
            applyResponse(segmentIdx, text, response);
            handleFinalEffects(response);
        } catch {
            message.error(t('error.network'));
        } finally {
            setBusy(false);
        }
    }, [applyResponse, handleFinalEffects, showError, t, telemetry]);

    const requestHint = useCallback(async () => {
        const state = dataRef.current;
        if (!state || busyRef.current) return;
        const segmentIdx = idxRef.current;
        if (state.segments[segmentIdx].finished) return;
        if (hints[segmentIdx]) {
            message.info(t('input.hintShown'));
            return;
        }
        setHintLoading(true);
        try {
            const res = await handleListeningHintAction(sessionIdRef.current, segmentIdx);
            if (isFailure(res)) {
                showError(errorCode(res));
                return;
            }
            setHints((previous) => ({ ...previous, [segmentIdx]: (res.data as { hint: string }).hint }));
            hintsUsed.current += 1;
        } catch {
            message.error(t('error.network'));
        } finally {
            setHintLoading(false);
        }
    }, [hints, showError, t]);

    const changeDifficulty = useCallback(
        async (difficulty: Difficulty) => {
            const state = dataRef.current;
            if (!state || state.session.difficulty === difficulty) return;
            cancelAdvance();
            const res = await handleListeningUpdateSessionAction(state.session.id, { difficulty });
            if (isFailure(res)) {
                showError(errorCode(res));
                return;
            }
            writeStorage(DIFFICULTY_KEY, difficulty);
            const fresh = await handleListeningStartSessionAction(lessonId, undefined, difficulty);
            if (isFailure(fresh)) {
                showError(errorCode(fresh));
                return;
            }
            const next = fresh.data as SessionState;
            setData(next);
            setAnswers(next.segments[idxRef.current].result ? [] : readGapDraft(next.session.id, next.segments[idxRef.current]));
            setPanels((previous) => Object.fromEntries(Object.entries(previous).filter(([, item]) => item.kind === 'final')));
        },
        [cancelAdvance, lessonId, showError],
    );

    const onAnswerChange = (index: number, value: string) => {
        cancelAdvance();
        const next = [...answersRef.current];
        for (let i = 0; i < index; i += 1) next[i] = next[i] ?? '';
        next[index] = value;
        answersRef.current = next;
        setAnswers(next);
        writeStorage(`${draftKey(sessionIdRef.current, idxRef.current)}.gap`, JSON.stringify(next));
    };

    const changeMode = useCallback(
        async (mode: DictationMode) => {
            const state = dataRef.current;
            if (!state || state.session.mode === mode) return;
            const previousMode = state.session.mode;
            setData({ ...state, session: { ...state.session, mode } });
            writeStorage(MODE_KEY, mode);
            const res = await handleListeningUpdateSessionAction(state.session.id, { mode });
            if (isFailure(res)) {
                setData((current) => (current ? { ...current, session: { ...current.session, mode: previousMode } } : current));
                writeStorage(MODE_KEY, previousMode);
                showError(errorCode(res));
            }
        },
        [showError],
    );

    const onTypedChange = (value: string) => {
        cancelAdvance();
        setTyped(value);
        const key = draftKey(sessionIdRef.current, idxRef.current);
        if (draftTimer.current) clearTimeout(draftTimer.current);
        draftTimer.current = setTimeout(() => writeStorage(key, value ? value : null), DRAFT_DEBOUNCE_MS);
    };

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Control') {
                ctrlSolo.current = true;
                return;
            }
            ctrlSolo.current = false;
            const state = dataRef.current;
            if (!state || showSummary) return;
            const player = audioRef.current;
            if (event.altKey && event.key === 'ArrowLeft') {
                event.preventDefault();
                player.skip(-2);
                return;
            }
            if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
                event.preventDefault();
                const currentRate = PLAYBACK_RATES.indexOf(player.rate as (typeof PLAYBACK_RATES)[number]);
                const nextIndex = Math.min(Math.max(currentRate + (event.key === 'ArrowUp' ? 1 : -1), 0), PLAYBACK_RATES.length - 1);
                player.setRate(PLAYBACK_RATES[nextIndex]);
                return;
            }
            if (event.altKey && event.key.toLowerCase() === 'h') {
                event.preventDefault();
                void requestHint();
                return;
            }
            if (event.altKey && event.key.toLowerCase() === 'r') {
                event.preventDefault();
                void reveal();
                return;
            }
            if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
                const tag = (event.target as HTMLElement | null)?.tagName;
                if (tag === 'BUTTON' || tag === 'A' || tag === 'INPUT') return;
                event.preventDefault();
                if (state.segments[idxRef.current].finished) advance();
                else void submit();
            }
        };
        const onKeyUp = (event: KeyboardEvent) => {
            if (event.key === 'Control' && ctrlSolo.current) {
                cancelAdvance();
                audioRef.current.restart();
            }
            ctrlSolo.current = false;
        };
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('keyup', onKeyUp);
        };
    }, [advance, cancelAdvance, requestHint, reveal, showSummary, submit]);

    const current = data?.segments[idx];
    const panel = panels[idx];
    const typedWords = useMemo(() => (typed.trim() ? typed.trim().split(/\s+/).length : 0), [typed]);

    const shortcuts = (
        <ul className={styles.shortcuts}>
            <li>
                <kbd>Ctrl</kbd> {t('shortcuts.replay')}
            </li>
            <li>
                <kbd>Enter</kbd> {t('shortcuts.submit')}
            </li>
            <li>
                <kbd>Alt</kbd>+<kbd>←</kbd> {t('shortcuts.back')}
            </li>
            <li>
                <kbd>Alt</kbd>+<kbd>↑</kbd>/<kbd>↓</kbd> {t('shortcuts.speed')}
            </li>
            <li>
                <kbd>Alt</kbd>+<kbd>H</kbd> {t('shortcuts.hint')}
            </li>
            <li>
                <kbd>Alt</kbd>+<kbd>R</kbd> {t('shortcuts.reveal')}
            </li>
        </ul>
    );

    if (loadError) {
        const known = translateErrors.has(loadError as Parameters<typeof translateErrors>[0]);
        return (
            <div className={styles.page}>
                <div className={styles.errorState}>
                    <p>{known ? translateErrors(loadError as Parameters<typeof translateErrors>[0]) : t('error.generic')}</p>
                    <div className={styles.actions}>
                        <Button icon={<ReloadOutlined />} onClick={() => void bootstrap()}>
                            {t('actions.retry')}
                        </Button>
                        <Link href="/listening">
                            <Button type="link">{t('actions.backToList')}</Button>
                        </Link>
                    </div>
                </div>
            </div>
        );
    }

    if (!data || !current) {
        return (
            <div className={styles.page}>
                <Skeleton active paragraph={{ rows: 6 }} />
            </div>
        );
    }

    if (showSummary && summary) {
        return <DictationSummaryView data={summary} lessonId={lessonId} />;
    }

    const isGap = data.session.difficulty === 'gap';
    const isFinished = Boolean(current.finished && panel?.kind === 'final');
    const speakerLabel = current.speaker && current.speaker.toLowerCase() !== 'both' ? current.speaker : null;
    const progressRatio = audio.duration > 0 ? Math.min(audio.time / audio.duration, 1) : 0;

    return (
        <div className={styles.page}>
            <div className={styles.topbar}>
                <Link href="/listening" className={styles.back} aria-label={t('actions.backToList')}>
                    <ArrowLeftOutlined /> {t('actions.backToList')}
                </Link>
                <div className={styles.topbarRight}>
                    <Segmented
                        size="small"
                        value={data.session.difficulty}
                        onChange={(value) => void changeDifficulty(value as Difficulty)}
                        options={[
                            { label: t('difficulty.gap'), value: 'gap' },
                            { label: t('difficulty.full'), value: 'full' },
                        ]}
                    />
                    <Segmented
                        size="small"
                        value={data.session.mode}
                        onChange={(value) => void changeMode(value as DictationMode)}
                        options={[
                            { label: t('mode.revise'), value: 'revise' },
                            { label: t('mode.immediate'), value: 'immediate' },
                        ]}
                    />
                    <Popover content={shortcuts} title={t('shortcuts.title')} trigger="click" placement="bottomRight">
                        <Button size="small" type="text" icon={<KeyOutlined />} aria-label={t('shortcuts.title')} />
                    </Popover>
                </div>
            </div>

            <h1 className={styles.title}>{data.lesson.title}</h1>

            <div className={styles.rail} role="list" aria-label={t('progress.aria')}>
                {data.segments.map((segment) => (
                    <Tooltip key={segment.idx} title={t('progress.sentence', { n: segment.idx + 1 })}>
                        <button
                            type="button"
                            role="listitem"
                            className={`${styles.tick} ${tickClass(segment)} ${segment.idx === idx ? styles.tickCurrent : ''}`}
                            onClick={() => goTo(segment.idx)}
                            aria-label={t('progress.sentence', { n: segment.idx + 1 })}
                            aria-current={segment.idx === idx}
                        />
                    </Tooltip>
                ))}
            </div>
            <div className={styles.railMeta}>
                <span>{t('progress.count', { current: idx + 1, total: data.segments.length })}</span>
                <span>{t('progress.done', { done: data.progress.finished })}</span>
            </div>

            <section className={styles.player} aria-label={t('player.aria')}>
                <button
                    type="button"
                    className={`${styles.playButton} ${audio.blocked ? styles.playBlocked : ''}`}
                    onClick={() => {
                        cancelAdvance();
                        audio.toggle();
                    }}
                    disabled={audio.failed}
                    aria-label={audio.playing ? t('player.pause') : t('player.play')}
                >
                    {audio.loading ? (
                        <span className={styles.spinner} />
                    ) : audio.playing ? (
                        <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
                            <rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" />
                            <rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" />
                        </svg>
                    ) : (
                        <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
                            <path d="M8 5v14l11-7z" fill="currentColor" />
                        </svg>
                    )}
                </button>
                <div className={styles.playerBody}>
                    <div
                        className={styles.bar}
                        role="slider"
                        tabIndex={0}
                        aria-valuemin={0}
                        aria-valuemax={Math.round(audio.duration)}
                        aria-valuenow={Math.round(audio.time)}
                        aria-label={t('player.seek')}
                        onClick={(event) => {
                            const rect = event.currentTarget.getBoundingClientRect();
                            if (audio.duration > 0) audio.seek(((event.clientX - rect.left) / rect.width) * audio.duration);
                        }}
                        onKeyDown={(event) => {
                            if (event.key === 'ArrowLeft') audio.skip(-1);
                            if (event.key === 'ArrowRight') audio.skip(1);
                        }}
                    >
                        <div className={styles.barFill} style={{ width: `${progressRatio * 100}%` }} />
                    </div>
                    <div className={styles.playerMeta}>
                        <span>
                            {formatTime(audio.time)} / {formatTime(audio.duration || current.durationMs / 1000)}
                        </span>
                        <span>{audio.plays > 1 ? t('player.replays', { n: audio.plays - 1 }) : t('player.noReplays')}</span>
                    </div>
                    <div className={styles.playerControls}>
                        <Tooltip title={t('player.back2')}>
                            <Button size="small" onClick={() => audio.skip(-2)} aria-label={t('player.back2')}>
                                −2s
                            </Button>
                        </Tooltip>
                        <Tooltip title={t('player.restart')}>
                            <Button
                                size="small"
                                icon={<UndoOutlined />}
                                onClick={() => {
                                    cancelAdvance();
                                    audio.restart();
                                }}
                                aria-label={t('player.restart')}
                            />
                        </Tooltip>
                        <div className={styles.rates} role="group" aria-label={t('player.speed')}>
                            {PLAYBACK_RATES.map((value) => (
                                <button
                                    key={value}
                                    type="button"
                                    className={`${styles.rate} ${audio.rate === value ? styles.rateActive : ''}`}
                                    onClick={() => audio.setRate(value)}
                                    aria-pressed={audio.rate === value}
                                >
                                    {value}×
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            </section>
            {audio.blocked && <p className={styles.notice}>{t('player.blocked')}</p>}
            {audio.failed && (
                <p className={styles.noticeError}>
                    {t('player.failed')}{' '}
                    <Button size="small" type="link" onClick={audio.retry}>
                        {t('actions.retry')}
                    </Button>
                </p>
            )}

            <div className={styles.sentenceMeta}>
                {speakerLabel && <span className={styles.speaker}>{speakerLabel}</span>}
                <span>{isGap ? t('gap.count', { n: current.parts.filter((part) => part.t === 'blank').length }) : t('input.wordCount', { n: current.wordCount })}</span>
                {!isGap && !isFinished && current.names.length > 0 && <span>{t('gap.names', { names: current.names.join(', ') })}</span>}
            </div>

            {!isFinished && (
                <div className={styles.inputBlock}>
                    {isGap ? (
                        <GapSentence
                            parts={current.parts}
                            values={answers}
                            marks={panel?.kind === 'marks' ? panel.marks : null}
                            hint={hints[idx] ?? null}
                            focusKey={`${data.session.id}.${idx}`}
                            onChange={onAnswerChange}
                            onSubmit={() => void submit()}
                        />
                    ) : (
                        <>
                            {hints[idx] && <p className={styles.hint}>{hints[idx]}</p>}
                    <textarea
                        ref={textareaRef}
                        className={styles.textarea}
                        value={typed}
                        onChange={(event) => onTypedChange(event.target.value)}
                        placeholder={t('input.placeholder')}
                        rows={3}
                        maxLength={2000}
                        spellCheck={false}
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="off"
                        aria-label={t('input.aria')}
                    />
                    <div className={styles.inputMeta}>
                        <span>{t('input.typedCount', { n: typedWords })}</span>
                        {panel?.kind === 'marks' && <span>{t('input.attempt', { n: panel.attemptNo + 1 })}</span>}
                    </div>
                        </>
                    )}
                    {panel?.kind === 'marks' && (
                        <div className={styles.feedback} aria-live="polite">
                            <p className={styles.feedbackTitle}>{t('feedback.reviseTitle')}</p>
                            {!isGap && <MarksView marks={panel.marks} />}
                        </div>
                    )}
                    <div className={styles.actions}>
                        <Button type="primary" size="large" loading={busy} onClick={() => void submit()} disabled={isGap ? answers.every((item) => !item?.trim()) : typed.trim().length === 0}>
                            {panel?.kind === 'marks' ? t('actions.submitAgain') : t('actions.submit')} <span className={styles.kbd}>Enter</span>
                        </Button>
                        <Button icon={<BulbOutlined />} loading={hintLoading} onClick={() => void requestHint()} disabled={busy}>
                            {t('actions.hint')}
                        </Button>
                        <Button icon={<EyeOutlined />} onClick={() => void reveal()} disabled={busy}>
                            {t('actions.reveal')}
                        </Button>
                    </div>
                </div>
            )}

            {isFinished && panel?.kind === 'final' && (
                <div className={styles.result} aria-live="polite">
                    <div className={styles.resultHead}>
                        <span className={`${styles.score} ${panel.isPerfect ? styles.scoreOk : panel.accuracy >= 0.7 ? styles.scoreNear : styles.scoreBad}`}>
                            {Math.round(panel.accuracy * 100)}%
                        </span>
                        <span className={styles.verdict}>
                            {panel.isPerfect
                                ? current.firstTryPerfect
                                    ? t('verdict.perfectFirst')
                                    : t('verdict.perfectFixed')
                                : panel.revealed
                                  ? t('verdict.revealed')
                                  : panel.accuracy >= 0.7
                                    ? t('verdict.close')
                                    : t('verdict.keepGoing')}
                        </span>
                    </div>
                    <DiffView diff={panel.diff} />
                    <p className={styles.answerLabel}>{t('feedback.answer')}</p>
                    <UnitText text={panel.expectedText} status={panel.unitStatus} />
                    <div className={styles.actions}>
                        <Button type="primary" size="large" onClick={advance}>
                            {nextTarget() === null ? t('actions.finish') : t('actions.next')} <span className={styles.kbd}>Enter</span>
                        </Button>
                        <Button
                            icon={<UndoOutlined />}
                            onClick={() => {
                                cancelAdvance();
                                audio.restart();
                            }}
                        >
                            {t('actions.listenAgain')}
                        </Button>
                        <label className={styles.autoAdvance}>
                            <Switch
                                size="small"
                                checked={autoAdvance}
                                onChange={(checked) => {
                                    setAutoAdvance(checked);
                                    writeStorage(AUTO_ADVANCE_KEY, checked ? '1' : '0');
                                    if (!checked) cancelAdvance();
                                }}
                            />
                            {t('actions.autoAdvance')}
                        </label>
                    </div>
                </div>
            )}
        </div>
    );
}
