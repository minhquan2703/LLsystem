'use client';

import { MoonOutlined, SunOutlined } from '@ant-design/icons';
import { Button, ConfigProvider, theme } from 'antd';
import { useTranslations } from 'next-intl';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type ThemeMode = 'light' | 'dark';

const ThemeContext = createContext<{ mode: ThemeMode; toggle: () => void }>({ mode: 'light', toggle: () => {} });

const apply = (mode: ThemeMode) => {
    document.documentElement.dataset.theme = mode;
    document.cookie = `theme=${mode}; path=/; max-age=31536000; samesite=lax`;
};

export function ThemeProvider({ initialMode, children }: { initialMode: ThemeMode; children: React.ReactNode }) {
    const [mode, setMode] = useState<ThemeMode>(initialMode);

    useEffect(() => {
        const media = window.matchMedia('(prefers-color-scheme: dark)');
        const sync = () => {
            const saved = localStorage.getItem('theme');
            const next: ThemeMode = saved === 'light' || saved === 'dark' ? saved : media.matches ? 'dark' : 'light';
            apply(next);
            setMode(next);
        };
        sync();
        media.addEventListener('change', sync);
        window.addEventListener('storage', sync);
        return () => {
            media.removeEventListener('change', sync);
            window.removeEventListener('storage', sync);
        };
    }, []);

    const toggle = useCallback(() => {
        const next: ThemeMode = mode === 'dark' ? 'light' : 'dark';
        localStorage.setItem('theme', next);
        apply(next);
        setMode(next);
    }, [mode]);

    return (
        <ThemeContext.Provider value={{ mode, toggle }}>
            <ConfigProvider theme={{ algorithm: mode === 'dark' ? theme.darkAlgorithm : theme.defaultAlgorithm }}>
                {children}
            </ConfigProvider>
        </ThemeContext.Provider>
    );
}

export function ThemeToggle() {
    const { mode, toggle } = useContext(ThemeContext);
    const translate = useTranslations('nav');
    const label = translate(mode === 'dark' ? 'themeLight' : 'themeDark');

    return (
        <Button
            type="text"
            aria-label={label}
            title={label}
            icon={mode === 'dark' ? <SunOutlined /> : <MoonOutlined />}
            onClick={toggle}
        />
    );
}
