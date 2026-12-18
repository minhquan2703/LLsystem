'use client'

import { Button, Form, Input, Modal, notification, Result } from 'antd';
import { useState } from 'react';
import { useApiError } from '@/utils/api.error';
import { authRequest, confirmRule, passwordRules } from './auth.api';

interface IProps {
    isModalOpen: boolean;
    setIsModalOpen: (open: boolean) => void;
}

const ModalChangePassword = ({ isModalOpen, setIsModalOpen }: IProps) => {
    const [email, setEmail] = useState('');
    const [done, setDone] = useState(false);
    const [busy, setBusy] = useState(false);
    const apiError = useApiError();

    const close = () => {
        setIsModalOpen(false);
        setEmail('');
        setDone(false);
    };

    const run = async (work: () => Promise<void>) => {
        setBusy(true);
        try {
            await work();
        } catch {
            notification.error({ message: apiError(null) });
        }
        setBusy(false);
    };

    const sendCode = (values: { email: string }) => run(async () => {
        const res = await authRequest<{ email: string }>('retry-password', { email: values.email });
        if (res?.data) {
            setEmail(res.data.email);
        } else {
            notification.error({ message: apiError(res?.message) });
        }
    });

    const reset = (values: { code: string; password: string; confirmPassword: string }) => run(async () => {
        const res = await authRequest('change-password', { ...values, email });
        if (res?.data) {
            setDone(true);
        } else {
            notification.error({ message: apiError(res?.message) });
        }
    });

    return (
        <Modal title="Quên mật khẩu" open={isModalOpen} onCancel={close} maskClosable={false} footer={null} destroyOnClose>
            {done ? (
                <Result status="success" title="Đã đổi mật khẩu, hãy đăng nhập lại" extra={<Button type="primary" onClick={close}>Đóng</Button>} />
            ) : email ? (
                <Form key="reset" name="reset-password" layout="vertical" onFinish={reset} requiredMark={false}>
                    <Form.Item label={`Nhập mã 6 số gửi tới ${email}`} name="code" rules={[{ required: true, len: 6, message: 'Mã gồm 6 chữ số' }]}>
                        <Input.OTP length={6} size="large" />
                    </Form.Item>
                    <Form.Item label="Mật khẩu mới" name="password" rules={passwordRules}>
                        <Input.Password autoComplete="new-password" />
                    </Form.Item>
                    <Form.Item label="Nhập lại mật khẩu mới" name="confirmPassword" dependencies={['password']} rules={[{ required: true, message: 'Vui lòng nhập lại mật khẩu' }, confirmRule]}>
                        <Input.Password autoComplete="new-password" />
                    </Form.Item>
                    <Button type="primary" htmlType="submit" block loading={busy}>Đổi mật khẩu</Button>
                </Form>
            ) : (
                <Form key="email" name="forgot-password" layout="vertical" onFinish={sendCode} requiredMark={false}>
                    <Form.Item label="Email tài khoản" name="email" rules={[{ required: true, type: 'email', message: 'Email không hợp lệ' }]}>
                        <Input autoComplete="email" />
                    </Form.Item>
                    <Button type="primary" htmlType="submit" block loading={busy}>Gửi mã</Button>
                </Form>
            )}
        </Modal>
    );
};

export default ModalChangePassword;
