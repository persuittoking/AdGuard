import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Printer,
  RefreshCw,
  Flag,
  ShieldCheck,
  AlertCircle,
  BookOpen,
  History,
  CheckCircle2,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import { apiFetch, ApiError } from '../../lib/api';
import { AdvisoryBanner, StatusBadge, TagChip, VerdictChip } from '../../components/StatusBadge';
import { AnnotatedAdViewer } from '../../components/AnnotatedAdViewer';
import { CATEGORY_UZ } from './AgencyHome';

export function SubmissionDetailPage() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();

  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(null);
  const [showContestModal, setShowContestModal] = useState(false);
  const [contestReason, setContestReason] = useState('');
  const [contestError, setContestError] = useState('');
  const [contesting, setContesting] = useState(false);

  const query = useQuery({
    queryKey: ['submission', id],
    queryFn: () =>
      apiFetch<{ submission: any; versions: any[]; attemptsIn24h: number; parentDiff: any }>(
        `/api/submissions/${id}`
      ),
    enabled: Boolean(id),
    refetchInterval: (q) => {
      const st = q.state.data?.submission?.status;
      return st === 'UPLOADED' || st === 'ANALYSING' ? 1200 : false;
    },
  });

  const handleContest = async (e: React.FormEvent) => {
    e.preventDefault();
    setContestError('');
    setContesting(true);
    try {
      await apiFetch(`/api/submissions/${id}/contest`, {
        method: 'POST',
        body: JSON.stringify({ reason: contestReason }),
      });
      setShowContestModal(false);
      setContestReason('');
      await queryClient.invalidateQueries({ queryKey: ['submission', id] });
    } catch (err) {
      setContestError(err instanceof ApiError ? err.message : 'E’tiroz yuborilmadi');
    } finally {
      setContesting(false);
    }
  };

  if (query.isLoading) {
    return <div className="p-8 text-center text-slate-500">Yuklanmoqda...</div>;
  }
  if (query.isError || !query.data?.submission) {
    return (
      <div className="bg-white rounded-xl border border-red-200 p-6 text-red-700">
        Ariza topilmadi yoki ruxsat berilmagan (404).
      </div>
    );
  }

  const { submission, versions, attemptsIn24h, parentDiff } = query.data;
  const report = submission.reports?.[0];
  const primaryFile = submission.mediaFiles?.[0];
  const applicableRules = (report?.ruleResults || []).filter((r: any) => r.verdict !== 'NOT_APPLICABLE');
  const notApplicableRules = (report?.ruleResults || []).filter((r: any) => r.verdict === 'NOT_APPLICABLE');
  const failedCount = applicableRules.filter((r: any) => r.verdict === 'FAIL').length;
  const attentionCount = applicableRules.filter((r: any) => r.verdict === 'NEEDS_HUMAN_ATTENTION').length;
  const passedCount = applicableRules.filter((r: any) => r.verdict === 'PASS').length;

  const focusedRule =
    applicableRules.find((r: any) => r.ruleId === selectedRuleId) ||
    applicableRules.find((r: any) => r.verdict === 'FAIL') ||
    applicableRules.find((r: any) => r.verdict === 'NEEDS_HUMAN_ATTENTION') ||
    applicableRules[0] ||
    null;

  return (
    <div className="space-y-6">
      {/* Print-only Official Header */}
      <div className="hidden print:block border-b-2 border-[#0F2B5B] pb-3 mb-4">
        <div className="text-lg font-bold text-[#0F2B5B]">
          AdGuard UZ — reklama muvofiqligi hisoboti
        </div>
        <div className="text-xs text-slate-600">
          Raqobatni rivojlantirish va iste’molchilar huquqlarini himoya qilish qo‘mitasi · Sana {new Date().toLocaleString()} · Submission ID: {submission.id}
        </div>
      </div>

      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/agency"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 hover:underline"
        >
          <ArrowLeft className="w-4 h-4" /> Orqaga
        </Link>

        <div className="flex flex-wrap gap-2">
          {submission.status === 'AI_FAILED' && (
            <button
              type="button"
              onClick={() => setShowContestModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
            >
              <Flag className="w-3.5 h-3.5" /> E’tiroz bildirish
            </button>
          )}
          {(submission.status === 'AI_FAILED' || submission.status === 'RETURNED') && (
            <Link
              to={`/agency?resubmit=${submission.id}#submit`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F2B5B] hover:bg-blue-900 text-white text-xs font-semibold"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Tuzatilgan variantni yuborish
            </Link>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
          >
            <Printer className="w-3.5 h-3.5" /> Chop etish / PDF
          </button>
          {submission.certificate && (
            <Link
              to={`/verify?c=${encodeURIComponent(submission.certificate.number)}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
            >
              <ShieldCheck className="w-3.5 h-3.5" /> QR-ruxsatnoma ({submission.certificate.number})
            </Link>
          )}
        </div>
      </div>

      <AdvisoryBanner />

      {/* 10-Second Summary Header Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <h1 className="text-xl font-bold text-[#0F2B5B]">{submission.title}</h1>
              <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                v{submission.version}
              </span>
            </div>
            <div className="text-sm text-slate-600">
              Brend: <strong>{submission.brand}</strong> · Toifa: <strong>{CATEGORY_UZ[submission.category] || submission.category}</strong> · Tur:{' '}
              <strong className="capitalize">{submission.type}</strong>
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Kanallar: {(submission.channels || []).join(', ')} · Tillar: {(submission.languages || []).join(', ')} ·
              24 soatlik urinishlar: <strong>{attemptsIn24h} / 5</strong>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={submission.status} />
            {(submission.tags || []).map((tg: string) => (
              <TagChip key={tg} tag={tg} />
            ))}
          </div>
        </div>

        {report && (
          <div
            className={`mt-4 p-4 rounded-xl border text-sm ${
              report.overall === 'AI_FAILED'
                ? 'bg-red-50 border-red-300 text-red-950'
                : report.overall === 'AI_UNAVAILABLE'
                  ? 'bg-slate-100 border-slate-300 text-slate-800'
                  : 'bg-emerald-50 border-emerald-300 text-emerald-950'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
              <div className="font-bold text-base">
                {report.overall === 'ELIGIBLE'
                  ? `${t('eligibleWording')} — ${applicableRules.length} ta bo‘limning barchasi mos`
                  : report.overall === 'AI_FAILED'
                    ? `Rad etildi — ${applicableRules.length} ta bo‘limdan ${failedCount} tasi buzilgan`
                    : 'AI vaqtincha ishlamadi — ariza inspektorga yuborildi'}
              </div>
              <div className="flex items-center gap-3 text-xs font-semibold">
                <span className="inline-flex items-center gap-1 text-red-800">
                  <XCircle className="w-4 h-4" /> {failedCount} buzilgan
                </span>
                <span className="inline-flex items-center gap-1 text-amber-800">
                  <AlertTriangle className="w-4 h-4" /> {attentionCount} e’tibor
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-800">
                  <CheckCircle2 className="w-4 h-4" /> {passedCount} mos
                </span>
              </div>
            </div>
            <div>{report.summaryUz || report.summaryEn}</div>
            <div className="text-[11px] opacity-75 mt-2 font-mono">
              Model: {report.model} · Vaqt: {report.latencyMs} ms · Tokenlar: {report.inputTokens + report.outputTokens} · Narx: $
              {Number(report.costUsd || 0).toFixed(4)}
            </div>
          </div>
        )}
      </div>

      {/* Main Grid: Annotated Media + Side Quoted-Article Panel | Section-by-Section Findings */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
            <h2 className="text-sm font-bold text-[#0F2B5B] mb-3">
              Reklama va dalillar
            </h2>
            <AnnotatedAdViewer
              title={submission.title}
              primaryFile={primaryFile}
              socialPlatform={submission.socialPlatform}
              socialText={submission.socialText}
              findings={applicableRules}
              activeRuleId={focusedRule?.ruleId ?? null}
              onSelectRule={setSelectedRuleId}
            />
          </div>

          {/* Quoted Law Article / System Security Side Panel */}
          {focusedRule && (
            <div className="bg-white rounded-xl border-2 border-[#0F2B5B]/20 shadow-sm p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase text-[#0F2B5B] flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4" />
                  {focusedRule.ruleId === 'R-SECURITY-INJECTION'
                    ? 'Tizim xavfsizlik qoidasi (qonun moddasi emas)'
                    : 'Quoted Legal Authority (O‘RQ-776)'}
                </h3>
                <VerdictChip verdict={focusedRule.verdict} />
              </div>
              <div className="text-sm font-bold text-slate-900">
                {focusedRule.ruleId} — {focusedRule.section}{' '}
                {focusedRule.articleNo ? `(${focusedRule.articleNo}-modda)` : ''}
              </div>
              {focusedRule.ruleId === 'R-SECURITY-INJECTION' ? (
                <div className="p-3 rounded-lg bg-purple-50 border border-purple-300 text-xs text-purple-950 font-medium">
                  Bu band tizimni chalg‘itishga urinishni to‘sadigan ichki xavfsizlik qoidasi. Qonun moddasi emas.
                </div>
              ) : focusedRule.articleQuote ? (
                <blockquote className="p-3 rounded-lg bg-slate-50 border-l-4 border-[#0F2B5B] text-xs italic text-slate-800 leading-relaxed">
                  "{focusedRule.articleQuote}"
                </blockquote>
              ) : (
                <div className="text-xs text-slate-500 italic">Ushbu band uchun modda matni keltirilmagan.</div>
              )}
              {(focusedRule.howToFixUz || focusedRule.howToFixEn) && (
                <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-950">
                  <div className="font-bold mb-0.5">Qanday tuzatish kerak:</div>
                  <div>{focusedRule.howToFixUz || focusedRule.howToFixEn}</div>
                </div>
              )}
            </div>
          )}

          {/* Official comments */}
          {submission.reviewSteps?.length > 0 && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-3">
              <h2 className="text-sm font-bold text-[#0F2B5B]">Mas’ul xodim izohlari</h2>
              {submission.reviewSteps.map((rs: any) => (
                <div key={rs.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
                  <div className="flex items-center justify-between font-semibold text-slate-800">
                    <span>
                      {rs.level} — {rs.reviewer?.name} ({rs.decision})
                    </span>
                    <span className="text-slate-500">{new Date(rs.decidedAt).toLocaleString()}</span>
                  </div>
                  {rs.comment && <p className="text-slate-700">{rs.comment}</p>}
                  {rs.failedItems?.length > 0 && (
                    <ul className="list-disc list-inside text-red-700 pt-1">
                      {rs.failedItems.map((fi: string, i: number) => (
                        <li key={i}>{fi}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Version history */}
          <div className="no-print bg-white rounded-xl border border-slate-200 shadow-sm p-4">
            <h2 className="text-sm font-bold text-[#0F2B5B] flex items-center gap-1.5 mb-3">
              <History className="w-4 h-4" /> Versiyalar tarixi
            </h2>
            <div className="space-y-2">
              {versions.map((v) => (
                <Link
                  key={v.id}
                  to={`/agency/ads/${v.id}`}
                  className={`flex items-center justify-between p-2.5 rounded-lg border text-xs ${
                    v.id === submission.id
                      ? 'border-blue-500 bg-blue-50'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <span className="font-mono font-bold mr-2">v{v.version}</span>
                    <span className="font-medium text-slate-800">{v.title}</span>
                  </div>
                  <StatusBadge status={v.status} />
                </Link>
              ))}
            </div>
            {parentDiff && (parentDiff.metadataChanges.length > 0 || parentDiff.ruleChanges.length > 0) && (
              <div className="mt-3 p-2.5 rounded bg-slate-50 border border-slate-200 text-xs space-y-1">
                <div className="font-semibold text-slate-700">Oldingi versiyadan farqi:</div>
                {parentDiff.metadataChanges.map((c: string, i: number) => (
                  <div key={i} className="text-slate-600">• {c}</div>
                ))}
                {parentDiff.ruleChanges.map((rc: any, i: number) => (
                  <div key={i} className="text-blue-800">
                    • {rc.ruleId}: {rc.before} → {rc.after}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Section-by-section AI report */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-[#0F2B5B]">
                Bo‘limlar bo‘yicha hisobot
              </h2>
              <span className="text-xs font-semibold text-slate-500">
                {applicableRules.length} ta bo‘limdan {failedCount} tasi buzilgan
              </span>
            </div>

            <div className="space-y-3">
              {applicableRules.map((r: any) => {
                const isSelected = focusedRule?.ruleId === r.ruleId;
                return (
                  <div
                    key={r.id}
                    onClick={() => setSelectedRuleId(r.ruleId)}
                    className={`rounded-lg border p-4 cursor-pointer transition-all ${
                      isSelected
                        ? 'ring-2 ring-[#0F2B5B] border-[#0F2B5B]'
                        : r.verdict === 'FAIL'
                          ? 'border-red-300 bg-red-50/40 hover:bg-red-50/70'
                          : r.verdict === 'NEEDS_HUMAN_ATTENTION'
                            ? 'border-amber-300 bg-amber-50/40 hover:bg-amber-50/70'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div>
                        <span className="text-xs font-mono text-slate-500 mr-2">{r.ruleId}</span>
                        <span className="text-sm font-bold text-slate-900">{r.section}</span>
                        {r.ruleId === 'R-SECURITY-INJECTION' ? (
                          <span className="ml-2 text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-purple-100 text-purple-900 border border-purple-300">
                            Tizim xavfsizlik qoidasi
                          </span>
                        ) : (
                          r.articleNo && (
                            <span className="ml-2 text-xs font-mono font-bold text-[#0F2B5B]">
                              {r.articleNo}-modda
                            </span>
                          )
                        )}
                        <span className="ml-2 text-[10px] uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                          {r.kind}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {r.unverifiedCitation && <TagChip tag="UNVERIFIED_CITATION" />}
                        <VerdictChip verdict={r.verdict} />
                      </div>
                    </div>

                    <p className="text-sm text-slate-800 mb-2">
                      {r.explanationUz || r.explanationEn}
                    </p>

                    {r.warningAreaRatio != null && (
                      <div className="text-xs font-mono text-slate-600 mb-2">
                        Ogohlantirish maydoni: {(r.warningAreaRatio * 100).toFixed(1)}% (kamida 10%, {r.articleNo || '39'}-modda)
                      </div>
                    )}

                    {r.articleQuote && (
                      <div className="p-2.5 rounded bg-slate-50 border-l-4 border-[#0F2B5B] text-xs text-slate-700 mb-2">
                        <span className="font-semibold text-[#0F2B5B] mr-1">
                          {r.articleNo ? `${r.articleNo}-modda:` : 'Qonun:'}
                        </span>
                        <span className="italic">"{r.articleQuote}"</span>
                      </div>
                    )}

                    {(r.howToFixUz || r.howToFixEn) && (
                      <div className="text-xs bg-blue-50/70 border border-blue-200 rounded p-2.5 text-blue-950">
                        <strong>Qanday tuzatish kerak:</strong>{' '}
                        {r.howToFixUz || r.howToFixEn}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {notApplicableRules.length > 0 && (
              <div className="mt-6 pt-4 border-t border-slate-200">
                <h3 className="text-xs font-semibold uppercase text-slate-500 mb-2">
                  Tatbiq etilmaydigan bo‘limlar ({notApplicableRules.length})
                </h3>
                <div className="flex flex-wrap gap-2">
                  {notApplicableRules.map((r: any) => (
                    <span
                      key={r.id}
                      className="text-xs px-2.5 py-1 rounded bg-slate-100 text-slate-600 border border-slate-200"
                    >
                      {r.section} ({r.ruleId})
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Contest Modal */}
      {showContestModal && (
        <div className="no-print fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl">
            <h3 className="text-lg font-bold text-[#0F2B5B] mb-2">
              AI natijasiga e’tiroz bildirish
            </h3>
            <p className="text-xs text-slate-600 mb-4">
              Ariza `CONTESTED` belgisi bilan L1 inspektorga qo'lda ko'rib chiqish uchun yuboriladi.
            </p>
            {contestError && (
              <div className="mb-3 p-2.5 rounded bg-red-50 text-red-700 text-xs flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4" /> {contestError}
              </div>
            )}
            <form onSubmit={handleContest} className="space-y-4">
              <textarea
                required
                minLength={5}
                rows={4}
                value={contestReason}
                onChange={(e) => setContestReason(e.target.value)}
                placeholder="Nima uchun AI qarori noto'g'ri ekanligini tushuntiring..."
                className="w-full rounded-lg border border-slate-300 p-3 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowContestModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm text-slate-700"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={contesting}
                  className="px-4 py-2 rounded-lg bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700 disabled:opacity-60"
                >
                  {contesting ? '...' : 'Yuborish'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
