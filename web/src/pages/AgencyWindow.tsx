import React from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { LoginPage, roleInGroup } from './LoginPage';
import { AgencyHome } from './agency/AgencyHome';
import { SubmissionDetailPage } from './agency/SubmissionDetailPage';

function WrongAccount() {
  const { logout } = useAuth();
  return (
    <div className="max-w-md mx-auto px-4 py-16 text-center">
      <p className="text-sm text-slate-700">Siz mas’ul xodim hisobi bilan kirgansiz.</p>
      <button
        type="button"
        onClick={() => logout()}
        className="mt-4 px-4 py-2 rounded-lg bg-[#0F2B5B] text-white text-sm font-medium hover:bg-blue-900"
      >
        Chiqish va agentlik sifatida kirish
      </button>
    </div>
  );
}

function useAgencyGate() {
  const { user, isLoading } = useAuth();
  if (isLoading) return 'loading' as const;
  if (!user) return 'login' as const;
  if (!roleInGroup(user.role, 'agency')) return 'wrong' as const;
  return 'ok' as const;
}

/** Agency window: submit at the top, the company's own ads (3 years) below. */
export function AgencyWindow() {
  const gate = useAgencyGate();
  const { t } = useTranslation();
  if (gate === 'loading') return <div className="p-8 text-center text-sm text-slate-500">Yuklanmoqda...</div>;
  if (gate === 'login') return <LoginPage group="agency" />;
  if (gate === 'wrong') return <WrongAccount />;
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-4">
      <AgencyHome />
      <p className="text-[11px] text-slate-400 text-center">{t('demoDataHonesty')}</p>
    </div>
  );
}

/** Full report of one ad (same window). */
export function AgencyAdDetail() {
  const gate = useAgencyGate();
  if (gate === 'loading') return <div className="p-8 text-center text-sm text-slate-500">Yuklanmoqda...</div>;
  if (gate === 'login') return <LoginPage group="agency" />;
  if (gate === 'wrong') return <WrongAccount />;
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6">
      <SubmissionDetailPage />
    </div>
  );
}
