import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronRight, Search } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { CATEGORY_UZ } from '../agency/AgencyHome';

const STATUS_UZ: Record<string, string> = {
  UPLOADED: 'Yuklandi', ANALYSING: 'Tekshirilmoqda', ELIGIBLE: 'Ko‘rib chiqishda', L1_REVIEW: 'Inspektorda', L2_REVIEW: 'Katta inspektorda',
  HEAD_REVIEW: 'Bo‘lim boshlig‘ida', CLEARED: 'Ruxsat berildi', AI_FAILED: 'Rad etildi (AI)', REJECTED_FINAL: 'Rad etildi', RETURNED: 'Qaytarildi', CERT_VOID: 'Ruxsatnoma bekor qilingan',
};
const isCleared = (s: string) => s === 'CLEARED';
const isRejected = (s: string) => ['AI_FAILED', 'REJECTED_FINAL', 'CERT_VOID'].includes(s);
const isReview = (s: string) => ['ELIGIBLE', 'L1_REVIEW', 'L2_REVIEW', 'HEAD_REVIEW'].includes(s);
const dot = (s: string) => (isCleared(s) ? '#047857' : isRejected(s) ? '#B91C1C' : s === 'RETURNED' ? '#B45309' : '#1D4ED8');
const fmtDate = (d: string) => {
  const x = new Date(d);
  return `${String(x.getDate()).padStart(2, '0')}.${String(x.getMonth() + 1).padStart(2, '0')}.${x.getFullYear()}`;
};

interface BrandRow {
  brand: string;
  agencies: string[];
  categories: string[];
  total: number;
  cleared: number;
  rejected: number;
  review: number;
  last: string;
  ads: any[];
}

type SortKey = 'brand' | 'total' | 'cleared' | 'rejected' | 'last' | 'rate';

export function BrandsPage() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'last', dir: -1 });
  const [open, setOpen] = useState<string | null>(null);

  const list = useQuery({ queryKey: ['officials-register'], queryFn: () => apiFetch<{ submissions: any[] }>('/api/submissions'), refetchInterval: 10_000, refetchOnMount: 'always' });
  const subs = list.data?.submissions || [];

  const brands = useMemo(() => {
    const m = new Map<string, BrandRow>();
    for (const s of subs) {
      const key = String(s.brand || '—').trim();
      const r: BrandRow = m.get(key) || { brand: key, agencies: [], categories: [], total: 0, cleared: 0, rejected: 0, review: 0, last: s.createdAt, ads: [] };
      r.total++;
      if (isCleared(s.status)) r.cleared++;
      if (isRejected(s.status)) r.rejected++;
      if (isReview(s.status)) r.review++;
      if (s.agency?.name && !r.agencies.includes(s.agency.name)) r.agencies.push(s.agency.name);
      if (!r.categories.includes(s.category)) r.categories.push(s.category);
      if (+new Date(s.createdAt) > +new Date(r.last)) r.last = s.createdAt;
      r.ads.push(s);
      m.set(key, r);
    }
    return Array.from(m.values());
  }, [subs]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const val = (r: BrandRow): number | string =>
      sort.key === 'brand' ? r.brand.toLowerCase() : sort.key === 'last' ? +new Date(r.last) : sort.key === 'rate' ? (r.total ? r.rejected / r.total : 0) : r[sort.key];
    return brands
      .filter((r) => !needle || r.brand.toLowerCase().includes(needle) || r.agencies.some((a) => a.toLowerCase().includes(needle)))
      .sort((a, b) => (val(a) > val(b) ? sort.dir : val(a) < val(b) ? -sort.dir : 0));
  }, [brands, q, sort]);

  const Th = ({ k, children, right }: { k: SortKey; children: React.ReactNode; right?: boolean }) => (
    <th className={`px-3 py-3 font-medium ${right ? 'text-right' : ''}`}>
      <button
        type="button"
        onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? ((-s.dir) as 1 | -1) : k === 'brand' ? 1 : -1 }))}
        className={`uppercase tracking-wide ${sort.key === k ? 'text-slate-900' : 'hover:text-slate-800'}`}
      >
        {children} {sort.key === k ? (sort.dir === 1 ? '↑' : '↓') : ''}
      </button>
    </th>
  );

  const current = open ? brands.find((b) => b.brand === open) : null;

  if (current) {
    const ads = [...current.ads].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
    return (
      <div className="space-y-4">
        <button type="button" onClick={() => setOpen(null)} className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900">
          <ArrowLeft className="w-4 h-4" /> Brendlar
        </button>
        <div className="bg-white border border-slate-200 rounded-lg">
          <div className="px-6 py-5 border-b border-slate-200">
            <h1 className="text-xl font-semibold text-slate-900">{current.brand}</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              {current.agencies.join(', ')} · {current.categories.map((c) => CATEGORY_UZ[c] || c).join(', ')}
            </p>
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
              {[
                ['Jami arizalar', current.total],
                ['Ruxsat berilgan', current.cleared],
                ['Rad etilgan', current.rejected],
                ['Ko‘rib chiqilmoqda', current.review],
              ].map(([l, v]) => (
                <div key={String(l)} className="border-l-2 border-slate-300 pl-3">
                  <div className="text-slate-500 text-xs">{l}</div>
                  <div className="text-lg font-semibold text-slate-900 tabular-nums">{v}</div>
                </div>
              ))}
            </div>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-200">
                <th className="px-6 py-3 font-medium">Sana</th>
                <th className="px-3 py-3 font-medium">Reklama</th>
                <th className="px-3 py-3 font-medium">Holat</th>
                <th className="px-3 py-3 font-medium">Buzilgan moddalar</th>
                <th className="px-6 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {ads.map((s) => {
                const fails = (s.reports?.[0]?.ruleResults || []).filter((r: any) => r.verdict === 'FAIL');
                return (
                  <tr key={s.id} onClick={() => navigate(`/official/queue?case=${s.id}`)} className="cursor-pointer hover:bg-slate-50">
                    <td className="px-6 py-3 text-slate-600 tabular-nums whitespace-nowrap">{fmtDate(s.createdAt)}</td>
                    <td className="px-3 py-3">
                      <div className="text-slate-900">{s.title}</div>
                      <div className="text-xs text-slate-500">{s.agency?.name}</div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-2 text-slate-800">
                        <span className="w-2 h-2 rounded-full" style={{ background: dot(s.status) }} />
                        {STATUS_UZ[s.status] || s.status}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-slate-700">
                      {fails.length ? fails.map((r: any) => (r.articleNo ? `${r.articleNo}-modda` : 'Tizim qoidasi')).join(', ') : '—'}
                    </td>
                    <td className="px-6 py-3 text-right">
                      <ChevronRight className="w-4 h-4 text-slate-400 inline" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-lg">
      <div className="px-6 py-5 border-b border-slate-200 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Brendlar</h1>
          <p className="text-sm text-slate-500 mt-0.5">Reklama beruvchilar va so‘nggi 3 yildagi reklamalari</p>
        </div>
        <label className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Brend yoki agentlik" className="w-64 rounded-md border border-slate-300 pl-8 pr-3 py-1.5 text-sm" />
        </label>
      </div>

      {list.isLoading ? (
        <div className="p-10 text-center text-sm text-slate-500">Yuklanmoqda...</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                <Th k="brand">Brend</Th>
                <th className="px-3 py-3 font-medium uppercase tracking-wide">Agentlik</th>
                <Th k="total" right>
                  Jami
                </Th>
                <Th k="cleared" right>
                  Ruxsat
                </Th>
                <Th k="rejected" right>
                  Rad
                </Th>
                <Th k="rate" right>
                  Rad ulushi
                </Th>
                <Th k="last">Oxirgi ariza</Th>
                <th className="px-6 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rows.map((r) => (
                <tr key={r.brand} onClick={() => setOpen(r.brand)} className="cursor-pointer hover:bg-slate-50">
                  <td className="px-3 py-3 font-medium text-slate-900">{r.brand}</td>
                  <td className="px-3 py-3 text-slate-600">{r.agencies.join(', ')}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{r.total}</td>
                  <td className="px-3 py-3 text-right tabular-nums text-slate-700">{r.cleared}</td>
                  <td className={`px-3 py-3 text-right tabular-nums ${r.rejected ? 'text-red-700' : 'text-slate-700'}`}>{r.rejected}</td>
                  <td className="px-3 py-3 text-right tabular-nums text-slate-700">{r.total ? Math.round((r.rejected / r.total) * 100) : 0}%</td>
                  <td className="px-3 py-3 text-slate-600 tabular-nums">{fmtDate(r.last)}</td>
                  <td className="px-6 py-3 text-right">
                    <ChevronRight className="w-4 h-4 text-slate-400 inline" />
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={8} className="p-10 text-center text-slate-500">
                    Topilmadi
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
