import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, Plus, FileText, ShieldCheck, XCircle, BarChart3 } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { StatusBadge, TagChip } from '../../components/StatusBadge';
import { CATEGORIES } from './SubmitAdPage';

export function SubmissionsPage() {
  const [status, setStatus] = useState('ALL');
  const [type, setType] = useState('ALL');
  const [category, setCategory] = useState('ALL');
  const [search, setSearch] = useState('');

  const defaultFrom = new Date();
  defaultFrom.setFullYear(defaultFrom.getFullYear() - 3);
  const [from, setFrom] = useState(defaultFrom.toISOString().slice(0, 10));
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));

  const query = useQuery({
    queryKey: ['submissions', status, type, category, search, from, to],
    queryFn: () => {
      const params = new URLSearchParams();
      if (status !== 'ALL') params.set('status', status);
      if (type !== 'ALL') params.set('type', type);
      if (category !== 'ALL') params.set('category', category);
      if (search.trim()) params.set('search', search.trim());
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      return apiFetch<{ submissions: any[]; stats: any }>(`/api/submissions?${params.toString()}`);
    },
  });

  const stats = query.data?.stats || { total: 0, cleared: 0, failed: 0, mostCommonFailedSection: null };
  const submissions = query.data?.submissions || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F2B5B]">
            Mening arizalarim va tarix (3 yil) / My Submissions
          </h1>
          <p className="text-sm text-slate-600">
            Barcha topshirilgan reklamalar 3 yil davomida saqlanadi va ko'rish mumkin.
          </p>
        </div>
        <Link
          to="/agency#submit"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F2B5B] text-white text-sm font-semibold hover:bg-blue-900"
        >
          <Plus className="w-4 h-4" />
          <span>Yangi ariza / New Submission</span>
        </Link>
      </div>

      {/* Stats card */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
            <FileText className="w-4 h-4 text-blue-700" /> Jami topshirilgan (3 yil)
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{stats.total}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600" /> Ruxsat berilgan (Cleared)
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-1">{stats.cleared}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
            <XCircle className="w-4 h-4 text-red-600" /> Rad etilgan (Failed)
          </div>
          <div className="text-2xl font-bold text-red-700 mt-1">{stats.failed}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
            <BarChart3 className="w-4 h-4 text-amber-600" /> Eng ko'p buzilgan bo'lim
          </div>
          <div className="text-sm font-bold text-slate-900 mt-2 truncate">
            {stats.mostCommonFailedSection || '—'}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="lg:col-span-2 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Sarlavha, brend yoki ID..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="ALL">Barcha holatlar</option>
          <option value="ANALYSING">ANALYSING</option>
          <option value="AI_FAILED">AI_FAILED</option>
          <option value="CONTESTED">CONTESTED</option>
          <option value="IN_REVIEW">IN_REVIEW (L1/L2/HEAD)</option>
          <option value="RETURNED">RETURNED</option>
          <option value="CLEARED">CLEARED</option>
          <option value="REJECTED_FINAL">REJECTED_FINAL</option>
          <option value="CERT_VOID">CERT_VOID</option>
        </select>
        <select
          value={type}
          onChange={(e) => setType(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="ALL">Barcha turlar</option>
          <option value="banner">Banner</option>
          <option value="video">Video</option>
          <option value="audio">Audio</option>
          <option value="social">Social</option>
        </select>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="ALL">Barcha toifalar</option>
          {CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.value}
            </option>
          ))}
        </select>
        <div className="flex gap-1 items-center">
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="w-1/2 rounded-lg border border-slate-300 px-2 py-2 text-xs"
            title="From date"
          />
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="w-1/2 rounded-lg border border-slate-300 px-2 py-2 text-xs"
            title="To date"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-600">
            <tr>
              <th className="px-4 py-3">Reklama / Brend</th>
              <th className="px-4 py-3">Tur & Toifa</th>
              <th className="px-4 py-3">Versiya</th>
              <th className="px-4 py-3">Holat / Status</th>
              <th className="px-4 py-3">Sana</th>
              <th className="px-4 py-3 text-right">Amal</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {query.isLoading && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  Yuklanmoqda...
                </td>
              </tr>
            )}
            {!query.isLoading && submissions.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  Arizalar topilmadi.
                </td>
              </tr>
            )}
            {submissions.map((s) => (
              <tr key={s.id} className="hover:bg-slate-50">
                <td className="px-4 py-3">
                  <div className="font-semibold text-slate-900">{s.title}</div>
                  <div className="text-xs text-slate-500">{s.brand}</div>
                  {s.certificate && (
                    <div className="text-[11px] font-mono text-emerald-700 mt-0.5">
                      Cert: {s.certificate.number}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3">
                  <span className="capitalize font-medium text-slate-700">{s.type}</span>
                  <div className="text-xs text-slate-500">{s.category}</div>
                </td>
                <td className="px-4 py-3 text-xs">
                  <span className="px-2 py-0.5 rounded bg-slate-100 font-mono">v{s.version}</span>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge status={s.status} />
                    {(s.tags || []).map((tg: string) => (
                      <TagChip key={tg} tag={tg} />
                    ))}
                  </div>
                </td>
                <td className="px-4 py-3 text-xs text-slate-600">
                  {new Date(s.createdAt).toLocaleDateString()}
                </td>
                <td className="px-4 py-3 text-right">
                  <Link
                    to={`/agency/ads/${s.id}`}
                    className="text-blue-700 hover:text-blue-900 font-semibold text-xs"
                  >
                    Hisobot →
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
