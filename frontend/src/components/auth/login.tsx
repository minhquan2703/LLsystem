'use client'
import { Button, Form, Input, notification } from 'antd';
import Link from 'next/link';
import { authenticate } from '@/utils/actions';
import { useRouter } from 'next/navigation';
import ModalReactive from './modal.reactive';
import { useState } from 'react';
import ModalChangePassword from './modal.change.password';
import AuthCard from './auth.card';

const Login = () => {
    const router = useRouter();
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [userEmail, setUserEmail] = useState("");
    const [busy, setBusy] = useState(false);

    const [changePassword, setChangePassword] = useState(false);

    const onFinish = async (values: { username: string; password: string }) => {
        const { username, password } = values;
        setUserEmail("");
        setBusy(true);
        const res = await authenticate(username.trim(), password);

        if (res?.error) {
            setBusy(false);
            if (res?.code === 2) {
                setIsModalOpen(true);
                setUserEmail(username.trim().toLowerCase());
                return;
            }
            notification.error({ message: res.error });
        } else {
            router.push('/');
            router.refresh();
        }
    };

    return (
        <>
            <AuthCard title="Đăng nhập" footer={<>Chưa có tài khoản? <Link href="/auth/register">Đăng ký</Link></>}>
                <Form name="login" layout="vertical" onFinish={onFinish} requiredMark={false}>
                    <Form.Item label="Email" name="username" rules={[{ required: true, message: 'Vui lòng nhập email' }]}>
                        <Input autoComplete="email" />
                    </Form.Item>
                    <Form.Item label="Mật khẩu" name="password" rules={[{ required: true, message: 'Vui lòng nhập mật khẩu' }]}>
                        <Input.Password autoComplete="current-password" />
                    </Form.Item>
                    <Button type="primary" htmlType="submit" block loading={busy}>Đăng nhập</Button>
                    <Button type="link" block onClick={() => setChangePassword(true)}>Quên mật khẩu?</Button>
                </Form>
            </AuthCard>
            <ModalReactive
                isModalOpen={isModalOpen}
                setIsModalOpen={setIsModalOpen}
                userEmail={userEmail}
            />
            <ModalChangePassword
                isModalOpen={changePassword}
                setIsModalOpen={setChangePassword}
            />
        </>
    )
}

export default Login;