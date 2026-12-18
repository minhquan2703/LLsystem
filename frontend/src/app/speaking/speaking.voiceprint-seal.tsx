'use client';
import { useMemo } from 'react';
import styles from './speaking.voiceprint-seal.module.css';

interface Props {
    contour: ISpeakingProsodyContourPoint[] | null | undefined;
    durationSeconds: number;
    bandOverall: number;
    size?: number;
    showBand?: boolean;
}

//dải F0 người nói tiếng Anh điển hình — cố định (không auto-scale theo min/max của từng bản ghi)
//để các ấn ký so sánh được với nhau trực quan trong "bộ sưu tập" thay vì mỗi cái một tỉ lệ riêng
const F0_FLOOR = 70;
const F0_CEIL = 400;
const BASE_RADIUS = 17;
const AMPLITUDE = 13;
const CENTER = 32;

export default function VoiceprintSeal({ contour, durationSeconds, bandOverall, size = 64, showBand = false }: Props) {
    const pathD = useMemo(() => {
        if (!contour || contour.length === 0 || !durationSeconds) {
            return '';
        }
        const points = contour.map((point) => {
            //bắt đầu ở 12 giờ (giống mặt đồng hồ/con dấu) rồi quay theo chiều kim đồng hồ theo thời gian
            const angle = -Math.PI / 2 + (point.t / durationSeconds) * Math.PI * 2;
            //khoảng lặng (f0=null) thụt vào bán kính gốc — tạo vết khuyết tự nhiên theo pause thật
            const norm = point.f0 === null ? 0 : Math.min(1, Math.max(0, (point.f0 - F0_FLOOR) / (F0_CEIL - F0_FLOOR)));
            const radius = BASE_RADIUS + norm * AMPLITUDE;
            return [CENTER + Math.cos(angle) * radius, CENTER + Math.sin(angle) * radius] as const;
        });
        return points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ') + ' Z';
    }, [contour, durationSeconds]);

    return (
        <div className={styles.seal} style={{ width: size, height: size }} title={`Voiceprint · band ${bandOverall.toFixed(1)}`}>
            <svg viewBox="0 0 64 64" className={styles.svg}>
                <circle cx="32" cy="32" r="30" className={styles.ring} />
                {pathD && <path d={pathD} className={styles.trace} />}
                {showBand && (
                    <text x="32" y="36" textAnchor="middle" className={styles.bandText}>
                        {bandOverall.toFixed(1)}
                    </text>
                )}
            </svg>
        </div>
    );
}
