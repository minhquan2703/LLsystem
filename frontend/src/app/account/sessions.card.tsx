'use client';

import { Button, Card, List, message, Tag } from 'antd';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { handleRevokeSessionAction } from '@/utils/actions';
import { useApiError } from '@/utils/api.error';

//order matters: Edge and Opera also contain "Chrome", and Chrome contains "Safari"
const BROWSERS = [['Edg/', 'Edge'], ['OPR/', 'Opera'], ['Firefox/', 'Firefox'], ['Chrome/', 'Chrome'], ['Safari/', 'Safari']];
const SYSTEMS = [['Windows', 'Windows'], ['Android', 'Android'], ['iPhone', 'iPhone'], ['iPad', 'iPad'], ['Mac OS', 'macOS'], ['Linux', 'Linux']];

const nameOf = (agent: string, list: string[][]) => list.find(([mark]) => agent.includes(mark))?.[1];

export default function SessionsCard({ sessions }: { sessions: IUserSession[] }) {
    const translate = useTranslations('account');
    const apiError = useApiError();
    const router = useRouter();
    const [busy, setBusy] = useState('');

    const revoke = async (id?: string) => {
        setBusy(id ?? 'all');
        const res = await handleRevokeSessionAction(id);
        setBusy('');
        if (res?.data) {
            router.refresh();
        } else {
            message.error(apiError(res?.message));
        }
    };

    const label = (agent: string | null) => {
        if (agent?.startsWith('Dart/')) return translate('app_device');
        const parts = agent ? [nameOf(agent, BROWSERS), nameOf(agent, SYSTEMS)].filter(Boolean) : [];
        return parts.join(' · ') || translate('unknown_device');
    };

    return (
        <Card
            title={translate('devices')}
            extra={sessions.length > 1 && (
                <Button size="small" loading={busy === 'all'} onClick={() => revoke()}>{translate('sign_out_others')}</Button>
            )}
        >
            <List
                dataSource={sessions}
                renderItem={(item) => (
                    <List.Item
                        actions={item.current
                            ? [<Tag key="current" color="blue">{translate('this_device')}</Tag>]
                            : [<Button key="out" size="small" danger loading={busy === item.id} onClick={() => revoke(item.id)}>{translate('sign_out_device')}</Button>]}
                    >
                        <List.Item.Meta title={label(item.userAgent)} description={new Date(item.lastUsedAt).toLocaleString('vi-VN')} />
                    </List.Item>
                )}
            />
        </Card>
    );
}
