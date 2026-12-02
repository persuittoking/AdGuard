import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/prisma';
import { env } from '../config/env';
import { requireAuth, requireRole } from '../middleware/auth';
import { writeAuditLog } from '../services/audit';
import {
  ChecklistItem,
  computeSlaInfo,
  generateCertificateQrDataUrl,
  generateChecklist,
  getActiveDelegationForDeputy,
  issueCertificateForSubmission,
  verifyDiskFileHashes,
} from '../services/workflow';

export const officialsRouter = Router();

officialsRouter.use(requireAuth);
officialsRouter.use(requireRole('inspector', 'senior_inspector', 'head', 'deputy_head'));

function roleToTargetStatus(role: string): string {
  if (role === 'inspector') return 'L1_REVIEW';
  if (role === 'senior_inspector') return 'L2_REVIEW';
  return 'HEAD_REVIEW';
}

function statusToLevel(status: string): 'L1' | 'L2' | 'HEAD' | null {
  if (status === 'L1_REVIEW') return 'L1';
  if (status === 'L2_REVIEW') return 'L2';
  if (status === 'HEAD_REVIEW') return 'HEAD';
  return null;
}

// GET /api/officials/queue
officialsRouter.get('/queue', async (req, res, next) => {
  try {
    const user = req.user!;
    const scope = String(req.query.scope || 'my');
    const sort = String(req.query.sort || 'risk'); // risk | waiting

    const targetStatus = roleToTargetStatus(user.role);
    const where =
      scope === 'all'
        ? { status: { in: ['L1_REVIEW', 'L2_REVIEW', 'HEAD_REVIEW'] } }
        : { status: targetStatus };

    const items = await prisma.submission.findMany({
      where,
      include: {
        agency: { select: { id: true, name: true, repeatViolatorFlag: true } },
        mediaFiles: { take: 1 },
        reports: { orderBy: { createdAt: 'desc' }, take: 1 },
        reviewSteps: {
          orderBy: { decidedAt: 'asc' },
          include: { reviewer: { select: { id: true, name: true, role: true } } },
        },
      },
      orderBy:
        sort === 'waiting'
          ? [{ queuedAt: 'asc' }]
          : [{ riskScore: 'desc' }, { queuedAt: 'asc' }],
    });

    return res.json({
      targetStatus,
      queue: items.map((s) => {
        const sla = computeSlaInfo(s.queuedAt);
        return {
          ...s,
          languages: JSON.parse(s.languagesJson || '[]'),
          channels: JSON.parse(s.channelsJson || '[]'),
          tags: JSON.parse(s.tagsJson || '[]'),
          ...sla,
          alreadyActedByMe: s.reviewSteps.some((rs) => rs.reviewerId === user.id),
        };
      }),
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/officials/cases/:id
officialsRouter.get('/cases/:id', async (req, res, next) => {
  try {
    const user = req.user!;
    const submission = await prisma.submission.findUnique({
      where: { id: String(req.params.id) },
      include: {
        agency: true,
        createdBy: { select: { id: true, name: true, email: true } },
        mediaFiles: true,
        reports: {
          orderBy: { createdAt: 'desc' },
          include: { ruleResults: true },
        },
        reviewSteps: {
          orderBy: { decidedAt: 'asc' },
          include: { reviewer: { select: { id: true, name: true, role: true } } },
        },
        certificate: {
          include: {
            clearedBy: { select: { id: true, name: true, role: true } },
            delegatedFrom: { select: { id: true, name: true, role: true } },
          },
        },
      },
    });

    if (!submission) {
      return res.status(404).json({ error: 'Ariza topilmadi' });
    }

    // Agency 3-year history summary
    const threeYearsAgo = new Date();
    threeYearsAgo.setFullYear(threeYearsAgo.getFullYear() - 3);
    const agencySubs = await prisma.submission.findMany({
      where: { agencyId: submission.agencyId, createdAt: { gte: threeYearsAgo } },
      select: { status: true },
    });

    const agencyHistory = {
      total: agencySubs.length,
      failed: agencySubs.filter((x) => x.status === 'AI_FAILED' || x.status === 'REJECTED_FINAL').length,
      returned: agencySubs.filter((x) => x.status === 'RETURNED').length,
      cleared: agencySubs.filter((x) => x.status === 'CLEARED').length,
      repeatViolatorFlag: submission.agency.repeatViolatorFlag,
    };

    const tags: string[] = JSON.parse(submission.tagsJson || '[]');
    const latestReport = submission.reports[0] || null;
    const hashMatches = verifyDiskFileHashes(submission.mediaFiles);

    const checklist = generateChecklist({
      hashMatches,
      priorReturns: agencyHistory.returned,
      repeatViolator: agencyHistory.repeatViolatorFlag,
      tags,
      ruleResults: latestReport?.ruleResults || [],
    });

    // Version history + attempts
    const versions = await prisma.submission.findMany({
      where: { lineageId: submission.lineageId },
      select: {
        id: true,
        version: true,
        status: true,
        title: true,
        createdAt: true,
        attemptNoIn24h: true,
      },
      orderBy: { version: 'desc' },
    });

    const alreadyActedByMe = submission.reviewSteps.some((rs) => rs.reviewerId === user.id);
    const activeDelegation =
      user.role === 'deputy_head' ? await getActiveDelegationForDeputy(user.id) : null;

    const qrDataUrl = submission.certificate
      ? await generateCertificateQrDataUrl(submission.certificate.number)
      : null;

    const sla = computeSlaInfo(submission.queuedAt);

    return res.json({
      caseData: {
        ...submission,
        languages: JSON.parse(submission.languagesJson || '[]'),
        channels: JSON.parse(submission.channelsJson || '[]'),
        tags,
        ...sla,
        hashMatches,
        alreadyActedByMe,
        canDeputySign: Boolean(activeDelegation),
        reports: submission.reports.map((rep) => ({
          ...rep,
          extraction: rep.extractionJson ? JSON.parse(rep.extractionJson) : null,
          ruleResults: rep.ruleResults.map((rr) => ({
            ...rr,
            evidence: JSON.parse(rr.evidenceJson || '[]'),
          })),
        })),
        reviewSteps: submission.reviewSteps.map((rs) => ({
          ...rs,
          checklist: JSON.parse(rs.checklistJson || '[]'),
          failedItems: rs.failedItemsJson ? JSON.parse(rs.failedItemsJson) : [],
        })),
        certificate: submission.certificate
          ? {
              ...submission.certificate,
              fileHashes: JSON.parse(submission.certificate.fileHashesJson || '[]'),
              qrDataUrl,
            }
          : null,
      },
      checklist,
      agencyHistory,
      versions,
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/officials/cases/:id/decide — Strict state machine + checklist + separation of duties
const checklistItemSchema = z.object({
  id: z.string(),
  label: z.string(),
  aiStatus: z.enum(['PASS', 'WARN', 'FAIL', 'AUTO']),
  articleNo: z.string().nullable().optional(),
  ruleId: z.string().nullable().optional(),
  readOnly: z.boolean().optional(),
  requiresNote: z.boolean().optional(),
  checked: z.boolean(),
  note: z.string().optional(),
});

const decideSchema = z.object({
  decision: z.enum(['FORWARD', 'RETURN', 'ESCALATE', 'CLEAR', 'REJECT_FINAL']),
  checklist: z.array(checklistItemSchema).default([]),
  failedItems: z.array(z.string()).default([]),
  comment: z.string().optional().default(''),
});

officialsRouter.post('/cases/:id/decide', async (req, res, next) => {
  try {
    const user = req.user!;
    const parsed = decideSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Noto‘g‘ri so‘rov', details: parsed.error.flatten() });
    }

    const { decision, checklist, failedItems, comment } = parsed.data;
    const submission = await prisma.submission.findUnique({
      where: { id: String(req.params.id) },
      include: {
        agency: true,
        mediaFiles: true,
        reports: { orderBy: { createdAt: 'desc' }, take: 1, include: { ruleResults: true } },
        reviewSteps: true,
      },
    });

    if (!submission) {
      return res.status(404).json({ error: 'Ariza topilmadi' });
    }

    const level = statusToLevel(submission.status);
    if (!level) {
      return res.status(409).json({
        error: `Illegal state transition: submission is in status "${submission.status}" and not awaiting official review.`,
      });
    }

    // Validate role matches current level
    let delegatedFromId: string | null = null;
    if (level === 'L1' && user.role !== 'inspector') {
      return res.status(409).json({ error: 'Bu bosqichda faqat inspektor qaror qabul qiladi.' });
    }
    if (level === 'L2' && user.role !== 'senior_inspector') {
      return res.status(409).json({ error: 'Bu bosqichda faqat katta inspektor qaror qabul qiladi.' });
    }
    if (level === 'HEAD') {
      if (user.role === 'deputy_head') {
        const delegation = await getActiveDelegationForDeputy(user.id);
        if (!delegation) {
          return res.status(409).json({
            error: 'Deputy Head requires an active delegation from the Head to sign HEAD_REVIEW cases.',
          });
        }
        delegatedFromId = delegation.headId;
      } else if (user.role !== 'head') {
        return res.status(409).json({
          error: 'Bu bosqichda faqat bo‘lim boshlig‘i (yoki o‘rinbosari) qaror qabul qiladi.',
        });
      }
    }

    // Validate decision is legal for current level
    if ((level === 'L1' || level === 'L2') && !['FORWARD', 'RETURN', 'ESCALATE'].includes(decision)) {
      return res.status(409).json({
        error: `Illegal transition: "${decision}" is not allowed at ${level}. Only Head/Deputy can grant final clearance or rejection.`,
      });
    }
    if (level === 'HEAD' && !['CLEAR', 'REJECT_FINAL'].includes(decision)) {
      return res.status(409).json({
        error: `Illegal transition: "${decision}" is not allowed at HEAD_REVIEW. Use CLEAR or REJECT_FINAL.`,
      });
    }

    // Separation of duties: same user cannot act on the same case at two levels
    const priorBySameUser = submission.reviewSteps.find((rs) => rs.reviewerId === user.id);
    if (priorBySameUser) {
      return res.status(409).json({
        error: `Separation of duties violation: you already reviewed this case at ${priorBySameUser.level}.`,
      });
    }

    // Compute authoritative required checklist on server to prevent client bypass
    const threeYearsAgo = new Date();
    threeYearsAgo.setFullYear(threeYearsAgo.getFullYear() - 3);
    const priorReturns = await prisma.submission.count({
      where: { agencyId: submission.agencyId, status: 'RETURNED', createdAt: { gte: threeYearsAgo } },
    });
    const expectedChecklist = generateChecklist({
      hashMatches: verifyDiskFileHashes(submission.mediaFiles),
      priorReturns,
      repeatViolator: submission.agency.repeatViolatorFlag,
      tags: JSON.parse(submission.tagsJson || '[]'),
      ruleResults: submission.reports[0]?.ruleResults || [],
    });

    // Validate checklist rules for FORWARD / CLEAR
    if (decision === 'FORWARD' || decision === 'CLEAR') {
      const providedMap = new Map<string, ChecklistItem>(checklist.map((c) => [c.id, c]));
      for (const reqItem of expectedChecklist) {
        const provided = providedMap.get(reqItem.id);
        if (reqItem.readOnly) continue;
        if (!provided || !provided.checked) {
          return res.status(400).json({
            error: `Ro‘yxat to‘liq emas: "${reqItem.label}" bandini belgilang.`,
          });
        }
        if (reqItem.requiresNote && (!provided.note || provided.note.trim().length < 2)) {
          return res.status(400).json({
            error: `"${reqItem.label}" bandi uchun izoh yozing.`,
          });
        }
      }
    }

    // Validate Return requirements
    if (decision === 'RETURN') {
      if (failedItems.length === 0) {
        return res.status(400).json({ error: 'Qaytarish uchun kamida bitta bandni belgilang.' });
      }
      if (!comment.trim() || comment.trim().length < 5) {
        return res.status(400).json({ error: 'Qaytarish sababini yozing (kamida 5 belgi).' });
      }
    }

    // Validate Final Rejection requirements
    if (decision === 'REJECT_FINAL' && (!comment.trim() || comment.trim().length < 5)) {
      return res.status(400).json({ error: 'Rad etish sababini yozing (kamida 5 belgi).' });
    }

    // Determine next status
    let nextStatus = submission.status;
    if (decision === 'FORWARD') {
      if (level === 'L1') {
        const latestRules = submission.reports[0]?.ruleResults || [];
        const hasAttention = latestRules.some((r) => r.verdict === 'NEEDS_HUMAN_ATTENTION');
        const shortcutEnabled = env.lowRiskShortcut && submission.category === 'general' && !hasAttention;
        nextStatus = shortcutEnabled ? 'HEAD_REVIEW' : 'L2_REVIEW';
      } else if (level === 'L2') {
        nextStatus = 'HEAD_REVIEW';
      }
    } else if (decision === 'ESCALATE') {
      nextStatus = 'HEAD_REVIEW';
    } else if (decision === 'RETURN') {
      nextStatus = 'RETURNED';
    } else if (decision === 'CLEAR') {
      nextStatus = 'CLEARED';
    } else if (decision === 'REJECT_FINAL') {
      nextStatus = 'REJECTED_FINAL';
    }

    const reviewStep = await prisma.reviewStep.create({
      data: {
        submissionId: submission.id,
        level,
        reviewerId: user.id,
        decision,
        checklistJson: JSON.stringify(checklist.length ? checklist : expectedChecklist),
        failedItemsJson: failedItems.length ? JSON.stringify(failedItems) : null,
        comment: comment.trim() || null,
      },
    });

    const updatedSubmission = await prisma.submission.update({
      where: { id: submission.id },
      data: {
        status: nextStatus,
        queuedAt: ['L2_REVIEW', 'HEAD_REVIEW'].includes(nextStatus) ? new Date() : submission.queuedAt,
      },
    });

    let certificate = null;
    let qrDataUrl = null;
    if (decision === 'CLEAR') {
      certificate = await issueCertificateForSubmission({
        submissionId: submission.id,
        clearedById: user.id,
        delegatedFromId,
      });
      qrDataUrl = await generateCertificateQrDataUrl(certificate.number);

      await writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: 'CERTIFICATE_ISSUED',
        entityType: 'Certificate',
        entityId: certificate.id,
        details: {
          certificateNumber: certificate.number,
          submissionId: submission.id,
          delegatedFromId,
          note: delegatedFromId ? 'Cleared by Deputy Head (delegated from Head)' : 'Cleared by Head',
        },
        ipAddress: req.ip,
      });
    }

    if (decision === 'REJECT_FINAL') {
      const brokenArticles = Array.from(
        new Set(
          (submission.reports[0]?.ruleResults || [])
            .filter((r) => r.verdict === 'FAIL' || r.verdict === 'NEEDS_HUMAN_ATTENTION')
            .map((r) => (r.articleNo ? `${r.articleNo}-modda` : r.ruleId))
        )
      );
      await prisma.failedRegistryEntry.create({
        data: {
          submissionId: submission.id,
          source: 'OFFICIAL',
          agencyId: submission.agencyId,
          agencyName: submission.agency.name,
          brand: submission.brand,
          category: submission.category,
          channelsJson: submission.channelsJson,
          brokenArticlesJson: JSON.stringify(brokenArticles.length ? brokenArticles : ['Official Rejection']),
          summary: comment.trim(),
        },
      });
    }

    await writeAuditLog({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: `REVIEW_${decision}`,
      entityType: 'Submission',
      entityId: submission.id,
      details: {
        level,
        fromStatus: submission.status,
        toStatus: nextStatus,
        delegatedFromId,
        failedItems,
        comment: comment.trim() || null,
      },
      ipAddress: req.ip,
    });

    return res.json({
      submission: updatedSubmission,
      reviewStep,
      certificate: certificate ? { ...certificate, qrDataUrl } : null,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/officials/failed-registry
officialsRouter.get('/failed-registry', async (req, res, next) => {
  try {
    const { agency, article, category, source, from, to } = req.query;

    const now = new Date();
    const threeYearsAgo = new Date(now);
    threeYearsAgo.setFullYear(threeYearsAgo.getFullYear() - 3);

    const where: Record<string, unknown> = {
      createdAt: {
        gte: typeof from === 'string' && from ? new Date(from) : threeYearsAgo,
        lte: typeof to === 'string' && to ? new Date(to) : new Date(now.getTime() + 86400000),
      },
    };
    if (typeof agency === 'string' && agency && agency !== 'ALL') {
      where.agencyName = { contains: agency };
    }
    if (typeof category === 'string' && category && category !== 'ALL') {
      where.category = category;
    }
    if (typeof source === 'string' && source && source !== 'ALL') {
      where.source = source;
    }
    if (typeof article === 'string' && article.trim()) {
      where.brokenArticlesJson = { contains: article.trim() };
    }

    const entries = await prisma.failedRegistryEntry.findMany({
      where,
      include: {
        submission: {
          select: {
            id: true,
            title: true,
            type: true,
            status: true,
            mediaFiles: { take: 1, select: { path: true, mime: true } },
            agency: { select: { repeatViolatorFlag: true } },
          },
        },
        liveObservation: {
          select: { id: true, source: true, channel: true, url: true, mediaPath: true, place: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Count violations per agency for repeat-violator visibility
    const agencyCounts: Record<string, number> = {};
    for (const e of entries) {
      agencyCounts[e.agencyName] = (agencyCounts[e.agencyName] || 0) + 1;
    }

    return res.json({
      entries: entries.map((e) => ({
        ...e,
        channels: JSON.parse(e.channelsJson || '[]'),
        brokenArticles: JSON.parse(e.brokenArticlesJson || '[]'),
        agencyViolationCount: agencyCounts[e.agencyName] || 1,
      })),
    });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/officials/failed-registry/:id/note
officialsRouter.patch('/failed-registry/:id/note', async (req, res, next) => {
  try {
    const note = String(req.body.note || '').trim();
    const updated = await prisma.failedRegistryEntry.update({
      where: { id: String(req.params.id) },
      data: { note },
    });
    await writeAuditLog({
      actorId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'FAILED_REGISTRY_NOTE_UPDATED',
      entityType: 'FailedRegistryEntry',
      entityId: updated.id,
      details: { note },
      ipAddress: req.ip,
    });
    return res.json({ entry: updated });
  } catch (err) {
    return next(err);
  }
});

// GET /api/officials/dashboard — Head dashboard stats + delegations
officialsRouter.get('/dashboard', async (_req, res, next) => {
  try {
    const awaitingHead = await prisma.submission.findMany({
      where: { status: 'HEAD_REVIEW' },
      include: {
        agency: { select: { name: true, repeatViolatorFlag: true } },
        reviewSteps: { include: { reviewer: { select: { name: true, role: true } } } },
      },
      orderBy: [{ riskScore: 'desc' }, { queuedAt: 'asc' }],
    });

    const activeQueue = await prisma.submission.findMany({
      where: { status: { in: ['L1_REVIEW', 'L2_REVIEW', 'HEAD_REVIEW'] } },
      select: { status: true, queuedAt: true },
    });

    const sla = { green: 0, amber: 0, red: 0 };
    const byStage = { L1_REVIEW: 0, L2_REVIEW: 0, HEAD_REVIEW: 0 };
    for (const q of activeQueue) {
      const info = computeSlaInfo(q.queuedAt);
      sla[info.slaBadge]++;
      if (q.status in byStage) {
        byStage[q.status as keyof typeof byStage]++;
      }
    }

    // Monthly counts by category & violation section
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);

    const monthSubs = await prisma.submission.findMany({
      where: { createdAt: { gte: monthStart } },
      select: {
        category: true,
        status: true,
        reports: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            ruleResults: {
              where: { verdict: 'FAIL' },
              select: { section: true, articleNo: true },
            },
          },
        },
      },
    });

    const byCategory: Record<string, number> = {};
    const byViolationSection: Record<string, number> = {};
    for (const s of monthSubs) {
      byCategory[s.category] = (byCategory[s.category] || 0) + 1;
      for (const r of s.reports[0]?.ruleResults || []) {
        const key = r.articleNo ? `${r.section} (${r.articleNo}-modda)` : r.section;
        byViolationSection[key] = (byViolationSection[key] || 0) + 1;
      }
    }

    // Also include LIVE confirmed entries from this month
    const monthFailed = await prisma.failedRegistryEntry.findMany({
      where: { createdAt: { gte: monthStart }, source: 'LIVE' },
      select: { brokenArticlesJson: true },
    });
    for (const f of monthFailed) {
      const arts: string[] = JSON.parse(f.brokenArticlesJson || '[]');
      for (const a of arts) {
        const key = `Live Monitor (${a})`;
        byViolationSection[key] = (byViolationSection[key] || 0) + 1;
      }
    }

    const delegations = await prisma.delegation.findMany({
      include: {
        head: { select: { id: true, name: true, email: true } },
        deputy: { select: { id: true, name: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    const deputies = await prisma.user.findMany({
      where: { role: 'deputy_head', active: true },
      select: { id: true, name: true, email: true },
    });

    const totalCleared = await prisma.certificate.count({ where: { revoked: false } });
    const totalFailedRegistry = await prisma.failedRegistryEntry.count();

    return res.json({
      awaitingHead: awaitingHead.map((s) => ({
        ...s,
        ...computeSlaInfo(s.queuedAt),
        tags: JSON.parse(s.tagsJson || '[]'),
      })),
      sla,
      byStage,
      byCategory,
      byViolationSection,
      totalCleared,
      totalFailedRegistry,
      delegations,
      deputies,
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/officials/delegations — Head delegates signing authority to Deputy Head
const delegationSchema = z.object({
  deputyId: z.string().min(1),
  fromDate: z.string().min(1),
  toDate: z.string().min(1),
  reason: z.string().max(300).optional(),
});

officialsRouter.post('/delegations', requireRole('head'), async (req, res, next) => {
  try {
    const user = req.user!;
    const parsed = delegationSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'O‘rinbosar va sanalarni kiriting' });
    }
    const deputy = await prisma.user.findUnique({ where: { id: parsed.data.deputyId } });
    if (!deputy || deputy.role !== 'deputy_head') {
      return res.status(400).json({ error: 'Tanlangan xodim o‘rinbosar emas' });
    }

    const fromDate = new Date(parsed.data.fromDate);
    const toDate = new Date(parsed.data.toDate);
    if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime()) || toDate < fromDate) {
      return res.status(400).json({ error: 'Sanalar noto‘g‘ri' });
    }
    // Include full end day
    toDate.setHours(23, 59, 59, 999);

    const delegation = await prisma.delegation.create({
      data: {
        headId: user.id,
        deputyId: deputy.id,
        fromDate,
        toDate,
        reason: parsed.data.reason || null,
        active: true,
      },
      include: {
        head: { select: { id: true, name: true, email: true } },
        deputy: { select: { id: true, name: true, email: true } },
      },
    });

    await writeAuditLog({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'DELEGATION_CREATED',
      entityType: 'Delegation',
      entityId: delegation.id,
      details: { deputyId: deputy.id, deputyEmail: deputy.email, fromDate, toDate, reason: parsed.data.reason },
      ipAddress: req.ip,
    });

    return res.status(201).json({ delegation });
  } catch (err) {
    return next(err);
  }
});

officialsRouter.delete('/delegations/:id', requireRole('head'), async (req, res, next) => {
  try {
    const user = req.user!;
    const updated = await prisma.delegation.update({
      where: { id: String(req.params.id) },
      data: { active: false },
    });

    await writeAuditLog({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'DELEGATION_REVOKED',
      entityType: 'Delegation',
      entityId: updated.id,
      ipAddress: req.ip,
    });

    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});
