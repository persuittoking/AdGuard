import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  FlaskConical,
  Play,
  Loader2,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  DollarSign,
} from 'lucide-react';
import { apiFetch, ApiError } from '../../lib/api';

export function AdminEvalPage() {
  const queryClient = useQueryClient();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');

  const query = useQuery({
    queryKey: ['admin-eval'],
    queryFn: () => apiFetch<any>('/api/admin/eval'),
  });

  const handleRun = async () => {
    setRunning(true);
    setError('');
    try {
      await apiFetch('/api/admin/eval/run', { method: 'POST' });
      await queryClient.invalidateQueries({ queryKey: ['admin-eval'] });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Evaluation run failed');
    } finally {
      setRunning(false);
    }
  };

  const data = query.data;
  const run = data?.lastRun;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F2B5B] flex items-center gap-2">
            <FlaskConical className="w-6 h-6" /> AI aniqligini baholash
          </h1>
          <p className="text-sm text-slate-600">
            Barcha test reklamalarini tekshiradi: <code className="font-mono">demo_ads/</code> sequentially against{' '}
            <code className="font-mono">labels.csv</code> using active provider:{' '}
            <strong className="uppercase">{data?.aiProvider || '...'}</strong> ({data?.model || '...'}).
          </p>
        </div>

        <button
          type="button"
          onClick={handleRun}
          disabled={running}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0F2B5B] hover:bg-blue-900 text-white text-sm font-semibold disabled:opacity-60"
        >
          {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
          <span>{running ? 'Running Evaluation...' : 'Baholashni boshlash'}</span>
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs">{error}</div>
      )}

      {run && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <div className="text-xs text-slate-500">Aniqlik</div>
              <div className="text-2xl font-bold text-emerald-700 mt-1">{run.hardRuleAccuracyPct}%</div>
              <div className="text-[11px] text-slate-400">{run.totalCases} test ads</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <div className="text-xs text-slate-500">Noto‘g‘ri rad</div>
              <div className="text-2xl font-bold text-amber-700 mt-1">{run.falseFails}</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <div className="text-xs text-slate-500">Noto‘g‘ri o‘tkazish</div>
              <div className="text-2xl font-bold text-red-700 mt-1">{run.falsePasses}</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <div className="text-xs text-slate-500 flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" /> ⚠ E’tibor bandlari
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-1">{run.totalAttentionItems}</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <div className="text-xs text-slate-500 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-blue-600" /> O‘rtacha vaqt
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-1">{run.avgLatencyMs}ms</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <div className="text-xs text-slate-500 flex items-center gap-1">
                <DollarSign className="w-3.5 h-3.5 text-emerald-600" /> O‘rtacha narx
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-1">${Number(run.avgCostUsd).toFixed(4)}</div>
              <div className="text-[11px] text-slate-400">Jami: ${Number(run.totalCostUsd).toFixed(4)}</div>
            </div>
          </div>

          <div className="text-xs text-slate-500">
            Oxirgi ishga tushirish: <strong>{new Date(run.ranAt).toLocaleString()}</strong> · Provider:{' '}
            <span className="font-mono">{run.provider}</span> ({run.model}) · Saved automatically for instant demo loading.
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3">Fayl</th>
                  <th className="px-4 py-3">Kutilgan</th>
                  <th className="px-4 py-3">AI xulosasi</th>
                  <th className="px-4 py-3">Mos kelish</th>
                  <th className="px-4 py-3">Buzilgan qoidalar</th>
                  <th className="px-4 py-3">⚠ Soni</th>
                  <th className="px-4 py-3">Vaqt / narx</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {run.rows.map((r: any) => (
                  <tr key={r.file} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold text-slate-900">{r.file}</div>
                      <div className="text-slate-500">{r.description}</div>
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold">{r.expectedOverall}</td>
                    <td className="px-4 py-3 font-mono font-semibold">
                      <span
                        className={`px-2 py-0.5 rounded ${
                          r.aiOverall === 'AI_FAILED'
                            ? 'bg-red-50 text-red-800'
                            : r.aiOverall === 'ELIGIBLE'
                              ? 'bg-emerald-50 text-emerald-800'
                              : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {r.aiOverall}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {r.hardRuleCorrect ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                          <CheckCircle2 className="w-4 h-4" /> To‘g‘ri
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-red-700 font-bold">
                          <XCircle className="w-4 h-4" /> {r.isFalsePass ? 'Noto‘g‘ri o‘tkazish' : 'Noto‘g‘ri rad'}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-700">
                      {(r.actualFailedRules || []).join(', ') || '—'}
                    </td>
                    <td className="px-4 py-3 font-semibold text-amber-800">{r.attentionCount}</td>
                    <td className="px-4 py-3 font-mono text-slate-600">
                      {r.latencyMs}ms · ${Number(r.costUsd || 0).toFixed(4)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {!run && (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-600">
          Topildi <strong>{data?.cases?.length || 0}</strong> labeled test cases in{' '}
          <code className="font-mono">demo_ads/labels.csv</code>. Click <strong>Baholashni boshlash</strong> natijalarni olish uchun.
        </div>
      )}
    </div>
  );
}
