import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Radio,
  AlertTriangle,
  Clock,
  Landmark,
  ShieldAlert,
  Upload,
  CheckCircle2,
  XCircle,
  UserPlus,
  Globe,
  MapPin,
} from 'lucide-react';
import { apiFetch, ApiError } from '../../lib/api';
import { LiveNowPanel } from '../../components/LiveNowPanel';

const UZ_STATUS: Record<string, string> = { OPEN: 'Ochiq', CONFIRMED: 'Tasdiqlangan', DISMISSED: 'Rad etilgan', MATCHED: 'QR mos', NO_CLEARANCE: 'QR yo‘q', DIFFERS_FROM_CLEARED: 'Tasdiqlangandan farq qiladi', broadcast: 'efir', online: 'internet', outdoor: 'tashqi' };

export function LiveMonitorPage() {
  const queryClient = useQueryClient();
  const [subTab, setSubTab] = useState<'now' | 'heatmap' | 'alerts' | 'check' | 'banking'>('now');
  const [selectedDate, setSelectedDate] = useState('');
  const [uploadMsg, setUploadMsg] = useState('');
  const [uploadErr, setUploadErr] = useState('');

  // Online / Outdoor check form state
  const [obsSource, setObsSource] = useState<'online' | 'outdoor'>('online');
  const [obsChannel, setObsChannel] = useState('telegram');
  const [obsBrand, setObsBrand] = useState('');
  const [obsCategory, setObsCategory] = useState('financial_services');
  const [obsUrl, setObsUrl] = useState('');
  const [obsPlace, setObsPlace] = useState('');
  const [obsText, setObsText] = useState('');
  const [obsCertNo, setObsCertNo] = useState('');
  const [obsFile, setObsFile] = useState<File | null>(null);
  const [obsResult, setObsResult] = useState<any>(null);
  const [obsLoading, setObsLoading] = useState(false);

  const query = useQuery({
    queryKey: ['live-overview', selectedDate],
    queryFn: () =>
      apiFetch<any>(`/api/live/overview${selectedDate ? `?date=${encodeURIComponent(selectedDate)}` : ''}`),
  });

  const data = query.data;
  const nowHourTashkent = Number(
    new Date().toLocaleString('en-GB', { timeZone: 'Asia/Tashkent', hour: '2-digit', hour12: false })
  );

  const handleLogUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setUploadMsg('');
    setUploadErr('');
    try {
      const fd = new FormData();
      fd.append('file', f);
      const res = await apiFetch<{ slotsImported: number; alertsGenerated: number }>(
        '/api/live/broadcast/upload',
        { method: 'POST', body: fd }
      );
      setUploadMsg(`Imported ${res.slotsImported} broadcast slots; generated ${res.alertsGenerated} new alerts.`);
      await queryClient.invalidateQueries({ queryKey: ['live-overview'] });
    } catch (err) {
      setUploadErr(err instanceof ApiError ? err.message : 'Yuklanmadi');
    }
  };

  const handleObservationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setObsLoading(true);
    setObsResult(null);
    setUploadErr('');
    try {
      const fd = new FormData();
      fd.append('source', obsSource);
      fd.append('channel', obsSource === 'outdoor' ? 'outdoor' : obsChannel);
      fd.append('brand', obsBrand);
      fd.append('category', obsCategory);
      if (obsUrl) fd.append('url', obsUrl);
      if (obsPlace) fd.append('place', obsPlace);
      if (obsText) fd.append('textContent', obsText);
      if (obsCertNo) fd.append('certificateNo', obsCertNo);
      if (obsFile) fd.append('file', obsFile);

      const res = await apiFetch<any>('/api/live/observations', { method: 'POST', body: fd });
      setObsResult(res);
      await queryClient.invalidateQueries({ queryKey: ['live-overview'] });
    } catch (err) {
      setUploadErr(err instanceof ApiError ? err.message : 'Tekshirib bo‘lmadi');
    } finally {
      setObsLoading(false);
    }
  };

  const actOnAlert = async (alertId: string, action: 'CONFIRM' | 'DISMISS' | 'ASSIGN', extra?: any) => {
    let note = extra?.note || '';
    if (action === 'DISMISS' && !note) {
      note = window.prompt('Rad etish sababi:') || '';
      if (note.trim().length < 3) return;
    }
    await apiFetch(`/api/live/alerts/${alertId}`, {
      method: 'PATCH',
      body: JSON.stringify({ action, note, assignedToId: extra?.assignedToId }),
    });
    await queryClient.invalidateQueries({ queryKey: ['live-overview'] });
    await queryClient.invalidateQueries({ queryKey: ['failed-registry'] });
  };

  if (query.isLoading) return <div className="p-8 text-center text-slate-500">Yuklanmoqda...</div>;

  return (
    <div className="space-y-6">

      {uploadMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-semibold">
          {uploadMsg}
        </div>
      )}
      {uploadErr && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-300 text-red-800 text-xs">{uploadErr}</div>
      )}

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {[
          { id: 'now', label: '● Hozir efirda' },
          { id: 'heatmap', label: 'Sutkalik xarita' },
          { id: 'alerts', label: `Ogohlantirishlar (${data?.alerts?.length || 0})` },
          { id: 'check', label: 'Post / foto tekshirish' },
          { id: 'banking', label: `Bank reklamalari (${data?.bankingAds?.length || 0})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id as any)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
              subTab === t.id
                ? 'bg-[#0F2B5B] text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
        <label className="inline-flex items-center gap-1.5 ml-auto px-3 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer">
          <Upload className="w-4 h-4" /> Efir jurnalini yuklash
          <input type="file" accept=".csv,.json" onChange={handleLogUpload} className="hidden" />
        </label>
      </div>

      {subTab === 'now' && <LiveNowPanel />}

      {/* TAB 1: 24-Hour Heatmap */}
      {subTab === 'heatmap' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#0F2B5B]">
                TV va radio efiri — soatlar bo‘yicha (Toshkent vaqti)
              </h2>
              <p className="text-xs text-slate-500">
                Ko‘k — 23:00–07:00 (pivo/vino ruxsat, 39-modda) · Sariq — 07:00–22:00 (energetik ichimlik taqiq, 37-modda) · Qizil — qoidabuzarlik.
              </p>
            </div>
            <select
              value={selectedDate || data?.selectedDate || ''}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono"
            >
              {(data?.availableDates || []).map((d: string) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr>
                  <th className="text-left p-2 border border-slate-200 bg-slate-50 min-w-[120px]">Kanal</th>
                  {Array.from({ length: 24 }, (_, h) => {
                    const isNightBeer = h >= 23 || h < 7;
                    const isDayEnergyBan = h >= 7 && h < 22;
                    return (
                      <th
                        key={h}
                        className={`p-1.5 border border-slate-200 text-center font-mono ${
                          h === nowHourTashkent ? 'ring-2 ring-red-500 ring-inset font-bold ' : ''
                        }${
                          isNightBeer
                            ? 'bg-indigo-100 text-indigo-900'
                            : isDayEnergyBan
                              ? 'bg-amber-50/80 text-amber-950'
                              : 'bg-slate-100 text-slate-700'
                        }`}
                        title={
                          isNightBeer
                            ? '23:00–07:00: pivo/vino ruxsat etiladi (39-modda)'
                            : isDayEnergyBan
                              ? '07:00–22:00: energetik ichimlik (37-modda) va pivo/vino (39-modda) taqiqlanadi'
                              : '22:00–23:00: Energy drinks allowed; Beer/wine still prohibited until 23:00'
                        }
                      >
                        {String(h).padStart(2, '0')}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {(data?.heatmap || []).map((row: any) => (
                  <tr key={row.channel}>
                    <td className="p-2 border border-slate-200 font-semibold text-slate-800 bg-slate-50">
                      {row.channel}
                      <span className="ml-1 text-[10px] font-normal uppercase text-slate-500">({row.type})</span>
                    </td>
                    {row.hours.map((cell: any) => {
                      const bg = cell.hasViolation
                        ? 'bg-red-600 text-white font-bold'
                        : cell.hasAttention
                          ? 'bg-amber-400 text-amber-950 font-bold'
                          : cell.slotCount > 0
                            ? 'bg-emerald-100 text-emerald-900'
                            : cell.hour >= 23 || cell.hour < 7
                              ? 'bg-indigo-50/40 text-slate-300'
                              : 'bg-white text-slate-300';
                      const pct = cell.totalSec > 0 ? `${Math.round((cell.totalSec / 3600) * 100)}%` : '·';
                      return (
                        <td
                          key={cell.hour}
                          className={`p-1.5 border border-slate-200 text-center ${bg}`}
                          title={
                            cell.slotCount > 0
                              ? `${row.channel} ${String(cell.hour).padStart(2, '0')}:00 | ${cell.totalSec}s (${pct}) | Brands: ${cell.brands.join(', ')}${
                                  cell.alerts.length ? ` | ALERTS: ${cell.alerts.join('; ')}` : ''
                                }`
                              : 'Reklama yo‘q'
                          }
                        >
                          {cell.hasViolation ? '!' : cell.hasAttention ? '⚠' : pct}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: Live Alerts List */}
      {subTab === 'alerts' && (
        <div className="space-y-3">
          {(data?.alerts || []).map((a: any) => {
            const isAttention = a.verdict === 'NEEDS_HUMAN_ATTENTION';
            const channel = a.slot?.channel || a.observation?.channel || 'live';
            const brand = a.slot?.brand || a.observation?.brand || '—';
            const when = a.slot?.startTime || a.observation?.observedAt || a.createdAt;
            const matchStatus = a.observation?.matchStatus || (a.slot?.certificateNo ? 'MATCHED' : 'NO_CLEARANCE');
            return (
              <div
                key={a.id}
                className={`bg-white rounded-xl border p-4 shadow-sm ${
                  isAttention
                    ? 'border-amber-300 bg-amber-50/20'
                    : a.status === 'CONFIRMED'
                      ? 'border-red-300 bg-red-50/20'
                      : 'border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                          isAttention
                            ? 'bg-amber-100 text-amber-900'
                            : a.severity === 'HIGH'
                              ? 'bg-red-100 text-red-900'
                              : 'bg-orange-100 text-orange-900'
                        }`}
                      >
                        {isAttention ? 'NEEDS_HUMAN_ATTENTION' : a.severity}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[#0F2B5B] text-white text-[11px] font-bold">
                        {a.article}
                      </span>
                      <span className="text-xs font-semibold text-slate-600">{channel}</span>
                      <span className="text-xs text-slate-400">· {new Date(when).toLocaleString()}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                          matchStatus === 'MATCHED'
                            ? 'bg-emerald-100 text-emerald-900'
                            : 'bg-rose-100 text-rose-900'
                        }`}
                      >
                        {UZ_STATUS[matchStatus] || matchStatus}
                      </span>
                    </div>
                    <div className="font-bold text-sm text-slate-900">
                      {brand}: {a.title}
                    </div>
                    <p className="text-xs text-slate-700">{a.description}</p>
                    {a.note && <p className="text-xs text-blue-800 italic">Izoh: {a.note}</p>}
                  </div>

                  <div className="flex flex-col items-end gap-2 shrink-0">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                        a.status === 'CONFIRMED'
                          ? 'bg-red-100 text-red-900'
                          : a.status === 'DISMISSED'
                            ? 'bg-slate-200 text-slate-700'
                            : 'bg-blue-100 text-blue-900'
                      }`}
                    >
                      {UZ_STATUS[a.status] || a.status}
                    </span>
                    {a.status === 'OPEN' && (
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => actOnAlert(a.id, 'CONFIRM')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-red-700 hover:bg-red-800 text-white text-xs font-semibold"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Qoidabuzarlikni tasdiqlash
                        </button>
                        <button
                          type="button"
                          onClick={() => actOnAlert(a.id, 'DISMISS')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Rad etish
                        </button>
                        {data?.inspectors?.[0] && (
                          <button
                            type="button"
                            onClick={() =>
                              actOnAlert(a.id, 'ASSIGN', { assignedToId: data.inspectors[0].id })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-blue-300 bg-blue-50 text-blue-900 text-xs font-semibold"
                          >
                            <UserPlus className="w-3.5 h-3.5" /> Biriktirish
                          </button>
                        )}
                      </div>
                    )}
                    {a.assignedTo && (
                      <span className="text-[11px] text-slate-500">Mas’ul: {a.assignedTo.name}</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 3: Check Online Post / Outdoor Photo */}
      {subTab === 'check' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleObservationSubmit}
            className="lg:col-span-6 bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4"
          >
            <h2 className="text-base font-bold text-[#0F2B5B]">
              Internet posti yoki bilbord suratini tekshirish
            </h2>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setObsSource('online')}
                className={`flex-1 py-2 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 ${
                  obsSource === 'online' ? 'bg-blue-50 border-blue-600 text-blue-900' : 'border-slate-200'
                }`}
              >
                <Globe className="w-4 h-4" /> Internet posti
              </button>
              <button
                type="button"
                onClick={() => setObsSource('outdoor')}
                className={`flex-1 py-2 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 ${
                  obsSource === 'outdoor' ? 'bg-blue-50 border-blue-600 text-blue-900' : 'border-slate-200'
                }`}
              >
                <MapPin className="w-4 h-4" /> Bilbord surati
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Brend *</label>
                <input
                  type="text"
                  required
                  value={obsBrand}
                  onChange={(e) => setObsBrand(e.target.value)}
                  placeholder="masalan, MilliyFin Bank"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Toifa</label>
                <select
                  value={obsCategory}
                  onChange={(e) => setObsCategory(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="financial_services">Bank va moliya</option>
                  <option value="energy_drink">Energetik ichimlik</option>
                  <option value="beer_wine">Pivo / vino</option>
                  <option value="zero_alcohol_beer">0% pivo</option>
                  <option value="betting_gambling">Qimor</option>
                  <option value="food_drinks">Oziq-ovqat</option>
                  <option value="general">Umumiy</option>
                </select>
              </div>
            </div>

            {obsSource === 'online' ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Platforma</label>
                  <select
                    value={obsChannel}
                    onChange={(e) => setObsChannel(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  >
                    <option value="telegram">Telegram</option>
                    <option value="instagram">Instagram</option>
                    <option value="youtube">YouTube</option>
                    <option value="facebook">Facebook</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Post havolasi</label>
                  <input
                    type="url"
                    value={obsUrl}
                    onChange={(e) => setObsUrl(e.target.value)}
                    placeholder="https://t.me/..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold mb-1">Manzil</label>
                <input
                  type="text"
                  value={obsPlace}
                  onChange={(e) => setObsPlace(e.target.value)}
                  placeholder="Toshkent, Amir Temur 108 (41.311, 69.279)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold mb-1">Post matni</label>
              <textarea
                rows={3}
                value={obsText}
                onChange={(e) => setObsText(e.target.value)}
                placeholder="Post matnini kiriting..."
                className="w-full rounded-lg border border-slate-300 p-2.5 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Skrinshot / foto</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setObsFile(e.target.files?.[0] || null)}
                  className="block w-full text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">QR raqami (ixtiyoriy)</label>
                <input
                  type="text"
                  value={obsCertNo}
                  onChange={(e) => setObsCertNo(e.target.value)}
                  placeholder="AG-UZ-2026-000001"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={obsLoading}
              className="w-full py-2.5 rounded-lg bg-[#0F2B5B] hover:bg-blue-900 text-white text-sm font-semibold disabled:opacity-60"
            >
              {obsLoading ? 'Analysing & Matching Clearance...' : 'Tekshirish'}
            </button>
          </form>

          <div className="lg:col-span-6 bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
            <h2 className="text-base font-bold text-[#0F2B5B]">Natija</h2>
            {!obsResult ? (
              <p className="text-xs text-slate-500">
                Chap tomonda post yoki suratni yuboring — tizim QR-ruxsatnomani tekshiradi.
              </p>
            ) : (
              <div className="space-y-3 text-xs">
                <div
                  className={`p-3 rounded-lg border font-bold ${
                    obsResult.observation.matchStatus === 'MATCHED'
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                      : 'bg-red-50 border-red-300 text-red-900'
                  }`}
                >
                  QR holati: {UZ_STATUS[obsResult.observation.matchStatus] || obsResult.observation.matchStatus}
                  {obsResult.observation.extractedQr && ` (${obsResult.observation.extractedQr})`}
                </div>
                <div>
                  <strong>Alerts Raised ({obsResult.alerts.length}):</strong>
                  {obsResult.alerts.length === 0 ? (
                    <p className="text-emerald-700 mt-1">Qoidabuzarlik yo‘q.</p>
                  ) : (
                    <ul className="mt-2 space-y-2">
                      {obsResult.alerts.map((al: any) => (
                        <li key={al.id} className="p-2.5 rounded border border-red-200 bg-red-50/40">
                          <div className="font-bold">
                            [{al.article}] {al.title} ({al.verdict})
                          </div>
                          <div className="text-slate-700">{al.description}</div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Banking & Financial Ads View */}
      {subTab === 'banking' && (
        <div className="space-y-4">
          {(data?.bankingAds || []).length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500 text-sm">
              Bank reklamalari hali aniqlanmadi.
            </div>
          ) : (
            (data?.bankingAds || []).map((grp: any) => (
              <div key={grp.bank} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="bg-slate-50 border-b border-slate-200 px-4 py-3 flex items-center justify-between">
                  <div className="font-bold text-[#0F2B5B] flex items-center gap-2">
                    <Landmark className="w-4 h-4" /> {grp.bank}
                  </div>
                  <span className="text-xs text-slate-500">{grp.items.length} ta reklama</span>
                </div>
                <div className="divide-y divide-slate-200">
                  {grp.items.map((it: any) => (
                    <div key={it.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="space-y-0.5 max-w-xl">
                        <div className="font-semibold text-slate-900">
                          {it.channel} ({UZ_STATUS[it.source] || it.source}) · {new Date(it.observedAt).toLocaleString('uz-UZ')}
                        </div>
                        <div className="text-slate-600">{it.summary}</div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded font-bold ${
                            it.matchStatus === 'MATCHED'
                              ? 'bg-emerald-100 text-emerald-900'
                              : 'bg-red-100 text-red-900'
                          }`}
                        >
                          {UZ_STATUS[it.matchStatus] || it.matchStatus}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-semibold ${
                            it.essentialTermsStatus === 'OK' || it.essentialTermsStatus === 'CLEARED'
                              ? 'bg-emerald-50 text-emerald-800'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          Shartlar: {it.essentialTermsStatus}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
