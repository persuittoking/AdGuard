import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ShieldCheck,
  Clock,
  AlertOctagon,
  UserCheck,
  BarChart3,
  Trash2,
  Plus,
} from 'lucide-react';
import { apiFetch, ApiError } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';

export function HeadDashboardPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [deputyId, setDeputyId] = useState('');
  const [fromDate, setFromDate] = useState(new Date().toISOString().slice(0, 10));
  const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const [toDate, setToDate] = useState(nextWeek);
  const [reason, setReason] = useState('');
  const [delError, setDelError] = useState('');

  const query = useQuery({
    queryKey: ['officials-dashboard'],
    queryFn: () => apiFetch<any>('/api/officials/dashboard'),
  });

  const data = query.data;

  const handleDelegate = async (e: React.FormEvent) => {
    e.preventDefault();
    setDelError('');
    try {
      const targetDeputy = deputyId || data?.deputies?.[0]?.id;
      await apiFetch('/api/officials/delegations', {
        method: 'POST',
        body: JSON.stringify({ deputyId: targetDeputy, fromDate, toDate, reason }),
      });
      setReason('');
      await queryClient.invalidateQueries({ queryKey: ['officials-dashboard'] });
    } catch (err) {
      setDelError(err instanceof ApiError ? err.message : 'Topshirib bo‘lmadi');
    }
  };

  const revokeDelegation = async (id: string) => {
    await apiFetch(`/api/officials/delegations/${id}`, { method: 'DELETE' });
    await queryClient.invalidateQueries({ queryKey: ['officials-dashboard'] });
  };

  if (query.isLoading) return <div className="p-8 text-center text-slate-500">Yuklanmoqda...</div>;

  const byCategoryEntries = Object.entries((data?.byCategory || {}) as Record<string, number>).sort(
    (a, b) => b[1] - a[1]
  );
  const byViolationEntries = Object.entries(
    (data?.byViolationSection || {}) as Record<string, number>
  ).sort((a, b) => b[1] - a[1]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0F2B5B]">Rahbar paneli</h1>
        <p className="text-sm text-slate-600">
          Imzo kutayotgan arizalar va oylik statistika.
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs text-slate-500 flex items-center gap-1">
            <ShieldCheck className="w-4 h-4 text-amber-600" /> Imzo kutmoqda
          </div>
          <div className="text-2xl font-bold text-[#0F2B5B] mt-1">{data?.awaitingHead?.length || 0}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs text-slate-500 flex items-center gap-1">
            <Clock className="w-4 h-4 text-emerald-600" /> 24 soatgacha
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-1">{data?.sla?.green || 0}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs text-slate-500 flex items-center gap-1">
            <Clock className="w-4 h-4 text-amber-600" /> 24–48 soat
          </div>
          <div className="text-2xl font-bold text-amber-700 mt-1">{data?.sla?.amber || 0}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs text-slate-500 flex items-center gap-1">
            <Clock className="w-4 h-4 text-red-600" /> 48 soatdan ortiq
          </div>
          <div className="text-2xl font-bold text-red-700 mt-1">{data?.sla?.red || 0}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs text-slate-500 flex items-center gap-1">
            <AlertOctagon className="w-4 h-4 text-red-700" /> Rad etilganlar
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{data?.totalFailedRegistry || 0}</div>
        </div>
      </div>

      {/* Awaiting Final Signature */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
        <h2 className="text-base font-bold text-[#0F2B5B] mb-3">
          Imzo kutayotgan arizalar ({data?.awaitingHead?.length || 0})
        </h2>
        {data?.awaitingHead?.length === 0 ? (
          <div className="text-sm text-slate-500">Hozircha yakuniy imzo kutayotgan arizalar yo'q.</div>
        ) : (
          <div className="divide-y divide-slate-200">
            {data.awaitingHead.map((c: any) => (
              <div key={c.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-sm text-slate-900">{c.title}</div>
                  <div className="text-xs text-slate-500">
                    {c.agency?.name} · {c.brand} · Xavf: <strong>{c.riskScore}</strong> · Kutish: {c.hoursWaiting} soat
                  </div>
                </div>
                <Link
                  to={`/official/queue?case=${c.id}`}
                  className="px-3.5 py-1.5 rounded-lg bg-[#0F2B5B] text-white text-xs font-semibold hover:bg-blue-900"
                >
                  Ko‘rish va imzolash →
                </Link>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Monthly Charts / Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
          <h2 className="text-base font-bold text-[#0F2B5B] flex items-center gap-1.5 mb-4">
            <BarChart3 className="w-4 h-4" /> Toifalar bo‘yicha (shu oy)
          </h2>
          {byCategoryEntries.length === 0 ? (
            <div className="text-xs text-slate-500">Bu oy ma’lumot yo‘q.</div>
          ) : (
            <div className="space-y-2.5">
              {byCategoryEntries.map(([cat, count]) => {
                const max = Math.max(...byCategoryEntries.map((x) => x[1]), 1);
                return (
                  <div key={cat} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-slate-700">{cat}</span>
                      <span className="font-bold text-slate-900">{count}</span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#0F2B5B] rounded-full"
                        style={{ width: `${(count / max) * 100}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
          <h2 className="text-base font-bold text-[#0F2B5B] flex items-center gap-1.5 mb-4">
            <AlertOctagon className="w-4 h-4 text-red-600" /> Bo‘limlar bo‘yicha buzilishlar (shu oy)
          </h2>
          {byViolationEntries.length === 0 ? (
            <div className="text-xs text-slate-500">Bu oy qoidabuzarlik yo‘q.</div>
          ) : (
            <div className="space-y-2.5">
              {byViolationEntries.map(([sec, count]) => {
                const max = Math.max(...byViolationEntries.map((x) => x[1]), 1);
                return (
                  <div key={sec} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-slate-700">{sec}</span>
                      <span className="font-bold text-red-700">{count}</span>
                    </div>
                    <div className="h-2 bg-red-50 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-red-600 rounded-full"
                        style={{ width: `${(count / max) * 100}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Deputy Head Delegation */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
        <h2 className="text-base font-bold text-[#0F2B5B] flex items-center gap-2">
          <UserCheck className="w-5 h-5" /> O‘rinbosarga imzo huquqi
        </h2>

        {user?.role === 'head' && (
          <form onSubmit={handleDelegate} className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end bg-slate-50 p-4 rounded-lg border border-slate-200">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">O‘rinbosar</label>
              <select
                value={deputyId || data?.deputies?.[0]?.id || ''}
                onChange={(e) => setDeputyId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white"
              >
                {(data?.deputies || []).map((d: any) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.email})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Dan</label>
              <input
                type="date"
                required
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Gacha</label>
              <input
                type="date"
                required
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Sabab</label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Xizmat safari / ta’til"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#0F2B5B] text-white text-xs font-semibold hover:bg-blue-900 flex items-center justify-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Topshirish
            </button>
          </form>
        )}

        {delError && <div className="text-xs text-red-700">{delError}</div>}

        <div className="space-y-2">
          {(data?.delegations || []).map((d: any) => {
            const now = new Date();
            const isCurrent = d.active && new Date(d.fromDate) <= now && new Date(d.toDate) >= now;
            return (
              <div
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-slate-200 text-xs"
              >
                <div>
                  <strong>{d.head?.name}</strong> → <strong>{d.deputy?.name}</strong> ({new Date(d.fromDate).toLocaleDateString()} –{' '}
                  {new Date(d.toDate).toLocaleDateString()})
                  {d.reason && <span className="text-slate-500"> · {d.reason}</span>}
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded font-semibold ${
                      isCurrent
                        ? 'bg-emerald-100 text-emerald-900'
                        : d.active
                          ? 'bg-slate-100 text-slate-700'
                          : 'bg-red-50 text-red-700'
                    }`}
                  >
                    {isCurrent ? 'ACTIVE' : d.active ? 'SCHEDULED/EXPIRED' : 'REVOKED'}
                  </span>
                  {user?.role === 'head' && d.active && (
                    <button
                      type="button"
                      onClick={() => revokeDelegation(d.id)}
                      className="text-red-600 hover:text-red-800 p-1"
                      title="Bekor qilish"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
