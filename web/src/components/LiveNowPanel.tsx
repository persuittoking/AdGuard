import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Radio, Tv, CheckCircle2, AlertTriangle, ShieldAlert, Globe, MapPin, X, ChevronRight } from 'lucide-react';
import { apiFetch } from '../lib/api';

interface NowAlert {
  id: string;
  ruleId?: string;
  article: string;
  verdict: string;
  title: string;
  description?: string;
  status: string;
}

interface NowSlot {
  id: string;
  channel: string;
  type: string;
  brand: string;
  category: string;
  programName: string | null;
  startTime: string;
  endTime: string;
  durationSec: number;
  certificateNo: string | null;
  clearance: 'MATCHED' | 'NO_CLEARANCE';
  onAir: boolean;
  alerts: NowAlert[];
}

interface NowData {
  now: string;
  channels: Array<{ channel: string; type: string; onAir: NowSlot[]; last: NowSlot | null; nextBreakInMin: number | null }>;
  recent: NowSlot[];
  observations: Array<{
    id: string;
    source: string;
    channel: string | null;
    brand: string | null;
    category: string | null;
    place: string | null;
    url: string | null;
    observedAt: string;
    matchStatus: string;
    certificateNo: string | null;
    alerts: NowAlert[];
  }>;
}

const CATEGORY_LABEL: Record<string, string> = {
  energy_drink: 'Energetik ichimlik',
  beer_wine: 'Pivo / vino',
  zero_alcohol_beer: '0% pivo brendi',
  financial_services: 'Bank / moliya',
  food_drinks: 'Oziq-ovqat',
  general: 'Umumiy',
  gambling: 'Qimor',
};

const tashkentClock = (iso: string | Date) =>
  new Date(iso).toLocaleTimeString('uz-UZ', { timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit', hour12: false });

function ClearanceChip({ status, certNo }: { status: string; certNo?: string | null }) {
  if (status === 'MATCHED')
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800">
        <CheckCircle2 className="w-3 h-3" /> QR bor {certNo ? `· ${certNo}` : ''}
      </span>
    );
  if (status === 'DIFFERS_FROM_CLEARED')
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-900">
        <AlertTriangle className="w-3 h-3" /> Tasdiqlangandan farq qiladi
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-100 text-red-800">
      <ShieldAlert className="w-3 h-3" /> Ruxsatnomasiz
    </span>
  );
}

function AlertChips({ alerts }: { alerts: NowAlert[] }) {
  if (!alerts.length)
    return <span className="text-[11px] text-emerald-700 font-semibold">✔ Qoidabuzarlik yo‘q</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {alerts.map((a) => (
        <span
          key={a.id}
          title={a.description || a.title}
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
            a.verdict === 'VIOLATION' ? 'bg-red-600 text-white' : 'bg-amber-100 text-amber-900'
          }`}
        >
          {a.verdict === 'VIOLATION' ? '✖' : '⚠'} {a.article} · {a.title}
        </span>
      ))}
    </div>
  );
}

type Selected =
  | { kind: 'slot'; item: NowSlot }
  | { kind: 'obs'; item: NowData['observations'][number] };

const ALERT_STATUS_UZ: Record<string, string> = { OPEN: 'Ochiq', CONFIRMED: 'Tasdiqlangan', DISMISSED: 'Rad etilgan' };

function DetailDrawer({ sel, onClose }: { sel: Selected; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [reason, setReason] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');
  const it: any = sel.item;
  const alerts: NowAlert[] = it.alerts || [];
  const clearance = sel.kind === 'slot' ? it.clearance : it.matchStatus;

  const act = async (a: NowAlert, action: 'CONFIRM' | 'DISMISS') => {
    setErr('');
    if (action === 'DISMISS' && (reason[a.id] || '').trim().length < 3) {
      setErr('Rad etish sababini yozing.');
      return;
    }
    setBusy(a.id + action);
    try {
      await apiFetch(`/api/live/alerts/${a.id}`, { method: 'PATCH', body: JSON.stringify({ action, note: reason[a.id] || '' }) });
      a.status = action === 'CONFIRM' ? 'CONFIRMED' : 'DISMISSED';
      await queryClient.invalidateQueries({ queryKey: ['live-now'] });
      await queryClient.invalidateQueries({ queryKey: ['live-overview'] });
      await queryClient.invalidateQueries({ queryKey: ['failed-registry'] });
    } catch (e: any) {
      setErr(e?.message || 'Xatolik');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50" onClick={onClose}>
      <div className="w-full max-w-md h-full bg-white shadow-xl overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="p-5 border-b border-slate-200 flex items-start justify-between gap-3">
          <div>
            <div className="text-lg font-bold text-slate-900">{it.brand || '—'}</div>
            <div className="text-xs text-slate-500 mt-0.5">
              {sel.kind === 'slot'
                ? `${it.channel} · ${tashkentClock(it.startTime)}–${tashkentClock(it.endTime)}`
                : `${it.source === 'outdoor' ? it.place || 'Tashqi reklama' : it.channel || 'Internet'} · ${tashkentClock(it.observedAt)}`}
            </div>
            <div className="text-xs text-slate-500">{CATEGORY_LABEL[it.category] || it.category}</div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <div className="text-xs font-semibold text-slate-500 mb-1">QR-ruxsatnoma</div>
            <ClearanceChip status={clearance} certNo={it.certificateNo} />
          </div>

          <div>
            <div className="text-xs font-semibold text-slate-500 mb-2">Qonun bo‘yicha</div>
            {alerts.length === 0 ? (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 font-semibold">✔ Qoidabuzarlik aniqlanmadi</div>
            ) : (
              <div className="space-y-3">
                {alerts.map((a) => (
                  <div
                    key={a.id}
                    className={`p-3 rounded-xl border ${a.verdict === 'VIOLATION' ? 'border-red-200 bg-red-50' : 'border-amber-200 bg-amber-50'}`}
                  >
                    <div className={`text-sm font-bold ${a.verdict === 'VIOLATION' ? 'text-red-800' : 'text-amber-900'}`}>
                      {a.verdict === 'VIOLATION' ? '✖' : '⚠'} {a.article}
                    </div>
                    <div className="text-sm font-semibold text-slate-900 mt-0.5">{a.title}</div>
                    {a.description && <div className="text-xs text-slate-600 mt-1">{a.description}</div>}
                    {a.status === 'OPEN' ? (
                      <div className="mt-3 space-y-2">
                        <input
                          value={reason[a.id] || ''}
                          onChange={(e) => setReason((r) => ({ ...r, [a.id]: e.target.value }))}
                          placeholder="Izoh (rad etishda majburiy)"
                          className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={!!busy}
                            onClick={() => act(a, 'CONFIRM')}
                            className="flex-1 px-3 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold disabled:opacity-50"
                          >
                            Qoidabuzarlikni tasdiqlash
                          </button>
                          <button
                            type="button"
                            disabled={!!busy}
                            onClick={() => act(a, 'DISMISS')}
                            className="px-3 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-100 disabled:opacity-50"
                          >
                            Rad etish
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-2 text-xs font-semibold text-slate-600">Holat: {ALERT_STATUS_UZ[a.status] || a.status}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
            {err && <div className="mt-2 text-xs text-red-700">{err}</div>}
          </div>
          <div className="text-[11px] text-slate-500">Tasdiqlangan qoidabuzarlik “Rad etilganlar” ro‘yxatiga qo‘shiladi.</div>
        </div>
      </div>
    </div>
  );
}

export function LiveNowPanel() {
  const [selected, setSelected] = useState<Selected | null>(null);
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const q = useQuery({
    queryKey: ['live-now'],
    queryFn: () => apiFetch<NowData>('/api/live/now'),
    refetchInterval: 30_000,
  });

  if (q.isLoading) return <div className="p-6 text-center text-sm text-slate-500">Yuklanmoqda...</div>;
  if (q.isError || !q.data)
    return <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm">Ma’lumot olinmadi.</div>;

  const data = q.data;
  const onAirCount = data.channels.reduce((n, c) => n + c.onAir.length, 0);
  const violationsNow = data.channels.reduce(
    (n, c) => n + c.onAir.filter((s) => s.alerts.some((a) => a.verdict === 'VIOLATION')).length,
    0
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="relative flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75" />
            <span className="relative inline-flex rounded-full h-3 w-3 bg-red-600" />
          </span>
          <div>
            <h2 className="text-lg font-bold text-[#0F2B5B]">Hozir efirda</h2>
            <p className="text-xs text-slate-500">
              Toshkent vaqti{' '}
              <span className="font-mono font-semibold text-slate-700">
                {new Date().toLocaleTimeString('uz-UZ', { timeZone: 'Asia/Tashkent', hour12: false })}
              </span>{' '}
              · har 30 soniyada yangilanadi
            </p>
          </div>
        </div>
        <div className="flex gap-2 text-xs">
          <span className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700">
            Efirda: <b>{onAirCount}</b>
          </span>
          <span
            className={`px-3 py-1.5 rounded-lg border ${
              violationsNow ? 'bg-red-50 border-red-300 text-red-800' : 'bg-emerald-50 border-emerald-300 text-emerald-800'
            }`}
          >
            Hozirgi qoidabuzarlik: <b>{violationsNow}</b>
          </span>
        </div>
      </div>

      {/* Channels right now */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {data.channels.map((ch) => {
          const live = ch.onAir.length > 0;
          const bad = ch.onAir.some((s) => s.alerts.some((a) => a.verdict === 'VIOLATION'));
          return (
            <div
              key={ch.channel}
              className={`bg-white rounded-xl border shadow-sm p-4 ${
                bad ? 'border-red-400 ring-2 ring-red-500' : live ? 'border-blue-400' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  {ch.type === 'radio' ? <Radio className="w-4 h-4" /> : <Tv className="w-4 h-4" />} {ch.channel}
                </div>
                {live ? (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-600 text-white">● EFIRDA</span>
                ) : (
                  <span className="text-[11px] text-slate-500">
                    Keyingi reklama bloki ~{ch.nextBreakInMin ?? '?'} daq
                  </span>
                )}
              </div>

              {live ? (
                <div className="space-y-3">
                  {ch.onAir.map((s) => (
                    <div
                      key={s.id}
                      role="button"
                      onClick={() => setSelected({ kind: 'slot', item: s })}
                      className="space-y-1.5 cursor-pointer rounded-lg -m-1.5 p-1.5 hover:bg-slate-100"
                    >
                      <div className="text-sm font-semibold text-slate-900">{s.brand}</div>
                      <div className="text-[11px] text-slate-500">
                        {CATEGORY_LABEL[s.category] || s.category} · {tashkentClock(s.startTime)}–{tashkentClock(s.endTime)}
                      </div>
                      <ClearanceChip status={s.clearance} certNo={s.certificateNo} />
                      <AlertChips alerts={s.alerts} />
                    </div>
                  ))}
                </div>
              ) : ch.last ? (
                <div
                  role="button"
                  onClick={() => ch.last && setSelected({ kind: 'slot', item: ch.last })}
                  className="text-xs text-slate-600 space-y-1.5 cursor-pointer rounded-lg -m-1.5 p-1.5 hover:bg-slate-100"
                >
                  <div>
                    Oxirgi reklama: <b className="text-slate-900">{ch.last.brand}</b> ({tashkentClock(ch.last.startTime)})
                  </div>
                  <AlertChips alerts={ch.last.alerts} />
                </div>
              ) : (
                <div className="text-xs text-slate-500">Ma’lumot yo‘q</div>
              )}
            </div>
          );
        })}
      </div>

      {/* Last 60 minutes */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
        <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm text-slate-900">
          So‘nggi 60 daqiqa (TV va radio)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="text-left px-4 py-2">Vaqt</th>
                <th className="text-left px-4 py-2">Kanal</th>
                <th className="text-left px-4 py-2">Brend</th>
                <th className="text-left px-4 py-2">Toifa</th>
                <th className="text-left px-4 py-2">Ruxsatnoma</th>
                <th className="text-left px-4 py-2">Qonun bo‘yicha</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {data.recent.map((s) => (
                <tr
                  key={s.id}
                  onClick={() => setSelected({ kind: 'slot', item: s })}
                  className={`cursor-pointer hover:bg-slate-100 ${s.onAir ? 'bg-blue-50' : ''}`}
                >
                  <td className="px-4 py-2 font-mono text-slate-700">
                    {tashkentClock(s.startTime)} {s.onAir && <span className="text-red-600 font-bold">●</span>}
                  </td>
                  <td className="px-4 py-2 text-slate-700">{s.channel}</td>
                  <td className="px-4 py-2 font-semibold text-slate-900">{s.brand}</td>
                  <td className="px-4 py-2 text-slate-600">{CATEGORY_LABEL[s.category] || s.category}</td>
                  <td className="px-4 py-2">
                    <ClearanceChip status={s.clearance} />
                  </td>
                  <td className="px-4 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <AlertChips alerts={s.alerts} />
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </div>
                  </td>
                </tr>
              ))}
              {data.recent.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    So‘nggi soatda efir yozuvlari yo‘q
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selected && <DetailDrawer sel={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
