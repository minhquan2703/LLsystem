'use client';
import { useMemo, useState } from 'react';
import { Empty, Select } from 'antd';
import { useTranslations } from 'next-intl';
import { bandColor } from './speaking.result';
import styles from './page.module.css';

interface Props {
    history: ISpeakingAttempt[];
}

interface QuestionGroup {
    questionId: number;
    question: ISpeakingQuestion;
    attempts: ISpeakingAttempt[];
}

export default function SpeakingCompare({ history }: Props) {
    const translate = useTranslations('speaking');

    //gom các lần làm theo câu hỏi, chỉ giữ câu có từ 2 lần trở lên, sắp theo thời gian tăng dần
    const questionGroups = useMemo<QuestionGroup[]>(() => {
        const map = new Map<number, ISpeakingAttempt[]>();
        for (const attempt of history) {
            const list = map.get(attempt.questionId) ?? [];
            list.push(attempt);
            map.set(attempt.questionId, list);
        }
        return Array.from(map.entries())
            .filter(([, list]) => list.length >= 2)
            .map(([questionId, list]) => ({
                questionId,
                question: list[0].question,
                attempts: [...list].sort(
                    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
                ),
            }));
    }, [history]);

    const initialGroup = questionGroups[0] ?? null;
    const [selectedQuestionId, setSelectedQuestionId] = useState<number | null>(initialGroup?.questionId ?? null);
    const [leftId, setLeftId] = useState<number | null>(initialGroup?.attempts[0]?.id ?? null);
    const [rightId, setRightId] = useState<number | null>(
        initialGroup ? initialGroup.attempts[initialGroup.attempts.length - 1].id : null,
    );

    if (questionGroups.length === 0) {
        return <Empty description={translate('compare_empty')} style={{ marginTop: 48 }} />;
    }

    const selectedGroup = questionGroups.find((group) => group.questionId === selectedQuestionId) ?? questionGroups[0];
    const leftAttempt = selectedGroup.attempts.find((attempt) => attempt.id === leftId) ?? selectedGroup.attempts[0];
    const rightAttempt =
        selectedGroup.attempts.find((attempt) => attempt.id === rightId) ??
        selectedGroup.attempts[selectedGroup.attempts.length - 1];

    const handleQuestionChange = (questionId: number) => {
        const group = questionGroups.find((item) => item.questionId === questionId);
        if (!group) {
            return;
        }
        setSelectedQuestionId(questionId);
        setLeftId(group.attempts[0].id);
        setRightId(group.attempts[group.attempts.length - 1].id);
    };

    const attemptOptions = selectedGroup.attempts.map((attempt, index) => ({
        value: attempt.id,
        label: `#${index + 1} · ${new Date(attempt.createdAt).toLocaleDateString()} · ${attempt.bandOverall.toFixed(1)}`,
    }));

    const criteria = [
        { key: 'overall', label: translate('result_overall'), left: leftAttempt.bandOverall, right: rightAttempt.bandOverall },
        { key: 'fluency', label: translate('result_fluency'), left: leftAttempt.bandFluency, right: rightAttempt.bandFluency },
        { key: 'lexical', label: translate('result_lexical'), left: leftAttempt.bandLexical, right: rightAttempt.bandLexical },
        { key: 'grammar', label: translate('result_grammar'), left: leftAttempt.bandGrammar, right: rightAttempt.bandGrammar },
        { key: 'pronunciation', label: translate('result_pronunciation'), left: leftAttempt.bandPronunciation, right: rightAttempt.bandPronunciation },
    ];

    return (
        <section className={styles.sectionTight}>
            <p className={styles.sectionLabel}>{translate('compare_title')}</p>

            <Select
                value={selectedGroup.questionId}
                onChange={handleQuestionChange}
                style={{ width: '100%', marginBottom: 20 }}
                options={questionGroups.map((group) => ({
                    value: group.questionId,
                    label: `Part ${group.question?.part} · ${group.question?.questionText}`,
                }))}
            />

            <div className={styles.compareGrid} style={{ borderBottom: 'none' }}>
                <div>
                    <div className={styles.compareColLabel}>{translate('compare_earlier')}</div>
                    <Select value={leftAttempt.id} onChange={setLeftId} style={{ width: '100%' }} options={attemptOptions} />
                </div>
                <span />
                <div>
                    <div className={styles.compareColLabel}>{translate('compare_later')}</div>
                    <Select value={rightAttempt.id} onChange={setRightId} style={{ width: '100%' }} options={attemptOptions} />
                </div>
            </div>

            {criteria.map((criterion) => {
                //delta dương = tiến bộ, âm = tụt, 0 = giữ nguyên
                const delta = Math.round((criterion.right - criterion.left) * 10) / 10;
                return (
                    <div key={criterion.key} className={styles.compareGrid}>
                        <span className={styles.compareLabel}>{criterion.label}</span>
                        <span className={styles.compareValue} style={{ color: bandColor(criterion.left) }}>
                            {criterion.left.toFixed(1)}
                        </span>
                        <span
                            className={`${styles.compareDelta} ${delta === 0 ? styles.compareNeutral : ''}`}
                            style={delta === 0 ? undefined : { color: delta > 0 ? '#1a7f3c' : '#d92b12' }}
                        >
                            {delta === 0 ? '—' : `${delta > 0 ? '+' : '−'}${Math.abs(delta).toFixed(1)}`}
                        </span>
                        <span
                            className={`${styles.compareValue} ${styles.compareValueRight}`}
                            style={{ color: bandColor(criterion.right) }}
                        >
                            {criterion.right.toFixed(1)}
                        </span>
                    </div>
                );
            })}

            <div className={styles.twoCol} style={{ marginTop: 'var(--s-far)' }}>
                <div>
                    <p className={styles.sectionLabel}>{new Date(leftAttempt.createdAt).toLocaleDateString()}</p>
                    <p className={styles.compareTranscript}>{leftAttempt.transcript}</p>
                </div>
                <div className={styles.colRight}>
                    <p className={styles.sectionLabel}>{new Date(rightAttempt.createdAt).toLocaleDateString()}</p>
                    <p className={styles.compareTranscript}>{rightAttempt.transcript}</p>
                </div>
            </div>
        </section>
    );
}
