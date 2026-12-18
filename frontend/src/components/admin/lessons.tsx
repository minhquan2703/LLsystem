'use client';

import { EditOutlined, UnorderedListOutlined } from '@ant-design/icons';
import { Button, Drawer, Form, Input, Modal, Space, Switch, Table } from 'antd';
import { useState } from 'react';
import AdminPage from './admin.page';
import { useHasMounted } from '@/utils/customHook';
import { useAdminData, useAdminMutation } from './admin.api';

interface ILesson {
    id: number;
    title: string;
    section: number;
    status: 'draft' | 'published';
    durationMs: number;
    segmentCount: number;
    sessionCount: number;
    completedCount: number;
    averageAccuracy: number | null;
}

interface ISegment {
    id: number;
    idx: number;
    speaker: string | null;
    text: string;
}

const minutes = (ms: number) => {
    const seconds = Math.round(ms / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

function Segments({ lesson, onClose }: { lesson: ILesson; onClose: () => void }) {
    const { data, loading } = useAdminData<ISegment[]>(`admin/lessons/${lesson.id}/segments`);
    return (
        <Drawer title={lesson.title} open onClose={onClose} width={720}>
            <Table<ISegment>
                rowKey="id"
                size="small"
                loading={loading}
                dataSource={data ?? []}
                pagination={false}
                columns={[
                    { title: 'Câu', dataIndex: 'idx', width: 60, render: (idx: number) => idx + 1 },
                    { title: 'Người nói', dataIndex: 'speaker', width: 110 },
                    { title: 'Nội dung', dataIndex: 'text' },
                ]}
            />
        </Drawer>
    );
}

export default function Lessons() {
    const { data, loading, reload } = useAdminData<ILesson[]>('admin/lessons');
    const mutate = useAdminMutation();
    const [viewing, setViewing] = useState<ILesson | null>(null);
    const [renaming, setRenaming] = useState<ILesson | null>(null);
    const [form] = Form.useForm();
    const mounted = useHasMounted();

    const update = async (id: number, body: AdminBody) => {
        if (!(await mutate(`admin/lessons/${id}`, 'PATCH', body))) return false;
        await reload();
        return true;
    };

    return (
        <AdminPage title="Bài nghe">
            <Table<ILesson>
                rowKey="id"
                loading={loading}
                dataSource={data ?? []}
                scroll={{ x: 800 }}
                columns={[
                    { title: 'Tên bài', dataIndex: 'title' },
                    { title: 'Phần', dataIndex: 'section', width: 70 },
                    { title: 'Thời lượng', dataIndex: 'durationMs', width: 100, render: minutes },
                    { title: 'Số câu', dataIndex: 'segmentCount', width: 80 },
                    { title: 'Xong/lượt', width: 110, render: (_, lesson) => `${lesson.completedCount}/${lesson.sessionCount}` },
                    {
                        title: 'Chính xác',
                        dataIndex: 'averageAccuracy',
                        width: 100,
                        render: (value: number | null) => (value === null ? '—' : `${Math.round(value * 100)}%`),
                    },
                    {
                        title: 'Hiển thị',
                        width: 90,
                        render: (_, lesson) => (
                            <Switch
                                aria-label="Hiển thị"
                                checked={lesson.status === 'published'}
                                onChange={(checked) => void update(lesson.id, { status: checked ? 'published' : 'draft' })}
                            />
                        ),
                    },
                    {
                        title: '',
                        width: 90,
                        render: (_, lesson) => (
                            <Space size={4}>
                                <Button size="small" aria-label="Xem câu" icon={<UnorderedListOutlined />} onClick={() => setViewing(lesson)} />
                                <Button
                                    size="small"
                                    aria-label="Đổi tên"
                                    icon={<EditOutlined />}
                                    onClick={() => {
                                        form.setFieldsValue({ title: lesson.title });
                                        setRenaming(lesson);
                                    }}
                                />
                            </Space>
                        ),
                    },
                ]}
            />
            <Modal title="Đổi tên bài" open={!!renaming} onCancel={() => setRenaming(null)} onOk={() => form.submit()} okText="Lưu" cancelText="Hủy" forceRender={mounted}>
                <Form
                    form={form}
                    layout="vertical"
                    onFinish={async ({ title }) => {
                        if (renaming && (await update(renaming.id, { title }))) setRenaming(null);
                    }}
                >
                    <Form.Item label="Tên bài" name="title" rules={[{ required: true, whitespace: true, message: 'Không được để trống' }]}>
                        <Input maxLength={255} />
                    </Form.Item>
                </Form>
            </Modal>
            {viewing && <Segments lesson={viewing} onClose={() => setViewing(null)} />}
        </AdminPage>
    );
}
