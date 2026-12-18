'use client'
import Layout from 'antd/es/layout'
import Menu from 'antd/es/menu'
import {
    AppstoreOutlined,
    AudioOutlined,
    CustomerServiceOutlined,
    ReadOutlined,
    SyncOutlined,
    TeamOutlined,
} from '@ant-design/icons'
import { useContext } from 'react'
import { usePathname } from 'next/navigation'
import { AdminContext } from '@/library/admin.context'
import Link from 'next/link'

const PAGES = [
    { href: '/dashboard', label: 'Tổng quan', icon: <AppstoreOutlined /> },
    { href: '/dashboard/user', label: 'Người dùng', icon: <TeamOutlined /> },
    { href: '/dashboard/speaking', label: 'Câu hỏi nói', icon: <AudioOutlined /> },
    { href: '/dashboard/vocabulary', label: 'Từ vựng', icon: <ReadOutlined /> },
    { href: '/dashboard/listening', label: 'Bài nghe', icon: <CustomerServiceOutlined /> },
    { href: '/dashboard/jobs', label: 'Hàng đợi', icon: <SyncOutlined /> },
]

const AdminSideBar = () => {
    const { Sider } = Layout
    const { collapseMenu, setCollapseMenu } = useContext(AdminContext)!
    const pathname = usePathname()

    return (
        <Sider
            collapsed={collapseMenu}
            breakpoint="md"
            collapsedWidth={0}
            trigger={null}
            style={{ overflow: 'hidden' }}
            onBreakpoint={(broken) => {
                if (broken) {
                    setCollapseMenu(true);
                }
            }}
        >
            <Menu
                mode="inline"
                theme="dark"
                selectedKeys={[pathname]}
                items={PAGES.map((page) => ({ key: page.href, icon: page.icon, label: <Link href={page.href}>{page.label}</Link> }))}
                style={{ height: '100%', minHeight: '100vh' }}
            />
        </Sider>
    )
}

export default AdminSideBar
