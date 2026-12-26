import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { ApiError, apiFetch, tokenStore, type UserProfile } from '@/lib/api';

interface AuthContextValue {
  user: UserProfile | null;
  hydrated: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { access } = await tokenStore.getTokens();
        if (access) {
          const me = await apiFetch<UserProfile>('/api/v1/auth/me');
          if (me.role !== 'ADMIN') { await tokenStore.clear(); }
          else if (active) setUser(me);
        }
      } catch {
        // Token expired or API offline — fall back to unauthenticated state
        if (active) setUser(null);
      } finally {
        if (active) setHydrated(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const res = await apiFetch<{
      access_token: string;
      refresh_token: string;
      user?: UserProfile;
    }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim(), password }),
    });
    await tokenStore.setTokens(res.access_token, res.refresh_token);
    const profile = res.user ?? (await apiFetch<UserProfile>('/api/v1/auth/me'));
    if (profile.role !== 'ADMIN') {
      await apiFetch('/api/v1/auth/logout', { method: 'POST', body: JSON.stringify({ refresh_token: res.refresh_token }) });
      await tokenStore.clear();
      throw new ApiError('This app is for workspace administrators. Please sign in to the web client portal.', 403);
    }
    setUser(profile);
  }, []);

  const signOut = useCallback(async () => {
    try {
      const { refresh } = await tokenStore.getTokens();
      if (refresh) {
        await apiFetch('/api/v1/auth/logout', {
          method: 'POST',
          body: JSON.stringify({ refresh_token: refresh }),
        });
      }
    } catch {
      // Clear local secure store even if offline
    } finally {
      await tokenStore.clear();
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, hydrated, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
