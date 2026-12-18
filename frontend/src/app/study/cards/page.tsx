import { auth } from '@/auth';
import HeaderHome from '@/components/layout/header.home';
import { sendRequest } from '@/utils/api';
import { redirect } from 'next/navigation';
import CardsView from './cards.view';

export default async function CardsPage({ searchParams }: { searchParams: { kind?: string } }) {
    const session = await auth();
    if (!session) {
        redirect('/auth/login');
    }

    const kind = searchParams.kind === 'new' ? 'new' : 'review';
    const response = await sendRequest<IBackendRes<IEnglishWordSense[]>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/study/cards`,
        method: 'GET',
        queryParams: { kind },
        headers: { Authorization: `Bearer ${session.user?.access_token}` },
        nextOption: { cache: 'no-store' },
    });

    return (
        <div>
            <HeaderHome />
            <CardsView key={kind} kind={kind} cards={response?.data ?? []} />
        </div>
    );
}
