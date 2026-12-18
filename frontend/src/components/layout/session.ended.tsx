'use client';

import { signOut } from 'next-auth/react';
import { useEffect } from 'react';

//shown when this device was signed out from somewhere else
export default function SessionEnded() {
    useEffect(() => {
        signOut({ callbackUrl: '/auth/login' });
    }, []);
    return null;
}
