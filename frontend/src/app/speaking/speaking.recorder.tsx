'use client';
import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { Button, message, Space, Spin } from 'antd';
import { ArrowLeftOutlined, AudioOutlined, BorderOutlined, RedoOutlined, SendOutlined, UploadOutlined } from '@ant-design/icons';
import { useTranslations } from 'next-intl';
import { handleSubmitSpeakingAttemptAction } from '@/utils/actions';
import { analyzePauses, blobToBase64 } from './speaking.audio';
import SpeakingResult from './speaking.result';
import VoiceOrb from './speaking.voice-orb';
import AudioPlayer from './speaking.audio-player';
import styles from './page.module.css';

type RecorderPhase = 'ready' | 'prep' | 'recording' | 'recorded' | 'submitting' | 'result';

const PREP_SECONDS = 60;
const MIN_RECORD_SECONDS = 3;
const KNOWN_ERROR_CODES = [
    'SPEAKING_QUESTION_NOT_FOUND', 
    'SPEAKING_AUDIO_TOO_LARGE',
    'SPEAKING_GRADING_FAILED',
    'SPEAKING_STORAGE_FAILED', 
    'SPEAKING_AUDIO_SILENT',
    'SPEAKING_NOT_ENGLISH'
    ];


const MIN_SPEECH_RATIO = 0.05;
const MAX_IMPORT_BYTES = 8 * 1024 * 1024;
const MAX_IMPORT_SECONDS = 180;
const IMPORT_EXTENSION_MIME: Record<string, string> = {
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    m4a: 'audio/mp4',
    mp4: 'audio/mp4',
    webm: 'audio/webm',
    ogg: 'audio/ogg',
};
const IMPORT_MIME_ALIASES: Record<string, string> = {
    'audio/x-wav': 'audio/wav',
    'audio/wave': 'audio/wav',
    'audio/mp3': 'audio/mpeg',
    'audio/x-m4a': 'audio/mp4',
    'audio/m4a': 'audio/mp4',
};

function resolveImportMimeType(file: File): string | null {
    const declared = (file.type || '').split(';')[0].toLowerCase();
    if (declared.startsWith('audio/')) {
        return IMPORT_MIME_ALIASES[declared] ?? declared;
    }
    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    return IMPORT_EXTENSION_MIME[extension] ?? null;
}

function formatSeconds(totalSeconds: number): string {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = Math.floor(totalSeconds % 60);
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

interface Props {
    question: ISpeakingQuestion;
    onBack: () => void;
}

export default function SpeakingRecorder({ question, onBack }: Props) {
    const [phase, setPhase] = useState<RecorderPhase>('ready');
    const [prepSecondsLeft, setPrepSecondsLeft] = useState(PREP_SECONDS);
    const [elapsedSeconds, setElapsedSeconds] = useState(0);
    const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
    const [audioUrl, setAudioUrl] = useState<string | null>(null);
    const [attempt, setAttempt] = useState<ISpeakingAttempt | null>(null);
    const [liveStream, setLiveStream] = useState<MediaStream | null>(null);

    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const chunksRef = useRef<Blob[]>([]);
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const recordStartRef = useRef(0);
    const finalElapsedRef = useRef(0);
    const audioUrlRef = useRef<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const translate = useTranslations('speaking');
    const translateErrors = useTranslations('errors');

    const maxRecordSeconds = question.part === 2 ? 130 : 65;

    useEffect(() => {
        return () => {
            stopTimer();
            mediaRecorderRef.current?.stream?.getTracks().forEach((track) => track.stop());
            if (audioUrlRef.current) {
                URL.revokeObjectURL(audioUrlRef.current);
            }
        };
    }, []);

    const stopTimer = () => {
        if (timerRef.current) {
            clearInterval(timerRef.current);
            timerRef.current = null;
        }
    };

    const startPrep = () => {
        setPrepSecondsLeft(PREP_SECONDS);
        setPhase('prep');
        timerRef.current = setInterval(() => {
            setPrepSecondsLeft((previous) => previous - 1);
        }, 1000);
    };

    //hết giờ chuẩn bị thì tự động bắt đầu ghi âm
    useEffect(() => {
        if (phase === 'prep' && prepSecondsLeft <= 0) {
            startRecording();
        }
    }, [phase, prepSecondsLeft]);

    const startRecording = async () => {
        stopTimer();
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                },
            });
            const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
            const mimeType = preferredTypes.find((type) => MediaRecorder.isTypeSupported(type));
            const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);

            chunksRef.current = [];
            recorder.ondataavailable = (event) => {
                if (event.data.size > 0) {
                    chunksRef.current.push(event.data);
                }
            };
            recorder.onstop = () => {
                const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
                if (audioUrlRef.current) {
                    URL.revokeObjectURL(audioUrlRef.current);
                }
                const url = URL.createObjectURL(blob);
                audioUrlRef.current = url;
                setAudioBlob(blob);
                setAudioUrl(url);
                stream.getTracks().forEach((track) => track.stop());
                setLiveStream(null);
                setPhase('recorded');
            };

            mediaRecorderRef.current = recorder;
            recorder.start();
            recordStartRef.current = Date.now();
            setElapsedSeconds(0);
            setLiveStream(stream);
            setPhase('recording');

            timerRef.current = setInterval(() => {
                const seconds = (Date.now() - recordStartRef.current) / 1000;
                setElapsedSeconds(seconds);
                if (seconds >= maxRecordSeconds) {
                    stopRecording();
                }
            }, 250);
        } catch {
            message.error(translate('mic_error'));
            setPhase('ready');
        }
    };

    const stopRecording = () => {
        stopTimer();
        finalElapsedRef.current = (Date.now() - recordStartRef.current) / 1000;
        if (mediaRecorderRef.current?.state === 'recording') {
            mediaRecorderRef.current.stop();
        }
    };

    //nhập file âm thanh có sẵn thay cho ghi âm trực tiếp, đi cùng luồng "recorded" -> nộp bài
    const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) {
            return;
        }
        const mimeType = resolveImportMimeType(file);
        if (!mimeType) {
            message.error(translate('import_invalid'));
            return;
        }
        if (file.size > MAX_IMPORT_BYTES) {
            message.error(translate('import_too_large'));
            return;
        }
        const blob = new Blob([file], { type: mimeType });
        try {
            const analysis = await analyzePauses(blob);
            if (analysis.durationSeconds > MAX_IMPORT_SECONDS) {
                message.error(translate('import_too_long'));
                return;
            }
            if (audioUrlRef.current) {
                URL.revokeObjectURL(audioUrlRef.current);
            }
            const url = URL.createObjectURL(blob);
            audioUrlRef.current = url;
            finalElapsedRef.current = analysis.durationSeconds;
            setAudioBlob(blob);
            setAudioUrl(url);
            setPhase('recorded');
        } catch {
            message.error(translate('import_decode_failed'));
        }
    };

    const resetToReady = () => {
        if (audioUrlRef.current) {
            URL.revokeObjectURL(audioUrlRef.current);
            audioUrlRef.current = null;
        }
        setAudioBlob(null);
        setAudioUrl(null);
        setAttempt(null);
        setElapsedSeconds(0);
        setPhase('ready');
    };

    const submitRecording = async () => {
        if (!audioBlob) {
            return;
        }
        if (finalElapsedRef.current < MIN_RECORD_SECONDS) {
            message.warning(translate('too_short'));
            return;
        }
        setPhase('submitting');
        try {
            const audioBase64 = await blobToBase64(audioBlob);

            //phân tích pause ở client vì server không decode được audio
            let pauseAnalysis = {
                durationSeconds: finalElapsedRef.current,
                pauseCount: 0,
                totalPauseSeconds: 0,
                longPauseCount: 0,
                speechRatio: 1,
            };
            try {
                pauseAnalysis = await analyzePauses(audioBlob);
            } catch {
                //decode thất bại thì vẫn chấm bài được, chỉ mất số liệu pause
            }

            if (pauseAnalysis.speechRatio < MIN_SPEECH_RATIO) {
                message.warning(translate('no_speech_detected'));
                setPhase('recorded');
                return;
            }

            const durationSeconds = Math.round((pauseAnalysis.durationSeconds || finalElapsedRef.current) * 10) / 10;
            const res = await handleSubmitSpeakingAttemptAction({
                questionId: question.id,
                audioBase64,
                mimeType: (audioBlob.type || 'audio/webm').split(';')[0],
                durationSeconds,
                pauseCount: pauseAnalysis.pauseCount,
                totalPauseSeconds: pauseAnalysis.totalPauseSeconds,
                longPauseCount: pauseAnalysis.longPauseCount,
                speechRatio: pauseAnalysis.speechRatio,
            });

            if (res?.data) {
                setAttempt(res.data);
                setPhase('result');
            } else {
                const code = String(res?.message ?? '');
                if (KNOWN_ERROR_CODES.includes(code)) {
                    message.error(translateErrors(code as Parameters<typeof translateErrors>[0]));
                } else {
                    message.error(translate('submit_failed'));
                }
                setPhase('recorded');
            }
        } catch {
            message.error(translate('submit_failed'));
            setPhase('recorded');
        }
    };

    return (
        <div className={styles.container}>
            <Button type="link" icon={<ArrowLeftOutlined />} onClick={onBack} style={{ paddingLeft: 0 }}>
                {translate('back')}
            </Button>

            <div className={styles.questionHead}>
                <div className={styles.questionMeta}>
                    Part {question.part} · {question.topic}
                </div>
                <h2 className={styles.questionText}>{question.questionText}</h2>
                {question.cueCardPoints && question.cueCardPoints.length > 0 && (
                    <div className={styles.cueCard}>
                        <strong>{translate('cue_card_say')}</strong>
                        <ul>
                            {question.cueCardPoints.map((point) => (
                                <li key={point}>{point}</li>
                            ))}
                        </ul>
                    </div>
                )}
                <p className={styles.hint}>{translate(`hint_part${question.part}`)}</p>
            </div>

            <input
                ref={fileInputRef}
                type="file"
                accept="audio/*,.mp3,.wav,.m4a,.webm,.ogg"
                style={{ display: 'none' }}
                onChange={handleImportFile}
            />

            {phase === 'ready' && (
                <Space wrap>
                    {question.part === 2 ? (
                        <>
                            <Button type="primary" size="large" onClick={startPrep}>
                                {translate('start_prep')}
                            </Button>
                            <Button size="large" icon={<AudioOutlined />} onClick={startRecording}>
                                {translate('start_recording')}
                            </Button>
                        </>
                    ) : (
                        <Button type="primary" size="large" icon={<AudioOutlined />} onClick={startRecording}>
                            {translate('start_recording')}
                        </Button>
                    )}
                    <Button size="large" icon={<UploadOutlined />} onClick={() => fileInputRef.current?.click()}>
                        {translate('import_audio')}
                    </Button>
                </Space>
            )}

            {phase === 'prep' && (
                <div className={styles.prepPanel}>
                    <div className={styles.prepLabel}>{translate('prep_title')}</div>
                    <div className={styles.prepCountdown}>{formatSeconds(Math.max(0, prepSecondsLeft))}</div>
                    <Button type="primary" icon={<AudioOutlined />} onClick={startRecording}>
                        {translate('prep_skip')}
                    </Button>
                </div>
            )}

            {phase === 'recording' && (
                <div className={styles.theatre}>
                    <div className={styles.onAirBadge}>
                        <span className={styles.onAirDot} />
                        {translate('on_air_label')}
                    </div>
                    <VoiceOrb stream={liveStream} />
                    <div className={styles.theatreRecordingRow}>
                        <span className={styles.recordDot} />
                        <span>{translate('recording_label')}</span>
                    </div>
                    <div className={styles.theatreTimer}>
                        {formatSeconds(elapsedSeconds)} / {formatSeconds(maxRecordSeconds)}
                    </div>
                    <Button danger type="primary" size="large" icon={<BorderOutlined />} onClick={stopRecording}>
                        {translate('stop_recording')}
                    </Button>
                </div>
            )}

            {phase === 'recorded' && audioUrl && (
                <div>
                    <AudioPlayer src={audioUrl} />
                    <Space wrap style={{ marginTop: 20 }}>
                        <Button icon={<RedoOutlined />} onClick={resetToReady}>
                            {translate('re_record')}
                        </Button>
                        <Button type="primary" icon={<SendOutlined />} onClick={submitRecording}>
                            {translate('submit')}
                        </Button>
                    </Space>
                </div>
            )}

            {phase === 'submitting' && (
                <div className={styles.prepPanel}>
                    <Spin size="large" />
                    <p className={styles.hint} style={{ marginTop: 20 }}>
                        {translate('grading_note')}
                    </p>
                </div>
            )}

            {phase === 'result' && attempt && (
                <SpeakingResult
                    attempt={attempt}
                    onRetry={resetToReady}
                    onBack={onBack}
                />
            )}
        </div>
    );
}
