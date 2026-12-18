'use client';

import { Flex, Typography } from 'antd';

interface IProps {
    title: string;
    actions?: React.ReactNode;
    filters?: React.ReactNode;
    children: React.ReactNode;
}

export default function AdminPage({ title, actions, filters, children }: IProps) {
    return (
        <>
            <Flex justify="space-between" align="center" wrap="wrap" gap={8} style={{ marginBottom: 16 }}>
                <Typography.Title level={3} style={{ margin: 0 }}>{title}</Typography.Title>
                {actions}
            </Flex>
            {filters && <Flex wrap="wrap" gap={8} style={{ marginBottom: 16 }}>{filters}</Flex>}
            {children}
        </>
    );
}
