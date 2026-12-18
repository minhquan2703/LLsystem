import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import HeaderHome from '@/components/layout/header.home';
import { sendRequest } from '@/utils/api';
import AccountView from './account.view';

export default async function AccountPage() {
    const session = await auth();
    if (!session) {
        redirect('/auth/login');
    }
    const res = await sendRequest<IBackendRes<IUser>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/account`,
        method: 'GET',
        headers: { Authorization: `Bearer ${session.user.access_token}` },
        nextOption: { cache: 'no-store' },
    });
    const sessions = await sendRequest<IBackendRes<IUserSession[]>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/account/sessions`,
        method: 'GET',
        headers: { Authorization: `Bearer ${session.user.access_token}` },
        nextOption: { cache: 'no-store' },
    });
    return (
        <>
            <HeaderHome />
            {res?.data && <AccountView user={res.data} sessions={sessions?.data ?? []} />}
        </>
    );
}
