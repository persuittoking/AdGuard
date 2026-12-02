import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ShieldCheck, Lock, AlertCircle, Upload } from 'lucide-react';
import { useAuth, defaultRouteForRole, AuthUser } from '../context/AuthContext';
import { apiFetch, ApiError } from '../lib/api';

interface DemoAccount {
  email: string;
  name: string;
  role: string;
  agencyName: string | null;
}

export type LoginGroup = 'agency' | 'official';

const AGENCY_ROLES = ['agency_user', 'agency_admin'];
const OFFICIAL_ROLES = ['inspector', 'senior_inspector', 'head', 'deputy_head', 'system_admin'];

export function roleInGroup(role: AuthUser['role'], group: LoginGroup) {
  return group === 'agency' ? AGENCY_ROLES.includes(role) : OFFICIAL_ROLES.includes(role);
}

export function LoginPage({ group = 'official' }: { group?: LoginGroup }) {
  const { login, logout } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('demo1234');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const demoQuery = useQuery({
    queryKey: ['demo-accounts'],
    queryFn: () => apiFetch<{ accounts: DemoAccount[] }>('/api/auth/demo-accounts'),
  });

  const accounts = (demoQuery.data?.accounts ?? []).filter((a) =>
    group === 'agency' ? AGENCY_ROLES.includes(a.role) : OFFICIAL_ROLES.includes(a.role)
  );

  useEffect(() => {
    if (!email && accounts.length > 0) setEmail(accounts[0].email);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await login(email, password);
      if (!roleInGroup(user.role, group)) {
        await logout();
        setError(
          group === 'agency'
            ? 'Bu hisob agentlik hisobi emas.'
            : 'Bu hisob mas’ul xodim hisobi emas.'
        );
        return;
      }
      navigate(defaultRouteForRole(user.role), { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Kirishda xatolik');
    } finally {
      setSubmitting(false);
    }
  };

  const isAgency = group === 'agency';

  return (
    <div className="max-w-md mx-auto px-4 py-10">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-7">
        <div className="flex items-center gap-3 mb-6">
          <div
            className={`w-11 h-11 rounded-lg flex items-center justify-center ${
              isAgency ? 'bg-blue-50 text-blue-700' : 'bg-[#0F2B5B] text-white'
            }`}
          >
            {isAgency ? <Upload className="w-6 h-6" /> : <ShieldCheck className="w-6 h-6" />}
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#0F2B5B]">
              {isAgency ? 'Agentlik kirishi' : 'Mas’ul xodim kirishi'}
            </h1>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">{t('email')}</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">{t('password')}</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 rounded-lg bg-[#0F2B5B] hover:bg-blue-900 text-white font-medium text-sm flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Lock className="w-4 h-4" />
            <span>{submitting ? '...' : t('signIn')}</span>
          </button>
        </form>

        {accounts.length > 0 && (
          <div className="mt-6">
            <div className="text-xs font-semibold text-slate-500 mb-2">
              Demo hisoblar (parol: demo1234)
            </div>
            <div className="space-y-1.5">
              {accounts.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword('demo1234');
                    setError('');
                  }}
                  className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition-colors ${
                    email === acc.email
                      ? 'border-blue-600 bg-blue-50'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span className="font-semibold text-slate-900">{t(`roles.${acc.role}`)}</span>
                  <span className="text-slate-500">
                    {' '}
                    · {acc.email}
                    {acc.agencyName ? ` · ${acc.agencyName}` : ''}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        <p className="mt-5 text-[11px] text-slate-500">{t('advisoryNotice')}</p>
      </div>
    </div>
  );
}
