import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { env } from '../config/env';
import { prisma } from '../db/prisma';
import { isAgencyRole, requireAuth, requireRole } from '../middleware/auth';
import { writeAuditLog } from '../services/audit';
import { validateUploadedFile } from '../utils/fileValidation';
import { runSubmissionAnalysis } from '../ai/runner';
import { computeRiskScore } from '../ai/types';

export const submissionsRouter = Router();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    if (!fs.existsSync(env.uploadsDir)) {
      fs.mkdirSync(env.uploadsDir, { recursive: true });
    }
    cb(null, env.uploadsDir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.bin';
    const randomName = `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${ext}`;
    cb(null, randomName);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 55 * 1024 * 1024, // 55MB outer guard; per-type limit enforced by validateUploadedFile
    files: 3,
  },
});

const createSubmissionSchema = z.object({
  type: z.enum(['banner', 'video', 'audio', 'social']),
  title: z.string().trim().min(2).max(200),
  brand: z.string().trim().min(1).max(120),
  category: z.enum([
    'general',
    'food_drinks',
    'medicine_supplements',
    'financial_services',
    'real_estate',
    'education',
    'alcohol_tobacco',
    'betting_gambling',
    'childrens_goods',
    'events_concerts',
    'other',
  ]),
  languages: z.array(z.string().min(1)).min(1),
  channels: z.array(z.string().min(1)).min(1),
  socialPlatform: z.enum(['telegram', 'instagram', 'youtube', 'facebook']).optional().nullable(),
  socialText: z.string().max(10000).optional().nullable(),
  description: z.string().max(2000).optional().nullable(),
  campaignStart: z.string().optional().nullable(),
  campaignEnd: z.string().optional().nullable(),
  declaredAuthorized: z.boolean().refine((v) => v === true, {
    message: 'Vakolatni tasdiqlang',
  }),
  parentId: z.string().optional().nullable(),
});

function parseJsonField<T>(val: unknown, fallback: T): T {
  if (Array.isArray(val)) return val as unknown as T;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return val
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean) as unknown as T;
    }
  }
  return fallback;
}

submissionsRouter.use(requireAuth);

// GET /api/submissions — Agency 3-year history + filters + stats
submissionsRouter.get('/', async (req, res, next) => {
  try {
    const user = req.user!;
    if (user.role === 'system_admin') {
      return res.status(403).json({ error: 'Tizim administratori arizalarni ko‘ra olmaydi' });
    }

    const where: Record<string, unknown> = {};
    if (isAgencyRole(user.role)) {
      if (!user.agencyId) {
        return res.json({ submissions: [], stats: { total: 0, cleared: 0, failed: 0, mostCommonFailedSection: null } });
      }
      where.agencyId = user.agencyId;
    }

    const { status, type, category, search, from, to } = req.query;

    // Default 3-year window
    const now = new Date();
    const threeYearsAgo = new Date(now);
    threeYearsAgo.setFullYear(threeYearsAgo.getFullYear() - 3);

    const fromDate = typeof from === 'string' && from ? new Date(from) : threeYearsAgo;
    const toDate = typeof to === 'string' && to ? new Date(to) : new Date(now.getTime() + 86400000);

    where.createdAt = {
      gte: isNaN(fromDate.getTime()) ? threeYearsAgo : fromDate,
      lte: isNaN(toDate.getTime()) ? now : toDate,
    };

    if (typeof status === 'string' && status && status !== 'ALL') {
      if (status === 'CONTESTED') {
        where.tagsJson = { contains: 'CONTESTED' };
      } else if (status === 'IN_REVIEW') {
        where.status = { in: ['L1_REVIEW', 'HEAD_REVIEW'] };
      } else {
        where.status = status;
      }
    }
    if (typeof type === 'string' && type && type !== 'ALL') {
      where.type = type;
    }
    if (typeof category === 'string' && category && category !== 'ALL') {
      where.category = category;
    }
    if (typeof search === 'string' && search.trim()) {
      const q = search.trim();
      where.OR = [
        { title: { contains: q } },
        { brand: { contains: q } },
        { id: { contains: q } },
      ];
    }

    const submissions = await prisma.submission.findMany({
      where,
      include: {
        agency: { select: { id: true, name: true, repeatViolatorFlag: true } },
        mediaFiles: true,
        reports: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: { ruleResults: true },
        },
        certificate: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    // Compute stats across the user's agency (or all for officials) for the 3-year window
    const statsScope = isAgencyRole(user.role)
      ? { agencyId: user.agencyId!, createdAt: { gte: threeYearsAgo } }
      : { createdAt: { gte: threeYearsAgo } };

    const allInWindow = await prisma.submission.findMany({
      where: statsScope,
      select: {
        id: true,
        status: true,
        reports: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            ruleResults: {
              where: { verdict: 'FAIL' },
              select: { section: true },
            },
          },
        },
      },
    });

    const sectionCounts: Record<string, number> = {};
    let cleared = 0;
    let failed = 0;
    for (const s of allInWindow) {
      if (s.status === 'CLEARED') cleared++;
      if (s.status === 'AI_FAILED' || s.status === 'REJECTED_FINAL') failed++;
      const latest = s.reports[0];
      if (latest) {
        for (const r of latest.ruleResults) {
          sectionCounts[r.section] = (sectionCounts[r.section] || 0) + 1;
        }
      }
    }

    let mostCommonFailedSection: string | null = null;
    let maxCount = 0;
    for (const [sec, cnt] of Object.entries(sectionCounts)) {
      if (cnt > maxCount) {
        maxCount = cnt;
        mostCommonFailedSection = sec;
      }
    }

    return res.json({
      submissions: submissions.map((s) => ({
        ...s,
        languages: JSON.parse(s.languagesJson || '[]'),
        channels: JSON.parse(s.channelsJson || '[]'),
        tags: JSON.parse(s.tagsJson || '[]'),
      })),
      stats: {
        total: allInWindow.length,
        cleared,
        failed,
        mostCommonFailedSection,
      },
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/submissions — Agency submits new ad or resubmits corrected version
submissionsRouter.post(
  '/',
  requireRole('agency_user', 'agency_admin'),
  upload.fields([
    { name: 'files', maxCount: 3 },
    { name: 'certificate', maxCount: 1 },
  ]),
  async (req, res, next) => {
    const fileFields = (req.files as Record<string, Express.Multer.File[]>) || {};
    const adFiles = fileFields.files || [];
    const certificateFiles = fileFields.certificate || [];
    const uploadedFiles = [...adFiles, ...certificateFiles];
    const cleanupUploaded = () => {
      for (const f of uploadedFiles) {
        if (fs.existsSync(f.path)) {
          fs.unlinkSync(f.path);
        }
      }
    };

    try {
      const user = req.user!;
      if (!user.agencyId) {
        cleanupUploaded();
        return res.status(400).json({ error: 'Foydalanuvchi agentlikka bog‘lanmagan' });
      }

      const rawBody = {
        type: req.body.type,
        title: req.body.title,
        brand: req.body.brand,
        category: req.body.category,
        languages: parseJsonField<string[]>(req.body.languages, []),
        channels: parseJsonField<string[]>(req.body.channels, []),
        socialPlatform: req.body.socialPlatform || null,
        socialText: req.body.socialText || null,
        description: req.body.description || null,
        campaignStart: req.body.campaignStart || null,
        campaignEnd: req.body.campaignEnd || null,
        declaredAuthorized:
          req.body.declaredAuthorized === true ||
          req.body.declaredAuthorized === 'true' ||
          req.body.declaredAuthorized === '1',
        parentId: req.body.parentId || null,
      };

      const parsed = createSubmissionSchema.safeParse(rawBody);
      if (!parsed.success) {
        cleanupUploaded();
        return res.status(400).json({
          error: 'Ma’lumotlar to‘liq emas',
          details: parsed.error.flatten().fieldErrors,
        });
      }

      const data = parsed.data;

      // Require file for banner/video/audio; social needs text or file
      if (data.type !== 'social' && adFiles.length === 0) {
        cleanupUploaded();
        return res.status(400).json({ error: `A media file is required for type "${data.type}"` });
      }
      if (data.type === 'social' && !data.socialText?.trim() && adFiles.length === 0) {
        cleanupUploaded();
        return res.status(400).json({ error: 'Post uchun matn yoki fayl kerak' });
      }

      // Validate files by magic bytes & size
      const validatedFiles = [];
      for (const f of uploadedFiles) {
        try {
          const isCert = certificateFiles.includes(f);
          const info = await validateUploadedFile(f.path, isCert ? 'certificate' : data.type);
          validatedFiles.push({ file: f, info, isCert });
        } catch (err) {
          cleanupUploaded();
          return res.status(400).json({
            error: err instanceof Error ? err.message : 'Fayl noto‘g‘ri',
          });
        }
      }

      // Handle parent / version lineage & 5-per-24h anti-gaming limit
      let lineageId: string = crypto.randomUUID();
      let version = 1;
      let parentId: string | null = null;

      if (data.parentId) {
        const parent = await prisma.submission.findUnique({ where: { id: data.parentId } });
        if (!parent || parent.agencyId !== user.agencyId) {
          cleanupUploaded();
          return res.status(404).json({ error: 'Oldingi ariza topilmadi' });
        }
        lineageId = parent.lineageId;
        parentId = parent.id;
        const maxVer = await prisma.submission.aggregate({
          where: { lineageId },
          _max: { version: true },
        });
        version = (maxVer._max.version || parent.version) + 1;
      }

      const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const recentAttempts = await prisma.submission.count({
        where: {
          lineageId,
          createdAt: { gte: since24h },
        },
      });

      if (recentAttempts >= 5) {
        cleanupUploaded();
        await writeAuditLog({
          actorId: user.id,
          actorEmail: user.email,
          actorRole: user.role,
          action: 'SUBMISSION_RATE_LIMITED',
          entityType: 'Submission',
          details: { lineageId, recentAttempts },
          ipAddress: req.ip,
        });
        return res.status(429).json({
          error:
            'Attempt limit reached: maximum 5 submissions per advertisement lineage within 24 hours.',
        });
      }

      const now = new Date();
      const retentionUntil = new Date(now);
      retentionUntil.setFullYear(retentionUntil.getFullYear() + 3);

      const submission = await prisma.submission.create({
        data: {
          agencyId: user.agencyId,
          createdById: user.id,
          parentId,
          lineageId,
          version,
          type: data.type,
          title: data.title,
          brand: data.brand,
          category: data.category,
          languagesJson: JSON.stringify(data.languages),
          channelsJson: JSON.stringify(data.channels),
          socialPlatform: data.socialPlatform ?? null,
          socialText: data.socialText ?? null,
          description: data.description?.trim() || null,
          campaignStart: data.campaignStart ? new Date(data.campaignStart) : null,
          campaignEnd: data.campaignEnd ? new Date(data.campaignEnd) : null,
          declaredAuthorized: true,
          status: 'UPLOADED',
          attemptNoIn24h: recentAttempts + 1,
          retentionUntil,
          mediaFiles: {
            create: validatedFiles.map(({ file, info, isCert }, idx) => ({
              role: isCert ? 'certificate' : idx === 0 ? 'primary' : 'attachment',
              originalName: file.originalname,
              storedName: file.filename,
              path: `/uploads/${file.filename}`,
              sha256: info.sha256,
              mime: info.mime,
              size: info.size,
              width: info.width ?? null,
              height: info.height ?? null,
            })),
          },
        },
        include: {
          mediaFiles: true,
        },
      });

      await writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: parentId ? 'SUBMISSION_RESUBMITTED' : 'SUBMISSION_CREATED',
        entityType: 'Submission',
        entityId: submission.id,
        details: {
          type: submission.type,
          category: submission.category,
          version: submission.version,
          attemptNoIn24h: submission.attemptNoIn24h,
          fileHashes: submission.mediaFiles.map((f) => f.sha256),
        },
        ipAddress: req.ip,
      });

      // Kick off AI analysis asynchronously; if ?sync=true in tests we can optionally await
      if (req.query.sync === 'true') {
        await runSubmissionAnalysis(submission.id);
        const updated = await prisma.submission.findUnique({
          where: { id: submission.id },
          include: {
            mediaFiles: true,
            reports: { orderBy: { createdAt: 'desc' }, include: { ruleResults: true } },
          },
        });
        return res.status(201).json({ submission: updated });
      }

      runSubmissionAnalysis(submission.id).catch((err) => {
        console.error('[AI Runner Error]', err);
      });

      return res.status(201).json({ submission });
    } catch (err) {
      cleanupUploaded();
      return next(err);
    }
  }
);

// GET /api/submissions/:id — Full detail + version history + diff vs parent
submissionsRouter.get('/:id', async (req, res, next) => {
  try {
    const user = req.user!;
    if (user.role === 'system_admin') {
      return res.status(403).json({ error: 'Tizim administratori arizalarni ko‘ra olmaydi' });
    }

    const submission = await prisma.submission.findUnique({
      where: { id: String(req.params.id) },
      include: {
        agency: { select: { id: true, name: true, repeatViolatorFlag: true } },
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
    if (isAgencyRole(user.role) && submission.agencyId !== user.agencyId) {
      return res.status(404).json({ error: 'Ariza topilmadi' });
    }

    // Fetch version history in same lineage
    const versions = await prisma.submission.findMany({
      where: { lineageId: submission.lineageId },
      select: {
        id: true,
        version: true,
        status: true,
        title: true,
        brand: true,
        category: true,
        createdAt: true,
        attemptNoIn24h: true,
        reports: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            overall: true,
            ruleResults: {
              select: { ruleId: true, verdict: true },
            },
          },
        },
      },
      orderBy: { version: 'desc' },
    });

    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const attemptsIn24h = await prisma.submission.count({
      where: { lineageId: submission.lineageId, createdAt: { gte: since24h } },
    });

    // Compute simple diff vs parent if resubmission
    let parentDiff: { metadataChanges: string[]; ruleChanges: Array<{ ruleId: string; before: string; after: string }> } | null = null;
    if (submission.parentId) {
      const parent = versions.find((v) => v.id === submission.parentId);
      if (parent) {
        const metadataChanges: string[] = [];
        if (parent.title !== submission.title) metadataChanges.push(`Title: "${parent.title}" → "${submission.title}"`);
        if (parent.brand !== submission.brand) metadataChanges.push(`Brand: "${parent.brand}" → "${submission.brand}"`);
        if (parent.category !== submission.category) metadataChanges.push(`Category: ${parent.category} → ${submission.category}`);

        const ruleChanges: Array<{ ruleId: string; before: string; after: string }> = [];
        const prevMap = new Map((parent.reports[0]?.ruleResults || []).map((r) => [r.ruleId, r.verdict]));
        const currResults = submission.reports[0]?.ruleResults || [];
        for (const r of currResults) {
          const prev = prevMap.get(r.ruleId);
          if (prev && prev !== r.verdict) {
            ruleChanges.push({ ruleId: r.ruleId, before: prev, after: r.verdict });
          }
        }
        parentDiff = { metadataChanges, ruleChanges };
      }
    }

    return res.json({
      submission: {
        ...submission,
        languages: JSON.parse(submission.languagesJson || '[]'),
        channels: JSON.parse(submission.channelsJson || '[]'),
        tags: JSON.parse(submission.tagsJson || '[]'),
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
            }
          : null,
      },
      versions,
      attemptsIn24h,
      parentDiff,
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/submissions/:id/contest — Agency contests AI_FAILED -> L1_REVIEW with CONTESTED tag
const contestSchema = z.object({
  reason: z.string().trim().min(5, 'Please provide a clear reason (at least 5 characters)').max(2000),
});

submissionsRouter.post('/:id/contest', requireRole('agency_user', 'agency_admin'), async (req, res, next) => {
  try {
    const user = req.user!;
    const parsed = contestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Sababni yozing' });
    }

    const submission = await prisma.submission.findUnique({
      where: { id: String(req.params.id) },
      include: {
        agency: true,
        reports: { orderBy: { createdAt: 'desc' }, take: 1, include: { ruleResults: true } },
      },
    });

    if (!submission || submission.agencyId !== user.agencyId) {
      return res.status(404).json({ error: 'Ariza topilmadi' });
    }

    if (submission.status !== 'AI_FAILED') {
      return res.status(409).json({
        error: `Cannot contest submission in status "${submission.status}". Only AI_FAILED submissions can be contested.`,
      });
    }

    const tags = new Set<string>(JSON.parse(submission.tagsJson || '[]'));
    tags.add('CONTESTED');

    const latestRules = submission.reports[0]?.ruleResults || [];
    const riskScore = computeRiskScore({
      category: submission.category,
      needsAttentionCount: latestRules.filter((r) => r.verdict === 'NEEDS_HUMAN_ATTENTION').length,
      failedCount: latestRules.filter((r) => r.verdict === 'FAIL').length,
      repeatViolator: submission.agency.repeatViolatorFlag,
      contested: true,
    });

    const updated = await prisma.submission.update({
      where: { id: submission.id },
      data: {
        status: 'L1_REVIEW',
        tagsJson: JSON.stringify(Array.from(tags)),
        contestReason: parsed.data.reason,
        riskScore,
        queuedAt: new Date(),
      },
    });

    await writeAuditLog({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'SUBMISSION_CONTESTED',
      entityType: 'Submission',
      entityId: submission.id,
      details: { reason: parsed.data.reason, fromStatus: 'AI_FAILED', toStatus: 'L1_REVIEW' },
      ipAddress: req.ip,
    });

    return res.json({ submission: updated });
  } catch (err) {
    return next(err);
  }
});
