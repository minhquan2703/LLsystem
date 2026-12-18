'use client';

import { Card, Col, Flex, Row, Spin, Statistic, Table, Tooltip } from 'antd';
import Link from 'next/link';
import AdminPage from './admin.page';
import { useAdminData } from './admin.api';
import styles from './overview.module.css';

interface IStats {
    totals: Record<string, number>;
    activity: { day: string; speaking: number; vocab: number; dictation: number }[];
}

const TILES = [
    { key: 'users', label: 'Người dùng', href: '/dashboard/user' },
    { key: 'activeUsers', label: 'Đang hoạt động', href: '/dashboard/user' },
    { key: 'newUsers', label: 'Mới trong 7 ngày', href: '/dashboard/user' },
    { key: 'speakingAttempts', label: 'Bài nói đã chấm' },
    { key: 'vocabSessions', label: 'Phiên từ vựng' },
    { key: 'dictationSessions', label: 'Lượt nghe chép' },
    { key: 'questions', label: 'Câu hỏi nói', href: '/dashboard/speaking' },
    { key: 'senses', label: 'Nghĩa từ', href: '/dashboard/vocabulary' },
    { key: 'lessons', label: 'Bài nghe đang mở', href: '/dashboard/listening' },
    { key: 'failedJobs', label: 'Tác vụ lỗi', href: '/dashboard/jobs' },
];

const SERIES = [
    { key: 'speaking', label: 'Luyện nói', className: styles.speaking },
    { key: 'vocab', label: 'Từ vựng', className: styles.vocab },
    { key: 'dictation', label: 'Nghe chép', className: styles.dictation },
] as const;

const shortDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

export default function Overview() {
    const { data, loading } = useAdminData<IStats>('admin/stats');
    const activity = data?.activity ?? [];
    const max = Math.max(1, ...activity.map((row) => row.speaking + row.vocab + row.dictation));

    return (
        <AdminPage title="Tổng quan">
            <Spin spinning={loading}>
                <Row gutter={[12, 12]}>
                    {TILES.map((tile) => {
                        const card = (
                            <Card size="small" hoverable={!!tile.href}>
                                <Statistic title={tile.label} value={data?.totals[tile.key] ?? '—'} />
                            </Card>
                        );
                        return (
                            <Col key={tile.key} xs={12} md={8} xl={6}>
                                {tile.href ? <Link href={tile.href}>{card}</Link> : card}
                            </Col>
                        );
                    })}
                </Row>
                <Card
                    size="small"
                    title="Hoạt động 14 ngày"
                    style={{ marginTop: 16 }}
                    extra={
                        <Flex gap={12} wrap="wrap">
                            {SERIES.map((series) => (
                                <span key={series.key} className={styles.legend}>
                                    <i className={series.className} />
                                    {series.label}
                                </span>
                            ))}
                        </Flex>
                    }
                >
                    <div className={styles.chart}>
                        {activity.map((row) => {
                            const total = row.speaking + row.vocab + row.dictation;
                            return (
                                <Tooltip
                                    key={row.day}
                                    title={`${shortDay(row.day)}: ${SERIES.map((s) => `${s.label} ${row[s.key]}`).join(' · ')}`}
                                >
                                    <div className={styles.column} tabIndex={0}>
                                        <span className={styles.total}>{total || ''}</span>
                                        <div className={styles.track}>
                                            {SERIES.map((series) =>
                                                row[series.key] ? (
                                                    <div key={series.key} className={`${styles.bar} ${series.className}`} style={{ height: `${(row[series.key] / max) * 100}%` }} />
                                                ) : null,
                                            )}
                                        </div>
                                        <span className={styles.day}>{shortDay(row.day)}</span>
                                    </div>
                                </Tooltip>
                            );
                        })}
                    </div>
                    <details className={styles.table}>
                        <summary>Xem bảng số liệu</summary>
                        <Table
                            size="small"
                            pagination={false}
                            rowKey="day"
                            dataSource={activity}
                            columns={[
                                { title: 'Ngày', dataIndex: 'day', render: shortDay },
                                ...SERIES.map((series) => ({ title: series.label, dataIndex: series.key })),
                            ]}
                        />
                    </details>
                </Card>
            </Spin>
        </AdminPage>
    );
}
