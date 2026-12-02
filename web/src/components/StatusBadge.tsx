import React from 'react';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  Loader2,
  ShieldCheck,
  RotateCcw,
  Flag,
  Ban,
  MinusCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

export function StatusBadge({ status }: { status: string }) {
  const { t } = useTranslation();

  const styles: Record<string, { cls: string; icon: React.ReactNode }> = {
    UPLOADED: {
      cls: 'bg-slate-100 text-slate-700 border-slate-300',
      icon: <Clock className="w-3.5 h-3.5" />,
    },
    ANALYSING: {
      cls: 'bg-blue-50 text-blue-800 border-blue-300',
      icon: <Loader2 className="w-3.5 h-3.5 animate-spin" />,
    },
    AI_FAILED: {
      cls: 'bg-red-50 text-red-800 border-red-300',
      icon: <XCircle className="w-3.5 h-3.5" />,
    },
    ELIGIBLE: {
      cls: 'bg-emerald-50 text-emerald-800 border-emerald-300',
      icon: <CheckCircle2 className="w-3.5 h-3.5" />,
    },
    L1_REVIEW: {
      cls: 'bg-indigo-50 text-indigo-800 border-indigo-300',
      icon: <Clock className="w-3.5 h-3.5" />,
    },
    L2_REVIEW: {
      cls: 'bg-purple-50 text-purple-800 border-purple-300',
      icon: <Clock className="w-3.5 h-3.5" />,
    },
    HEAD_REVIEW: {
      cls: 'bg-amber-50 text-amber-900 border-amber-300',
      icon: <Clock className="w-3.5 h-3.5" />,
    },
    RETURNED: {
      cls: 'bg-orange-50 text-orange-800 border-orange-300',
      icon: <RotateCcw className="w-3.5 h-3.5" />,
    },
    REJECTED_FINAL: {
      cls: 'bg-red-100 text-red-900 border-red-400',
      icon: <Ban className="w-3.5 h-3.5" />,
    },
    CLEARED: {
      cls: 'bg-emerald-100 text-emerald-900 border-emerald-400',
      icon: <ShieldCheck className="w-3.5 h-3.5" />,
    },
    CERT_VOID: {
      cls: 'bg-rose-100 text-rose-900 border-rose-400',
      icon: <Ban className="w-3.5 h-3.5" />,
    },
  };

  const cfg = styles[status] || {
    cls: 'bg-slate-100 text-slate-700 border-slate-300',
    icon: <Clock className="w-3.5 h-3.5" />,
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${cfg.cls}`}
    >
      {cfg.icon}
      <span>{t(`status.${status}`, status)}</span>
    </span>
  );
}

export function TagChip({ tag }: { tag: string }) {
  const map: Record<string, string> = {
    SECURITY_ALERT: 'bg-purple-100 text-purple-950 border-purple-400',
    CONTESTED: 'bg-amber-100 text-amber-900 border-amber-300',
    NEEDS_HUMAN_ATTENTION: 'bg-yellow-50 text-yellow-900 border-yellow-300',
    UNVERIFIED_CITATION: 'bg-rose-50 text-rose-800 border-rose-300',
    REPEAT_VIOLATOR: 'bg-red-100 text-red-900 border-red-400',
    AI_UNAVAILABLE: 'bg-slate-200 text-slate-800 border-slate-400',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold border ${
        map[tag] || 'bg-slate-100 text-slate-700 border-slate-300'
      }`}
    >
      <Flag className="w-3 h-3" />
      {tag}
    </span>
  );
}

export function VerdictChip({ verdict }: { verdict: string }) {
  if (verdict === 'PASS') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-300">
        <CheckCircle2 className="w-3.5 h-3.5" /> MOS
      </span>
    );
  }
  if (verdict === 'FAIL') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-800 border border-red-300">
        <XCircle className="w-3.5 h-3.5" /> BUZILGAN
      </span>
    );
  }
  if (verdict === 'NEEDS_HUMAN_ATTENTION') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-900 border border-amber-300">
        <AlertTriangle className="w-3.5 h-3.5" /> MUTAXASSIS E’TIBORI
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
      <MinusCircle className="w-3.5 h-3.5" /> TATBIQ ETILMAYDI
    </span>
  );
}

export function AdvisoryBanner() {
  const { t } = useTranslation();
  return (
    <div className="rounded-lg bg-blue-50 border border-blue-200 px-4 py-2.5 text-xs sm:text-sm text-blue-950 flex items-center gap-2">
      <AlertTriangle className="w-4 h-4 text-blue-700 shrink-0" />
      <span className="font-medium">{t('advisoryNotice')}</span>
    </div>
  );
}
