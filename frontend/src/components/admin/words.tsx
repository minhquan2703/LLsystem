'use client';

import { DeleteOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Form, Input, Modal, Popconfirm, Select, Space, Table, Tag } from 'antd';
import { useState } from 'react';
import AdminPage from './admin.page';
import { useHasMounted } from '@/utils/customHook';
import { IPaged, useAdminData, useAdminMutation } from './admin.api';

interface ISense {
    id: number;
    pos: string | null;
    glossEn: string;
    glossVi: string | null;
    synonyms: string[];
    contextTags: string[];
    tier: 'obvious' | 'academic';
    exampleEn: string | null;
}

interface IWordRow {
    id: number;
    lemma: string;
    level: string | null;
    senses: ISense[];
}

interface IQuery {
    [key: string]: string | number | undefined;
    search?: string;
    current: number;
    pageSize: number;
}

type Editing = { kind: 'word' } | { kind: 'sense'; word: IWordRow; sense?: ISense };

const TIERS = [
    { value: 'obvious', label: 'Thông dụng' },
    { value: 'academic', label: 'Học thuật' },
];

const split = (value?: string) => (value ?? '').split(',').map((item) => item.trim()).filter(Boolean);

export default function Words() {
    const [query, setQuery] = useState<IQuery>({ current: 1, pageSize: 10 });
    const { data, loading, reload } = useAdminData<IPaged<IWordRow>>('admin/words', query);
    const mutate = useAdminMutation();
    const [editing, setEditing] = useState<Editing | null>(null);
    const [saving, setSaving] = useState(false);
    const [form] = Form.useForm();
    const mounted = useHasMounted();

    const open = (target: Editing) => {
        form.resetFields();
        if (target.kind === 'sense' && target.sense) {
            form.setFieldsValue({ ...target.sense, synonyms: target.sense.synonyms.join(', '), contextTags: target.sense.contextTags.join(', ') });
        }
        setEditing(target);
    };

    const submit = async (values: Record<string, string>) => {
        if (!editing) return;
        setSaving(true);
        const body = {
            pos: values.pos ?? '',
            glossEn: values.glossEn,
            glossVi: values.glossVi ?? '',
            synonyms: split(values.synonyms),
            contextTags: split(values.contextTags),
            tier: values.tier,
            exampleEn: values.exampleEn ?? '',
        };
        const save = () => {
            if (editing.kind === 'word') {
                return mutate('admin/words', 'POST', { ...body, lemma: values.lemma, level: values.level ?? '' });
            }
            return editing.sense
                ? mutate(`admin/senses/${editing.sense.id}`, 'PATCH', body)
                : mutate(`admin/words/${editing.word.id}/senses`, 'POST', body);
        };
        const ok = await save();
        setSaving(false);
        if (ok) {
            setEditing(null);
            await reload();
        }
    };

    const remove = async (path: string) => {
        if (await mutate(path, 'DELETE', undefined, 'Đã xóa')) await reload();
    };

    const title = !editing ? '' : editing.kind === 'word' ? 'Thêm từ' : `${editing.sense ? 'Sửa nghĩa' : 'Thêm nghĩa'}: ${editing.word.lemma}`;

    return (
        <AdminPage
            title="Từ vựng"
            actions={<Button type="primary" icon={<PlusOutlined />} onClick={() => open({ kind: 'word' })}>Thêm từ</Button>}
            filters={
                <Input.Search placeholder="Tìm từ" allowClear style={{ maxWidth: 280 }} onSearch={(search) => setQuery((previous) => ({ ...previous, search: search || undefined, current: 1 }))} />
            }
        >
            <Table<IWordRow>
                rowKey="id"
                loading={loading}
                dataSource={data?.results ?? []}
                pagination={{ current: query.current, pageSize: query.pageSize, total: data?.meta.total ?? 0, showSizeChanger: true }}
                onChange={(page) => setQuery((previous) => ({ ...previous, current: page.current ?? 1, pageSize: page.pageSize ?? 10 }))}
                expandable={{
                    expandedRowRender: (word) => (
                        <Table<ISense>
                            rowKey="id"
                            size="small"
                            pagination={false}
                            dataSource={word.senses}
                            scroll={{ x: 700 }}
                            columns={[
                                { title: 'Loại', dataIndex: 'pos', width: 80 },
                                { title: 'Nghĩa Anh', dataIndex: 'glossEn' },
                                { title: 'Nghĩa Việt', dataIndex: 'glossVi' },
                                { title: 'Đồng nghĩa', dataIndex: 'synonyms', render: (items: string[]) => items.join(', ') },
                                { title: 'Chủ đề', dataIndex: 'contextTags', render: (items: string[]) => items.map((item) => <Tag key={item}>{item}</Tag>) },
                                {
                                    title: '',
                                    width: 90,
                                    render: (_, sense) => (
                                        <Space size={4}>
                                            <Button size="small" aria-label="Sửa nghĩa" icon={<EditOutlined />} onClick={() => open({ kind: 'sense', word, sense })} />
                                            <Popconfirm title="Xóa nghĩa?" onConfirm={() => remove(`admin/senses/${sense.id}`)} okText="Xóa" cancelText="Hủy">
                                                <Button size="small" danger aria-label="Xóa nghĩa" icon={<DeleteOutlined />} />
                                            </Popconfirm>
                                        </Space>
                                    ),
                                },
                            ]}
                        />
                    ),
                }}
                columns={[
                    { title: 'Từ', dataIndex: 'lemma' },
                    { title: 'Trình độ', dataIndex: 'level', width: 100 },
                    { title: 'Số nghĩa', width: 100, render: (_, word) => word.senses.length },
                    {
                        title: '',
                        width: 90,
                        render: (_, word) => (
                            <Space size={4}>
                                <Button size="small" aria-label="Thêm nghĩa" icon={<PlusOutlined />} onClick={() => open({ kind: 'sense', word })} />
                                <Popconfirm title="Xóa từ và mọi nghĩa?" onConfirm={() => remove(`admin/words/${word.id}`)} okText="Xóa" cancelText="Hủy">
                                    <Button size="small" danger aria-label="Xóa từ" icon={<DeleteOutlined />} />
                                </Popconfirm>
                            </Space>
                        ),
                    },
                ]}
            />
            <Modal title={title} open={!!editing} onCancel={() => setEditing(null)} onOk={() => form.submit()} confirmLoading={saving} okText="Lưu" cancelText="Hủy" maskClosable={false} forceRender={mounted}>
                <Form form={form} layout="vertical" onFinish={submit}>
                    {editing?.kind === 'word' && (
                        <>
                            <Form.Item label="Từ" name="lemma" rules={[{ required: true, whitespace: true, message: 'Không được để trống' }]}>
                                <Input maxLength={80} />
                            </Form.Item>
                            <Form.Item label="Trình độ" name="level">
                                <Input maxLength={20} />
                            </Form.Item>
                        </>
                    )}
                    <Form.Item label="Loại từ" name="pos">
                        <Input maxLength={20} />
                    </Form.Item>
                    <Form.Item label="Nghĩa tiếng Anh" name="glossEn" rules={[{ required: true, whitespace: true, message: 'Không được để trống' }]}>
                        <Input.TextArea rows={2} />
                    </Form.Item>
                    <Form.Item label="Nghĩa tiếng Việt" name="glossVi">
                        <Input />
                    </Form.Item>
                    <Form.Item label="Từ đồng nghĩa, cách nhau bằng dấu phẩy" name="synonyms">
                        <Input />
                    </Form.Item>
                    <Form.Item label="Chủ đề, cách nhau bằng dấu phẩy" name="contextTags">
                        <Input />
                    </Form.Item>
                    <Form.Item label="Mức" name="tier" initialValue="obvious">
                        <Select options={TIERS} />
                    </Form.Item>
                    <Form.Item label="Câu ví dụ" name="exampleEn">
                        <Input.TextArea rows={2} />
                    </Form.Item>
                </Form>
            </Modal>
        </AdminPage>
    );
}
