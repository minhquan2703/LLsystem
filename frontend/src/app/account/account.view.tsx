'use client';

import { Button, Card, Col, Form, Input, message, Row, Select, Switch, Typography } from 'antd';
import { signOut } from 'next-auth/react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { handleChangeOwnPasswordAction, handleUpdateAccountAction } from '@/utils/actions';
import { useApiError } from '@/utils/api.error';
import SessionsCard from './sessions.card';

const BANDS = Array.from({ length: 11 }, (_, i) => 4 + i * 0.5);
const CURRENT_BANDS = Array.from({ length: 13 }, (_, i) => 3 + i * 0.5);

interface IProfileForm {
    name: string;
    phone?: string;
    address?: string;
    targetBand?: number;
    currentBand?: number;
    reminderEnabled: boolean;
    examDate?: string;
    transLang: string;
}

interface IPasswordForm {
    currentPassword: string;
    password: string;
    confirmPassword: string;
}

export default function AccountView({ user, sessions }: { user: IUser; sessions: IUserSession[] }) {
    const translate = useTranslations('account');
    const apiError = useApiError();
    const router = useRouter();
    const [passwordForm] = Form.useForm<IPasswordForm>();
    const [saving, setSaving] = useState(false);
    const [changing, setChanging] = useState(false);

    const save = async (values: IProfileForm) => {
        setSaving(true);
        const res = await handleUpdateAccountAction({
            ...values,
            phone: values.phone ?? '',
            address: values.address ?? '',
            examDate: values.examDate ?? '',
            targetBand: values.targetBand ?? null,
            currentBand: values.currentBand ?? null,
        });
        setSaving(false);
        if (res?.data) {
            message.success(translate('save_success'));
            router.refresh();
        } else {
            message.error(apiError(res?.message));
        }
    };

    const changePassword = async (values: IPasswordForm) => {
        setChanging(true);
        const res = await handleChangeOwnPasswordAction(values);
        if (res?.data) {
            message.success(translate('password_done'));
            await signOut({ callbackUrl: '/auth/login' });
            return;
        }
        setChanging(false);
        message.error(apiError(res?.message));
    };

    const required = [{ required: true, message: translate('required') }];
    const lengthRules = [...required, { min: 6, max: 72, message: translate('password_length') }];

    return (
        <main style={{ maxWidth: 960, margin: '0 auto', padding: '24px 16px' }}>
            <Typography.Title level={2} style={{ marginBottom: 4 }}>{translate('title')}</Typography.Title>
            <Typography.Paragraph type="secondary">
                {translate('joined', { date: new Date(user.createdAt).toLocaleDateString('vi-VN') })}
            </Typography.Paragraph>
            <Row gutter={[16, 16]} align="top">
                <Col xs={24} md={14}>
                    <Card title={translate('profile')}>
                        <Form
                            layout="vertical"
                            onFinish={save}
                            requiredMark={false}
                            initialValues={{
                                name: user.name,
                                phone: user.phone ?? undefined,
                                address: user.address ?? undefined,
                                targetBand: user.targetBand ?? undefined,
                                currentBand: user.currentBand ?? undefined,
                                reminderEnabled: user.reminderEnabled,
                                examDate: user.examDate ?? undefined,
                                transLang: user.transLang === 'en' ? 'en' : 'vi',
                            }}
                        >
                            <Form.Item label={translate('email')}>
                                <Input value={user.email} disabled />
                            </Form.Item>
                            <Form.Item label={translate('name')} name="name" rules={[...required, { min: 2, max: 80, message: translate('required') }]}>
                                <Input autoComplete="name" />
                            </Form.Item>
                            <Row gutter={12}>
                                <Col xs={24} sm={12}>
                                    <Form.Item label={translate('phone')} name="phone" rules={[{ pattern: /^[0-9+ ().-]{8,20}$/, message: translate('phone_invalid') }]}>
                                        <Input autoComplete="tel" />
                                    </Form.Item>
                                </Col>
                                <Col xs={24} sm={12}>
                                    <Form.Item label={translate('trans_lang')} name="transLang">
                                        <Select options={[{ value: 'vi', label: translate('lang_vi') }, { value: 'en', label: translate('lang_en') }]} />
                                    </Form.Item>
                                </Col>
                                <Col xs={24} sm={12}>
                                    <Form.Item label={translate('current_band')} name="currentBand">
                                        <Select allowClear options={CURRENT_BANDS.map((band) => ({ value: band, label: band.toFixed(1) }))} />
                                    </Form.Item>
                                </Col>
                                <Col xs={24} sm={12}>
                                    <Form.Item label={translate('target_band')} name="targetBand">
                                        <Select allowClear options={BANDS.map((band) => ({ value: band, label: band.toFixed(1) }))} />
                                    </Form.Item>
                                </Col>
                                <Col xs={24} sm={12}>
                                    <Form.Item label={translate('exam_date')} name="examDate">
                                        <Input type="date" />
                                    </Form.Item>
                                </Col>
                            </Row>
                            <Form.Item label={translate('address')} name="address">
                                <Input autoComplete="street-address" maxLength={200} />
                            </Form.Item>
                            <Form.Item label={translate('reminder')} name="reminderEnabled" valuePropName="checked">
                                <Switch />
                            </Form.Item>
                            <Button type="primary" htmlType="submit" loading={saving}>{translate('save')}</Button>
                        </Form>
                    </Card>
                </Col>
                <Col xs={24} md={10}>
                    <Card title={translate('password')}>
                        <Form form={passwordForm} layout="vertical" onFinish={changePassword} requiredMark={false}>
                            <Form.Item label={translate('current_password')} name="currentPassword" rules={required}>
                                <Input.Password autoComplete="current-password" />
                            </Form.Item>
                            <Form.Item label={translate('new_password')} name="password" rules={lengthRules}>
                                <Input.Password autoComplete="new-password" />
                            </Form.Item>
                            <Form.Item
                                label={translate('confirm_password')}
                                name="confirmPassword"
                                dependencies={['password']}
                                rules={[
                                    ...required,
                                    ({ getFieldValue }) => ({
                                        validator: (_, value) =>
                                            !value || getFieldValue('password') === value
                                                ? Promise.resolve()
                                                : Promise.reject(new Error(translate('password_mismatch'))),
                                    }),
                                ]}
                            >
                                <Input.Password autoComplete="new-password" />
                            </Form.Item>
                            <Button htmlType="submit" loading={changing}>{translate('password')}</Button>
                        </Form>
                    </Card>
                </Col>
                <Col span={24}>
                    <SessionsCard sessions={sessions} />
                </Col>
            </Row>
        </main>
    );
}
