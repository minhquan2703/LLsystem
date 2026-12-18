'use client'
import { useState } from 'react';
import { Button, Drawer, Space } from 'antd';
import { MenuOutlined } from '@ant-design/icons';
import Link from 'next/link';
import { signOut } from 'next-auth/react';
import { useTranslations } from 'next-intl';
import LocaleSwitcher from './locale.switcher';
import { ThemeToggle } from '@/library/theme.context';
import styles from './header.nav.module.css';

interface Props {
    isLoggedIn: boolean;
    userName: string;
    userRole: string;
}

export default function HeaderNavClient({
    isLoggedIn,
    userName,
    userRole,
}: Props) {
    const [drawerOpen, setDrawerOpen] = useState(false);
    const translate = useTranslations('nav');

    const closeDrawer = () => setDrawerOpen(false);

    return (
        <>
            <Space wrap className={styles.desktopNav}>
                <ThemeToggle />
                <LocaleSwitcher />
                {isLoggedIn ? (
                    <>
                        <Link href="/vocab-practice">
                            <Button size="small">{translate('vocab')}</Button>
                        </Link>
                        <Link href="/speaking">
                            <Button size="small">{translate('speaking')}</Button>
                        </Link>
                        <Link href="/listening">
                            <Button size="small">{translate('dictation')}</Button>
                        </Link>
                        <Link href="/profile">
                            <Button size="small">{translate('profile')}</Button>
                        </Link>
                        {userRole === 'ADMIN' && (
                            <Link href="/dashboard">
                                <Button size="small">{translate('dashboard')}</Button>
                            </Link>
                        )}
                        <Link href="/account">
                            <Button size="small">{translate('account')}</Button>
                        </Link>
                        <Button size="small" onClick={() => signOut({ callbackUrl: '/' })}>
                            {translate('logout')}
                        </Button>
                    </>
                ) : (
                    <>
                        <Link href="/auth/login">
                            <Button size="small">{translate('login')}</Button>
                        </Link>
                        <Link href="/auth/register">
                            <Button size="small" type="primary">{translate('register')}</Button>
                        </Link>
                    </>
                )}
            </Space>

            <div className={styles.mobileNav}>
                <ThemeToggle />
                <Button
                    type="text"
                    icon={<MenuOutlined style={{ fontSize: 20 }} />}
                    onClick={() => setDrawerOpen(true)}
                />
                <Drawer
                    title="LLsystem"
                    placement="right"
                    open={drawerOpen}
                    onClose={closeDrawer}
                    width={260}
                    styles={{ body: { padding: 20 } }}
                >
                    <div className={styles.drawerContent}>
                        {isLoggedIn ? (
                            <>
                                <div className={styles.drawerGreeting}>
                                    {translate('greeting')}, {userName}
                                </div>
                                <Link href="/vocab-practice" onClick={closeDrawer}>
                                    <Button block>{translate('vocab')}</Button>
                                </Link>
                                <Link href="/speaking" onClick={closeDrawer}>
                                    <Button block>{translate('speaking')}</Button>
                                </Link>
                                <Link href="/listening" onClick={closeDrawer}>
                                    <Button block>{translate('dictation')}</Button>
                                </Link>
                                <Link href="/profile" onClick={closeDrawer}>
                                    <Button block>{translate('profile')}</Button>
                                </Link>
                                {userRole === 'ADMIN' && (
                                    <Link href="/dashboard" onClick={closeDrawer}>
                                        <Button block>{translate('dashboard')}</Button>
                                    </Link>
                                )}
                                <div className={styles.drawerDivider} />
                                <LocaleSwitcher />
                                <Link href="/account" onClick={closeDrawer}>
                                    <Button block>{translate('account')}</Button>
                                </Link>
                                <Button block danger onClick={() => signOut({ callbackUrl: '/' })}>
                                    {translate('logout')}
                                </Button>
                            </>
                        ) : (
                            <>
                                <LocaleSwitcher />
                                <Link href="/auth/login" onClick={closeDrawer}>
                                    <Button block>{translate('login')}</Button>
                                </Link>
                                <Link href="/auth/register" onClick={closeDrawer}>
                                    <Button block type="primary">{translate('register')}</Button>
                                </Link>
                            </>
                        )}
                    </div>
                </Drawer>
            </div>
        </>
    );
}
