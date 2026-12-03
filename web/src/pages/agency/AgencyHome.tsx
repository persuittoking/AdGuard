import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, ChevronDown, Loader2, Paperclip, Search } from 'lucide-react';
import { apiFetch, ApiError } from '../../lib/api';

export const CATEGORY_UZ: Record<string, string> = {
  general: 'Umumiy',
  food_drinks: 'Oziq-ovqat va ichimliklar',
  medicine_supplements: 'Dori vositalari va BFQ',
  financial_services: 'Bank va moliya',
  real_estate: 'Ko‘chmas mulk',
  education: 'Ta’lim',
  alcohol_tobacco: 'Alkogol va tamaki',
  betting_gambling: 'Qimor va bukmeker',
  childrens_goods: 'Bolalar tovarlari',
  events_concerts: 'Konsert va tadbirlar',
  other: 'Boshqa',
};

const TYPES = [
  { id: 'banner', label: 'Banner (rasm)', accept: 'image/png,image/jpeg,image/webp', hint: 'PNG, JPG yoki WEBP' },
  { id: 'video', label: 'Video', accept: 'video/mp4', hint: 'MP4, 60 soniyagacha' },
  { id: 'audio', label: 'Audio', accept: 'audio/mpeg,audio/wav,audio/mp3', hint: 'MP3 yoki WAV, 60 soniyagacha' },
  { id: 'social', label: 'Ijtimoiy tarmoq posti', accept: 'image/png,image/jpeg,image/webp,video/mp4', hint: 'Rasm yoki video (ixtiyoriy)' },
] as const;

const CHANNELS = [
  { id: 'tv', label: 'Televideniye' },
  { id: 'radio', label: 'Radio' },
  { id: 'outdoor', label: 'Tashqi reklama' },
  { id: 'transport', label: 'Transport' },
  { id: 'indoor', label: 'Bino ichida' },
];

/** Product categories for which a conformity / safety certificate must be attached. */
const CERT_CATEGORIES = ['food_drinks'];

const Label = ({ children }: { children: React.ReactNode }) => <div className="text-sm font-medium text-slate-700 mb-1.5">{children}</div>;
const inputCls = 'w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F2B5B]/30';

function FilePicker({ file, onPick, accept, placeholder }: { file: File | null; onPick: (f: File | null) => void; accept: string; placeholder: string }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="flex items-center gap-3">
      <button type="button" onClick={() => ref.current?.click()} className="px-3 py-2 rounded-md border border-slate-300 text-sm text-slate-800 hover:bg-slate-50 inline-flex items-center gap-2">
        <Paperclip className="w-4 h-4" /> Faylni tanlash
      </button>
      <span className="text-sm text-slate-600 truncate">{file ? file.name : placeholder}</span>
      <input ref={ref} type="file" accept={accept} className="hidden" onChange={(e) => onPick(e.target.files?.[0] || null)} />
    </div>
  );
}

const STEPS = ['1. Ma’lumotlar', '2. Tekshiruv', '3. Natija'];
const PENDING = ['UPLOADED', 'ANALYSING', 'ELIGIBLE', 'L1_REVIEW', 'L2_REVIEW', 'HEAD_REVIEW'];
const STAGES = ['AI tekshiruvi', 'Inspektor', 'Bo‘lim boshlig‘i'];
const STAGE_OF: Record<string, number> = { UPLOADED: 0, ANALYSING: 0, ELIGIBLE: 1, L1_REVIEW: 1, L2_REVIEW: 2, HEAD_REVIEW: 2 };

const formatTashkent = (v?: string | null) =>
  v
    ? new Date(v)
        .toLocaleString('ru-RU', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
        .replace(',', '')
    : '—';

function Stepper({ current }: { current: number }) {
  return (
    <ol className="grid grid-cols-3 gap-3 px-6 pt-4">
      {STEPS.map((label, i) => (
        <li
          key={label}
          aria-current={i === current ? 'step' : undefined}
          className={`pb-2 text-center text-sm border-b-2 ${i === current ? 'border-[#0F2B5B] text-slate-900 font-medium' : 'border-slate-200 text-slate-500'}`}
        >
          {label}
        </li>
      ))}
    </ol>
  );
}

function Progress({ id, onNew }: { id: string; onNew: () => void }) {
  const q = useQuery({
    queryKey: ['submission-live', id],
    queryFn: () => apiFetch<{ submission: any }>(`/api/submissions/${id}`),
    refetchInterval: (query) => {
      const st = query.state.data?.submission?.status;
      return !st || PENDING.includes(st) ? 3000 : false;
    },
  });
  const s = q.data?.submission;
  const pending = !s || PENDING.includes(s.status);
  const approved = s?.status === 'CLEARED';
  const returned = s?.status === 'RETURNED';
  const fails: any[] = (s?.reports?.[0]?.ruleResults || []).filter((r: any) => r.verdict === 'FAIL');
  const lastStep = s?.reviewSteps?.[s.reviewSteps.length - 1];
  const stage = STAGE_OF[s?.status] ?? 0;

  return (
    <div className="bg-white border border-slate-200 rounded-lg">
      <Stepper current={pending ? 1 : 2} />
      <div className="px-6 py-4 border-b border-slate-200">
        <div className="text-xs text-slate-500">Ariza № {id.slice(-8).toUpperCase()}</div>
        <div className="text-base font-semibold text-slate-900">{s?.title || '...'}</div>
        {s && <div className="text-xs text-slate-500 mt-1">So‘ralgan efir vaqti: {formatTashkent(s.campaignStart)} (Toshkent vaqti)</div>}
      </div>

      <div className="px-6 py-4 text-sm space-y-3">
        {q.isError ? (
          <p className="text-red-800">Arizani yuklab bo‘lmadi. Sahifani yangilang.</p>
        ) : pending ? (
          <>
            <p className="text-slate-700">Reklamangiz tekshirilmoqda. Sahifa avtomatik yangilanadi.</p>
            <ul className="space-y-2">
              {STAGES.map((name, i) => (
                <li key={name} className="flex items-center gap-3">
                  {i === stage ? (
                    <Loader2 className="w-4 h-4 animate-spin text-slate-500" />
                  ) : (
                    <span className="w-4 flex justify-center">
                      <span className={`w-2 h-2 rounded-full ${i < stage ? 'bg-emerald-600' : 'bg-slate-300'}`} />
                    </span>
                  )}
                  <span className={i <= stage ? 'text-slate-900' : 'text-slate-500'}>{name}</span>
                  <span className="ml-auto text-xs text-slate-500">{i < stage ? 'Bajarildi' : i === stage ? 'Jarayonda' : 'Kutilmoqda'}</span>
                </li>
              ))}
            </ul>
          </>
        ) : approved ? (
          <div className="border-l-4 border-emerald-700 pl-3 space-y-1">
            <div className="font-semibold text-slate-900">Ruxsat berildi</div>
            <p className="text-slate-800">
              Efirga chiqish vaqti: {formatTashkent(s.campaignStart)} (Toshkent vaqti).
            </p>
            {s.certificate && <p className="text-xs text-slate-600">QR ruxsatnoma: {s.certificate.number}</p>}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="font-semibold text-slate-900">{returned ? 'Tuzatish uchun qaytarildi' : 'Rad etildi'}</div>
            {lastStep?.comment && <p className="text-slate-800">Reviewer’s comment: {lastStep.comment}</p>}
            <ul className="space-y-2">
              {fails.map((r) => (
                <li key={r.id} className="border-l-4 border-red-700 pl-3">
                  <div className="font-medium text-slate-900">{r.articleNo ? `${r.articleNo}-modda` : 'Tizim qoidasi'}</div>
                  <div className="text-slate-800">{r.explanationUz || r.title}</div>
                  {r.howToFixUz && <div className="text-xs text-slate-600">Qanday tuzatish kerak: {r.howToFixUz}</div>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="px-6 py-3 border-t border-slate-200 flex flex-wrap gap-2">
        {!pending && (
          <Link to={`/agency/ads/${id}`} className="px-4 py-2 rounded-md bg-[#0F2B5B] text-white text-sm font-medium hover:bg-blue-900">
            To‘liq xulosa
          </Link>
        )}
        {!pending && !approved && (
          <Link to={`/agency?resubmit=${id}`} className="px-4 py-2 rounded-md border border-slate-300 text-sm text-slate-800 hover:bg-slate-50">
            Tuzatib qayta yuborish
          </Link>
        )}
        <button type="button" onClick={onNew} className="ml-auto px-4 py-2 rounded-md border border-slate-300 text-sm text-slate-800 hover:bg-slate-50">
          Yangi ariza
        </button>
      </div>
    </div>
  );
}

/** Right-hand panel: full text of Law O‘RQ-776, searchable, one article open at a time. */
function LawPanel() {
  const q = useQuery({
    queryKey: ['law-articles-public'],
    queryFn: () => apiFetch<{ articles: Array<{ articleNo: string; title: string; textUz: string }> }>('/api/law-articles'),
    staleTime: Infinity,
  });
  const [open, setOpen] = useState<string | null>(null);
  const [needle, setNeedle] = useState('');
  const list = (q.data?.articles || []).filter((a) => {
    const n = needle.trim().toLowerCase();
    return !n || a.articleNo === n.replace(/[^0-9-]/g, '') || a.title.toLowerCase().includes(n) || a.textUz.toLowerCase().includes(n);
  });
  const body = (a: { title: string; textUz: string }) => {
    const lines = a.textUz.split('\n').map((l) => l.trim()).filter(Boolean);
    // the first line of each article is its heading ("46-modda. ...")
    return /^\d+(-\d+)?-modda\./.test(lines[0] || '') ? lines.slice(1) : lines;
  };

  return (
    <aside className="bg-white border border-slate-200 rounded-lg lg:sticky lg:top-4 flex flex-col lg:max-h-[calc(100vh-2rem)]">
      <div className="px-4 py-4 border-b border-slate-200">
        <div className="flex items-center gap-2 text-slate-900">
          <BookOpen className="w-4 h-4" />
          <span className="font-semibold">O‘RQ-776</span>
        </div>
        <p className="text-xs text-slate-500 mt-0.5">O‘zbekiston Respublikasining “Reklama to‘g‘risida”gi Qonuni (rasmiy matn)</p>
        <label className="relative block mt-3">
          <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={needle}
            onChange={(e) => setNeedle(e.target.value)}
            placeholder="Modda raqami yoki so‘z"
            className="w-full rounded-md border border-slate-300 pl-8 pr-3 py-1.5 text-sm"
          />
        </label>
      </div>
      <div className="overflow-y-auto divide-y divide-slate-100">
        {q.isLoading && <div className="p-4 text-sm text-slate-500">Yuklanmoqda…</div>}
        {q.isError && <div className="p-4 text-sm text-red-700">Qonun matnini yuklab bo‘lmadi.</div>}
        {!q.isLoading && list.length === 0 && !q.isError && <div className="p-4 text-sm text-slate-500">Hech narsa topilmadi</div>}
        {list.map((a) => {
          const isOpen = open === a.articleNo;
          return (
            <div key={a.articleNo}>
              <button
                type="button"
                onClick={() => setOpen(isOpen ? null : a.articleNo)}
                className="w-full text-left px-4 py-2.5 flex items-start gap-2 hover:bg-slate-50"
              >
                <span className="text-xs font-semibold text-slate-500 w-14 shrink-0 pt-0.5">{a.articleNo}-modda</span>
                <span className="text-sm text-slate-800 flex-1">{a.title}</span>
                <ChevronDown className={`w-4 h-4 text-slate-400 shrink-0 mt-0.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </button>
              {isOpen && (
                <div className="px-4 pb-3 pl-[4.5rem] space-y-1.5">
                  {body(a).map((l, i) => (
                    <p key={i} className={`text-xs leading-relaxed ${l.startsWith('(') ? 'text-slate-400 italic' : 'text-slate-700'}`}>
                      {l}
                    </p>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}

export function AgencyHome() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const resubmitId = searchParams.get('resubmit');

  const [type, setType] = useState<(typeof TYPES)[number]['id']>('banner');
  const [brand, setBrand] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('general');
  const [channels, setChannels] = useState<string[]>([]);
  const [socialPlatform, setSocialPlatform] = useState('youtube');
  const [socialText, setSocialText] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [cert, setCert] = useState<File | null>(null);
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [broadcastAt, setBroadcastAt] = useState('');
  // The current application lives in the URL, so a page refresh keeps the Review / Result step.
  const lastId = searchParams.get('ad');

  const parent = useQuery({
    queryKey: ['submission', resubmitId],
    queryFn: () => apiFetch<{ submission: any }>(`/api/submissions/${resubmitId}`),
    enabled: Boolean(resubmitId),
  });
  useEffect(() => {
    const p = parent.data?.submission;
    if (p) {
      setType(p.type);
      setTitle(p.title);
      setBrand(p.brand);
      setCategory(p.category);
      setChannels(p.channels || []);
      if (p.socialPlatform) setSocialPlatform(p.socialPlatform);
      if (p.socialText) setSocialText(p.socialText);
      if (p.description) setDescription(p.description);
    }
  }, [parent.data]);

  const needsCert = CERT_CATEGORIES.includes(category);
  const typeMeta = TYPES.find((t) => t.id === type)!;
  const missing: string[] = [];
  if (!brand.trim()) missing.push('reklama beruvchi');
  if (!title.trim()) missing.push('reklama nomi');
  if (description.trim().length < 10) missing.push('tavsif');
  if (channels.length === 0) missing.push('joylashtirish');
  if (!broadcastAt) missing.push('efir vaqti');
  if (type !== 'social' && !file) missing.push('reklama fayli');
  if (type === 'social' && !file && !socialText.trim()) missing.push('post matni yoki fayl');
  if (needsCert && !cert) missing.push('sertifikat');
  if (!agree) missing.push('tasdiqlash');

  const reset = () => {
    setFile(null);
    setBroadcastAt('');
    setCert(null);
    setAgree(false);
    setTitle('');
    setSocialText('');
    setDescription('');
    navigate('/agency', { replace: true });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (missing.length) return;
    setError('');
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('type', type);
      fd.append('title', title.trim());
      fd.append('brand', brand.trim());
      fd.append('category', category);
      fd.append('description', description.trim());
      fd.append('languages', JSON.stringify(['uz-Latn']));
      fd.append('channels', JSON.stringify(channels));
      if (type === 'social') {
        fd.append('socialPlatform', socialPlatform);
        fd.append('socialText', socialText);
      }
      fd.append('declaredAuthorized', 'true');
      fd.append('campaignStart', `${broadcastAt}:00+05:00`);
      if (resubmitId) fd.append('parentId', resubmitId);
      if (file) fd.append('files', file);
      if (needsCert && cert) fd.append('certificate', cert);
      const res = await apiFetch<{ submission: { id: string } }>('/api/submissions', { method: 'POST', body: fd });
      setSearchParams({ ad: res.submission.id }, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Arizani yuborib bo‘lmadi');
    } finally {
      setBusy(false);
    }
  };

  if (lastId) {
    return (
      <div className="max-w-3xl mx-auto">
        <Progress id={lastId} onNew={reset} />
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-5 items-start">
    <form onSubmit={submit} className="bg-white border border-slate-200 rounded-lg">
      <Stepper current={0} />
      <div className="px-6 py-5 border-b border-slate-200">
        <h1 className="text-xl font-semibold text-slate-900">{resubmitId ? 'Tuzatilgan reklamani qayta yuborish' : 'Reklamani oldindan ruxsatdan o‘tkazish uchun ariza'}</h1>
        <p className="text-sm text-slate-500 mt-0.5">“Reklama to‘g‘risida”gi Qonun (O‘RQ-776) asosida</p>
      </div>

      <div className="px-6 py-5 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <Label>Reklama beruvchi (tashkilot / brend)</Label>
            <input value={brand} onChange={(e) => setBrand(e.target.value)} className={inputCls} />
          </div>
          <div>
            <Label>Reklama nomi</Label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
          </div>
          <div>
            <Label>Mahsulot toifasi</Label>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls}>
              {Object.entries(CATEGORY_UZ).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label>Reklama turi</Label>
            <select
              value={type}
              onChange={(e) => {
                setType(e.target.value as any);
                setFile(null);
              }}
              className={inputCls}
            >
              {TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <Label>Reklama tavsifi</Label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            maxLength={2000}
            placeholder="Nima reklama qilinmoqda, asosiy xabar va maqsadli auditoriya"
            className={inputCls}
          />
          <div className="text-[11px] text-slate-400 mt-1 text-right">{description.length} / 2000</div>
        </div>

        <div>
          <Label>Reklama fayli</Label>
          <FilePicker file={file} onPick={setFile} accept={typeMeta.accept} placeholder={typeMeta.hint} />
        </div>

        {type === 'social' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <Label>Platforma</Label>
              <select value={socialPlatform} onChange={(e) => setSocialPlatform(e.target.value)} className={inputCls}>
                {['youtube', 'facebook'].map((p) => (
                  <option key={p} value={p}>
                    {p[0].toUpperCase() + p.slice(1)}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <Label>Post matni</Label>
              <textarea value={socialText} onChange={(e) => setSocialText(e.target.value)} rows={3} className={inputCls} />
            </div>
          </div>
        )}

        {needsCert && (
          <div className="border border-slate-300 rounded-md p-4 bg-slate-50">
            <Label>Mahsulot muvofiqlik (sifat) sertifikati</Label>
            <p className="text-xs text-slate-500 mb-3">Oziq-ovqat reklamasi uchun sertifikat nusxasini ilova qiling (PDF, JPG yoki PNG).</p>
            <FilePicker file={cert} onPick={setCert} accept="application/pdf,image/png,image/jpeg,image/webp" placeholder="Sertifikat tanlanmagan" />
          </div>
        )}

        <div>
          <Label>Joylashtirish</Label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-y-2">
            {CHANNELS.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm text-slate-800">
                <input
                  type="checkbox"
                  checked={channels.includes(c.id)}
                  onChange={(e) => setChannels((p) => (e.target.checked ? [...p, c.id] : p.filter((x) => x !== c.id)))}
                />
                {c.label}
              </label>
            ))}
          </div>
        </div>

        <div className="sm:w-1/2">
          <Label>Efirga chiqish sanasi va vaqti (Toshkent vaqti)</Label>
          <input type="datetime-local" value={broadcastAt} onChange={(e) => setBroadcastAt(e.target.value)} className={inputCls} />
          <p className="text-xs text-slate-500 mt-1">Televideniye va radioda energetik ichimliklar faqat 22:00–07:00, pivo va vino faqat 23:00–07:00 oralig‘ida reklama qilinadi.</p>
        </div>

        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" className="mt-0.5" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          Ushbu reklamani yuborishga vakolatim borligini va ma’lumotlar to‘g‘ri ekanini tasdiqlayman.
        </label>

        {error && <div className="p-3 rounded-md border border-red-300 bg-red-50 text-sm text-red-800">{error}</div>}
      </div>

      <div className="px-6 py-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-slate-500">{missing.length ? `To‘ldirilmagan: ${missing.join(', ')}` : 'Yuborishga tayyor'}</span>
        <button
          type="submit"
          disabled={missing.length > 0 || busy}
          className="px-5 py-2.5 rounded-md bg-[#0F2B5B] hover:bg-blue-900 text-white text-sm font-semibold disabled:opacity-40 inline-flex items-center gap-2"
        >
          {busy && <Loader2 className="w-4 h-4 animate-spin" />} Arizani yuborish
        </button>
      </div>
    </form>
    <LawPanel />
    </div>
  );
}
