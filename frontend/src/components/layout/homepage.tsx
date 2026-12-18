import { Button } from 'antd';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

export default async function HomePage() {
    const translate = await getTranslations('landing');

    return (
        <main style={{ maxWidth: 640, margin: '0 auto', padding: 'clamp(48px, 10vw, 96px) 20px', textAlign: 'center' }}>
            <h1 style={{ fontSize: 'clamp(28px, 5vw, 44px)', fontWeight: 700, lineHeight: 1.25, margin: '0 0 16px', color: 'var(--text)' }}>
                {translate('title')}
            </h1>
            <p style={{ fontSize: 16, color: 'var(--text-muted)', lineHeight: 1.75, margin: '0 0 32px' }}>{translate('desc')}</p>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
                <Link href="/auth/login">
                    <Button type="primary" size="large">{translate('login')}</Button>
                </Link>
                <Link href="/auth/register">
                    <Button size="large">{translate('register')}</Button>
                </Link>
            </div>
        </main>
    );
}
