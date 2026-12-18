'use client';

import { useMessages } from 'next-intl';

export const useApiError = () => {
    const messages = useMessages() as { errors?: Record<string, string> };
    return (message?: string | string[] | null, fallback = 'Có lỗi xảy ra, vui lòng thử lại'): string => {
        const first = Array.isArray(message) ? message[0] : message;
        if (!first) {
            return fallback;
        }
        if (first.startsWith('ThrottlerException')) {
            return messages.errors?.TOO_MANY_REQUESTS ?? fallback;
        }
        return messages.errors?.[first] ?? first;
    };
};
