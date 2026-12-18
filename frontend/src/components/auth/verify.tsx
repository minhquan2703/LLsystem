'use client'

import { Button, Form, Input, message, notification } from 'antd';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useApiError } from '@/utils/api.error';
import AuthCard from './auth.card';
import { authRequest } from './auth.api';

const Verify = ({ id }: { id: string }) => {
    const router = useRouter();
    const apiError = useApiError();
    const [busy, setBusy] = useState(false);

    const onFinish = async ({ code }: { code: string }) => {
        setBusy(true);
        try {
            const res = await authRequest('check-code', { _id: id, code });
            if (res?.data) {
                message.success('Đã kích hoạt tài khoản');
                router.push('/auth/login');
                return;
            }
            notification.error({ message: apiError(res?.message) });
        } catch {
            notification.error({ message: apiError(null) });
        }
        setBusy(false);
    };

    return (
        <AuthCard title="Kích hoạt tài khoản" footer={<>Mã hết hạn? <Link href="/auth/login">Đăng nhập để nhận mã mới</Link></>}>
            <Form layout="vertical" onFinish={onFinish} requiredMark={false}>
                <Form.Item label="Nhập mã 6 số trong email" name="code" rules={[{ required: true, len: 6, message: 'Mã gồm 6 chữ số' }]}>
                    <Input.OTP length={6} size="large" />
                </Form.Item>
                <Button type="primary" htmlType="submit" block loading={busy}>Kích hoạt</Button>
            </Form>
        </AuthCard>
    );
};

export default Verify;
