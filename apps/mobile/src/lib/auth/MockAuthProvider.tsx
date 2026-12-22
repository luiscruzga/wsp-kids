import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { api, configureApi } from '../api';
import type { User } from '../api-types';
import { prefs, secure } from '../storage';
import { AuthContext } from './context';
import type { AuthApi, ProfileUpdate } from './types';

const TOKEN_KEY = 'pandi.mockToken';
const DEMO_PASSWORD = 'pandi1234';

interface Attempt {
  id: string;
  flow: 'signIn' | 'signUp' | 'reset';
  payload: Record<string, string>;
}

export function MockAuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(null);
  const [isLoaded, setLoaded] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const tokenRef = useRef<string | null>(null);
  const attempt = useRef<Attempt | null>(null);

  const saveToken = useCallback(async (value: string | null) => {
    tokenRef.current = value;
    setToken(value);
    if (value) await secure.set(TOKEN_KEY, value);
    else await secure.del(TOKEN_KEY);
  }, []);

  const signOut = useCallback(async () => {
    await saveToken(null);
    await prefs.del('me-cache').catch(() => {});
    queryClient.clear();
  }, [queryClient, saveToken]);

  useEffect(() => {
    configureApi({ getToken: async () => tokenRef.current, onUnauthorized: () => void signOut() });
    secure.get(TOKEN_KEY).then((t) => {
      tokenRef.current = t;
      setToken(t);
      setLoaded(true);
    });
  }, [signOut]);

  const startAttempt = (flow: Attempt['flow'], res: { attemptId: string; devCode?: string }, payload: Record<string, string>) => {
    attempt.current = { id: res.attemptId, flow, payload };
    setDevCode(res.devCode ?? null);
  };

  // No manual useMemo: the React Compiler memoizes `value` by what it uses (it can't keep a useMemo whose methods call each other).
  const signIn: AuthApi['signIn'] = async (identifier, password) => {
    const res = await api<{ status: 'needs_code' | 'complete'; attemptId?: string; devCode?: string; token?: string }>(
      '/v1/auth/mock/login',
      { method: 'POST', body: { identifier: identifier.trim(), password }, auth: false },
    );
    if (res.status === 'complete' && res.token) {
      await saveToken(res.token);
      return 'done';
    }
    startAttempt('signIn', { attemptId: res.attemptId!, devCode: res.devCode }, { identifier, password });
    return 'code';
  };
  const verifySignIn: AuthApi['verifySignIn'] = async (code) => {
    if (!attempt.current) throw new Error('Vuelve a iniciar sesión.');
    const res = await api<{ token: string }>('/v1/auth/mock/verify', {
      method: 'POST',
      body: { attemptId: attempt.current.id, code },
      auth: false,
    });
    attempt.current = null;
    setDevCode(null);
    await saveToken(res.token);
  };
  const signUp: AuthApi['signUp'] = async ({ email, password, displayName }) => {
    const res = await api<{ attemptId: string; devCode?: string }>('/v1/auth/mock/signup', {
      method: 'POST',
      body: { email: email.trim(), password, displayName: displayName.trim() },
      auth: false,
    });
    startAttempt('signUp', res, { email, password, displayName });
  };
  const requestPasswordReset: AuthApi['requestPasswordReset'] = async (email) => {
    const res = await api<{ attemptId: string; devCode?: string }>('/v1/auth/mock/reset/request', {
      method: 'POST',
      body: { email: email.trim() },
      auth: false,
    });
    startAttempt('reset', res, { email });
  };

  const value: AuthApi = {
    mode: 'mock',
    isLoaded,
    isSignedIn: !!token,
    devCode,
    getToken: async () => tokenRef.current,
    signIn,
    verifySignIn,
    signUp,
    async verifySignUp(code) {
      return verifySignIn(code);
    },
    requestPasswordReset,
    async confirmPasswordReset(code, password) {
      if (!attempt.current) throw new Error('Vuelve a pedir el código.');
      const res = await api<{ token: string }>('/v1/auth/mock/reset/confirm', {
        method: 'POST',
        body: { attemptId: attempt.current.id, code, password },
        auth: false,
      });
      attempt.current = null;
      setDevCode(null);
      await saveToken(res.token);
    },
    async resendCode(flow) {
      const a = attempt.current;
      if (!a) return;
      if (flow === 'signIn') await signIn(a.payload.identifier, a.payload.password);
      else if (flow === 'signUp') await signUp(a.payload as any);
      else await requestPasswordReset(a.payload.email);
    },
    signOut,
    async updateProfile(input: ProfileUpdate) {
      let avatarUrl = input.avatarUrl;
      if (input.imageDataUrl) {
        const [meta, data] = input.imageDataUrl.split(',');
        const mime = meta.match(/data:(.*?);/)?.[1] ?? 'image/jpeg';
        const media = await api<{ id: string; url: string }>('/v1/media', {
          method: 'POST',
          body: { dataBase64: data, mime, avatar: true },
        });
        avatarUrl = media.url;
      }
      await api('/v1/me', {
        method: 'PATCH',
        body: { displayName: input.displayName, avatarUrl, birthday: input.birthday },
      });
      await queryClient.invalidateQueries({ queryKey: ['me'] });
    },
    demoUsers: async () => (await api<{ items: User[] }>('/v1/auth/mock/users', { auth: false })).items,
    async quickSignIn(identifier) {
      const res = await api<{ status: string; token?: string; attemptId?: string; devCode?: string }>('/v1/auth/mock/login', {
        method: 'POST',
        body: { identifier, password: DEMO_PASSWORD, quick: true },
        auth: false,
      });
      if (res.token) return saveToken(res.token);
      const v = await api<{ token: string }>('/v1/auth/mock/verify', {
        method: 'POST',
        body: { attemptId: res.attemptId, code: res.devCode ?? '123456' },
        auth: false,
      });
      await saveToken(v.token);
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
