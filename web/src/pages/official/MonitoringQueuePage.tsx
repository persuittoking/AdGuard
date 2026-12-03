import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ChevronRight, Loader2, Search } from 'lucide-react';
import { apiFetch, ApiError } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { AnnotatedAdViewer } from '../../components/AnnotatedAdViewer';
import { CATEGORY_UZ } from '../agency/AgencyHome';

/* ------------------------------------------------------------------ */
/*  Labels                                                             */
/* ------------------------------------------------------------------ */

const CHANNEL_UZ: Record<string, string> = {
  tv: 'Televideniye', radio: 'Radio', outdoor: 'Tashqi reklama', telegram: 'Telegram', instagram: 'Instagram', website: 'Veb-sayt', transport: 'Transport', indoor: 'Bino ichida',
};

type Group = 'review' | 'cleared' | 'failed' | 'returned' | 'other';
const groupOf = (status: string): Group =>
  ['L1_REVIEW', 'HEAD_REVIEW', 'ELIGIBLE'].includes(status)
    ? 'review'
    : status === 'CLEARED'
      ? 'cleared'
      : ['AI_FAILED', 'REJECTED_FINAL', 'CERT_VOID'].includes(status)
        ? 'failed'
        : status === 'RETURNED'
          ? 'returned'
          : 'other';

const STATUS_UZ: Record<string, string> = {
  UPLOADED: 'Yuklandi',
  ANALYSING: 'Tekshirilmoqda',
  ELIGIBLE: 'Ko‘rib chiqishga yuborildi',
  L1_REVIEW: 'Inspektorda',
  HEAD_REVIEW: 'Bo‘lim boshlig‘ida',
  CLEARED: 'Ruxsat berildi',
  AI_FAILED: 'Rad etildi (AI)',
  REJECTED_FINAL: 'Rad etildi',
  RETURNED: 'Qaytarildi',
  CERT_VOID: 'Ruxsatnoma bekor qilingan',
};
const DOT: Record<Group, string> = { review: '#1D4ED8', cleared: '#047857', failed: '#B91C1C', returned: '#B45309', other: '#64748B' };
const DECISION_UZ: Record<string, string> = { FORWARD: 'tasdiqlab, keyingi bosqichga yubordi', RETURN: 'agentlikka qaytardi', ESCALATE: 'boshliqqa yubordi', CLEAR: 'ruxsat berdi', REJECT_FINAL: 'rad etdi' };

const art = (n?: string | null) => (n ? `${n}-modda` : 'Tizim qoidasi');
const fmtDate = (d: string) => {
  const x = new Date(d);
  return `${String(x.getDate()).padStart(2, '0')}.${String(x.getMonth() + 1).padStart(2, '0')}.${x.getFullYear()}`;
};

function StatusText({ status }: { status: string }) {
  const g = groupOf(status);
  return (
    <span className="inline-flex items-center gap-2 text-sm text-slate-800 whitespace-nowrap">
      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: DOT[g] }} />
      {STATUS_UZ[status] || status}
    </span>
  );
}

function useMyStage() {
  const { user } = useAuth();
  return (status: string, canDeputySign?: boolean) =>
    (user?.role === 'inspector' && status === 'L1_REVIEW') ||
    (user?.role === 'head' && status === 'HEAD_REVIEW') ||
    (user?.role === 'deputy_head' && status === 'HEAD_REVIEW' && canDeputySign !== false);
}

/* ------------------------------------------------------------------ */
/*  Register (list)                                                    */
/* ------------------------------------------------------------------ */

function Register({ onOpen }: { onOpen: (id: string) => void }) {
  const isMine = useMyStage();
  const [tab, setTab] = useState<'mine' | 'all' | Group>('review');
  const [q, setQ] = useState('');

  const list = useQuery({
    queryKey: ['officials-register'],
    queryFn: () => apiFetch<{ submissions: any[] }>('/api/submissions'),
    // new applications appear without reloading the page
    refetchInterval: 10_000,
    refetchOnMount: 'always',
  });
  const { user } = useAuth();
  const isHeadRole = user?.role === 'head' || user?.role === 'deputy_head';
  const raw = list.data?.submissions || [];
  // The Head sees only applications the inspector (L1) has approved and sent on.
  const all = isHeadRole ? raw.filter((s) => ['HEAD_REVIEW', 'CLEARED', 'REJECTED_FINAL', 'CERT_VOID'].includes(s.status)) : raw;

  const counts = useMemo(() => {
    const c = { mine: 0, all: all.length, review: 0, cleared: 0, failed: 0, returned: 0, other: 0 };
    for (const s of all) {
      c[groupOf(s.status)]++;
      if (isMine(s.status)) c.mine++;
    }
    return c;
  }, [all, isMine]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return all
      .filter((s) => (tab === 'all' ? true : tab === 'mine' ? isMine(s.status) : groupOf(s.status) === tab))
      .filter((s) => !needle || [s.title, s.brand, s.agency?.name].some((v) => String(v || '').toLowerCase().includes(needle)))
      .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  }, [all, tab, q, isMine]);

  const TABS: Array<[typeof tab, string]> = [
    ['review', 'Ko‘rib chiqilmoqda'],
    ['mine', 'Qaror kutilmoqda'],
    ['cleared', 'Ruxsat berilgan'],
    ['returned', 'Qaytarilgan'],
    ['failed', 'Rad etilgan'],
    ['all', 'Barchasi'],
  ];

  return (
    <div className="bg-white border border-slate-200 rounded-lg">
      <div className="px-6 pt-5 pb-0 border-b border-slate-200">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Arizalar reyestri</h1>
            <p className="text-sm text-slate-500 mt-0.5">Reklama beruvchilar arizalari va ularning holati</p>
          </div>
          <label className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Ariza beruvchi yoki brend"
              className="w-64 rounded-md border border-slate-300 pl-8 pr-3 py-1.5 text-sm"
            />
          </label>
        </div>
        <nav className="flex gap-6 mt-5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`pb-3 -mb-px border-b-2 text-sm whitespace-nowrap ${
                tab === id ? 'border-[#0F2B5B] text-slate-900 font-semibold' : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {label} <span className="text-slate-400 font-normal">{counts[id]}</span>
            </button>
          ))}
        </nav>
      </div>

      {list.isLoading ? (
        <div className="p-10 text-center text-sm text-slate-500">Yuklanmoqda...</div>
      ) : rows.length === 0 ? (
        <div className="p-10 text-center text-sm text-slate-500">Arizalar yo‘q</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-200">
                <th className="px-6 py-3 font-medium">Sana</th>
                <th className="px-3 py-3 font-medium">Ariza beruvchi</th>
                <th className="px-3 py-3 font-medium">Reklama</th>
                <th className="px-3 py-3 font-medium">Holat</th>
                <th className="px-3 py-3 font-medium">Natija</th>
                <th className="px-6 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rows.map((s) => {
                const rr: any[] = s.reports?.[0]?.ruleResults || [];
                const fails = rr.filter((r) => r.verdict === 'FAIL');
                const warns = rr.filter((r) => r.verdict === 'NEEDS_HUMAN_ATTENTION');
                const mine = isMine(s.status);
                return (
                  <tr key={s.id} onClick={() => onOpen(s.id)} className="cursor-pointer hover:bg-slate-50">
                    <td className="px-6 py-3 text-slate-600 whitespace-nowrap tabular-nums">{fmtDate(s.createdAt)}</td>
                    <td className="px-3 py-3">
                      <div className="font-medium text-slate-900">{s.agency?.name || '—'}</div>
                      {s.agency?.repeatViolatorFlag && <div className="text-xs text-red-700">Takroriy qoidabuzar</div>}
                    </td>
                    <td className="px-3 py-3">
                      <div className="text-slate-900">{s.title}</div>
                      <div className="text-xs text-slate-500">
                        {s.brand} · {CATEGORY_UZ[s.category] || s.category}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <StatusText status={s.status} />
                      {mine && <div className="text-xs font-semibold text-[#0F2B5B] mt-0.5">Sizning qaroringiz kutilmoqda</div>}
                    </td>
                    <td className="px-3 py-3 text-slate-700">
                      {fails.length > 0 ? (
                        <span className="text-red-700">{fails.map((r) => art(r.articleNo)).join(', ')} buzilgan</span>
                      ) : rr.length === 0 ? (
                        <span className="text-slate-400">—</span>
                      ) : warns.length > 0 ? (
                        <span>Buzilish yo‘q · {warns.length} ta band tekshiriladi</span>
                      ) : (
                        <span>Talablar bajarilgan</span>
                      )}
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
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Case (one application)                                             */
/* ------------------------------------------------------------------ */

interface ChecklistItem {
  id: string;
  label: string;
  aiStatus: 'PASS' | 'WARN' | 'FAIL' | 'AUTO';
  articleNo?: string | null;
  ruleId?: string | null;
  readOnly?: boolean;
  requiresNote?: boolean;
  checked: boolean;
  note?: string;
}

function CaseView({ id, onBack }: { id: string; onBack: () => void }) {
  const { user } = useAuth();
  const isMine = useMyStage();
  const queryClient = useQueryClient();
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [mode, setMode] = useState<null | 'RETURN' | 'REJECT_FINAL'>(null);
  const [comment, setComment] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const q = useQuery({
    queryKey: ['officials-case', id],
    queryFn: () => apiFetch<{ caseData: any; checklist: ChecklistItem[] }>(`/api/officials/cases/${id}`),
  });
  const c = q.data?.caseData;

  useEffect(() => {
    if (q.data?.checklist) {
      setChecklist(q.data.checklist.map((i) => ({ ...i, note: i.note || '' })));
      setMode(null);
      setComment('');
    }
  }, [q.data?.checklist]);

  if (q.isLoading) return <div className="p-10 text-center text-sm text-slate-500">Yuklanmoqda...</div>;
  if (!c) return <div className="p-10 text-center text-sm text-slate-500">Ariza topilmadi</div>;

  const results: any[] = c.reports?.[0]?.ruleResults || [];
  const applicable = results.filter((r) => r.verdict !== 'NOT_APPLICABLE');
  const failed = applicable.filter((r) => r.verdict === 'FAIL');
  const passed = applicable.filter((r) => r.verdict === 'PASS');
  const noteItems = checklist.filter((i) => !i.readOnly && i.requiresNote);
  const plainItems = checklist.filter((i) => !i.readOnly && !i.requiresNote);
  const allPlain = plainItems.every((i) => i.checked);
  const ready = checklist.every((i) => i.readOnly || (i.checked && (!i.requiresNote || (i.note || '').trim().length >= 2)));
  const canAct = isMine(c.status, c.canDeputySign) && !c.alreadyActedByMe;
  const isHead = user?.role === 'head' || user?.role === 'deputy_head';
  const setItem = (iid: string, p: Partial<ChecklistItem>) => setChecklist((xs) => xs.map((i) => (i.id === iid ? { ...i, ...p } : i)));

  const decide = async (decision: 'FORWARD' | 'RETURN' | 'CLEAR' | 'REJECT_FINAL') => {
    setBusy(true);
    setMsg(null);
    try {
      const failedItems = checklist.filter((i) => i.aiStatus === 'FAIL' || i.aiStatus === 'WARN').map((i) => i.label);
      const res = await apiFetch<{ submission: any; certificate?: any }>(`/api/officials/cases/${c.id}/decide`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          checklist,
          failedItems: decision === 'RETURN' ? (failedItems.length ? failedItems : checklist.slice(0, 1).map((i) => i.label)) : [],
          comment,
        }),
      });
      setMsg({
        ok: true,
        text: decision === 'CLEAR' && res.certificate ? `Ruxsat berildi. Ruxsatnoma № ${res.certificate.number}` : `Qaror qayd etildi. Holat: ${STATUS_UZ[res.submission.status] || res.submission.status}`,
      });
      await queryClient.invalidateQueries({ queryKey: ['officials-register'] });
      await queryClient.invalidateQueries({ queryKey: ['officials-case', c.id] });
      await queryClient.invalidateQueries({ queryKey: ['officials-dashboard'] });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : 'Xatolik' });
    } finally {
      setBusy(false);
    }
  };

  const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div className="grid grid-cols-3 gap-4 py-2 border-b border-slate-100 last:border-0 text-sm">
      <div className="text-slate-500">{label}</div>
      <div className="col-span-2 text-slate-900">{children}</div>
    </div>
  );

  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft className="w-4 h-4" /> Arizalar reyestri
      </button>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-4 items-start">
        {/* left: facts + findings */}
        <div className="xl:col-span-3 space-y-4">
          <section className="bg-white border border-slate-200 rounded-lg">
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">{c.title}</h2>
                <div className="text-xs text-slate-500 mt-0.5">Ariza № {String(c.id).slice(-8).toUpperCase()}</div>
              </div>
              <StatusText status={c.status} />
            </div>
            <div className="px-6 py-2">
              <Row label="Ariza beruvchi">
                {c.agency?.name}
                {c.agency?.repeatViolatorFlag && <span className="ml-2 text-xs text-red-700">takroriy qoidabuzar</span>}
              </Row>
              <Row label="Brend">{c.brand}</Row>
              <Row label="Toifa">{CATEGORY_UZ[c.category] || c.category}</Row>
              {c.description && <Row label="Tavsif">{c.description}</Row>}
              <Row label="Joylashtirish">{(c.channels || []).map((x: string) => CHANNEL_UZ[x] || x).join(', ')}</Row>
              {(c.mediaFiles || [])
                .filter((m: any) => m.role === 'certificate')
                .map((m: any) => (
                  <Row key={m.id} label="Mahsulot sertifikati">
                    <a href={m.path} target="_blank" rel="noreferrer" className="text-blue-700 underline">
                      {m.originalName}
                    </a>
                  </Row>
                ))}
              {['food_drinks'].includes(c.category) && !(c.mediaFiles || []).some((m: any) => m.role === 'certificate') && (
                <Row label="Mahsulot sertifikati">
                  <span className="text-red-700">Ilova qilinmagan</span>
                </Row>
              )}
              {c.contestReason && <Row label="Agentlik e’tirozi">{c.contestReason}</Row>}
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-lg">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Tekshiruv natijasi</h3>
              <div className="text-xs text-slate-500">
                Buzilgan: <b className="text-slate-900">{failed.length}</b> · Tekshirilishi kerak: <b className="text-slate-900">{noteItems.length}</b> · Bajarilgan:{' '}
                <b className="text-slate-900">{passed.length}</b>
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {failed.map((r) => (
                <div key={r.id} className="px-6 py-3 border-l-4 border-red-700">
                  <div className="text-sm font-semibold text-slate-900">
                    {art(r.articleNo)} — {r.title}
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">{r.explanationUz}</div>
                </div>
              ))}

              {noteItems.map((i) => {
                const r = results.find((x) => `rule_${x.ruleId}` === i.id);
                return (
                  <div key={i.id} className="px-6 py-3 border-l-4 border-amber-600 space-y-2">
                    <label className="flex items-start gap-2.5">
                      <input type="checkbox" className="mt-1" checked={i.checked} disabled={!canAct} onChange={(e) => setItem(i.id, { checked: e.target.checked })} />
                      <span>
                        <span className="text-sm font-semibold text-slate-900">
                          {i.articleNo ? `${art(i.articleNo)} — ` : ''}
                          {i.label}
                        </span>
                        {r?.explanationUz && <span className="block text-xs text-slate-600 mt-0.5">{r.explanationUz}</span>}
                      </span>
                    </label>
                    {canAct && (
                      <input
                        value={i.note || ''}
                        onChange={(e) => setItem(i.id, { note: e.target.value })}
                        placeholder="Xulosa"
                        className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                      />
                    )}
                  </div>
                );
              })}

              <details className="px-6 py-3 border-l-4 border-emerald-700">
                <summary className="text-sm font-semibold text-slate-900 cursor-pointer">Bajarilgan talablar ({passed.length})</summary>
                <ul className="mt-2 space-y-1">
                  {passed.map((r) => (
                    <li key={r.id} className="text-xs text-slate-600">
                      {art(r.articleNo)} — {r.title}
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          </section>

          {(c.reviewSteps || []).length > 0 && (
            <section className="bg-white border border-slate-200 rounded-lg px-6 py-4">
              <h3 className="text-sm font-semibold text-slate-900 mb-2">Qarorlar tarixi</h3>
              <ol className="space-y-1.5">
                {(c.reviewSteps as any[]).map((rs) => (
                  <li key={rs.id} className="text-sm text-slate-700">
                    <span className="text-slate-500 tabular-nums">{rs.decidedAt ? fmtDate(rs.decidedAt) : ''}</span> · <b className="text-slate-900">{rs.reviewer?.name}</b>{' '}
                    {DECISION_UZ[rs.decision] || rs.decision}
                    {rs.comment ? <span className="text-slate-500"> — “{rs.comment}”</span> : null}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>

        {/* right: ad + decision */}
        <div className="xl:col-span-2 space-y-4">
          <section className="bg-white border border-slate-200 rounded-lg p-4">
            <AnnotatedAdViewer
              title={c.title}
              primaryFile={(c.mediaFiles || []).find((m: any) => m.role !== 'certificate')}
              socialPlatform={c.socialPlatform}
              socialText={c.socialText}
              findings={applicable.filter((r) => r.verdict !== 'PASS')}
              activeRuleId={null}
              hashVerified={c.hashMatches}
            />
          </section>

          {c.certificate && (
            <section className="bg-white border border-slate-200 rounded-lg p-4 flex items-center gap-4">
              {c.certificate.qrDataUrl && <img src={c.certificate.qrDataUrl} alt="QR" className="w-20 h-20" />}
              <div className="text-sm">
                <div className="font-semibold text-slate-900">Ruxsatnoma № {c.certificate.number}</div>
                <Link to={`/verify?c=${encodeURIComponent(c.certificate.number)}`} className="text-xs text-blue-700 underline">
                  Ochiq tekshiruv sahifasi
                </Link>
              </div>
            </section>
          )}

          {canAct && (
            <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Qaror</h3>
              {plainItems.length > 0 && (
                <label className="flex items-start gap-2.5 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={allPlain}
                    onChange={(e) => setChecklist((xs) => xs.map((i) => (!i.readOnly && !i.requiresNote ? { ...i, checked: e.target.checked } : i)))}
                  />
                  Bajarilgan talablar va ariza beruvchi tarixi bilan tanishdim
                </label>
              )}
              {mode && (
                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  rows={3}
                  placeholder={mode === 'RETURN' ? 'Ariza beruvchi nimani tuzatishi kerak' : 'Rad etish asosi'}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              )}
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={!ready || busy}
                  onClick={() => decide(isHead ? 'CLEAR' : 'FORWARD')}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-[#0F2B5B] hover:bg-blue-900 text-white text-sm font-semibold disabled:opacity-40"
                >
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                  {isHead ? 'Ruxsat berish' : 'Tasdiqlash'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const m = isHead ? 'REJECT_FINAL' : 'RETURN';
                    if (mode === m) decide(m);
                    else setMode(m);
                  }}
                  className="w-full px-4 py-2.5 rounded-md border border-slate-300 text-slate-800 text-sm font-semibold hover:bg-slate-50"
                >
                  {isHead ? (mode ? 'Rad etishni tasdiqlash' : 'Rad etish') : mode ? 'Qaytarishni tasdiqlash' : 'Qayta ishlashga qaytarish'}
                </button>
              </div>
              {!ready && <p className="text-xs text-slate-500">Qaror uchun barcha bandlarni belgilang va xulosa yozing.</p>}
            </section>
          )}

          {msg && (
            <div className={`p-3 rounded-md text-sm border ${msg.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-red-300 bg-red-50 text-red-800'}`}>{msg.text}</div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

export function MonitoringQueuePage() {
  const [params, setParams] = useSearchParams();
  const id = params.get('case');
  return id ? <CaseView id={id} onBack={() => setParams({})} /> : <Register onOpen={(x) => setParams({ case: x })} />;
}
