'use client';

import { message } from 'antd';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import styles from '@/app/study/study.module.css';
import type { StageKey } from '@/app/study/study.types';
import { handleUpdateAccountAction } from '@/utils/actions';

//a middle value of each stage, the exact band can be changed in the account page
const LEVELS: { key: StageKey; band: number }[] = [
    { key: 'foundation', band: 4 },
    { key: 'intermediate', band: 5.5 },
    { key: 'advanced', band: 7 },
];

export default function LevelPicker() {
    const translate = useTranslations('study');
    const router = useRouter();
    const [saving, setSaving] = useState(false);

    const choose = async (currentBand: number) => {
        setSaving(true);
        const res = await handleUpdateAccountAction({ currentBand });
        if (res?.data) {
            router.refresh();
            return;
        }
        setSaving(false);
        message.error(translate('save_failed'));
    };

    return (
        <div className={styles.levels}>
            {LEVELS.map((level) => (
                <button key={level.key} type="button" className={styles.level} disabled={saving} onClick={() => choose(level.band)}>
                    <strong>{translate(`stage.${level.key}`)}</strong>
                    <div className={styles.muted}>{translate(`stageDesc.${level.key}`)}</div>
                </button>
            ))}
        </div>
    );
}
