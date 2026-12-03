import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ShieldCheck,
  Clock,
  AlertOctagon,
  BarChart3,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';

export function HeadDashboardPage() {
  const query = useQuery({
    queryKey: ['officials-dashboard'],
    queryFn: () => apiFetch<any>('/api/officials/dashboard'),
  });

  const data = query.data;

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

    </div>
  );
}
