import { auth } from '@/auth';
import SessionEnded from '@/components/layout/session.ended';
import { sendRequest } from '@/utils/api';
import AdminContent from '@/components/layout/admin.content';
import AdminFooter from '@/components/layout/admin.footer';
import AdminHeader from '@/components/layout/admin.header';
import AdminSideBar from '@/components/layout/admin.sidebar';
import { AdminContextProvider } from '@/library/admin.context';

const AdminLayout = async ({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) => {

    const session = await auth()
    const account = await sendRequest<IBackendRes<IUser>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/account`,
        method: 'GET',
        headers: { Authorization: `Bearer ${session?.user?.access_token}` },
        nextOption: { cache: 'no-store' },
    })

    return (
        <AdminContextProvider>
            {Number(account?.statusCode) === 401 && <SessionEnded />}
            <div style={{ display: "flex" }}>
                <div className='left-side'>
                    <AdminSideBar />
                </div>
                <div className='right-side' style={{ flex: 1 }}>
                    <AdminHeader session={session} />
                    <AdminContent>
                        {children}
                    </AdminContent>
                    <AdminFooter />
                </div>
            </div>
        </AdminContextProvider>
    )
}

export default AdminLayout