'use client';

import { useCallback } from 'react';
import { useSearchParams } from 'next/navigation';

type Changes = Record<string, string | number | null>;

const buildUrl = (changes: Changes): string => {
    const url = new URL(window.location.href);
    Object.entries(changes).forEach(([key, value]) => {
        if (value === null) url.searchParams.delete(key);
        else url.searchParams.set(key, String(value));
    });
    return `${url.pathname}${url.search}`;
};

export function useUrlState() {
    const params = useSearchParams();

    const push = useCallback((changes: Changes) => {
        window.history.pushState({ llPushed: true }, '', buildUrl(changes));
    }, []);

    const replace = useCallback((changes: Changes) => {
        window.history.replaceState({ llPushed: Boolean(window.history.state?.llPushed) }, '', buildUrl(changes));
    }, []);

    const back = useCallback((fallback: Changes) => {
        if (window.history.state?.llPushed) window.history.back();
        else window.history.replaceState(null, '', buildUrl(fallback));
    }, []);

    return { params, push, replace, back };
}
