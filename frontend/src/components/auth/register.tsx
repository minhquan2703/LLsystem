'use client'

import { Button, Form, Input, notification } from 'antd';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useApiError } from '@/utils/api.error';
import AuthCard from './auth.card';
import { authRequest, confirmRule, passwordRules } from './auth.api';

interface IRegisterForm {
    name: string;
    email: string;
    password: string;
    confirmPassword: string;
}

const Register = () => {
    const router = useRouter();
    const apiError = useApiError();
    const [busy, setBusy] = useState(false);

    const onFinish = async ({ name, email, password }: IRegisterForm) => {
        setBusy(true);
        try {
            const res = await authRequest<{ id: string }>('register', { name, email, password });
            if (res?.data) {
                router.push(`/verify/${res.data.id}`);
                return;
            }
            notification.error({ message: apiError(res?.message) });
        } catch {
            notification.error({ message: apiError(null) });
        }
        setBusy(false);
    };

    return (
        <AuthCard title="Đăng ký" footer={<>Đã có tài khoản? <Link href="/auth/login">Đăng nhập</Link></>}>
            <Form layout="vertical" onFinish={onFinish} requiredMark={false}>
                <Form.Item label="Họ và tên" name="name" rules={[{ required: true, whitespace: true, message: 'Vui lòng nhập họ tên' }, { max: 80 }]}>
                    <Input autoComplete="name" />
                </Form.Item>
                <Form.Item label="Email" name="email" rules={[{ required: true, type: 'email', message: 'Email không hợp lệ' }]}>
                    <Input autoComplete="email" />
                </Form.Item>
                <Form.Item label="Mật khẩu" name="password" rules={passwordRules}>
                    <Input.Password autoComplete="new-password" />
                </Form.Item>
                <Form.Item label="Nhập lại mật khẩu" name="confirmPassword" dependencies={['password']} rules={[{ required: true, message: 'Vui lòng nhập lại mật khẩu' }, confirmRule]}>
                    <Input.Password autoComplete="new-password" />
                </Form.Item>
                <Button type="primary" htmlType="submit" block loading={busy}>Đăng ký</Button>
            </Form>
        </AuthCard>
    );
};

export default Register;
