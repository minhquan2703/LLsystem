'use client';

import { DeleteOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Form, Input, InputNumber, Modal, Popconfirm, Select, Space, Table, Tag } from 'antd';
import { useState } from 'react';
import AdminPage from './admin.page';
import { useHasMounted } from '@/utils/customHook';
import { IPaged, useAdminData, useAdminMutation } from './admin.api';

interface IQuestion {
    id: number;
    part: number;
    topic: string;
    questionText: string;
    cueCardPoints: string[] | null;
    orderIndex: number;
}

interface IQuery {
    [key: string]: string | number | undefined;
    search?: string;
    part?: number;
    current: number;
    pageSize: number;
}

interface IQuestionForm {
    part: number;
    topic: string;
    questionText: string;
    cueCardPoints?: string;
    orderIndex?: number;
}

const PARTS = [1, 2, 3].map((part) => ({ value: part, label: `Part ${part}` }));

export default function Questions() {
    const [query, setQuery] = useState<IQuery>({ current: 1, pageSize: 10 });
    const { data, loading, reload } = useAdminData<IPaged<IQuestion>>('admin/speaking-questions', query);
    const mutate = useAdminMutation();
    const [editing, setEditing] = useState<IQuestion | 'new' | null>(null);
    const [saving, setSaving] = useState(false);
    const [form] = Form.useForm();
    const mounted = useHasMounted();
    const part = Form.useWatch('part', form);

    const filter = (patch: Partial<IQuery>) => setQuery((previous) => ({ ...previous, ...patch, current: 1 }) as IQuery);

    const open = (question: IQuestion | 'new') => {
        form.resetFields();
        if (question !== 'new') {
            form.setFieldsValue({ ...question, cueCardPoints: question.cueCardPoints?.join('\n') ?? '' });
        }
        setEditing(question);
    };

    const submit = async (values: IQuestionForm) => {
        setSaving(true);
        const body = {
            part: values.part,
            topic: values.topic,
            questionText: values.questionText,
            orderIndex: values.orderIndex ?? 0,
            cueCardPoints: (values.cueCardPoints ?? '').split('\n'),
        };
        const ok = editing === 'new'
            ? await mutate('admin/speaking-questions', 'POST', body)
            : await mutate(`admin/speaking-questions/${(editing as IQuestion).id}`, 'PATCH', body);
        setSaving(false);
        if (ok) {
            setEditing(null);
            await reload();
        }
    };

    return (
        <AdminPage
            title="Câu hỏi nói"
            actions={<Button type="primary" icon={<PlusOutlined />} onClick={() => open('new')}>Thêm</Button>}
            filters={
                <>
                    <Input.Search placeholder="Chủ đề hoặc nội dung" allowClear style={{ maxWidth: 300 }} onSearch={(search) => filter({ search: search || undefined })} />
                    <Select placeholder="Part" allowClear style={{ width: 120 }} options={PARTS} onChange={(value) => filter({ part: value })} />
                </>
            }
        >
            <Table<IQuestion>
                rowKey="id"
                loading={loading}
                dataSource={data?.results ?? []}
                scroll={{ x: 700 }}
                pagination={{ current: query.current, pageSize: query.pageSize, total: data?.meta.total ?? 0, showSizeChanger: true }}
                onChange={(page) => setQuery((previous) => ({ ...previous, current: page.current ?? 1, pageSize: page.pageSize ?? 10 }))}
                columns={[
                    { title: 'Part', dataIndex: 'part', width: 70, render: (value: number) => <Tag>{value}</Tag> },
                    { title: 'Chủ đề', dataIndex: 'topic', width: 160 },
                    { title: 'Câu hỏi', dataIndex: 'questionText' },
                    {
                        title: '',
                        width: 100,
                        render: (_, question) => (
                            <Space size={4}>
                                <Button size="small" aria-label="Sửa" icon={<EditOutlined />} onClick={() => open(question)} />
                                <Popconfirm
                                    title="Xóa câu hỏi?"
                                    onConfirm={async () => {
                                        if (await mutate(`admin/speaking-questions/${question.id}`, 'DELETE', undefined, 'Đã xóa')) await reload();
                                    }}
                                    okText="Xóa"
                                    cancelText="Hủy"
                                >
                                    <Button size="small" danger aria-label="Xóa" icon={<DeleteOutlined />} />
                                </Popconfirm>
                            </Space>
                        ),
                    },
                ]}
            />
            <Modal
                title={editing === 'new' ? 'Thêm câu hỏi' : 'Sửa câu hỏi'}
                open={editing !== null}
                onCancel={() => setEditing(null)}
                onOk={() => form.submit()}
                confirmLoading={saving}
                okText="Lưu"
                cancelText="Hủy"
                maskClosable={false}
                forceRender={mounted}
            >
                <Form form={form} layout="vertical" onFinish={submit}>
                    <Form.Item label="Part" name="part" initialValue={1}>
                        <Select options={PARTS} />
                    </Form.Item>
                    <Form.Item label="Chủ đề" name="topic" rules={[{ required: true, whitespace: true, message: 'Không được để trống' }]}>
                        <Input maxLength={100} />
                    </Form.Item>
                    <Form.Item label="Câu hỏi" name="questionText" rules={[{ required: true, whitespace: true, message: 'Không được để trống' }]}>
                        <Input.TextArea rows={3} maxLength={1000} />
                    </Form.Item>
                    <Form.Item label="Gợi ý trên thẻ, mỗi dòng một ý" name="cueCardPoints" hidden={part !== 2}>
                        <Input.TextArea rows={4} />
                    </Form.Item>
                    <Form.Item label="Thứ tự" name="orderIndex" initialValue={0}>
                        <InputNumber min={0} />
                    </Form.Item>
                </Form>
            </Modal>
        </AdminPage>
    );
}
