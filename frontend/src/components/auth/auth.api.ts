import type { FormInstance } from 'antd';
import type { RuleObject } from 'antd/es/form';
import { sendRequest } from '@/utils/api';

export const authRequest = <T>(path: string, body: Record<string, string>) =>
    sendRequest<IBackendRes<T>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/auth/${path}`,
        method: 'POST',
        body,
    });

export const passwordRules = [
    { required: true, message: 'Vui lòng nhập mật khẩu' },
    { min: 6, message: 'Ít nhất 6 ký tự' },
    { max: 72, message: 'Tối đa 72 ký tự' },
];

export const confirmRule = ({ getFieldValue }: Pick<FormInstance, 'getFieldValue'>) => ({
    validator: (_: RuleObject, value: string) =>
        !value || getFieldValue('password') === value
            ? Promise.resolve()
            : Promise.reject(new Error('Mật khẩu nhập lại không khớp')),
});
