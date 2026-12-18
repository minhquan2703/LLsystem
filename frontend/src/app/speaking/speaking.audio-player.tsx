'use client';
import { useEffect, useRef, useState } from 'react';
import { PauseCircleFilled, PlayCircleFilled } from '@ant-design/icons';
import styles from './speaking.audio-player.module.css';

interface Props {
    src: string;
    compact?: boolean;
}

function formatClock(totalSeconds: number): string {
    if (!Number.isFinite(totalSeconds)) {
        return '0:00';
    }
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = Math.floor(totalSeconds % 60);
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export default function AudioPlayer({ src, compact = false }: Props) {
    const audioRef = useRef<HTMLAudioElement>(null);
    const trackRef = useRef<HTMLDivElement>(null);
    const [isPlaying, setIsPlaying] = useState(false);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);

    //rAF thay vì chỉ dựa timeupdate — cùng lý do như PitchContourCard: timeupdate bắn thưa làm thanh chạy giật
    useEffect(() => {
        if (!isPlaying) {
            return;
        }
        let frameId: number;
        const tick = () => {
            if (audioRef.current) {
                setCurrentTime(audioRef.current.currentTime);
            }
            frameId = requestAnimationFrame(tick);
        };
        frameId = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frameId);
    }, [isPlaying]);

    const togglePlay = () => {
        if (!audioRef.current) {
            return;
        }
        if (audioRef.current.paused) {
            audioRef.current.play();
        } else {
            audioRef.current.pause();
        }
    };

    const seekToClientX = (clientX: number) => {
        if (!trackRef.current || !audioRef.current || !duration) {
            return;
        }
        const rect = trackRef.current.getBoundingClientRect();
        const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
        const time = ratio * duration;
        audioRef.current.currentTime = time;
        setCurrentTime(time);
    };

    const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

    return (
        <div className={`${styles.player} ${compact ? styles.compact : ''}`}>
            <audio
                ref={audioRef}
                src={src}
                preload="metadata"
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onEnded={() => setIsPlaying(false)}
                onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
            />
            <button
                type="button"
                className={styles.playButton}
                onClick={togglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
            >
                {isPlaying ? <PauseCircleFilled /> : <PlayCircleFilled />}
            </button>
            <div ref={trackRef} className={styles.track} onClick={(event) => seekToClientX(event.clientX)}>
                <div className={styles.trackFill} style={{ width: `${progressPercent}%` }} />
                <div className={styles.trackHandle} style={{ left: `${progressPercent}%` }} />
            </div>
            <span className={styles.clock}>
                {formatClock(currentTime)} / {formatClock(duration)}
            </span>
        </div>
    );
}
