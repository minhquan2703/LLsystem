'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export const PLAYBACK_RATES = [0.75, 1, 1.25] as const;
const URL_TTL_MS = 50 * 60 * 1000;
const MAX_URL_RETRIES = 1;

interface Options {
    fetchUrl: (idx: number) => Promise<string | null>;
}

interface CachedUrl {
    url: string;
    expiresAt: number;
}

export interface SegmentAudio {
    playing: boolean;
    loading: boolean;
    blocked: boolean;
    failed: boolean;
    time: number;
    duration: number;
    rate: number;
    plays: number;
    load: (idx: number, autoplay: boolean) => Promise<void>;
    prefetch: (idx: number) => void;
    play: () => void;
    pause: () => void;
    toggle: () => void;
    restart: () => void;
    skip: (seconds: number) => void;
    seek: (seconds: number) => void;
    setRate: (rate: number) => void;
    retry: () => void;
}

export function useSegmentAudio({ fetchUrl }: Options): SegmentAudio {
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const cache = useRef<Map<number, CachedUrl>>(new Map());
    const currentIdx = useRef<number | null>(null);
    const retries = useRef(0);
    const wantAutoplay = useRef(false);
    const rateRef = useRef(1);
    const loadToken = useRef(0);
    const fetchRef = useRef(fetchUrl);
    fetchRef.current = fetchUrl;

    const [playing, setPlaying] = useState(false);
    const [loading, setLoading] = useState(false);
    const [blocked, setBlocked] = useState(false);
    const [failed, setFailed] = useState(false);
    const [time, setTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const [rate, setRateState] = useState(1);
    const [plays, setPlays] = useState(0);

    const resolveUrl = useCallback(async (idx: number, force: boolean): Promise<string | null> => {
        const cached = cache.current.get(idx);
        if (!force && cached && cached.expiresAt > Date.now()) return cached.url;
        const url = await fetchRef.current(idx);
        if (url) cache.current.set(idx, { url, expiresAt: Date.now() + URL_TTL_MS });
        return url;
    }, []);

    const startFromBeginning = useCallback(() => {
        const audio = audioRef.current;
        if (!audio) return;
        audio.currentTime = 0;
        audio.playbackRate = rateRef.current;
        const promise = audio.play();
        setPlays((value) => value + 1);
        if (promise) {
            promise.then(() => setBlocked(false)).catch((error: DOMException) => {
                if (error?.name === 'NotAllowedError') setBlocked(true);
            });
        }
    }, []);

    useEffect(() => {
        const audio = new Audio();
        audio.preload = 'auto';
        audioRef.current = audio;
        const onPlay = () => setPlaying(true);
        const onPause = () => setPlaying(false);
        const onEnded = () => setPlaying(false);
        const onTime = () => setTime(audio.currentTime);
        const onMeta = () => setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
        const onCanPlay = () => {
            setLoading(false);
            if (wantAutoplay.current) {
                wantAutoplay.current = false;
                startFromBeginning();
            }
        };
        const onError = async () => {
            const idx = currentIdx.current;
            if (idx === null || !audio.src) return;
            if (retries.current < MAX_URL_RETRIES) {
                retries.current += 1;
                const token = loadToken.current;
                const url = await resolveUrl(idx, true);
                if (token !== loadToken.current) return;
                if (url) {
                    audio.src = url;
                    audio.load();
                    return;
                }
            }
            setLoading(false);
            setFailed(true);
        };
        audio.addEventListener('play', onPlay);
        audio.addEventListener('pause', onPause);
        audio.addEventListener('ended', onEnded);
        audio.addEventListener('timeupdate', onTime);
        audio.addEventListener('loadedmetadata', onMeta);
        audio.addEventListener('durationchange', onMeta);
        audio.addEventListener('canplay', onCanPlay);
        audio.addEventListener('error', onError);
        return () => {
            audio.pause();
            audio.removeAttribute('src');
            audio.load();
            audio.removeEventListener('play', onPlay);
            audio.removeEventListener('pause', onPause);
            audio.removeEventListener('ended', onEnded);
            audio.removeEventListener('timeupdate', onTime);
            audio.removeEventListener('loadedmetadata', onMeta);
            audio.removeEventListener('durationchange', onMeta);
            audio.removeEventListener('canplay', onCanPlay);
            audio.removeEventListener('error', onError);
            audioRef.current = null;
        };
    }, [resolveUrl, startFromBeginning]);

    const load = useCallback(
        async (idx: number, autoplay: boolean) => {
            const audio = audioRef.current;
            if (!audio) return;
            loadToken.current += 1;
            const token = loadToken.current;
            audio.pause();
            currentIdx.current = idx;
            retries.current = 0;
            wantAutoplay.current = autoplay;
            setPlays(0);
            setTime(0);
            setDuration(0);
            setFailed(false);
            setBlocked(false);
            setPlaying(false);
            setLoading(true);
            const url = await resolveUrl(idx, false);
            if (token !== loadToken.current) return;
            if (!url) {
                setLoading(false);
                setFailed(true);
                return;
            }
            audio.src = url;
            audio.playbackRate = rateRef.current;
            audio.load();
        },
        [resolveUrl],
    );

    const prefetch = useCallback(
        (idx: number) => {
            resolveUrl(idx, false)
                .then((url) => {
                    if (!url) return;
                    const warm = new Audio();
                    warm.preload = 'auto';
                    warm.src = url;
                })
                .catch(() => undefined);
        },
        [resolveUrl],
    );

    const play = useCallback(() => {
        const audio = audioRef.current;
        if (!audio || !audio.src) return;
        if (audio.ended || (audio.duration > 0 && audio.currentTime >= audio.duration - 0.05)) {
            startFromBeginning();
            return;
        }
        if (audio.currentTime < 0.05 && plays === 0) {
            startFromBeginning();
            return;
        }
        audio.playbackRate = rateRef.current;
        audio.play().catch(() => undefined);
    }, [plays, startFromBeginning]);

    const pause = useCallback(() => audioRef.current?.pause(), []);

    const toggle = useCallback(() => {
        const audio = audioRef.current;
        if (!audio) return;
        if (audio.paused) play();
        else audio.pause();
    }, [play]);

    const restart = useCallback(() => {
        if (!audioRef.current?.src) return;
        startFromBeginning();
    }, [startFromBeginning]);

    const seek = useCallback((seconds: number) => {
        const audio = audioRef.current;
        if (!audio) return;
        const max = Number.isFinite(audio.duration) ? audio.duration : seconds;
        audio.currentTime = Math.min(Math.max(seconds, 0), max);
        setTime(audio.currentTime);
    }, []);

    const skip = useCallback(
        (seconds: number) => {
            const audio = audioRef.current;
            if (!audio) return;
            seek(audio.currentTime + seconds);
            if (audio.paused && seconds < 0) audio.play().catch(() => undefined);
        },
        [seek],
    );

    const setRate = useCallback((next: number) => {
        rateRef.current = next;
        setRateState(next);
        if (audioRef.current) audioRef.current.playbackRate = next;
    }, []);

    const retry = useCallback(() => {
        const idx = currentIdx.current;
        if (idx === null) return;
        cache.current.delete(idx);
        void load(idx, false);
    }, [load]);

    return { playing, loading, blocked, failed, time, duration, rate, plays, load, prefetch, play, pause, toggle, restart, skip, seek, setRate, retry };
}
