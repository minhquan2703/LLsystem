'use client';

import { ReloadOutlined } from '@ant-design/icons';
import { Button, Popconfirm, Select, Table, Tag } from 'antd';
import { useState } from 'react';
import AdminPage from './admin.page';
import { IPaged, useAdminData, useAdminMutation } from './admin.api';

interface IJob {
    id: number;
    type: string;
    status: 'pending' | 'processing' | 'done' | 'failed';
    attempts: number;
    maxAttempts: number;
    lastError: string | null;
    createdAt: string;
}

interface IQuery {
    [key: string]: string | number | undefined;
    status?: string;
    current: number;
    pageSize: number;
}

const STATUS = {
    pending: { label: 'Chờ', color: 'default' },
    processing: { label: 'Đang chạy', color: 'blue' },
    done: { label: 'Xong', color: 'green' },
    failed: { label: 'Lỗi', color: 'red' },
};

const TYPES: Record<string, string> = {
    'speaking.prosody': 'Phân tích ngữ điệu',
    'vocab.grade': 'Chấm từ vựng',
    'profile.speaking': 'Cập nhật hồ sơ nói',
    'profile.vocab': 'Cập nhật hồ sơ từ vựng',
};

export default function Jobs() {
    const [query, setQuery] = useState<IQuery>({ current: 1, pageSize: 20 });
    const { data, loading, reload } = useAdminData<IPaged<IJob>>('admin/jobs', query);
    const mutate = useAdminMutation();

    return (
        <AdminPage
            title="Hàng đợi"
            actions={
                <Popconfirm
                    title="Dọn các tác vụ đã xong?"
                    onConfirm={async () => {
                        if (await mutate('admin/jobs/done', 'DELETE', undefined, 'Đã dọn')) await reload();
                    }}
                    okText="Dọn"
                    cancelText="Hủy"
                >
                    <Button>Dọn tác vụ đã xong</Button>
                </Popconfirm>
            }
            filters={
                <>
                    <Select
                        placeholder="Trạng thái"
                        allowClear
                        style={{ width: 160 }}
                        options={Object.entries(STATUS).map(([value, { label }]) => ({ value, label }))}
                        onChange={(status) => setQuery((previous) => ({ ...previous, status, current: 1 }))}
                    />
                    <Button icon={<ReloadOutlined />} onClick={() => void reload()}>Tải lại</Button>
                </>
            }
        >
            <Table<IJob>
                rowKey="id"
                loading={loading}
                dataSource={data?.results ?? []}
                scroll={{ x: 800 }}
                pagination={{ current: query.current, pageSize: query.pageSize, total: data?.meta.total ?? 0 }}
                onChange={(page) => setQuery((previous) => ({ ...previous, current: page.current ?? 1 }))}
                columns={[
                    { title: '#', dataIndex: 'id', width: 70 },
                    { title: 'Loại', dataIndex: 'type', render: (type: string) => TYPES[type] ?? type },
                    { title: 'Trạng thái', dataIndex: 'status', width: 120, render: (status: IJob['status']) => <Tag color={STATUS[status].color}>{STATUS[status].label}</Tag> },
                    { title: 'Số lần', width: 80, render: (_, job) => `${job.attempts}/${job.maxAttempts}` },
                    { title: 'Lỗi', dataIndex: 'lastError', ellipsis: true },
                    { title: 'Tạo lúc', dataIndex: 'createdAt', width: 180, render: (value: string) => new Date(value).toLocaleString('vi-VN') },
                    {
                        title: '',
                        width: 100,
                        render: (_, job) =>
                            job.status === 'failed' && (
                                <Button
                                    size="small"
                                    onClick={async () => {
                                        if (await mutate(`admin/jobs/${job.id}/retry`, 'POST', undefined, 'Đã đưa lại vào hàng đợi')) await reload();
                                    }}
                                >
                                    Chạy lại
                                </Button>
                            ),
                    },
                ]}
            />
        </AdminPage>
    );
}
