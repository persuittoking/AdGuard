import fs from 'fs';
import path from 'path';
import QRCode from 'qrcode';
import { prisma } from '../db/prisma';
import { env } from '../config/env';
import { computeSha256File } from '../utils/fileValidation';

export interface ChecklistItem {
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

export function computeSlaInfo(queuedAt: Date) {
  const hours = Math.max(0, (Date.now() - queuedAt.getTime()) / (1000 * 60 * 60));
  const badge: 'green' | 'amber' | 'red' = hours < 24 ? 'green' : hours <= 48 ? 'amber' : 'red';
  return {
    hoursWaiting: Number(hours.toFixed(1)),
    slaBadge: badge,
  };
}

export function verifyDiskFileHashes(
  mediaFiles: Array<{ storedName: string; sha256: string }>
): boolean {
  if (mediaFiles.length === 0) return true;
  for (const mf of mediaFiles) {
    const absPath = path.join(env.uploadsDir, mf.storedName);
    if (!fs.existsSync(absPath)) return false;
    const actual = computeSha256File(absPath);
    if (actual !== mf.sha256) return false;
  }
  return true;
}

export function generateChecklist(params: {
  hashMatches: boolean;
  priorReturns: number;
  repeatViolator: boolean;
  tags: string[];
  ruleResults: Array<{
    ruleId: string;
    section: string;
    title: string;
    verdict: string;
    articleNo?: string | null;
    unverifiedCitation?: boolean;
  }>;
}): ChecklistItem[] {
  const warningItems: ChecklistItem[] = [];
  const normalRuleItems: ChecklistItem[] = [];

  if (params.tags.includes('CONTESTED')) {
    warningItems.push({
      id: 'chk_contested',
      label: 'Agentlik e’tirozini va bahsli qoidani tekshiring',
      aiStatus: 'WARN',
      requiresNote: true,
      checked: false,
    });
  }

  if (params.tags.includes('AI_UNAVAILABLE')) {
    warningItems.push({
      id: 'chk_ai_unavailable',
      label: 'To‘liq qo‘lda tekshirildi (AI ishlamadi)',
      aiStatus: 'WARN',
      requiresNote: true,
      checked: false,
    });
  }

  for (const r of params.ruleResults) {
    if (r.verdict === 'NOT_APPLICABLE') continue;
    const shortTitle = r.title.split(' ').slice(0, 12).join(' ');
    const isWarn =
      r.verdict === 'NEEDS_HUMAN_ATTENTION' ||
      r.verdict === 'FAIL' ||
      Boolean(r.unverifiedCitation);

    const item: ChecklistItem = {
      id: `rule_${r.ruleId}`,
      label: shortTitle,
      aiStatus: r.verdict === 'FAIL' ? 'FAIL' : isWarn ? 'WARN' : 'PASS',
      articleNo: r.articleNo ?? null,
      ruleId: r.ruleId,
      requiresNote: isWarn,
      checked: false,
    };

    if (isWarn) warningItems.push(item);
    else normalRuleItems.push(item);
  }

  const alwaysItems: ChecklistItem[] = [
    {
      id: 'chk_hash',
      label: params.hashMatches
        ? 'Fayl tahlil qilingan fayl bilan bir xil'
        : 'Fayl o‘zgargan — diqqat bilan tekshiring',
      aiStatus: params.hashMatches ? 'AUTO' : 'WARN',
      readOnly: params.hashMatches,
      requiresNote: !params.hashMatches,
      checked: params.hashMatches,
    },
    {
      id: 'chk_history',
      label: `Agentlik tarixi ko‘rildi (qaytarilgan: ${params.priorReturns}${
        params.repeatViolator ? ', TAKRORIY QOIDABUZAR' : ''
      })`,
      aiStatus: params.repeatViolator ? 'WARN' : 'PASS',
      requiresNote: params.repeatViolator,
      checked: false,
    },
    {
      id: 'chk_brand',
      label: 'Brend e’lon qilingan toifaga mos',
      aiStatus: 'PASS',
      checked: false,
    },
  ];

  // Put amber/warning items FIRST, followed by always-present & pass rule items, capped at 12 lines
  const combined = [...warningItems, ...alwaysItems, ...normalRuleItems];
  return combined.slice(0, 12);
}

export async function getActiveDelegationForDeputy(deputyId: string) {
  const now = new Date();
  return prisma.delegation.findFirst({
    where: {
      deputyId,
      active: true,
      fromDate: { lte: now },
      toDate: { gte: now },
    },
    include: {
      head: { select: { id: true, name: true, email: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function issueCertificateForSubmission(params: {
  submissionId: string;
  clearedById: string;
  delegatedFromId?: string | null;
}) {
  const submission = await prisma.submission.findUnique({
    where: { id: params.submissionId },
    include: { mediaFiles: true },
  });
  if (!submission) throw new Error('Submission not found');

  const year = new Date().getFullYear();
  const count = await prisma.certificate.count();
  const seq = String(count + 1).padStart(6, '0');
  const number = `AG-UZ-${year}-${seq}`;

  const clearedAt = new Date();
  const validUntil = new Date(clearedAt);
  validUntil.setFullYear(validUntil.getFullYear() + 1); // 12 months default

  const fileHashes = submission.mediaFiles.map((f) => ({
    filename: f.originalName,
    sha256: f.sha256,
    mime: f.mime,
  }));

  const cert = await prisma.certificate.create({
    data: {
      number,
      submissionId: submission.id,
      fileHashesJson: JSON.stringify(fileHashes),
      clearedById: params.clearedById,
      delegatedFromId: params.delegatedFromId ?? null,
      clearedAt,
      validUntil,
      revoked: false,
    },
    include: {
      clearedBy: { select: { id: true, name: true, role: true } },
      delegatedFrom: { select: { id: true, name: true, role: true } },
    },
  });

  return cert;
}

export async function generateCertificateQrDataUrl(certNumber: string): Promise<string> {
  const verifyUrl = `${env.publicBaseUrl}/verify?c=${encodeURIComponent(certNumber)}`;
  return QRCode.toDataURL(verifyUrl, {
    width: 220,
    margin: 2,
    color: { dark: '#0F2B5B', light: '#FFFFFF' },
  });
}

export function getAllowedTimeWindowsForCategory(category: string, channels: string[]): string[] {
  const windows: string[] = [];
  if (category === 'alcohol_tobacco') {
    windows.push('TV/radio (faqat pivo va vino): 23:00–07:00 (39-modda)');
    windows.push('Faqat mehmonxona, savdo va ovqatlanish zallari, yosh cheklovli rasmiy saytlar, poyezd va samolyot (39-modda)');
  } else if (category === 'food_drinks') {
    windows.push('Energetik ichimlik: TV/radioda faqat 22:00–07:00, tashqi reklamada taqiqlanadi (37-modda)');
    windows.push('Boshqa oziq-ovqat: cheklovsiz efir vaqti');
  } else {
    windows.push('Cheklovsiz efir vaqti (telekanal reklamasi soatiga ≤20%, sutkasiga ≤15%, 27–28-moddalar)');
  }
  if (channels.includes('outdoor')) {
    windows.push('Tashqi reklama 23 va 26-moddalarga mos joylashtirilishi shart');
  }
  return windows;
}
