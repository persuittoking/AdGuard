import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  Image,
  Video,
  Music,
  MessageSquare,
  Upload,
  CheckCircle2,
  Loader2,
  XCircle,
  ArrowRight,
  AlertCircle,
} from 'lucide-react';
import { apiFetch, ApiError } from '../../lib/api';
import { AdvisoryBanner, StatusBadge } from '../../components/StatusBadge';

export const CATEGORIES = [
  { value: 'general', label: 'General / Umumiy' },
  { value: 'food_drinks', label: 'Food & Drinks / Oziq-ovqat va ichimliklar' },
  { value: 'medicine_supplements', label: 'Medicine & Supplements / Dori va BAD' },
  { value: 'financial_services', label: 'Financial Services / Moliya va kredit' },
  { value: 'real_estate', label: "Real Estate & Construction / Ko'chmas mulk" },
  { value: 'education', label: "Education / Ta'lim" },
  { value: 'alcohol_tobacco', label: 'Alcohol / Tobacco (Alkogol / Tamaki)' },
  { value: 'betting_gambling', label: "Betting / Gambling (Qimor o'yinlari)" },
  { value: 'childrens_goods', label: "Children's Goods / Bolalar tovarlari" },
  { value: 'events_concerts', label: 'Events & Concerts / Konsert va tadbirlar' },
  { value: 'other', label: 'Other / Boshqa' },
];

export const LANGUAGES = [
  { value: 'uz-Latn', label: "O'zbek (Lotin)" },
  { value: 'uz-Cyrl', label: 'Ўзбек (Кирилл)' },
  { value: 'ru', label: 'Русский' },
  { value: 'en', label: 'English' },
];

export const CHANNELS = [
  { value: 'tv', label: 'TV' },
  { value: 'radio', label: 'Radio' },
  { value: 'outdoor', label: 'Outdoor / Tashqi reklama' },
  { value: 'telegram', label: 'Telegram' },
  { value: 'instagram', label: 'Instagram' },
  { value: 'website', label: 'Website' },
];

export function SubmitAdPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const resubmitId = searchParams.get('resubmit');

  const [type, setType] = useState<'banner' | 'video' | 'audio' | 'social'>('banner');
  const [title, setTitle] = useState('');
  const [brand, setBrand] = useState('');
  const [category, setCategory] = useState('general');
  const [languages, setLanguages] = useState<string[]>(['uz-Latn']);
  const [channels, setChannels] = useState<string[]>(['outdoor']);
  const [socialPlatform, setSocialPlatform] = useState('telegram');
  const [socialText, setSocialText] = useState('');
  const [campaignStart, setCampaignStart] = useState('');
  const [campaignEnd, setCampaignEnd] = useState('');
  const [declaredAuthorized, setDeclaredAuthorized] = useState(false);
  const [file, setFile] = useState<File | null>(null);

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  // If resubmitting, prefill from parent submission
  const parentQuery = useQuery({
    queryKey: ['submission', resubmitId],
    queryFn: () => apiFetch<{ submission: any }>(`/api/submissions/${resubmitId}`),
    enabled: Boolean(resubmitId),
  });

  useEffect(() => {
    const p = parentQuery.data?.submission;
    if (p) {
      setType(p.type);
      setTitle(p.title);
      setBrand(p.brand);
      setCategory(p.category);
      setLanguages(p.languages?.length ? p.languages : ['uz-Latn']);
      setChannels(p.channels?.length ? p.channels : ['outdoor']);
      if (p.socialPlatform) setSocialPlatform(p.socialPlatform);
      if (p.socialText) setSocialText(p.socialText);
    }
  }, [parentQuery.data]);

  // Poll live status while analysing
  const liveQuery = useQuery({
    queryKey: ['submission-live', submittedId],
    queryFn: () => apiFetch<{ submission: any }>(`/api/submissions/${submittedId}`),
    enabled: Boolean(submittedId),
    refetchInterval: (query) => {
      const status = query.state.data?.submission?.status;
      if (!status || status === 'UPLOADED' || status === 'ANALYSING') return 1000;
      return false;
    },
  });

  const toggleMulti = (arr: string[], val: string, setter: (v: string[]) => void) => {
    if (arr.includes(val)) {
      if (arr.length > 1) setter(arr.filter((x) => x !== val));
    } else {
      setter([...arr, val]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('type', type);
      fd.append('title', title);
      fd.append('brand', brand);
      fd.append('category', category);
      fd.append('languages', JSON.stringify(languages));
      fd.append('channels', JSON.stringify(channels));
      if (type === 'social') {
        fd.append('socialPlatform', socialPlatform);
        fd.append('socialText', socialText);
      }
      if (campaignStart) fd.append('campaignStart', campaignStart);
      if (campaignEnd) fd.append('campaignEnd', campaignEnd);
      fd.append('declaredAuthorized', String(declaredAuthorized));
      if (resubmitId) fd.append('parentId', resubmitId);
      if (file) fd.append('files', file);

      const res = await apiFetch<{ submission: { id: string } }>('/api/submissions', {
        method: 'POST',
        body: fd,
      });
      setSubmittedId(res.submission.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Upload failed');
    } finally {
      setSubmitting(false);
    }
  };

  const liveSub = liveQuery.data?.submission;
  const liveReport = liveSub?.reports?.[0];
  const isFinished = liveSub && !['UPLOADED', 'ANALYSING'].includes(liveSub.status);

  if (submittedId) {
    const stepIdx = !liveSub || liveSub.status === 'UPLOADED' ? 1 : liveSub.status === 'ANALYSING' ? 2 : 3;
    return (
      <div className="max-w-3xl mx-auto space-y-5">
        <AdvisoryBanner />

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
          <h1 className="text-xl font-bold text-[#0F2B5B] mb-6">
            Tekshiruv jarayoni / Pre-Clearance Progress
          </h1>

          {/* Live Stepper */}
          <div className="grid grid-cols-3 gap-4 mb-8">
            {[
              { n: 1, label: 'Uploaded / Yuklandi' },
              { n: 2, label: 'Analysing (Gemini)' },
              { n: 3, label: 'Result / Natija' },
            ].map((s) => {
              const active = stepIdx === s.n;
              const done = stepIdx > s.n || (s.n === 3 && isFinished);
              return (
                <div
                  key={s.n}
                  className={`rounded-lg border p-4 flex items-center gap-3 ${
                    done
                      ? 'border-emerald-300 bg-emerald-50/70 text-emerald-900'
                      : active
                        ? 'border-blue-400 bg-blue-50 text-blue-900'
                        : 'border-slate-200 bg-slate-50 text-slate-400'
                  }`}
                >
                  {done ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  ) : active ? (
                    <Loader2 className="w-5 h-5 text-blue-600 animate-spin shrink-0" />
                  ) : (
                    <div className="w-5 h-5 rounded-full border-2 border-slate-300 shrink-0" />
                  )}
                  <span className="text-sm font-semibold">{s.label}</span>
                </div>
              );
            })}
          </div>

          {!isFinished && (
            <div className="text-center py-6 text-slate-600 text-sm">
              <Loader2 className="w-8 h-8 animate-spin text-blue-700 mx-auto mb-3" />
              Reklama materiallari qonunchilik moddalari bo'yicha tahlil qilinmoqda...
            </div>
          )}

          {isFinished && liveSub && (
            <div
              className={`rounded-xl border p-5 ${
                liveSub.status === 'AI_FAILED'
                  ? 'border-red-300 bg-red-50'
                  : 'border-emerald-300 bg-emerald-50'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <div className="flex items-center gap-2">
                  {liveSub.status === 'AI_FAILED' ? (
                    <XCircle className="w-6 h-6 text-red-700" />
                  ) : (
                    <CheckCircle2 className="w-6 h-6 text-emerald-700" />
                  )}
                  <h2 className="text-lg font-bold text-slate-900">
                    {liveSub.status === 'AI_FAILED'
                      ? 'AI Pre-Check Failed (Qattiq talab buzildi)'
                      : `${t('eligibleWording')} — Routed to L1 Inspector`}
                  </h2>
                </div>
                <StatusBadge status={liveSub.status} />
              </div>

              {liveReport && (
                <p className="text-sm text-slate-800 mb-4">
                  {liveReport.summaryUz || liveReport.summaryEn}
                </p>
              )}

              <div className="flex flex-wrap gap-3">
                <Link
                  to={`/agency/ads/${liveSub.id}`}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F2B5B] text-white text-sm font-semibold hover:bg-blue-900"
                >
                  <span>To'liq hisobotni ko'rish / Open Full Report</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setSubmittedId(null);
                    setTitle('');
                    setFile(null);
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50"
                >
                  Yana ariza topshirish / Submit Another
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-[#0F2B5B]">
            {resubmitId ? 'Tuzatilgan versiyani qayta topshirish / Resubmit Corrected Ad' : t('nav.submit')}
          </h1>
          <p className="text-sm text-slate-600">
            Reklama materiallarini e'lon qilishdan oldin qonunchilik talablariga muvofiqligini tekshiring.
          </p>
        </div>
      </div>

      <AdvisoryBanner />

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-6">
        {/* Ad Type selector */}
        <div>
          <label className="block text-sm font-semibold text-slate-800 mb-2">
            Reklama turi / Advertisement Type
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { id: 'banner', label: 'Banner', sub: 'JPG / PNG / WEBP', icon: Image },
              { id: 'video', label: 'Video (beta)', sub: 'MP4 ≤ 60s, ≤ 50MB', icon: Video },
              { id: 'audio', label: 'Audio (beta)', sub: 'MP3 / WAV ≤ 60s', icon: Music },
              { id: 'social', label: 'Social Post', sub: 'Text + optional media', icon: MessageSquare },
            ].map((item) => {
              const Icon = item.icon;
              const selected = type === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setType(item.id as typeof type)}
                  className={`p-3 rounded-lg border text-left transition-all ${
                    selected
                      ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <Icon className={`w-5 h-5 mb-1.5 ${selected ? 'text-blue-700' : 'text-slate-500'}`} />
                  <div className="text-sm font-semibold text-slate-900">{item.label}</div>
                  <div className="text-[11px] text-slate-500">{item.sub}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* File & Social text */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className={type === 'social' ? '' : 'md:col-span-2'}>
            <label className="block text-sm font-semibold text-slate-800 mb-1.5">
              {type === 'social' ? 'Media fayl (ixtiyoriy / optional)' : 'Reklama fayli / Ad File *'}
            </label>
            <div className="border-2 border-dashed border-slate-300 rounded-lg p-4 text-center hover:border-blue-400 transition-colors">
              <Upload className="w-6 h-6 text-slate-400 mx-auto mb-1" />
              <input
                type="file"
                required={type !== 'social'}
                accept={
                  type === 'banner'
                    ? 'image/jpeg,image/png,image/webp'
                    : type === 'video'
                      ? 'video/mp4'
                      : type === 'audio'
                        ? 'audio/mpeg,audio/wav'
                        : 'image/jpeg,image/png,image/webp,video/mp4'
                }
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="block w-full text-sm text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
              />
              {file && (
                <div className="mt-2 text-xs text-emerald-700 font-medium">
                  Selected: {file.name} ({(file.size / 1024).toFixed(1)} KB)
                </div>
              )}
            </div>
          </div>

          {type === 'social' && (
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">Platforma</label>
                <select
                  value={socialPlatform}
                  onChange={(e) => setSocialPlatform(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="telegram">Telegram</option>
                  <option value="instagram">Instagram</option>
                  <option value="youtube">YouTube</option>
                  <option value="facebook">Facebook</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">
                  Post matni / Post Text
                </label>
                <textarea
                  rows={4}
                  value={socialText}
                  onChange={(e) => setSocialText(e.target.value)}
                  placeholder="Reklama posti matnini kiriting..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          )}
        </div>

        {/* Metadata */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <label className="block text-sm font-semibold text-slate-800 mb-1">
              Reklama sarlavhasi / Campaign Title *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Masalan: Bahorgi chegirmalar banneri"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1">
              Brend / Reklama beruvchi *
            </label>
            <input
              type="text"
              required
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="Masalan: Choyxona Gold"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1">
              Mahsulot toifasi / Category *
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1">
              Kampaniya boshlanishi
            </label>
            <input
              type="date"
              value={campaignStart}
              onChange={(e) => setCampaignStart(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1">
              Kampaniya tugashi
            </label>
            <input
              type="date"
              value={campaignEnd}
              onChange={(e) => setCampaignEnd(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1.5">Tillar / Languages *</label>
            <div className="flex flex-wrap gap-2">
              {LANGUAGES.map((l) => (
                <label
                  key={l.value}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                    languages.includes(l.value)
                      ? 'bg-blue-50 border-blue-500 text-blue-900'
                      : 'bg-white border-slate-200 text-slate-700'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={languages.includes(l.value)}
                    onChange={() => toggleMulti(languages, l.value, setLanguages)}
                    className="rounded"
                  />
                  {l.label}
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1.5">
              Rejalashtirilgan kanallar / Planned Channels *
            </label>
            <div className="flex flex-wrap gap-2">
              {CHANNELS.map((ch) => (
                <label
                  key={ch.value}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                    channels.includes(ch.value)
                      ? 'bg-blue-50 border-blue-500 text-blue-900'
                      : 'bg-white border-slate-200 text-slate-700'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={channels.includes(ch.value)}
                    onChange={() => toggleMulti(channels, ch.value, setChannels)}
                    className="rounded"
                  />
                  {ch.label}
                </label>
              ))}
            </div>
          </div>
        </div>

        <label className="flex items-start gap-2.5 p-3.5 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
          <input
            type="checkbox"
            required
            checked={declaredAuthorized}
            onChange={(e) => setDeclaredAuthorized(e.target.checked)}
            className="mt-0.5 rounded border-slate-300"
          />
          <span className="text-xs sm:text-sm text-slate-700">
            Men ushbu reklama materialini topshirishga vakolatli ekanligimni va taqdim etilgan fayl e'lon
            qilinadigan fayl bilan aynan bir xil (SHA-256) bo'lishini tasdiqlayman.
          </span>
        </label>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-2.5 rounded-lg bg-[#0F2B5B] hover:bg-blue-900 text-white text-sm font-semibold flex items-center gap-2 disabled:opacity-60"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            <span>Tekshiruvga yuborish / Submit for Pre-Check</span>
          </button>
        </div>
      </form>
    </div>
  );
}
