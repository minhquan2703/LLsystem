import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { AntdRegistry } from '@ant-design/nextjs-registry';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import NextTopLoader from 'nextjs-toploader';
import '@/app/globals.css';
import NextAuthWrapper from '@/library/next.auth.wrapper';
import { AlertProvider } from '@/library/alert.context';
import { ThemeProvider } from '@/library/theme.context';
import { cookies } from 'next/headers';

const inter = Inter({ subsets: ['latin'] });

const themeScript = `(function(){try{var s=localStorage.getItem('theme');var m=s==='light'||s==='dark'?s:(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.dataset.theme=m;document.cookie='theme='+m+'; path=/; max-age=31536000; samesite=lax'}catch(e){}})()`;

export const metadata: Metadata = {
    title: 'LLsystem',
    description: 'Luyện tiếng Anh và IELTS',
};

export default async function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    const messages = await getMessages();
    const initialMode = cookies().get('theme')?.value === 'dark' ? 'dark' : 'light';

    return (
        <html lang="vi" data-theme={initialMode} suppressHydrationWarning>
            <head>
                <script dangerouslySetInnerHTML={{ __html: themeScript }} />
            </head>
            <body className={inter.className}>
                <NextTopLoader color="#1677ff" showSpinner={false} />
                <AntdRegistry>
                    <NextAuthWrapper>
                        <NextIntlClientProvider messages={messages}>
                            <ThemeProvider initialMode={initialMode}>
                                <AlertProvider>
                                    {children}
                                </AlertProvider>
                            </ThemeProvider>
                        </NextIntlClientProvider>
                    </NextAuthWrapper>
                </AntdRegistry>
            </body>
        </html>
    );
}
