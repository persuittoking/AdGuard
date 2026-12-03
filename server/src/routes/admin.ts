import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { prisma } from '../db/prisma';
import { env } from '../config/env';
import { requireAuth, requireRole } from '../middleware/auth';
import { loadLawSourcesIntoDb } from '../services/lawLoader';
import { syncRulesYamlToDb } from '../services/rulesLoader';
import { writeAuditLog } from '../services/audit';
import { getLastEvalRun, loadDemoLabelsCsv, runDemoEvaluation } from '../services/evalRunner';

export const adminRouter = Router();

const lawUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

adminRouter.use(requireAuth);
adminRouter.use(requireRole('system_admin', 'head'));

// GET /api/admin/rules
adminRouter.get('/rules', async (_req, res, next) => {
  try {
    let rules = await prisma.rule.findMany({ orderBy: { ruleCode: 'asc' } });
    if (rules.length === 0) {
      await syncRulesYamlToDb();
      rules = await prisma.rule.findMany({ orderBy: { ruleCode: 'asc' } });
    }
    const ver = await prisma.appConfig.findUnique({ where: { key: 'rules_version' } });
    return res.json({
      rulesVersion: ver ? Number(ver.value) : 1,
      rules: rules.map((r) => ({
        ...r,
        appliesToTypes: JSON.parse(r.appliesToTypesJson),
        appliesToCategories: JSON.parse(r.appliesToCategoriesJson),
        appliesToChannels: JSON.parse(r.appliesToChannelsJson),
      })),
    });
  } catch (err) {
    return next(err);
  }
});

// PUT /api/admin/rules/:id — Edit rule & bump rules_version
const updateRuleSchema = z.object({
  title: z.string().min(3).optional(),
  kind: z.enum(['hard', 'judgement']).optional(),
  articleHint: z.string().min(1).optional(),
  passIf: z.string().min(3).optional(),
  failIf: z.string().min(3).optional(),
  howToFixTemplate: z.string().min(3).optional(),
  active: z.boolean().optional(),
});

adminRouter.put('/rules/:id', requireRole('system_admin'), async (req, res, next) => {
  try {
    const parsed = updateRuleSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Qoida ma’lumotlari noto‘g‘ri', details: parsed.error.flatten() });
    }

    const verRow = await prisma.appConfig.findUnique({ where: { key: 'rules_version' } });
    const nextVersion = (verRow ? Number(verRow.value) : 1) + 1;

    const updated = await prisma.rule.update({
      where: { id: String(req.params.id) },
      data: {
        ...parsed.data,
        version: nextVersion,
      },
    });

    await prisma.appConfig.upsert({
      where: { key: 'rules_version' },
      update: { value: String(nextVersion) },
      create: { key: 'rules_version', value: String(nextVersion) },
    });

    await writeAuditLog({
      actorId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'RULE_UPDATED',
      entityType: 'Rule',
      entityId: updated.ruleCode,
      details: { rulesVersion: nextVersion, changes: parsed.data },
      ipAddress: req.ip,
    });

    return res.json({ rule: updated, rulesVersion: nextVersion });
  } catch (err) {
    return next(err);
  }
});

// GET /api/admin/law-articles
adminRouter.get('/law-articles', async (_req, res, next) => {
  try {
    let articles = await prisma.lawArticle.findMany({
      orderBy: [{ lawCode: 'asc' }, { articleNo: 'asc' }],
    });
    if (articles.length === 0) {
      await loadLawSourcesIntoDb();
      articles = await prisma.lawArticle.findMany({
        orderBy: [{ lawCode: 'asc' }, { articleNo: 'asc' }],
      });
    }
    const sorted = [...articles].sort((a, b) => {
      const na = parseFloat(a.articleNo.replace('-', '.')) || 0;
      const nb = parseFloat(b.articleNo.replace('-', '.')) || 0;
      return na - nb;
    });
    return res.json({
      isMock: sorted.length === 0 || sorted.some((a) => a.isMock),
      articles: sorted,
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/admin/law-reload
adminRouter.post('/law-reload', requireRole('system_admin'), async (req, res, next) => {
  try {
    const info = await loadLawSourcesIntoDb();
    await writeAuditLog({
      actorId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'LAW_SOURCES_RELOADED',
      entityType: 'LawArticle',
      details: info,
      ipAddress: req.ip,
    });
    return res.json(info);
  } catch (err) {
    return next(err);
  }
});

// POST /api/admin/law-upload — Upload new .txt law file into law_sources/ and reload
adminRouter.post('/law-upload', requireRole('system_admin'), lawUpload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Qonun matnini UTF-8 .txt fayl sifatida yuklang' });
    const safeName = path.basename(req.file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_');
    if (!safeName.endsWith('.txt')) {
      return res.status(400).json({ error: 'Only .txt files are allowed' });
    }
    if (!fs.existsSync(env.lawSourcesDir)) {
      fs.mkdirSync(env.lawSourcesDir, { recursive: true });
    }
    fs.writeFileSync(path.join(env.lawSourcesDir, safeName), req.file.buffer);
    const info = await loadLawSourcesIntoDb();

    await writeAuditLog({
      actorId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'LAW_FILE_UPLOADED',
      entityType: 'LawArticle',
      details: { filename: safeName, ...info },
      ipAddress: req.ip,
    });

    return res.json({ filename: safeName, ...info });
  } catch (err) {
    return next(err);
  }
});

// GET /api/admin/eval — Last saved eval run + demo dataset listing
adminRouter.get('/eval', async (_req, res, next) => {
  try {
    const lastRun = await getLastEvalRun();
    const cases = loadDemoLabelsCsv();
    return res.json({
      aiProvider: env.aiProvider,
      model: env.geminiModel,
      cases,
      lastRun,
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/admin/eval/run — Run all demo_ads/ sequentially against labels.csv
adminRouter.post('/eval/run', async (req, res, next) => {
  try {
    const summary = await runDemoEvaluation();
    await writeAuditLog({
      actorId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'EVAL_RUN_COMPLETED',
      entityType: 'Eval',
      details: {
        provider: summary.provider,
        totalCases: summary.totalCases,
        hardRuleAccuracyPct: summary.hardRuleAccuracyPct,
        falseFails: summary.falseFails,
        falsePasses: summary.falsePasses,
      },
      ipAddress: req.ip,
    });
    return res.json({ lastRun: summary });
  } catch (err) {
    return next(err);
  }
});
