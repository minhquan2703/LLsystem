'use client';
import { Empty } from 'antd';
import { useTranslations } from 'next-intl';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import styles from './page.module.css';

interface Props {
    progress: ISpeakingProgressPoint[];
}

//thứ tự slot categorical cố định (blue, orange, aqua, yellow, magenta) — đã validate CVD trên nền giấy #fffdfa
const SERIES_COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4'];
const INK_MUTED = '#8c8478';
const GRIDLINE = 'var(--rule)';

export default function SpeakingProgress({ progress }: Props) {
    const translate = useTranslations('speaking');

    if (progress.length === 0) {
        return <Empty description={translate('progress_empty')} style={{ marginTop: 48 }} />;
    }

    const chartData = progress.map((point) => ({
        week: point.weekStart.slice(5),
        overall: point.avgOverall,
        fluency: point.avgFluency,
        lexical: point.avgLexical,
        grammar: point.avgGrammar,
        pronunciation: point.avgPronunciation,
    }));

    //overall là đường chủ đạo (đậm hơn), 4 tiêu chí thành phần mảnh hơn — phân cấp bằng độ dày, không chỉ bằng màu
    const lines = [
        { key: 'overall', name: translate('result_overall'), color: SERIES_COLORS[0], width: 2.5 },
        { key: 'fluency', name: translate('result_fluency'), color: SERIES_COLORS[1], width: 1.5 },
        { key: 'lexical', name: translate('result_lexical'), color: SERIES_COLORS[2], width: 1.5 },
        { key: 'grammar', name: translate('result_grammar'), color: SERIES_COLORS[3], width: 1.5 },
        { key: 'pronunciation', name: translate('result_pronunciation'), color: SERIES_COLORS[4], width: 1.5 },
    ];

    const axisStyle = { fontFamily: 'var(--font-mono)', fontSize: 11, fill: INK_MUTED };

    return (
        <section className={styles.sectionTight}>
            <p className={styles.sectionLabel}>{translate('progress_title')}</p>
            <ResponsiveContainer width="100%" height={340}>
                <LineChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
                    <CartesianGrid stroke={GRIDLINE} vertical={false} />
                    <XAxis dataKey="week" tick={axisStyle} tickLine={false} stroke={GRIDLINE} />
                    <YAxis
                        domain={[0, 9]}
                        ticks={[0, 3, 6, 9]}
                        tick={axisStyle}
                        tickLine={false}
                        axisLine={false}
                    />
                    <Tooltip
                        contentStyle={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: 12,
                            border: '1px solid var(--rule)',
                            borderRadius: 2,
                            boxShadow: 'none',
                        }}
                    />
                    <Legend wrapperStyle={{ fontFamily: 'var(--font-mono)', fontSize: 11, paddingTop: 8 }} />
                    {lines.map((line) => (
                        <Line
                            key={line.key}
                            type="monotone"
                            dataKey={line.key}
                            name={line.name}
                            stroke={line.color}
                            strokeWidth={line.width}
                            dot={{ r: 4, strokeWidth: 0, fill: line.color }}
                            activeDot={{ r: 5, stroke: 'var(--paper)', strokeWidth: 2 }}
                            connectNulls
                        />
                    ))}
                </LineChart>
            </ResponsiveContainer>
        </section>
    );
}
