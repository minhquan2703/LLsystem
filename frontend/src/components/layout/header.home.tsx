import { auth } from '@/auth';
import { sendRequest } from '@/utils/api';
import Link from 'next/link';
import HeaderNavClient from './header.nav.client';
import SessionEnded from './session.ended';

export default async function HeaderHome() {
    const session = await auth();

    let userProfile: IUser | null = null;
    let revoked = false;
    if (session?.user?._id) {
        const res = await sendRequest<IBackendRes<IUser>>({
            url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/account`,
            method: 'GET',
            headers: {
                Authorization: `Bearer ${session.user.access_token}`,
            },
            nextOption: {
                cache: 'no-store',
            },
        });
        userProfile = res?.data ?? null;
        revoked = Number(res?.statusCode) === 401;
    }

    return (
        <header style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '12px 24px',
            borderBottom: '1px solid var(--border)',
        }}>
            {revoked && <SessionEnded />}
            <Link href="/" style={{ fontWeight: 600, fontSize: 18, color: 'var(--text)', textDecoration: 'none' }}>
                LLsystem
            </Link>
            <HeaderNavClient
                isLoggedIn={!!session}
                userName={userProfile?.name ?? session?.user?.name ?? ''}
                userRole={session?.user?.role ?? ''}
            />
        </header>
    );
}
