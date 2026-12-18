import { auth } from '@/auth';
import HeaderHome from '@/components/layout/header.home';
import { sendRequest } from '@/utils/api';
import { redirect } from 'next/navigation';
import ProfileView, { type IProfile, type IRecommendations } from './profile.view';

export default async function ProfilePage() {
    const session = await auth();
    if (!session) {
        redirect('/auth/login');
    }

    const headers = { Authorization: `Bearer ${session.user?.access_token}` };
    const [profileRes, recommendationsRes] = await Promise.all([
        sendRequest<IBackendRes<IProfile>>({
            url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/personalization/profile`,
            method: 'GET',
            headers,
            nextOption: { cache: 'no-store' },
        }),
        sendRequest<IBackendRes<IRecommendations>>({
            url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/personalization/recommendations`,
            method: 'GET',
            headers,
            nextOption: { cache: 'no-store' },
        }),
    ]);

    return (
        <div>
            <HeaderHome />
            <ProfileView profile={profileRes?.data ?? null} recommendations={recommendationsRes?.data ?? null} />
        </div>
    );
}
