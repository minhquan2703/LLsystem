'use client';

import { DeleteOutlined, EditOutlined, EyeOutlined, LockOutlined, PlusOutlined, UnlockOutlined } from '@ant-design/icons';
import { Button, Descriptions, Drawer, Form, Input, Modal, Popconfirm, Select, Space, Table, Tag, Tooltip } from 'antd';
import { useState } from 'react';
import AdminPage from './admin.page';
import { useHasMounted } from '@/utils/customHook';
import { IPaged, useAdminData, useAdminMutation } from './admin.api';

interface IUserDetail extends IUser {
    activity: {
        speakingAttempts: number;
        speakingBand: number | null;
        vocabSessions: number;
        senses: number;
        dictationLessons: number;
        dictationAccuracy: number | null;
    };
}

interface IQuery {
    [key: string]: string | number | undefined;
    search?: string;
    role?: string;
    status?: string;
    current: number;
    pageSize: number;
}

const ROLES = [
    { value: 'USER', label: 'Người học' },
    { value: 'ADMIN', label: 'Quản trị' },
];

const STATUSES = [
    { value: 'active', label: 'Đang hoạt động' },
    { value: 'inactive', label: 'Chưa kích hoạt' },
    { value: 'locked', label: 'Đã khóa' },
];

const date = (value: string | null) => (value ? new Date(value).toLocaleString('vi-VN') : '—');

const statusTag = (user: IUser) => {
    if (user.isLocked) return <Tag color="red">Đã khóa</Tag>;
    return user.isActive ? <Tag color="green">Hoạt động</Tag> : <Tag>Chưa kích hoạt</Tag>;
};

function Detail({ id, onClose }: { id: string; onClose: () => void }) {
    const { data } = useAdminData<IUserDetail>(`users/${id}`);
    return (
        <Drawer title={data?.name ?? 'Người dùng'} open onClose={onClose} width={420} loading={!data}>
            {data && (
                <Descriptions column={1} size="small" bordered>
                    <Descriptions.Item label="Email">{data.email}</Descriptions.Item>
                    <Descriptions.Item label="Trạng thái">{statusTag(data)}</Descriptions.Item>
                    <Descriptions.Item label="Điện thoại">{data.phone ?? '—'}</Descriptions.Item>
                    <Descriptions.Item label="Địa chỉ">{data.address ?? '—'}</Descriptions.Item>
                    <Descriptions.Item label="Mục tiêu band">{data.targetBand ?? '—'}</Descriptions.Item>
                    <Descriptions.Item label="Ngày thi">{data.examDate ?? '—'}</Descriptions.Item>
                    <Descriptions.Item label="Tạo lúc">{date(data.createdAt)}</Descriptions.Item>
                    <Descriptions.Item label="Đăng nhập gần nhất">{date(data.lastLoginAt)}</Descriptions.Item>
                    <Descriptions.Item label="Bài nói">{data.activity.speakingAttempts}</Descriptions.Item>
                    <Descriptions.Item label="Band nói trung bình">{data.activity.speakingBand ?? '—'}</Descriptions.Item>
                    <Descriptions.Item label="Phiên từ vựng">{data.activity.vocabSessions}</Descriptions.Item>
                    <Descriptions.Item label="Nghĩa đang học">{data.activity.senses}</Descriptions.Item>
                    <Descriptions.Item label="Bài nghe đã xong">{data.activity.dictationLessons}</Descriptions.Item>
                    <Descriptions.Item label="Độ chính xác nghe">
                        {data.activity.dictationAccuracy === null ? '—' : `${Math.round(data.activity.dictationAccuracy * 100)}%`}
                    </Descriptions.Item>
                </Descriptions>
            )}
        </Drawer>
    );
}

export default function Users() {
    const [query, setQuery] = useState<IQuery>({ current: 1, pageSize: 10 });
    const { data, loading, reload } = useAdminData<IPaged<IUser>>('users', query);
    const mutate = useAdminMutation();
    const [editing, setEditing] = useState<IUser | 'new' | null>(null);
    const [viewing, setViewing] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [form] = Form.useForm();
    const mounted = useHasMounted();

    const filter = (patch: Partial<IQuery>) => setQuery((previous) => ({ ...previous, ...patch, current: 1 }) as IQuery);

    const open = (user: IUser | 'new') => {
        form.resetFields();
        if (user !== 'new') {
            form.setFieldsValue({
                name: user.name,
                phone: user.phone ?? '',
                address: user.address ?? '',
                role: user.role,
                isActive: user.isActive,
            });
        }
        setEditing(user);
    };

    const submit = async (values: AdminBody) => {
        setSaving(true);
        const ok = editing === 'new'
            ? await mutate('users', 'POST', values, 'Đã tạo tài khoản')
            : await mutate('users', 'PATCH', { ...values, id: (editing as IUser).id });
        setSaving(false);
        if (ok) {
            setEditing(null);
            await reload();
        }
    };

    const change = async (path: string, method: 'PATCH' | 'DELETE', body?: AdminBody) => {
        if (await mutate(path, method, body)) await reload();
    };

    return (
        <AdminPage
            title="Người dùng"
            actions={<Button type="primary" icon={<PlusOutlined />} onClick={() => open('new')}>Thêm</Button>}
            filters={
                <>
                    <Input.Search placeholder="Tên hoặc email" allowClear style={{ maxWidth: 280 }} onSearch={(search) => filter({ search: search || undefined })} />
                    <Select placeholder="Vai trò" allowClear style={{ width: 150 }} options={ROLES} onChange={(role) => filter({ role })} />
                    <Select placeholder="Trạng thái" allowClear style={{ width: 170 }} options={STATUSES} onChange={(status) => filter({ status })} />
                </>
            }
        >
            <Table<IUser>
                rowKey="id"
                loading={loading}
                dataSource={data?.results ?? []}
                scroll={{ x: 800 }}
                pagination={{ current: query.current, pageSize: query.pageSize, total: data?.meta.total ?? 0, showSizeChanger: true }}
                onChange={(page) => setQuery((previous) => ({ ...previous, current: page.current ?? 1, pageSize: page.pageSize ?? 10 }))}
                columns={[
                    { title: 'Họ và tên', dataIndex: 'name' },
                    { title: 'Email', dataIndex: 'email' },
                    { title: 'Vai trò', dataIndex: 'role', width: 110, render: (role: string) => (role === 'ADMIN' ? <Tag color="blue">Quản trị</Tag> : 'Người học') },
                    { title: 'Trạng thái', width: 130, render: (_, user) => statusTag(user) },
                    { title: 'Đăng nhập gần nhất', dataIndex: 'lastLoginAt', width: 180, render: date },
                    {
                        title: '',
                        width: 170,
                        render: (_, user) => (
                            <Space size={4}>
                                <Tooltip title="Chi tiết"><Button size="small" aria-label="Chi tiết" icon={<EyeOutlined />} onClick={() => setViewing(user.id)} /></Tooltip>
                                <Tooltip title="Sửa"><Button size="small" aria-label="Sửa" icon={<EditOutlined />} onClick={() => open(user)} /></Tooltip>
                                <Popconfirm
                                    title={user.isLocked ? 'Mở khóa tài khoản?' : 'Khóa tài khoản?'}
                                    onConfirm={() => change('users', 'PATCH', { id: user.id, isLocked: !user.isLocked })}
                                    okText="Đồng ý"
                                    cancelText="Hủy"
                                >
                                    <Button size="small" aria-label={user.isLocked ? 'Mở khóa' : 'Khóa'} icon={user.isLocked ? <UnlockOutlined /> : <LockOutlined />} />
                                </Popconfirm>
                                <Popconfirm
                                    title="Xóa tài khoản và toàn bộ dữ liệu học?"
                                    onConfirm={() => change(`users/${user.id}`, 'DELETE')}
                                    okText="Xóa"
                                    cancelText="Hủy"
                                    okButtonProps={{ danger: true }}
                                >
                                    <Button size="small" danger aria-label="Xóa" icon={<DeleteOutlined />} />
                                </Popconfirm>
                            </Space>
                        ),
                    },
                ]}
            />
            <Modal
                title={editing === 'new' ? 'Thêm người dùng' : 'Sửa người dùng'}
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
                    <Form.Item label="Họ và tên" name="name" rules={[{ required: true, min: 2, message: 'Ít nhất 2 ký tự' }]}>
                        <Input />
                    </Form.Item>
                    {editing === 'new' && (
                        <>
                            <Form.Item label="Email" name="email" rules={[{ required: true, type: 'email', message: 'Email không hợp lệ' }]}>
                                <Input autoComplete="off" />
                            </Form.Item>
                            <Form.Item label="Mật khẩu" name="password" rules={[{ required: true, min: 6, message: 'Ít nhất 6 ký tự' }]}>
                                <Input.Password autoComplete="new-password" />
                            </Form.Item>
                        </>
                    )}
                    <Form.Item label="Vai trò" name="role" initialValue="USER">
                        <Select options={ROLES} />
                    </Form.Item>
                    {editing !== 'new' && (
                        <Form.Item label="Kích hoạt" name="isActive">
                            <Select options={[{ value: true, label: 'Đã kích hoạt' }, { value: false, label: 'Chưa kích hoạt' }]} />
                        </Form.Item>
                    )}
                    <Form.Item label="Số điện thoại" name="phone">
                        <Input />
                    </Form.Item>
                    <Form.Item label="Địa chỉ" name="address">
                        <Input />
                    </Form.Item>
                </Form>
            </Modal>
            {viewing && <Detail id={viewing} onClose={() => setViewing(null)} />}
        </AdminPage>
    );
}
