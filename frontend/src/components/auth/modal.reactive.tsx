'use client'

import { Button, Form, Input, Modal, notification, Result } from 'antd';
import { useState } from 'react';
import { useApiError } from '@/utils/api.error';
import { authRequest } from './auth.api';

interface IProps {
    isModalOpen: boolean;
    setIsModalOpen: (open: boolean) => void;
    userEmail: string;
}

const ModalReactive = ({ isModalOpen, setIsModalOpen, userEmail }: IProps) => {
    const [userId, setUserId] = useState('');
    const [done, setDone] = useState(false);
    const [busy, setBusy] = useState(false);
    const apiError = useApiError();

    const close = () => {
        setIsModalOpen(false);
        setUserId('');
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

    const sendCode = () => run(async () => {
        const res = await authRequest<{ id: string }>('retry-active', { email: userEmail });
        if (res?.data) {
            setUserId(res.data.id);
        } else {
            notification.error({ message: apiError(res?.message) });
        }
    });

    const activate = ({ code }: { code: string }) => run(async () => {
        const res = await authRequest('check-code', { _id: userId, code });
        if (res?.data) {
            setDone(true);
        } else {
            notification.error({ message: apiError(res?.message) });
        }
    });

    return (
        <Modal title="Kích hoạt tài khoản" open={isModalOpen} onCancel={close} maskClosable={false} footer={null} destroyOnClose>
            {done ? (
                <Result status="success" title="Đã kích hoạt, hãy đăng nhập lại" extra={<Button type="primary" onClick={close}>Đóng</Button>} />
            ) : userId ? (
                <Form name="reactivate" layout="vertical" onFinish={activate} requiredMark={false}>
                    <Form.Item label={`Nhập mã 6 số gửi tới ${userEmail}`} name="code" rules={[{ required: true, len: 6, message: 'Mã gồm 6 chữ số' }]}>
                        <Input.OTP length={6} size="large" />
                    </Form.Item>
                    <Button type="primary" htmlType="submit" block loading={busy}>Kích hoạt</Button>
                    <Button type="link" block onClick={sendCode} disabled={busy}>Gửi lại mã</Button>
                </Form>
            ) : (
                <>
                    <p>Tài khoản {userEmail} chưa được kích hoạt.</p>
                    <Button type="primary" block onClick={sendCode} loading={busy}>Gửi mã kích hoạt</Button>
                </>
            )}
        </Modal>
    );
};

export default ModalReactive;
