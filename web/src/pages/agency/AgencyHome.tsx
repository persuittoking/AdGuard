import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Paperclip } from 'lucide-react';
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
  { id: 'telegram', label: 'Telegram' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'website', label: 'Veb-sayt' },
  { id: 'transport', label: 'Transport' },
  { id: 'indoor', label: 'Bino ichida' },
];

/** Product categories for which a conformity / safety certificate must be attached. */
const CERT_CATEGORIES = ['food_drinks'];

const STATUS_UZ: Record<string, string> = {
  UPLOADED: 'Yuklandi',
  ANALYSING: 'Tekshirilmoqda',
  ELIGIBLE: 'Ko‘rib chiqishga yuborildi',
  L1_REVIEW: 'Mutaxassislar ko‘rib chiqmoqda',
  L2_REVIEW: 'Mutaxassislar ko‘rib chiqmoqda',
  HEAD_REVIEW: 'Mutaxassislar ko‘rib chiqmoqda',
  AI_FAILED: 'Rad etildi',
  CLEARED: 'Ruxsat berildi',
};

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

function Result({ id, onNew }: { id: string; onNew: () => void }) {
  const q = useQuery({
    queryKey: ['submission-live', id],
    queryFn: () => apiFetch<{ submission: any }>(`/api/submissions/${id}`),
    refetchInterval: (query) => {
      const st = query.state.data?.submission?.status;
      return !st || st === 'UPLOADED' || st === 'ANALYSING' ? 1500 : false;
    },
  });
  const s = q.data?.submission;
  const done = s && !['UPLOADED', 'ANALYSING'].includes(s.status);
  const rr: any[] = (s?.reports?.[0]?.ruleResults || []).filter((r: any) => r.verdict !== 'NOT_APPLICABLE');
  const fails = rr.filter((r) => r.verdict === 'FAIL');
  const failed = s?.status === 'AI_FAILED';

  return (
    <div className="bg-white border border-slate-200 rounded-lg">
      <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
        <div>
          <div className="text-xs text-slate-500">Ariza № {id.slice(-8).toUpperCase()}</div>
          <div className="text-base font-semibold text-slate-900">{s?.title || '...'}</div>
        </div>
        <div className="text-sm text-slate-800 inline-flex items-center gap-2">
          {!done && <Loader2 className="w-4 h-4 animate-spin text-slate-500" />}
          {s ? STATUS_UZ[s.status] || s.status : 'Yuborilmoqda'}
        </div>
      </div>
      <div className="px-6 py-4 text-sm">
        {!done ? (
          <p className="text-slate-600">Reklama «Reklama to‘g‘risida»gi Qonun (O‘RQ-776) bo‘yicha tekshirilmoqda. Bu bir necha soniya davom etadi.</p>
        ) : failed ? (
          <div className="space-y-2">
            <p className="text-slate-800">Reklama quyidagi talablarga mos kelmadi:</p>
            <ul className="space-y-1.5">
              {fails.map((r) => (
                <li key={r.id} className="border-l-4 border-red-700 pl-3">
                  <div className="font-medium text-slate-900">
                    {r.articleNo ? `${r.articleNo}-modda` : 'Tizim qoidasi'} — {r.title}
                  </div>
                  {r.howToFixUz && <div className="text-xs text-slate-600">{r.howToFixUz}</div>}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-slate-800">
            Qonun talablari buzilmagan. Ariza mutaxassislar ko‘rib chiqishiga yuborildi. Yakuniy qarordan so‘ng QR-ruxsatnoma beriladi.
          </p>
        )}
      </div>
      {done && (
        <div className="px-6 py-3 border-t border-slate-200 flex gap-2">
          <Link to={`/agency/ads/${id}`} className="px-4 py-2 rounded-md bg-[#0F2B5B] text-white text-sm font-medium hover:bg-blue-900">
            To‘liq xulosa
          </Link>
          {failed && (
            <Link to={`/agency?resubmit=${id}`} className="px-4 py-2 rounded-md border border-slate-300 text-sm text-slate-800 hover:bg-slate-50">
              Tuzatib qayta yuborish
            </Link>
          )}
          <button type="button" onClick={onNew} className="ml-auto px-4 py-2 rounded-md border border-slate-300 text-sm text-slate-800 hover:bg-slate-50">
            Yangi ariza
          </button>
        </div>
      )}
    </div>
  );
}

export function AgencyHome() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const resubmitId = searchParams.get('resubmit');

  const [type, setType] = useState<(typeof TYPES)[number]['id']>('banner');
  const [brand, setBrand] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('general');
  const [channels, setChannels] = useState<string[]>([]);
  const [socialPlatform, setSocialPlatform] = useState('telegram');
  const [socialText, setSocialText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [cert, setCert] = useState<File | null>(null);
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [lastId, setLastId] = useState<string | null>(null);

  const parent = useQuery({
    queryKey: ['submission', resubmitId],
    queryFn: () => apiFetch<{ submission: any }>(`/api/submissions/${resubmitId}`),
    enabled: Boolean(resubmitId),
  });
  useEffect(() => {
    const p = parent.data?.submission;
    if (p) {
      setLastId(null);
      setType(p.type);
      setTitle(p.title);
      setBrand(p.brand);
      setCategory(p.category);
      setChannels(p.channels || []);
      if (p.socialPlatform) setSocialPlatform(p.socialPlatform);
      if (p.socialText) setSocialText(p.socialText);
    }
  }, [parent.data]);

  const needsCert = CERT_CATEGORIES.includes(category);
  const typeMeta = TYPES.find((t) => t.id === type)!;
  const missing: string[] = [];
  if (!brand.trim()) missing.push('reklama beruvchi');
  if (!title.trim()) missing.push('reklama nomi');
  if (channels.length === 0) missing.push('joylashtirish joyi');
  if (type !== 'social' && !file) missing.push('reklama fayli');
  if (type === 'social' && !file && !socialText.trim()) missing.push('post matni yoki fayl');
  if (needsCert && !cert) missing.push('sertifikat');
  if (!agree) missing.push('tasdiq');

  const reset = () => {
    setLastId(null);
    setFile(null);
    setCert(null);
    setAgree(false);
    setTitle('');
    setSocialText('');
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
      fd.append('languages', JSON.stringify(['uz-Latn']));
      fd.append('channels', JSON.stringify(channels));
      if (type === 'social') {
        fd.append('socialPlatform', socialPlatform);
        fd.append('socialText', socialText);
      }
      fd.append('declaredAuthorized', 'true');
      if (resubmitId) fd.append('parentId', resubmitId);
      if (file) fd.append('files', file);
      if (needsCert && cert) fd.append('certificate', cert);
      const res = await apiFetch<{ submission: { id: string } }>('/api/submissions', { method: 'POST', body: fd });
      setLastId(res.submission.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Arizani yuborib bo‘lmadi');
    } finally {
      setBusy(false);
    }
  };

  if (lastId) {
    return (
      <div className="max-w-3xl mx-auto">
        <Result id={lastId} onNew={reset} />
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-lg">
      <div className="px-6 py-5 border-b border-slate-200">
        <h1 className="text-xl font-semibold text-slate-900">{resubmitId ? 'Tuzatilgan reklamani yuborish' : 'Reklamani oldindan tekshirish uchun ariza'}</h1>
        <p className="text-sm text-slate-500 mt-0.5">«Reklama to‘g‘risida»gi Qonun (O‘RQ-776) asosida</p>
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
          <Label>Reklama fayli</Label>
          <FilePicker file={file} onPick={setFile} accept={typeMeta.accept} placeholder={typeMeta.hint} />
        </div>

        {type === 'social' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <Label>Platforma</Label>
              <select value={socialPlatform} onChange={(e) => setSocialPlatform(e.target.value)} className={inputCls}>
                {['telegram', 'instagram', 'youtube', 'facebook'].map((p) => (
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
            <p className="text-xs text-slate-500 mb-3">Oziq-ovqat mahsuloti reklamasi uchun sertifikat nusxasini ilova qiling (PDF, JPG yoki PNG).</p>
            <FilePicker file={cert} onPick={setCert} accept="application/pdf,image/png,image/jpeg,image/webp" placeholder="Sertifikat tanlanmagan" />
          </div>
        )}

        <div>
          <Label>Joylashtirish joyi</Label>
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

        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" className="mt-0.5" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          Ushbu reklamani yuborishga vakolatim borligini va ma’lumotlar to‘g‘riligini tasdiqlayman.
        </label>

        {error && <div className="p-3 rounded-md border border-red-300 bg-red-50 text-sm text-red-800">{error}</div>}
      </div>

      <div className="px-6 py-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-slate-500">{missing.length ? `To‘ldirilmagan: ${missing.join(', ')}` : 'Ariza yuborishga tayyor'}</span>
        <button
          type="submit"
          disabled={missing.length > 0 || busy}
          className="px-5 py-2.5 rounded-md bg-[#0F2B5B] hover:bg-blue-900 text-white text-sm font-semibold disabled:opacity-40 inline-flex items-center gap-2"
        >
          {busy && <Loader2 className="w-4 h-4 animate-spin" />} Arizani yuborish
        </button>
      </div>
    </form>
  );
}
