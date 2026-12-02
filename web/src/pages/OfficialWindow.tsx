import React, { useState } from 'react';
import { Navigate, NavLink, useParams } from 'react-router-dom';
import { ClipboardList, Radio, AlertOctagon, BarChart3, Settings, Building2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { LoginPage, roleInGroup } from './LoginPage';
import { MonitoringQueuePage } from './official/MonitoringQueuePage';
import { LiveMonitorPage } from './official/LiveMonitorPage';
import { FailedRegistryPage } from './official/FailedRegistryPage';
import { HeadDashboardPage } from './official/HeadDashboardPage';
import { BrandsPage } from './official/BrandsPage';
import { AdminRulesPage } from './admin/AdminRulesPage';
import { AdminEvalPage } from './admin/AdminEvalPage';

type Section = 'queue' | 'live' | 'brands' | 'failed' | 'head' | 'settings';

function SettingsPage() {
  const [tab, setTab] = useState<'rules' | 'eval'>('rules');
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {(
          [
            ['rules', 'Qoidalar va qonun'],
            ['eval', 'AI baholash'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold ${
              tab === id ? 'bg-[#0F2B5B] text-white' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'rules' ? <AdminRulesPage /> : <AdminEvalPage />}
    </div>
  );
}

/** Officials window: login, then one workspace with at most 4 sections (by role). */
export function OfficialWindow() {
  const { user, isLoading, logout } = useAuth();
  const { section } = useParams();

  if (isLoading) return <div className="p-8 text-center text-sm text-slate-500">Yuklanmoqda...</div>;
  if (!user) return <LoginPage group="official" />;
  if (!roleInGroup(user.role, 'official')) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center">
        <p className="text-sm text-slate-700">
          Siz agentlik hisobi bilan kirgansiz.
        </p>
        <button
          type="button"
          onClick={() => logout()}
          className="mt-4 px-4 py-2 rounded-lg bg-[#0F2B5B] text-white text-sm font-medium hover:bg-blue-900"
        >
          Chiqish
        </button>
      </div>
    );
  }

  const isAdmin = user.role === 'system_admin';
  const isHead = user.role === 'head' || user.role === 'deputy_head';

  const items: Array<{ id: Section; label: string; icon: React.ReactNode }> = isAdmin
    ? [{ id: 'settings', label: 'Sozlamalar', icon: <Settings className="w-4 h-4" /> }]
    : [
        { id: 'queue', label: 'Ko‘rib chiqish', icon: <ClipboardList className="w-4 h-4" /> },
        { id: 'brands', label: 'Brendlar', icon: <Building2 className="w-4 h-4" /> },
        { id: 'live', label: 'Hozir efirda', icon: <Radio className="w-4 h-4" /> },
        { id: 'failed', label: 'Rad etilganlar', icon: <AlertOctagon className="w-4 h-4" /> },
        ...(isHead
          ? [{ id: 'head' as Section, label: 'Rahbar paneli', icon: <BarChart3 className="w-4 h-4" /> }]
          : []),
      ];

  const allowed = items.map((i) => i.id);
  const current = section as Section | undefined;
  if (!current || !allowed.includes(current)) {
    return <Navigate to={`/official/${allowed[0]}`} replace />;
  }

  return (
    <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-6 flex flex-col lg:flex-row gap-6">
      <aside className="no-print lg:w-56 shrink-0">
        <nav className="bg-white rounded-xl border border-slate-200 shadow-sm p-2 flex lg:flex-col gap-1 overflow-x-auto lg:sticky lg:top-4">
          {items.map((it) => (
            <NavLink
              key={it.id}
              to={`/official/${it.id}`}
              className={({ isActive }) =>
                `flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm whitespace-nowrap transition-colors ${
                  isActive ? 'bg-[#0F2B5B] text-white' : 'text-slate-700 hover:bg-slate-100'
                }`
              }
            >
              {it.icon}
              <span className="font-semibold">{it.label}</span>
            </NavLink>
          ))}
        </nav>
      </aside>

      <section className="flex-1 min-w-0">
        {current === 'queue' && <MonitoringQueuePage />}
        {current === 'live' && <LiveMonitorPage />}
        {current === 'brands' && <BrandsPage />}
        {current === 'failed' && <FailedRegistryPage />}
        {current === 'head' && <HeadDashboardPage />}
        {current === 'settings' && <SettingsPage />}
      </section>
    </div>
  );
}
