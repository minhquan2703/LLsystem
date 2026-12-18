'use server'

import { auth, signIn } from '@/auth';
import { revalidateTag } from 'next/cache';
import { cookies } from 'next/headers';
import { sendRequest } from '@/utils/api';
import type { ListeningProfile, SessionState, SubmitResponse, SummaryResponse } from '@/app/listening/listening.types';
import { LOCALE_COOKIE, LOCALES, type Locale } from '@/i18n/request';

// ── Locale ────────────────────────────────────────────────────────────────────

export const switchLocaleAction = async (locale: Locale) => {
    if (!LOCALES.includes(locale)) {
        return;
    }
    cookies().set(LOCALE_COOKIE, locale, { maxAge: 365 * 24 * 60 * 60, path: '/' });
}


const LOGIN_ERROR_CODES: Record<string, number> = {
    InvalidEmailPasswordError: 1,
    InactiveAccountError: 2,
    LockedAccountError: 3,
    TooManyLoginError: 3,
};

export async function authenticate(username: string, password: string) {
    try {
        await signIn("credentials", { username, password, redirect: false })
        return { error: null, code: null };
    } catch (error) {
        const { name, type } = error as Error & { type?: string };
        const code = LOGIN_ERROR_CODES[name];
        return code
            ? { error: type ?? name, code }
            : { error: "Internal server error", code: 0 };
    }
}

export const handleUpdateAccountAction = async (data: Record<string, string | number | boolean | null>) => {
    const session = await auth();
    const res = await sendRequest<IBackendRes<IUser>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/account`,
        method: 'PATCH',
        headers: { Authorization: `Bearer ${session?.user?.access_token}` },
        body: data,
    })
    revalidateTag('user-profile')
    return res;
}

export const handleChangeOwnPasswordAction = async (data: { currentPassword: string; password: string; confirmPassword: string }) => {
    const session = await auth();
    return sendRequest<IBackendRes<{ changed: boolean }>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/account/password`,
        method: 'POST',
        headers: { Authorization: `Bearer ${session?.user?.access_token}` },
        body: data,
    })
}

export const handleRevokeSessionAction = async (sessionId?: string) => {
    if (sessionId && !/^[0-9a-f-]{36}$/.test(sessionId)) {
        return { statusCode: 400, message: 'FORBIDDEN' } as IBackendRes<{ revoked: boolean }>;
    }
    const session = await auth();
    return sendRequest<IBackendRes<{ revoked: boolean }>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/account/sessions${sessionId ? `/${sessionId}` : ''}`,
        method: 'DELETE',
        headers: { Authorization: `Bearer ${session?.user?.access_token}` },
    })
}

//server actions can be called by any browser, so only allow admin paths here
export const handleAdminAction = async <T>(
    path: string,
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE' = 'GET',
    body?: AdminBody,
    queryParams?: Record<string, string | number | undefined>,
) => {
    if (!/^(admin|users)(\/[A-Za-z0-9-]+)*$/.test(path)) {
        return { statusCode: 400, message: 'FORBIDDEN' } as IBackendRes<T>;
    }
    const session = await auth();
    return sendRequest<IBackendRes<T>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/${path}`,
        method,
        headers: { Authorization: `Bearer ${session?.user?.access_token}` },
        body,
        queryParams,
        nextOption: { cache: 'no-store' },
    })
}

// ── Learning ──────────────────────────────────────────────────────────────────

export const handleAddWordToLearningAction = async (wordId: number) => {
    const session = await auth();
    const res = await sendRequest<IBackendRes<IUserWord>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/learning/add`,
        method: 'POST',
        headers: {
            Authorization: `Bearer ${session?.user?.access_token}`,
        },
        body: { wordId },
    })
    return res;
}

export const handleSubmitWordReviewAction = async (userWordId: number, quality: number) => {
    const session = await auth();
    const res = await sendRequest<IBackendRes<IReviewResult>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/learning/review`,
        method: 'POST',
        headers: {
            Authorization: `Bearer ${session?.user?.access_token}`,
        },
        body: { userWordId, quality },
    })
    return res;
}

export const handleUnsuspendWordAction = async (userWordId: number) => {
    const session = await auth();
    const res = await sendRequest<IBackendRes<IUserWord>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/learning/${userWordId}/unsuspend`,
        method: 'POST',
        headers: {
            Authorization: `Bearer ${session?.user?.access_token}`,
        },
    })
    return res;
}

export const handleSaveQuizAttemptAction = async (data: {
    direction: QuizDirection;
    language: QuizLanguage;
    wordSource: QuizWordSource;
    questionCount: number;
    optionCount: number;
    correctCount: number;
    wrongWordIds?: number[];
}) => {
    const session = await auth();
    const res = await sendRequest<IBackendRes<IQuizAttempt>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/quiz/attempts`,
        method: 'POST',
        headers: {
            Authorization: `Bearer ${session?.user?.access_token}`,
        },
        body: data,
    })
    return res;
}

// ── Speaking ─────────────────────────────────────────────────────────────────

export const handleSubmitSpeakingAttemptAction = async (data: {
    questionId: number;
    audioBase64: string;
    mimeType: string;
    durationSeconds: number;
    pauseCount: number;
    totalPauseSeconds: number;
    longPauseCount: number;
    speechRatio?: number;
}) => {
    const session = await auth();
    const res = await sendRequest<IBackendRes<ISpeakingAttempt>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/speaking/attempts`,
        method: 'POST',
        headers: {
            Authorization: `Bearer ${session?.user?.access_token}`,
        },
        body: data,
    })
    revalidateTag('speaking-attempts')
    return res;
}

export const handleGetSpeakingAttemptAction = async (id: number) => {
    const session = await auth();
    const res = await sendRequest<IBackendRes<ISpeakingAttempt>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/speaking/attempts/${id}`,
        method: 'GET',
        headers: {
            Authorization: `Bearer ${session?.user?.access_token}`,
        },
    });
    return res;
};

export const handleDeleteSpeakingAttemptAction = async (id: number) => {
    const session = await auth();
    const res = await sendRequest<IBackendRes<{ id: number }>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/speaking/attempts/${id}`,
        method: 'DELETE',
        headers: {
            Authorization: `Bearer ${session?.user?.access_token}`,
        },
    })
    revalidateTag('speaking-attempts')
    return res;
}

// ── Vocab Practice ────────────────────────────────────────────────────────────

export const handleStartVocabRunAction = async (data: {
    mode?: PracticeMode;
    targetTopic?: string;
    sessionCount?: number;
}) => {
    const session = await auth();
    const res = await sendRequest<IBackendRes<IStartRunResponse>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/vocab-practice/runs`,
        method: 'POST',
        headers: {
            Authorization: `Bearer ${session?.user?.access_token}`,
        },
        body: data,
    })
    return res;
}

export const handleFinishVocabRunEarlyAction = async () => {
    const session = await auth();
    const res = await sendRequest<IBackendRes<null>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/vocab-practice/runs/finish`,
        method: 'PATCH',
        headers: {
            Authorization: `Bearer ${session?.user?.access_token}`,
        },
    });
    revalidateTag('vocab-history');
    return res;
};

export const handleResumeRunAction = async (runId: number) => {
    const session = await auth();
    const res = await sendRequest<IBackendRes<null>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/vocab-practice/runs/${runId}/resume`,
        method: 'POST',
        headers: {
            Authorization: `Bearer ${session?.user?.access_token}`,
        },
    });
    revalidateTag('vocab-history');
    return res;
};

export const handleSaveDraftAction = async (
    sessionId: number,
    answers: Array<{ senseId: number; synonymsInput: string[]; exampleInput: string }>,
    currentSenseIndex: number,
) => {
    const session = await auth();
    await sendRequest<IBackendRes<null>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/vocab-practice/sessions/${sessionId}/draft`,
        method: 'PATCH',
        headers: {
            Authorization: `Bearer ${session?.user?.access_token}`,
        },
        body: {
            answers,
            currentSenseIndex,
        },
    });
};

export const handleSubmitVocabSessionAction = async (
    sessionId: number,
    attempts: Array<{
        senseId: number;
        synonymsInput: string[];
        exampleInput?: string;
    }>,
) => {
    const session = await auth();
    const res = await sendRequest<IBackendRes<ISubmitSessionResponse>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/vocab-practice/sessions/${sessionId}/submit`,
        method: 'POST',
        headers: {
            Authorization: `Bearer ${session?.user?.access_token}`,
        },
        body: { attempts },
    })
    return res;
}

// ── Topics ──────────────────────────────────────────────────────────────────

export const handleCreateTopicAction = async (data: Omit<ITopic, 'id' | 'createdAt' | 'updatedAt'>) => {
    const session = await auth();
    const res = await sendRequest<IBackendRes<ITopic>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/topics`,
        method: "POST",
        headers: { Authorization: `Bearer ${session?.user?.access_token}` },
        body: { ...data },
    })
    revalidateTag("list-topics")
    return res;
}

export const handleUpdateTopicAction = async (id: number, data: Partial<Omit<ITopic, 'id' | 'createdAt' | 'updatedAt'>>) => {
    const session = await auth();
    const res = await sendRequest<IBackendRes<ITopic>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/topics/${id}`,
        method: "PATCH",
        headers: { Authorization: `Bearer ${session?.user?.access_token}` },
        body: { ...data },
    })
    revalidateTag("list-topics")
    return res;
}

export const handleDeleteTopicAction = async (id: number) => {
    const session = await auth();
    const res = await sendRequest<IBackendRes<null>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/topics/${id}`,
        method: "DELETE",
        headers: { Authorization: `Bearer ${session?.user?.access_token}` },
    })
    revalidateTag("list-topics")
    return res;
}

// ── Examples ─────────────────────────────────────────────────────────────────

export const handleCreateExampleAction = async (data: Omit<IExample, 'id' | 'createdAt'>) => {
    const session = await auth();
    const res = await sendRequest<IBackendRes<IExample>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/examples`,
        method: "POST",
        headers: { Authorization: `Bearer ${session?.user?.access_token}` },
        body: { ...data },
    })
    revalidateTag("list-examples")
    return res;
}

export const handleUpdateExampleAction = async (id: number, data: Partial<Omit<IExample, 'id' | 'createdAt'>>) => {
    const session = await auth();
    const res = await sendRequest<IBackendRes<IExample>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/examples/${id}`,
        method: "PATCH",
        headers: { Authorization: `Bearer ${session?.user?.access_token}` },
        body: { ...data },
    })
    revalidateTag("list-examples")
    return res;
}

export const handleDeleteExampleAction = async (id: number) => {
    const session = await auth();
    const res = await sendRequest<IBackendRes<null>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/examples/${id}`,
        method: "DELETE",
        headers: { Authorization: `Bearer ${session?.user?.access_token}` },
    })
    revalidateTag("list-examples")
    return res;
}

// ── Words ─────────────────────────────────────────────────────────────────────

export const handleCreateWordAction = async (data: Partial<Omit<IWord, 'id' | 'createdAt' | 'updatedAt'>>) => {
    const session = await auth();
    const res = await sendRequest<IBackendRes<IWord>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/words`,
        method: 'POST',
        headers: { Authorization: `Bearer ${session?.user?.access_token}` },
        body: { ...data },
    })
    revalidateTag('list-words')
    return res;
}

export const handleUpdateWordAction = async (id: number, data: Partial<Omit<IWord, 'id' | 'createdAt' | 'updatedAt'>>) => {
    const session = await auth();
    const res = await sendRequest<IBackendRes<IWord>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/words/${id}`,
        method: 'PATCH',
        headers: { Authorization: `Bearer ${session?.user?.access_token}` },
        body: { ...data },
    })
    revalidateTag('list-words')
    return res;
}

export const handleDeleteWordAction = async (id: number) => {
    const session = await auth();
    const res = await sendRequest<IBackendRes<null>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/words/${id}`,
        method: 'DELETE',
        headers: { Authorization: `Bearer ${session?.user?.access_token}` },
    })
    revalidateTag('list-words')
    return res;
}

const listeningRequest = async <T>(path: string, method: 'GET' | 'POST' | 'PATCH' | 'DELETE', body?: object) => {
    const session = await auth();
    return sendRequest<IBackendRes<T>>({
        url: `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/v1/listening/${path}`,
        method,
        headers: { Authorization: `Bearer ${session?.user?.access_token}` },
        body,
        queryParams: null,
        nextOption: { cache: 'no-store' },
    });
};

export const handleListeningStartSessionAction = async (lessonId: number, mode?: 'immediate' | 'revise', difficulty?: 'gap' | 'full') =>
    listeningRequest<SessionState>(`lessons/${lessonId}/sessions`, 'POST', { ...(mode ? { mode } : {}), ...(difficulty ? { difficulty } : {}) });

export const handleListeningRestartAction = async (lessonId: number, mode?: 'immediate' | 'revise') =>
    listeningRequest<SessionState>(`lessons/${lessonId}/sessions/restart`, 'POST', mode ? { mode } : {});

export const handleListeningUpdateSessionAction = async (sessionId: number, patch: { mode?: 'immediate' | 'revise'; difficulty?: 'gap' | 'full'; currentIdx?: number }) =>
    listeningRequest<SessionState>(`sessions/${sessionId}`, 'PATCH', patch);

export const handleListeningDeleteSessionAction = async (sessionId: number) => listeningRequest<null>(`sessions/${sessionId}`, 'DELETE');

export const handleListeningAudioAction = async (sessionId: number, idx: number) =>
    listeningRequest<{ url: string; expiresIn: number; durationMs: number }>(`sessions/${sessionId}/segments/${idx}/audio`, 'GET');

export const handleListeningFullAudioAction = async (sessionId: number) =>
    listeningRequest<{ url: string; expiresIn: number; durationMs: number }>(`sessions/${sessionId}/full-audio`, 'GET');

export const handleListeningHintAction = async (sessionId: number, idx: number) =>
    listeningRequest<{ hint: string }>(`sessions/${sessionId}/segments/${idx}/hint`, 'GET');

export const handleListeningSubmitAction = async (
    sessionId: number,
    idx: number,
    body: { typedText?: string; answers?: string[]; replayCount: number; hintsUsed: number; durationMs: number; playbackRate: number },
) => listeningRequest<SubmitResponse>(`sessions/${sessionId}/segments/${idx}/attempts`, 'POST', body);

export const handleListeningRevealAction = async (
    sessionId: number,
    idx: number,
    body: { typedText?: string; answers?: string[]; replayCount: number; hintsUsed: number; durationMs: number; playbackRate: number },
) => listeningRequest<SubmitResponse>(`sessions/${sessionId}/segments/${idx}/reveal`, 'POST', body);

export const handleListeningSummaryAction = async (sessionId: number) => listeningRequest<SummaryResponse>(`sessions/${sessionId}/summary`, 'GET');

export const handleListeningProfileAction = async () => listeningRequest<ListeningProfile>('profile', 'GET');
