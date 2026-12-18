'use client';

import { Button, message, Progress } from 'antd';
import { useSession } from 'next-auth/react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { sendRequest } from '@/utils/api';
import styles from '../study.module.css';

type Accent = 'en-GB' | 'en-US';

const ACCENT_KEY = 'llsystem.accent';

//uses the voices already on the device, so there is nothing to download
const speak = (text: string, accent: Accent) => {
    if (!('speechSynthesis' in window)) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = accent;
    const voice = window.speechSynthesis.getVoices().find((item) => item.lang.replace('_', '-') === accent);
    if (voice) utterance.voice = voice;
    utterance.rate = 0.9;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
};

export default function CardsView({ kind, cards }: { kind: 'review' | 'new'; cards: IEnglishWordSense[] }) {
    const translate = useTranslations('study');
    const { data: session } = useSession();
    const [saving, setSaving] = useState(0);
    const [queue, setQueue] = useState(cards);
    const [revealed, setRevealed] = useState(false);
    const [done, setDone] = useState(0);
    const [forgotten, setForgotten] = useState(0);
    const [accent, setAccent] = useState<Accent>('en-GB');
    //only the first answer of a card is saved, repeats are just practice
    const answered = useRef(new Set<number>());

    const card = queue[0];
    const word = card?.word?.lemma ?? '';

    useEffect(() => {
        if (window.localStorage.getItem(ACCENT_KEY) === 'en-US') setAccent('en-US');
    }, []);

    useEffect(() => {
        if (word) speak(word, accent);
    }, [card?.id, word]);

    const listen = useCallback(
        (next: Accent) => {
            setAccent(next);
            window.localStorage.setItem(ACCENT_KEY, next);
            speak(word, next);
        },
        [word],
    );

    //sent straight from the browser so answers are saved side by side and survive leaving the page
    const save = useCallback(
        async (senseId: number, rating: number) => {
            setSaving((value) => value + 1);
            const res = await sendRequest<IBackendRes<{ saved: boolean }>>({
                url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/study/cards/${senseId}`,
                method: 'POST',
                headers: { Authorization: `Bearer ${session?.user?.access_token}` },
                body: { rating },
                nextOption: { keepalive: true },
            }).catch(() => null);
            setSaving((value) => value - 1);
            if (!res?.data) message.error(translate('save_failed'));
        },
        [session, translate],
    );

    const grade = useCallback(
        (rating: number) => {
            if (!card) return;
            const first = !answered.current.has(card.id);
            answered.current.add(card.id);
            setRevealed(false);
            //a forgotten card comes back at the end of the pile
            setQueue((previous) => (rating === 1 ? [...previous.slice(1), previous[0]] : previous.slice(1)));
            if (rating !== 1) setDone((value) => value + 1);
            if (!first) return;
            if (rating === 1) setForgotten((value) => value + 1);
            save(card.id, rating);
        },
        [card, save],
    );

    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (!card || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
            const actions: Record<string, () => void> = {
                '1': () => listen('en-GB'),
                '2': () => listen('en-US'),
                r: () => speak(word, accent),
                e: () => card.exampleEn && speak(card.exampleEn, accent),
            };
            if (revealed) {
                actions.ArrowLeft = () => grade(1);
                actions.ArrowDown = () => grade(2);
                actions.ArrowRight = () => grade(3);
            } else {
                actions[' '] = () => setRevealed(true);
                actions.Enter = () => setRevealed(true);
            }
            const action = actions[event.key.length === 1 ? event.key.toLowerCase() : event.key];
            if (!action) return;
            event.preventDefault();
            action();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [card, revealed, word, accent, listen, grade]);

    if (!card) {
        return (
            <main className={styles.page} style={{ textAlign: 'center' }}>
                <h2>{cards.length ? translate('cards_done', { n: done }) : translate(kind === 'new' ? 'no_new' : 'nothing_due')}</h2>
                {forgotten > 0 && <p className={styles.muted}>{translate('forgot_count', { n: forgotten })}</p>}
                {/* a full load, so the plan shows fresh numbers */}
                <a href="/" onClick={(event) => saving > 0 && event.preventDefault()}>
                    <Button type="primary" size="large" autoFocus loading={saving > 0}>{translate('back_plan')}</Button>
                </a>
            </main>
        );
    }

    return (
        <main className={styles.page}>
            <div className={styles.head}>
                <a href="/">← {translate('back_plan')}</a>
                <span className={styles.muted}>{translate(kind === 'new' ? 'new_words' : 'review')} · {done}/{done + queue.length}</span>
            </div>
            <Progress percent={Math.round((done / (done + queue.length)) * 100)} showInfo={false} size="small" />

            <div className={styles.card}>
                <h1 className={styles.lemma}>{word}</h1>
                <p className={styles.muted}>{card.pos}</p>
                <div className={styles.actions}>
                    <Button type={accent === 'en-GB' ? 'primary' : 'default'} ghost={accent === 'en-GB'} onClick={() => listen('en-GB')}>🔊 {translate('uk')}</Button>
                    <Button type={accent === 'en-US' ? 'primary' : 'default'} ghost={accent === 'en-US'} onClick={() => listen('en-US')}>🔊 {translate('us')}</Button>
                </div>

                {revealed && (
                    <div className={styles.answer} aria-live="polite">
                        <p style={{ fontSize: 18 }}>{card.glossEn}</p>
                        {card.glossVi && <p className={styles.muted}>{card.glossVi}</p>}
                        <p><strong>{translate('synonyms')}:</strong> {card.synonyms.join(', ')}</p>
                        {card.exampleEn && <p><em>{card.exampleEn}</em></p>}
                        <a href={`https://dictionary.cambridge.org/dictionary/english/${encodeURIComponent(word)}`} target="_blank" rel="noreferrer">
                            {translate('cambridge')}
                        </a>
                    </div>
                )}
            </div>

            <div className={styles.actions}>
                {revealed ? (
                    <>
                        <Button size="large" onClick={() => grade(1)}>← {translate('forgot')}</Button>
                        <Button size="large" onClick={() => grade(2)}>↓ {translate('hard')}</Button>
                        <Button size="large" type="primary" onClick={() => grade(3)}>{translate('remembered')} →</Button>
                    </>
                ) : (
                    <Button size="large" type="primary" onClick={() => setRevealed(true)}>{translate('reveal')}</Button>
                )}
            </div>

            <p className={styles.keys}>
                <kbd>Space</kbd> {translate('reveal')} · <kbd>←</kbd> <kbd>↓</kbd> <kbd>→</kbd> {translate('grade')} · <kbd>1</kbd> {translate('uk')} ·{' '}
                <kbd>2</kbd> {translate('us')} · <kbd>R</kbd> {translate('repeat')} · <kbd>E</kbd> {translate('example')}
            </p>
        </main>
    );
}
