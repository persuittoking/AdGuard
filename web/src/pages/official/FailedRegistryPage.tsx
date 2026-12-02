import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertOctagon, MessageSquare, Save, ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../../lib/api';
import { CATEGORIES } from '../agency/SubmitAdPage';
import { CATEGORY_UZ } from '../agency/AgencyHome';

export function FailedRegistryPage() {
  const queryClient = useQueryClient();
  const [agency, setAgency] = useState('');
  const [article, setArticle] = useState('');
  const [category, setCategory] = useState('ALL');
  const [source, setSource] = useState('ALL');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const query = useQuery({
    queryKey: ['failed-registry', agency, article, category, source],
    queryFn: () => {
      const p = new URLSearchParams();
      if (agency.trim()) p.set('agency', agency.trim());
      if (article.trim()) p.set('article', article.trim());
      if (category !== 'ALL') p.set('category', category);
      if (source !== 'ALL') p.set('source', source);
      return apiFetch<{ entries: any[] }>(`/api/officials/failed-registry?${p.toString()}`);
    },
  });

  const saveNote = async (id: string) => {
    await apiFetch(`/api/officials/failed-registry/${id}/note`, {
      method: 'PATCH',
      body: JSON.stringify({ note: noteDraft }),
    });
    setEditingId(null);
    await queryClient.invalidateQueries({ queryKey: ['failed-registry'] });
  };

  const entries = query.data?.entries || [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#0F2B5B] flex items-center gap-2">
          <AlertOctagon className="w-6 h-6 text-red-700" />
          Rad etilgan reklamalar
        </h1>
        <p className="text-sm text-slate-600">
          AI, mutaxassis yoki efir monitoringi rad etgan reklamalar (3 yil).
        </p>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm grid grid-cols-1 sm:grid-cols-4 gap-3">
        <input
          type="text"
          value={agency}
          onChange={(e) => setAgency(e.target.value)}
          placeholder="Agentlik nomi..."
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          type="text"
          value={article}
          onChange={(e) => setArticle(e.target.value)}
          placeholder="Modda (masalan: 46, 37, 18)..."
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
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
        <select
          value={source}
          onChange={(e) => setSource(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="ALL">Barcha manbalar</option>
          <option value="PRECHECK">AI rad etgan</option>
          <option value="OFFICIAL">Mutaxassis rad etgan</option>
          <option value="LIVE">Efir monitoringi</option>
        </select>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-600">
            <tr>
              <th className="px-4 py-3">Reklama / Brend</th>
              <th className="px-4 py-3">Agentlik</th>
              <th className="px-4 py-3">Manba va toifa</th>
              <th className="px-4 py-3">Buzilgan moddalar</th>
              <th className="px-4 py-3">Sana</th>
              <th className="px-4 py-3">Izoh / Hisobot</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {entries.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  Yozuvlar topilmadi.
                </td>
              </tr>
            )}
            {entries.map((e) => (
              <tr key={e.id} className="hover:bg-slate-50 align-top">
                <td className="px-4 py-3">
                  <div className="flex items-start gap-2.5">
                    {e.submission?.mediaFiles?.[0]?.mime?.startsWith('image/') && (
                      <img
                        src={e.submission.mediaFiles[0].path}
                        alt={e.brand}
                        className="w-12 h-12 rounded object-cover border border-slate-200 shrink-0"
                      />
                    )}
                    <div>
                      <div className="font-semibold text-slate-900">{e.brand}</div>
                      <div className="text-xs text-slate-600 line-clamp-2 max-w-xs">{e.summary}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Kanallar: {(e.channels || []).join(', ') || '—'}
                      </div>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-800">{e.agencyName}</div>
                  {(e.submission?.agency?.repeatViolatorFlag || e.agencyViolationCount >= 3) && (
                    <span className="inline-block mt-1 px-2 py-0.5 rounded bg-red-100 text-red-900 text-[10px] font-bold">
                      TAKRORIY QOIDABUZAR ({e.agencyViolationCount})
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-xs">
                  <span
                    className={`inline-block px-2 py-0.5 rounded font-semibold ${
                      e.source === 'LIVE'
                        ? 'bg-purple-100 text-purple-900'
                        : e.source === 'OFFICIAL'
                          ? 'bg-red-100 text-red-900'
                          : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {e.source === 'LIVE' ? 'Efir' : e.source === 'OFFICIAL' ? 'Mutaxassis' : 'AI'}
                  </span>
                  <div className="text-slate-500 mt-1">{CATEGORY_UZ[e.category] || e.category}</div>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1">
                    {(e.brokenArticles || []).map((art: string, idx: number) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 rounded bg-red-50 border border-red-200 text-red-800 text-xs font-bold"
                      >
                        {art}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                  {new Date(e.createdAt).toLocaleDateString()}
                </td>
                <td className="px-4 py-3 text-xs space-y-1.5 min-w-[200px]">
                  {e.submissionId && (
                    <Link
                      to={`/official/queue?case=${e.submissionId}`}
                      className="inline-flex items-center gap-1 text-blue-700 hover:underline font-semibold"
                    >
                      Ochish <ExternalLink className="w-3 h-3" />
                    </Link>
                  )}
                  {editingId === e.id ? (
                    <div className="flex gap-1 mt-1">
                      <input
                        type="text"
                        value={noteDraft}
                        onChange={(ev) => setNoteDraft(ev.target.value)}
                        className="flex-1 rounded border border-slate-300 px-2 py-1 text-xs"
                        placeholder="Izoh yozing..."
                      />
                      <button
                        type="button"
                        onClick={() => saveNote(e.id)}
                        className="px-2 py-1 rounded bg-[#0F2B5B] text-white"
                      >
                        <Save className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-slate-600">{e.note || '—'}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(e.id);
                          setNoteDraft(e.note || '');
                        }}
                        className="text-slate-500 hover:text-blue-700"
                        title="Izoh"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
