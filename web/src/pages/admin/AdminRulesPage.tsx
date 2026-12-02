import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Scale, BookOpen, RefreshCw, Upload, Save, Edit3 } from 'lucide-react';
import { apiFetch, ApiError } from '../../lib/api';

export function AdminRulesPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'rules' | 'law'>('rules');
  const [editingRule, setEditingRule] = useState<any>(null);
  const [lawSearch, setLawSearch] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const rulesQuery = useQuery({
    queryKey: ['admin-rules'],
    queryFn: () => apiFetch<{ rulesVersion: number; rules: any[] }>('/api/admin/rules'),
  });

  const lawQuery = useQuery({
    queryKey: ['admin-law'],
    queryFn: () => apiFetch<{ isMock: boolean; articles: any[] }>('/api/admin/law-articles'),
  });

  const saveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRule) return;
    setErrMsg('');
    setStatusMsg('');
    try {
      const res = await apiFetch<{ rulesVersion: number }>(`/api/admin/rules/${editingRule.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: editingRule.title,
          kind: editingRule.kind,
          articleHint: editingRule.articleHint,
          passIf: editingRule.passIf,
          failIf: editingRule.failIf,
          howToFixTemplate: editingRule.howToFixTemplate,
          active: editingRule.active,
        }),
      });
      setStatusMsg(`Rule ${editingRule.ruleCode} saved. Rules version bumped to v${res.rulesVersion}.`);
      setEditingRule(null);
      await queryClient.invalidateQueries({ queryKey: ['admin-rules'] });
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : 'Saqlanmadi');
    }
  };

  const handleReloadLaw = async () => {
    setErrMsg('');
    setStatusMsg('');
    try {
      const res = await apiFetch<{ articleCount: number; isMock: boolean }>('/api/admin/law-reload', {
        method: 'POST',
      });
      setStatusMsg(`Reloaded ${res.articleCount} articles from law_sources/ (mock=${res.isMock}).`);
      await queryClient.invalidateQueries({ queryKey: ['admin-law'] });
      await queryClient.invalidateQueries({ queryKey: ['health'] });
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : 'Reload failed');
    }
  };

  const handleLawUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setErrMsg('');
    setStatusMsg('');
    try {
      const fd = new FormData();
      fd.append('file', f);
      const res = await apiFetch<{ filename: string; articleCount: number }>('/api/admin/law-upload', {
        method: 'POST',
        body: fd,
      });
      setStatusMsg(`Uploaded ${res.filename} and parsed ${res.articleCount} articles.`);
      await queryClient.invalidateQueries({ queryKey: ['admin-law'] });
      await queryClient.invalidateQueries({ queryKey: ['health'] });
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : 'Yuklanmadi');
    }
  };

  const filteredArticles = (lawQuery.data?.articles || []).filter(
    (a) =>
      !lawSearch.trim() ||
      a.articleNo.includes(lawSearch.trim()) ||
      a.title.toLowerCase().includes(lawSearch.toLowerCase()) ||
      a.textUz.toLowerCase().includes(lawSearch.toLowerCase())
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F2B5B] flex items-center gap-2">
            <Scale className="w-6 h-6" /> Qoidalar va qonun matni
          </h1>
          <p className="text-sm text-slate-600">
            Qoidalar versiyasi: <strong>v{rulesQuery.data?.rulesVersion ?? 1}</strong> · Asosiy matn — O‘RQ-776 (o‘zbek tilida).
          </p>
        </div>

        <div className="flex rounded-lg overflow-hidden border border-slate-300 text-xs bg-white">
          <button
            type="button"
            onClick={() => setTab('rules')}
            className={`px-4 py-2 font-semibold ${tab === 'rules' ? 'bg-[#0F2B5B] text-white' : 'text-slate-700'}`}
          >
            Rules ({rulesQuery.data?.rules?.length || 0})
          </button>
          <button
            type="button"
            onClick={() => setTab('law')}
            className={`px-4 py-2 font-semibold ${tab === 'law' ? 'bg-[#0F2B5B] text-white' : 'text-slate-700'}`}
          >
            Law Articles ({lawQuery.data?.articles?.length || 0})
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-semibold">
          {statusMsg}
        </div>
      )}
      {errMsg && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-300 text-red-800 text-xs">{errMsg}</div>
      )}

      {tab === 'rules' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 uppercase text-slate-600">
              <tr>
                <th className="px-4 py-3">Qoida ID</th>
                <th className="px-4 py-3">Bo‘lim va nomi</th>
                <th className="px-4 py-3">Turi</th>
                <th className="px-4 py-3">Modda(lar)</th>
                <th className="px-4 py-3">Qo‘llanilishi</th>
                <th className="px-4 py-3 text-right">Tahrirlash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {(rulesQuery.data?.rules || []).map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono font-bold text-[#0F2B5B]">{r.ruleCode}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{r.section}</div>
                    <div className="text-slate-600">{r.title}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2 py-0.5 rounded font-semibold uppercase ${
                        r.kind === 'hard'
                          ? 'bg-red-50 text-red-800 border border-red-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {r.kind}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono">{r.articleHint}-modda</td>
                  <td className="px-4 py-3 text-slate-600">
                    <div>Types: {(r.appliesToTypes || []).join(', ')}</div>
                    <div>Cats: {(r.appliesToCategories || []).join(', ')}</div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setEditingRule({ ...r })}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Tahrirlash
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'law' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
            <input
              type="text"
              value={lawSearch}
              onChange={(e) => setLawSearch(e.target.value)}
              placeholder="Modda raqami yoki matn bo‘yicha qidirish..."
              className="flex-1 min-w-[220px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleReloadLaw}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold hover:bg-slate-50"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Qonun matnini qayta yuklash
              </button>
              <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0F2B5B] text-white text-xs font-semibold cursor-pointer hover:bg-blue-900">
                <Upload className="w-3.5 h-3.5" /> Qonun faylini yuklash
                <input type="file" accept=".txt" onChange={handleLawUpload} className="hidden" />
              </label>
            </div>
          </div>

          <div className="space-y-3">
            {filteredArticles.map((a) => (
              <div key={a.id} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="font-bold text-[#0F2B5B] flex items-center gap-1.5 text-sm">
                    <BookOpen className="w-4 h-4" />
                    {a.articleNo}-modda. {a.title}
                  </div>
                  <span className="text-[11px] font-mono text-slate-500">
                    {a.lawCode} · {a.versionDate}
                  </span>
                </div>
                <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">{a.textUz}</p>
                {a.textRu && (
                  <details className="mt-2 text-xs text-slate-600">
                    <summary className="cursor-pointer font-medium text-blue-700">
                      Rus tilidagi matn (ma’lumot uchun)
                    </summary>
                    <p className="mt-1 whitespace-pre-wrap bg-slate-50 p-2.5 rounded border border-slate-200">
                      {a.textRu}
                    </p>
                  </details>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {editingRule && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <form onSubmit={saveRule} className="bg-white rounded-xl max-w-lg w-full p-6 space-y-3 shadow-xl">
            <h3 className="text-base font-bold text-[#0F2B5B]">Qoidani tahrirlash {editingRule.ruleCode}</h3>
            <div>
              <label className="block text-xs font-semibold mb-1">Nomi</label>
              <input
                type="text"
                value={editingRule.title}
                onChange={(e) => setEditingRule({ ...editingRule, title: e.target.value })}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Turi</label>
                <select
                  value={editingRule.kind}
                  onChange={(e) => setEditingRule({ ...editingRule, kind: e.target.value })}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm"
                >
                  <option value="hard">hard</option>
                  <option value="judgement">judgement</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Modda</label>
                <input
                  type="text"
                  value={editingRule.articleHint}
                  onChange={(e) => setEditingRule({ ...editingRule, articleHint: e.target.value })}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Moslik sharti</label>
              <textarea
                rows={2}
                value={editingRule.passIf}
                onChange={(e) => setEditingRule({ ...editingRule, passIf: e.target.value })}
                className="w-full rounded border border-slate-300 p-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Buzilish sharti</label>
              <textarea
                rows={2}
                value={editingRule.failIf}
                onChange={(e) => setEditingRule({ ...editingRule, failIf: e.target.value })}
                className="w-full rounded border border-slate-300 p-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Tuzatish bo‘yicha tavsiya</label>
              <textarea
                rows={2}
                value={editingRule.howToFixTemplate}
                onChange={(e) => setEditingRule({ ...editingRule, howToFixTemplate: e.target.value })}
                className="w-full rounded border border-slate-300 p-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingRule(null)}
                className="px-3.5 py-1.5 rounded border border-slate-300 text-xs font-semibold"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-4 py-1.5 rounded bg-[#0F2B5B] text-white text-xs font-semibold"
              >
                <Save className="w-3.5 h-3.5" /> Saqlash
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
