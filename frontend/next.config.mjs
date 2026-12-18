import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const securityHeaders = [
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    //only this site may use the microphone (speaking practice)
    { key: 'Permissions-Policy', value: 'camera=(), geolocation=(), microphone=(self)' },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
    poweredByHeader: false,
    headers: async () => [{ source: '/:path*', headers: securityHeaders }],
    eslint: { ignoreDuringBuilds: true },
    optimizePackageImports: ['antd', '@ant-design/icons'],
    experimental: {
        serverActions: { bodySizeLimit: '12mb' },
    },
};

export default withNextIntl(nextConfig);
