import React, { useRef } from 'react';
import { Hash, PlayCircle, Eye } from 'lucide-react';

interface EvidenceItem {
  kind: 'box' | 'timestamp' | 'text_span';
  ref: string;
  box_2d?: [number, number, number, number];
  timestampSec?: number;
  excerpt: string;
}

interface RuleFinding {
  id: string;
  ruleId: string;
  section: string;
  verdict: string;
  articleNo?: string | null;
  evidence?: EvidenceItem[];
}

export function formatTimestamp(sec?: number): string {
  if (sec == null || isNaN(sec)) return '00:00';
  const s = Math.max(0, Math.floor(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function renderHighlightedSocialText(
  text: string,
  findings: RuleFinding[],
  activeRuleId: string | null,
  onSelectRule?: (ruleId: string) => void
) {
  const spans: Array<{ start: number; end: number; verdict: string; ruleId: string }> = [];
  const lower = text.toLowerCase();

  for (const r of findings) {
    if (r.verdict === 'NOT_APPLICABLE') continue;
    for (const ev of r.evidence || []) {
      const ex = (ev.excerpt || '').trim();
      if (ex.length < 3) continue;
      const idx = lower.indexOf(ex.toLowerCase());
      if (idx !== -1) {
        spans.push({ start: idx, end: idx + ex.length, verdict: r.verdict, ruleId: r.ruleId });
      }
    }
  }

  if (spans.length === 0) return text;
  spans.sort((a, b) => a.start - b.start);

  // Merge non-overlapping
  const clean: typeof spans = [];
  let cursor = 0;
  for (const sp of spans) {
    if (sp.start >= cursor) {
      clean.push(sp);
      cursor = sp.end;
    }
  }

  const nodes: React.ReactNode[] = [];
  let pos = 0;
  clean.forEach((sp, i) => {
    if (sp.start > pos) nodes.push(<span key={`t-${i}`}>{text.slice(pos, sp.start)}</span>);
    const active = activeRuleId === sp.ruleId;
    const cls =
      sp.verdict === 'FAIL'
        ? active
          ? 'bg-red-300 text-red-950 ring-2 ring-red-600'
          : 'bg-red-200/80 text-red-950'
        : sp.verdict === 'NEEDS_HUMAN_ATTENTION'
          ? active
            ? 'bg-amber-300 text-amber-950 ring-2 ring-amber-600'
            : 'bg-amber-200/80 text-amber-950'
          : 'bg-emerald-100 text-emerald-950';
    nodes.push(
      <mark
        key={`m-${i}`}
        onClick={() => onSelectRule?.(sp.ruleId)}
        className={`px-1 rounded cursor-pointer font-medium ${cls}`}
        title={`Finding: ${sp.ruleId}`}
      >
        {text.slice(sp.start, sp.end)}
      </mark>
    );
    pos = sp.end;
  });
  if (pos < text.length) nodes.push(<span key="t-end">{text.slice(pos)}</span>);
  return nodes;
}

export function AnnotatedAdViewer({
  title,
  primaryFile,
  socialPlatform,
  socialText,
  findings,
  activeRuleId,
  onSelectRule,
  hashVerified,
}: {
  title: string;
  primaryFile?: { path: string; mime: string; sha256: string } | null;
  socialPlatform?: string | null;
  socialText?: string | null;
  findings: RuleFinding[];
  activeRuleId: string | null;
  onSelectRule?: (ruleId: string) => void;
  hashVerified?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const seekTo = (sec: number) => {
    if (videoRef.current) {
      videoRef.current.currentTime = sec;
      videoRef.current.play().catch(() => {});
    }
    if (audioRef.current) {
      audioRef.current.currentTime = sec;
      audioRef.current.play().catch(() => {});
    }
  };

  const timestampFindings = findings.flatMap((r) =>
    (r.evidence || [])
      .filter((ev) => ev.kind === 'timestamp' || ev.timestampSec != null)
      .map((ev, idx) => ({
        key: `${r.id}-ts-${idx}`,
        ruleId: r.ruleId,
        verdict: r.verdict,
        articleNo: r.articleNo,
        sec: ev.timestampSec ?? 0,
        excerpt: ev.excerpt,
      }))
  );

  return (
    <div className="space-y-3">
      {primaryFile && primaryFile.mime.startsWith('image/') && (
        <div className="relative rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
          <img src={primaryFile.path} alt={title} className="w-full h-auto block" />
          {findings.flatMap((r) =>
            (r.evidence || [])
              .filter((ev) => ev.kind === 'box' && Array.isArray(ev.box_2d) && ev.box_2d.length === 4)
              .map((ev, idx) => {
                const [ymin, xmin, ymax, xmax] = ev.box_2d!;
                const focused = activeRuleId === r.ruleId;
                const cls =
                  r.verdict === 'FAIL'
                    ? focused
                      ? 'border-red-700 bg-red-500/30 ring-2 ring-red-500 z-20'
                      : 'border-red-600 bg-red-500/15 z-10'
                    : r.verdict === 'NEEDS_HUMAN_ATTENTION'
                      ? focused
                        ? 'border-amber-600 bg-amber-400/35 ring-2 ring-amber-500 z-20'
                        : 'border-amber-500 bg-amber-400/15 z-10'
                      : focused
                        ? 'border-blue-600 bg-blue-400/25 ring-2 ring-blue-400 z-20'
                        : 'border-emerald-500 bg-emerald-400/10';
                return (
                  <button
                    key={`${r.id}-box-${idx}`}
                    type="button"
                    onClick={() => onSelectRule?.(r.ruleId)}
                    style={{
                      top: `${Math.max(0, ymin) / 10}%`,
                      left: `${Math.max(0, xmin) / 10}%`,
                      height: `${Math.max(20, ymax - ymin) / 10}%`,
                      width: `${Math.max(20, xmax - xmin) / 10}%`,
                    }}
                    className={`absolute border-2 rounded-sm text-left transition-all cursor-pointer ${cls}`}
                    title={`${r.ruleId} (${r.verdict}): ${ev.excerpt}`}
                  >
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-br shadow-sm ${
                        r.verdict === 'FAIL'
                          ? 'bg-red-700 text-white'
                          : r.verdict === 'NEEDS_HUMAN_ATTENTION'
                            ? 'bg-amber-500 text-amber-950'
                            : 'bg-emerald-700 text-white'
                      }`}
                    >
                      <Eye className="w-2.5 h-2.5" />
                      {r.articleNo ? `${r.articleNo}-modda` : 'Tizim qoidasi'}
                    </span>
                  </button>
                );
              })
          )}
        </div>
      )}

      {primaryFile && primaryFile.mime.startsWith('video/') && (
        <video
          ref={videoRef}
          src={primaryFile.path}
          controls
          className="w-full rounded-lg border border-slate-200 bg-black"
        />
      )}

      {primaryFile && primaryFile.mime.startsWith('audio/') && (
        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
          <div className="text-xs font-semibold text-slate-600 mb-2">Audio pleyer</div>
          <audio ref={audioRef} src={primaryFile.path} controls className="w-full" />
        </div>
      )}

      {timestampFindings.length > 0 && (
        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
          <div className="text-[11px] font-bold uppercase text-slate-500">
            Dalil vaqt belgilari (bosing)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {timestampFindings.map((tf) => (
              <button
                key={tf.key}
                type="button"
                onClick={() => {
                  seekTo(tf.sec);
                  onSelectRule?.(tf.ruleId);
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${
                  tf.verdict === 'FAIL'
                    ? 'bg-red-50 border-red-300 text-red-800 hover:bg-red-100'
                    : 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                }`}
              >
                <PlayCircle className="w-3.5 h-3.5" />
                {formatTimestamp(tf.sec)} · {tf.ruleId}
              </button>
            ))}
          </div>
        </div>
      )}

      {socialText && (
        <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-sm whitespace-pre-wrap leading-relaxed">
          <div className="text-[11px] uppercase font-bold text-slate-500 mb-1.5">
            {socialPlatform || 'Social'} Post (Highlighted Evidence Spans)
          </div>
          <div>{renderHighlightedSocialText(socialText, findings, activeRuleId, onSelectRule)}</div>
        </div>
      )}

      {primaryFile && (
        <div className="text-[11px] text-slate-500 font-mono break-all flex items-start gap-1.5 bg-slate-50 p-2 rounded border border-slate-200">
          <Hash className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400" />
          <span>
            SHA-256: {primaryFile.sha256}
            {hashVerified !== undefined && (
              <strong className={hashVerified ? ' text-emerald-700' : ' text-red-700'}>
                {hashVerified ? ' (Verified ✔)' : ' (MISMATCH ✖)'}
              </strong>
            )}
          </span>
        </div>
      )}
    </div>
  );
}
