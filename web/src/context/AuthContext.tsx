import React, { createContext, useContext, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role:
    | 'agency_user'
    | 'agency_admin'
    | 'inspector'
    | 'senior_inspector'
    | 'head'
    | 'deputy_head'
    | 'system_admin';
  agencyId: string | null;
  agencyName: string | null;
}

export interface ActiveDelegation {
  id: string;
  fromDate: string;
  toDate: string;
  reason: string | null;
  head: { id: string; name: string; email: string };
  deputy: { id: string; name: string; email: string };
}

interface HealthData {
  status: string;
  aiProvider: string;
  geminiModel: string;
  lawArticlesLoaded: number;
  lawIsMock: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  activeDelegation: ActiveDelegation | null;
  health: HealthData | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();

  const meQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: async () => {
      try {
        return await apiFetch<{ user: AuthUser; activeDelegation: ActiveDelegation | null }>('/api/auth/me');
      } catch {
        return null;
      }
    },
    retry: false,
  });

  // Any 401 from the API means the session is gone: drop the cached user so the login form appears.
  useEffect(() => {
    const onExpired = () => queryClient.setQueryData(['auth', 'me'], null);
    window.addEventListener('auth-expired', onExpired);
    return () => window.removeEventListener('auth-expired', onExpired);
  }, [queryClient]);

  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: () => apiFetch<HealthData>('/api/health'),
    staleTime: 30_000,
  });

  const login = async (email: string, password: string) => {
    const res = await apiFetch<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    await queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
    return res.user;
  };

  const logout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    queryClient.setQueryData(['auth', 'me'], null);
    queryClient.clear();
  };

  const refreshUser = async () => {
    await queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
  };

  return (
    <AuthContext.Provider
      value={{
        user: meQuery.data?.user ?? null,
        activeDelegation: meQuery.data?.activeDelegation ?? null,
        health: healthQuery.data ?? null,
        isLoading: meQuery.isLoading,
        login,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function defaultRouteForRole(role: AuthUser['role']): string {
  if (role === 'agency_user' || role === 'agency_admin') return '/agency';
  if (role === 'system_admin') return '/official/settings';
  return '/official/queue';
}
