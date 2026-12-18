import { auth } from '@/auth';
import HeaderHome from '@/components/layout/header.home';
import { sendRequest } from '@/utils/api';
import { redirect } from 'next/navigation';
import ListeningHome from './listening.home';
import type { LessonListItem, ListeningProfile } from './listening.types';

export const dynamic = 'force-dynamic';

export default async function ListeningPage() {
    const session = await auth();

    if (!session) {
        redirect('/auth/login');
    }

    const headers = { Authorization: `Bearer ${session.user?.access_token}` };
    const [lessonsRes, profileRes] = await Promise.all([
        sendRequest<IBackendRes<LessonListItem[]>>({
            url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/listening/lessons`,
            method: 'GET',
            headers,
            queryParams: null,
            nextOption: { cache: 'no-store' },
        }),
        sendRequest<IBackendRes<ListeningProfile>>({
            url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/listening/profile`,
            method: 'GET',
            headers,
            queryParams: null,
            nextOption: { cache: 'no-store' },
        }),
    ]);

    return (
        <div>
            <HeaderHome />
            <ListeningHome lessons={lessonsRes?.data ?? []} profile={profileRes?.data ?? null} />
        </div>
    );
}
