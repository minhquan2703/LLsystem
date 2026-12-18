'use client';
import { useState } from 'react';
import { Button, Empty, message, Popconfirm, Segmented, Tabs } from 'antd';
import { DeleteOutlined } from '@ant-design/icons';
import { useTranslations } from 'next-intl';
import { handleDeleteSpeakingAttemptAction } from '@/utils/actions';
import SpeakingRecorder from './speaking.recorder';
import SpeakingProgress from './speaking.progress';
import SpeakingCompare from './speaking.compare';
import { bandColor } from './speaking.result';
import AudioPlayer from './speaking.audio-player';
import VoiceprintSeal from './speaking.voiceprint-seal';
import styles from './page.module.css';
import { useUrlState } from '@/utils/use.url.state';

interface Props {
    questions: ISpeakingQuestion[];
    history: ISpeakingAttempt[];
    progress: ISpeakingProgressPoint[];
}

export default function SpeakingPractice({ questions, history, progress }: Props) {
    const { params, push, replace, back } = useUrlState();
    const requestedPart = Number(params.get('part'));
    const part = (requestedPart === 2 || requestedPart === 3 ? requestedPart : 1) as SpeakingPart;
    const questionId = Number(params.get('q'));
    const currentQuestion = questions.find((question) => question.id === questionId) ?? null;
    const requestedTab = params.get('tab');
    const tab = requestedTab === 'progress' || requestedTab === 'compare' ? requestedTab : 'practice';
    const [historyList, setHistoryList] = useState<ISpeakingAttempt[]>(history);
    const [deletingId, setDeletingId] = useState<number | null>(null);
    const translate = useTranslations('speaking');

    const handleDelete = async (id: number) => {
        setDeletingId(id);
        const res = await handleDeleteSpeakingAttemptAction(id);
        if (res?.data) {
            setHistoryList((previous) => previous.filter((attempt) => attempt.id !== id));
            message.success(translate('delete_success'));
        } else {
            message.error(translate('delete_failed'));
        }
        setDeletingId(null);
    };

    if (currentQuestion) {
        return (
            <SpeakingRecorder
                question={currentQuestion}
                key={currentQuestion.id}
                onBack={() => back({ q: null })}
            />
        );
    }

    const questionsOfPart = questions.filter((question) => question.part === part);
    const topics = Array.from(new Set(questionsOfPart.map((question) => question.topic)));

    const practiceTab = (
        <>
            <Segmented
                block
                value={part}
                onChange={(value) => replace({ part: value as number })}
                options={[
                    { label: translate('part1'), value: 1 },
                    { label: translate('part2'), value: 2 },
                    { label: translate('part3'), value: 3 },
                ]}
                style={{ marginBottom: 8 }}
            />

            {questionsOfPart.length === 0 && <Empty description={translate('no_questions')} />}

            {topics.map((topic) => (
                <div key={topic}>
                    <h3 className={styles.topicHeading}>{topic}</h3>
                    {questionsOfPart
                        .filter((question) => question.topic === topic)
                        .map((question) => (
                            <button
                                type="button"
                                key={question.id}
                                className={styles.questionLink}
                                onClick={() => push({ q: question.id })}
                            >
                                {question.questionText}
                            </button>
                        ))}
                </div>
            ))}

            {historyList.length > 0 && (
                <section className={styles.section}>
                    <p className={styles.sectionLabel}>{translate('recent_attempts')}</p>
                    {historyList.slice(0, 10).map((historyAttempt) => (
                        <div className={styles.historyRow} key={historyAttempt.id}>
                            <VoiceprintSeal
                                contour={historyAttempt.prosody?.intonation?.pitchContour}
                                durationSeconds={historyAttempt.durationSeconds}
                                bandOverall={historyAttempt.bandOverall}
                                size={40}
                            />
                            <div className={styles.historyMain}>
                                <span className={styles.historyQuestion}>
                                    {historyAttempt.question?.questionText}
                                </span>
                                <div className={styles.historyMeta}>
                                    Part {historyAttempt.question?.part} ·{' '}
                                    {new Date(historyAttempt.createdAt).toLocaleDateString()}
                                </div>
                            </div>
                            <span
                                className={styles.historyBand}
                                style={{ color: bandColor(historyAttempt.bandOverall) }}
                            >
                                {historyAttempt.bandOverall.toFixed(1)}
                            </span>
                            {historyAttempt.audioUrl && (
                                <div className={styles.historyAudio}>
                                    <AudioPlayer src={historyAttempt.audioUrl} compact />
                                </div>
                            )}
                            <Popconfirm
                                title={translate('delete_confirm')}
                                okText={translate('delete_ok')}
                                cancelText={translate('delete_cancel')}
                                onConfirm={() => handleDelete(historyAttempt.id)}
                            >
                                <Button
                                    type="text"
                                    danger
                                    size="small"
                                    icon={<DeleteOutlined />}
                                    loading={deletingId === historyAttempt.id}
                                />
                            </Popconfirm>
                        </div>
                    ))}
                </section>
            )}
        </>
    );

    return (
        <div className={styles.container}>
            <header className={styles.masthead}>
                <h1 className={styles.title}>{translate('title')}</h1>
            </header>

            <Tabs
                activeKey={tab}
                onChange={(key) => replace({ tab: key === 'practice' ? null : key })}
                items={[
                    { key: 'practice', label: translate('tab_practice'), children: practiceTab },
                    { key: 'progress', label: translate('tab_progress'), children: <SpeakingProgress progress={progress} /> },
                    { key: 'compare', label: translate('tab_compare'), children: <SpeakingCompare history={historyList} /> },
                ]}
            />
        </div>
    );
}
