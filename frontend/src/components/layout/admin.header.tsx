'use client'
import { AdminContext } from '@/library/admin.context';
import { ThemeToggle } from '@/library/theme.context';
import { MenuFoldOutlined, MenuUnfoldOutlined } from '@ant-design/icons';
import { Button, Flex, Layout, Typography } from 'antd';
import type { Session } from 'next-auth';
import { signOut } from 'next-auth/react';
import Link from 'next/link';
import { useContext } from 'react';

const AdminHeader = ({ session }: { session: Session | null }) => {
    const { Header } = Layout;
    const { collapseMenu, setCollapseMenu } = useContext(AdminContext)!;

    return (
        <Header
            style={{
                padding: '0 16px 0 0',
                display: 'flex',
                background: 'var(--surface-soft)',
                justifyContent: 'space-between',
                alignItems: 'center',
            }}
        >
            <Button
                type="text"
                aria-label="Ẩn hiện menu"
                icon={collapseMenu ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
                onClick={() => setCollapseMenu(!collapseMenu)}
                style={{ fontSize: 16, width: 64, height: 64 }}
            />
            <Flex align="center" gap={8} style={{ minWidth: 0 }}>
                <Typography.Text ellipsis type="secondary">{session?.user?.email}</Typography.Text>
                <ThemeToggle />
                <Link href="/">
                    <Button size="small">Trang học</Button>
                </Link>
                <Button size="small" onClick={() => signOut({ callbackUrl: '/' })}>Đăng xuất</Button>
            </Flex>
        </Header>
    );
}

export default AdminHeader;
