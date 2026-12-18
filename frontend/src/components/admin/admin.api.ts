'use client';

import { message } from 'antd';
import { useCallback, useEffect, useRef, useState } from 'react';
import { handleAdminAction } from '@/utils/actions';
import { useApiError } from '@/utils/api.error';

export interface IPaged<T> {
    meta: { current: number; pageSize: number; pages: number; total: number };
    results: T[];
}

type Query = Record<string, string | number | undefined>;
type Method = 'POST' | 'PATCH' | 'DELETE';

export const useAdminData = <T,>(path: string, query: Query = {}) => {
    const apiError = useApiError();
    const errorRef = useRef(apiError);
    errorRef.current = apiError;
    const [data, setData] = useState<T | null>(null);
    const [loading, setLoading] = useState(true);
    const latest = useRef(0);
    const key = JSON.stringify(query);
    //reload() may be called from an old render, so always read the newest filter
    const keyRef = useRef(key);
    keyRef.current = key;

    const reload = useCallback(async () => {
        const request = ++latest.current;
        setLoading(true);
        try {
            const res = await handleAdminAction<T>(path, 'GET', undefined, JSON.parse(keyRef.current));
            if (request !== latest.current) return;
            if (res?.data !== undefined && res.data !== null) {
                setData(res.data);
            } else {
                message.error(errorRef.current(res?.message));
            }
        } catch {
            message.error(errorRef.current(null));
        }
        if (request === latest.current) setLoading(false);
    }, [path]);

    useEffect(() => {
        void reload();
    }, [reload, key]);

    return { data, loading, reload };
};

export const useAdminMutation = () => {
    const apiError = useApiError();

    return async (path: string, method: Method, body?: AdminBody, success = 'Đã lưu'): Promise<boolean> => {
        try {
            const res = await handleAdminAction(path, method, body);
            if (res?.statusCode && +res.statusCode < 300) {
                message.success(success);
                return true;
            }
            message.error(apiError(res?.message));
        } catch {
            message.error(apiError(null));
        }
        return false;
    };
};
