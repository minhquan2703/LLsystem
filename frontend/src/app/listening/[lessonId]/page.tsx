import { auth } from '@/auth';
import HeaderHome from '@/components/layout/header.home';
import { notFound, redirect } from 'next/navigation';
import DictationPractice from '../dictation.practice';

export const dynamic = 'force-dynamic';

const MAX_INT32 = 2_147_483_647;

export default async function DictationPage({ params }: { params: { lessonId: string } }) {
    const session = await auth();

    if (!session) {
        redirect('/auth/login');
    }

    if (!/^\d+$/.test(params.lessonId)) {
        notFound();
    }
    const lessonId = Number(params.lessonId);
    if (lessonId < 1 || lessonId > MAX_INT32) {
        notFound();
    }

    return (
        <div>
            <HeaderHome />
            <DictationPractice lessonId={lessonId} />
        </div>
    );
}
