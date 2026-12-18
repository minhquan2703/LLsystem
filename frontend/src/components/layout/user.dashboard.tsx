import { auth } from '@/auth';
import styles from '@/app/study/study.module.css';
import type { StudyPlan } from '@/app/study/study.types';
import LevelPicker from '@/components/study/level.picker';
import { sendRequest } from '@/utils/api';
import { Button } from 'antd';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

interface IProps {
    isAdmin: boolean;
}

interface Task {
    key: string;
    title: string;
    detail: string;
    done: boolean;
    href: string;
}

export default async function UserDashboard({ isAdmin }: IProps) {
    const session = await auth();
    const translate = await getTranslations('study');
    const landing = await getTranslations('landing');

    const response = await sendRequest<IBackendRes<StudyPlan>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/study/today`,
        method: 'GET',
        headers: { Authorization: `Bearer ${session?.user?.access_token}` },
        nextOption: { cache: 'no-store' },
    });
    const plan = response?.data;
    const tasks = plan?.tasks;

    const list: Task[] = tasks
        ? [
            {
                key: 'review',
                title: translate('review'),
                detail: tasks.review.left ? translate('words_left', { n: tasks.review.left }) : translate('nothing_due'),
                done: tasks.review.left === 0,
                href: '/study/cards?kind=review',
            },
            {
                key: 'new',
                title: translate('new_words'),
                detail: tasks.newWords.left ? translate('words_left', { n: tasks.newWords.left }) : translate('new_done', { n: tasks.newWords.done }),
                done: tasks.newWords.left === 0,
                href: '/study/cards?kind=new',
            },
            {
                key: 'listening',
                title: translate('listening'),
                detail: tasks.listening.lesson?.title ?? translate('no_lesson'),
                done: tasks.listening.done,
                href: tasks.listening.lesson ? `/listening/${tasks.listening.lesson.id}` : '/listening',
            },
            {
                key: 'speaking',
                title: translate('speaking', { part: tasks.speaking.part }),
                detail: tasks.speaking.question?.text ?? '',
                done: tasks.speaking.done,
                href: tasks.speaking.question ? `/speaking?part=${tasks.speaking.part}&q=${tasks.speaking.question.id}` : '/speaking',
            },
        ]
        : [];
    const next = list.find((task) => !task.done);

    return (
        <main className={styles.page}>
            <div className={styles.head}>
                <h2 style={{ margin: 0 }}>
                    {translate('greeting')}, {session?.user?.name}
                </h2>
                {plan && plan.streak > 0 && <span className={styles.muted}>{translate('streak', { n: plan.streak })}</span>}
            </div>

            {!plan && <p className={styles.muted}>{translate('load_failed')}</p>}

            {plan && (
                <div className={styles.week} aria-label={translate('week')}>
                    {plan.week.map((day) => (
                        <span key={day.date} title={day.date} className={`${styles.day} ${day.active ? styles.dayActive : ''}`} />
                    ))}
                </div>
            )}

            {plan && !plan.stage && (
                <section>
                    <h3>{translate('pick_level')}</h3>
                    <LevelPicker />
                </section>
            )}

            {plan?.stage && (
                <section>
                    <p className={styles.muted}>
                        {translate(`stage.${plan.stage}`)} · <Link href="/account">{translate('change_level')}</Link>
                        {plan.targetBand !== null && <> · {translate('target', { band: plan.targetBand.toFixed(1) })}</>}
                        {plan.daysToExam !== null && plan.daysToExam >= 0 && <> · {translate('days_left', { n: plan.daysToExam })}</>}
                    </p>
                    {!next && <p><strong>{translate('all_done')}</strong></p>}
                    {list.map((task) => (
                        <div key={task.key} className={`${styles.task} ${task.done ? styles.taskDone : ''}`}>
                            <div>
                                <p className={styles.taskTitle}>{task.done ? '✓ ' : ''}{task.title}</p>
                                <span className={styles.muted}>{task.detail}</span>
                            </div>
                            {!task.done && (
                                <Link href={task.href}>
                                    <Button type={task === next ? 'primary' : 'default'}>{translate('start')}</Button>
                                </Link>
                            )}
                        </div>
                    ))}
                </section>
            )}

            <nav style={{ display: 'flex', gap: 24, flexWrap: 'wrap', borderTop: '1px solid var(--border)', paddingTop: 20, marginTop: 24 }}>
                <Link href="/listening">{landing('allLessons')}</Link>
                <Link href="/speaking">{landing('speaking')}</Link>
                <Link href="/vocab-practice">{landing('vocab')}</Link>
                {isAdmin && <Link href="/dashboard">Admin panel</Link>}
            </nav>
        </main>
    );
}
