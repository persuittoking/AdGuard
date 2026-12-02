import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import multer from 'multer';
import { prisma } from '../db/prisma';
import { env } from '../config/env';
import { requireAuth, requireRole } from '../middleware/auth';
import { writeAuditLog } from '../services/audit';
import { computeSha256File } from '../utils/fileValidation';
import { getActiveAIProvider } from '../ai/runner';
import {
  BroadcastSlotInput,
  evaluateBroadcastSlots,
  getTashkentParts,
  isBeerOrWine,
  isEnergyDrink,
  isStrongAlcohol,
  isZeroAlcoholBeer,
  loadLiveRules,
  matchObservationToClearance,
  parseBroadcastCsv,
  seedLiveMonitorDemoData,
} from '../services/liveMonitorEngine';

export const liveMonitorRouter = Router();

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      if (!fs.existsSync(env.uploadsDir)) fs.mkdirSync(env.uploadsDir, { recursive: true });
      cb(null, env.uploadsDir);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.bin';
      cb(null, `live-${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: 25 * 1024 * 1024 },
});

liveMonitorRouter.use(requireAuth);
liveMonitorRouter.use(requireRole('inspector', 'senior_inspector', 'head', 'deputy_head'));

// GET /api/live/overview — KPIs, 24h heatmap per channel, alerts, observations, banking ads
liveMonitorRouter.get('/overview', async (req, res, next) => {
  try {
    // Auto-seed demo live monitor data if completely empty so Live Monitor looks rich immediately
    const slotCount = await prisma.broadcastSlot.count();
    if (slotCount === 0) {
      await seedLiveMonitorDemoData();
    }

    const alerts = await prisma.liveAlert.findMany({
      include: {
        slot: true,
        observation: { include: { certificate: { select: { number: true } } } },
        assignedTo: { select: { id: true, name: true, email: true } },
      },
      orderBy: [{ createdAt: 'desc' }],
    });

    const slots = await prisma.broadcastSlot.findMany({
      orderBy: { startTime: 'desc' },
      take: 500,
    });

    const observations = await prisma.liveObservation.findMany({
      include: {
        certificate: { select: { number: true } },
        alerts: true,
      },
      orderBy: { observedAt: 'desc' },
      take: 100,
    });

    // Build 24-hour heatmap per channel (using latest day present in slots)
    const todayTashkent = getTashkentParts(new Date()).dateStr;
    const selectedDate = typeof req.query.date === 'string' && req.query.date ? req.query.date : todayTashkent;

    const channelMap = new Map<
      string,
      {
        channel: string;
        type: string;
        hours: Array<{
          hour: number;
          totalSec: number;
          slotCount: number;
          hasViolation: boolean;
          hasAttention: boolean;
          alerts: string[];
          brands: string[];
        }>;
      }
    >();

    const alertBySlotId = new Map<string, typeof alerts>();
    for (const a of alerts) {
      if (a.slotId) {
        const list = alertBySlotId.get(a.slotId) || [];
        list.push(a);
        alertBySlotId.set(a.slotId, list);
      }
    }

    for (const s of slots) {
      const parts = getTashkentParts(s.startTime);
      if (!channelMap.has(s.channel)) {
        channelMap.set(s.channel, {
          channel: s.channel,
          type: s.type,
          hours: Array.from({ length: 24 }, (_, hour) => ({
            hour,
            totalSec: 0,
            slotCount: 0,
            hasViolation: false,
            hasAttention: false,
            alerts: [],
            brands: [],
          })),
        });
      }
      if (parts.dateStr !== selectedDate) continue;
      const cell = channelMap.get(s.channel)!.hours[parts.hour];
      cell.totalSec += s.durationSec;
      cell.slotCount += 1;
      if (!cell.brands.includes(s.brand)) cell.brands.push(s.brand);

      const sAlerts = alertBySlotId.get(s.id) || [];
      for (const a of sAlerts) {
        if (a.verdict === 'NEEDS_HUMAN_ATTENTION') cell.hasAttention = true;
        else cell.hasViolation = true;
        const label = `${a.article}: ${a.title}`;
        if (!cell.alerts.includes(label)) cell.alerts.push(label);
      }
    }

    // KPI counts
    const openAlerts = alerts.filter((a) => a.status === 'OPEN');
    const byType = {
      timeWindow: alerts.filter((a) =>
        ['LIVE-ENERGY-TIME', 'LIVE-BEER-TIME', 'LIVE-TV-HOURLY-CAP', 'LIVE-TV-DAILY-CAP', 'LIVE-RADIO-HOURLY-CAP', 'LIVE-RADIO-DAILY-CAP', 'LIVE-LIVE-SPORT', 'LIVE-SHORT-PROGRAM'].includes(a.ruleId)
      ).length,
      noClearance: alerts.filter((a) => a.ruleId === 'LIVE-NO-CLEARANCE' || a.observation?.matchStatus === 'NO_CLEARANCE').length,
      financial: alerts.filter((a) => a.ruleId.startsWith('LIVE-FIN')).length,
      gambling: alerts.filter((a) => a.ruleId === 'LIVE-GAMBLING').length,
    };

    const channelAlertCounts: Record<string, number> = {};
    for (const a of alerts) {
      const ch = a.slot?.channel || a.observation?.channel || 'other';
      channelAlertCounts[ch] = (channelAlertCounts[ch] || 0) + 1;
    }

    // Banking / Financial ads grouped by bank
    const bankingMap = new Map<
      string,
      {
        bank: string;
        items: Array<{
          id: string;
          source: string;
          channel: string;
          observedAt: Date;
          matchStatus: string;
          certificateNo: string | null;
          essentialTermsStatus: string;
          summary: string;
        }>;
      }
    >();

    for (const o of observations) {
      if (o.category === 'financial_services') {
        const bank = o.brand || 'Unknown Bank';
        const grp = bankingMap.get(bank) || { bank, items: [] };
        const hasTermsIssue = o.alerts.some((a) => a.ruleId.startsWith('LIVE-FIN'));
        grp.items.push({
          id: o.id,
          source: o.source,
          channel: o.channel || o.source,
          observedAt: o.observedAt,
          matchStatus: o.matchStatus,
          certificateNo: o.certificate?.number || o.extractedQr || null,
          essentialTermsStatus: hasTermsIssue ? 'Shartlar yo‘q (43-modda)' : 'OK',
          summary: o.textContent?.slice(0, 140) || o.url || 'Financial observation',
        });
        bankingMap.set(bank, grp);
      }
    }
    for (const s of slots) {
      if (s.category === 'financial_services') {
        const bank = s.brand || 'Unknown Bank';
        const grp = bankingMap.get(bank) || { bank, items: [] };
        grp.items.push({
          id: s.id,
          source: 'broadcast',
          channel: s.channel,
          observedAt: s.startTime,
          matchStatus: s.certificateNo ? 'MATCHED' : 'NO_CLEARANCE',
          certificateNo: s.certificateNo || null,
          essentialTermsStatus: s.certificateNo ? 'Ruxsatnoma bor' : 'Ruxsatnomasiz',
          summary: `${s.type} spot (${s.durationSec}s) during ${s.programName || 'broadcast'}`,
        });
        bankingMap.set(bank, grp);
      }
    }

    const inspectors = await prisma.user.findMany({
      where: { role: { in: ['inspector', 'senior_inspector'] }, active: true },
      select: { id: true, name: true, email: true, role: true },
    });

    const availableDates = Array.from(
      new Set(slots.map((s) => getTashkentParts(s.startTime).dateStr))
    ).sort((a, b) => b.localeCompare(a));

    return res.json({
      selectedDate,
      availableDates,
      kpis: {
        totalAlerts: alerts.length,
        openAlerts: openAlerts.length,
        byType,
        channelAlertCounts,
      },
      heatmap: Array.from(channelMap.values()),
      alerts,
      observations,
      bankingAds: Array.from(bankingMap.values()),
      inspectors,
      liveRules: loadLiveRules(),
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/live/broadcast/upload — Upload CSV or JSON broadcast airing log
liveMonitorRouter.post('/broadcast/upload', upload.single('file'), async (req, res, next) => {
  try {
    let parsedSlots: BroadcastSlotInput[] = [];

    if (req.file) {
      const content = fs.readFileSync(req.file.path, 'utf-8');
      fs.unlinkSync(req.file.path);
      if (req.file.originalname.toLowerCase().endsWith('.json')) {
        const arr = JSON.parse(content);
        parsedSlots = (Array.isArray(arr) ? arr : arr.slots || []).map((x: any) => ({
          channel: x.channel,
          type: String(x.type || 'TV').toLowerCase() === 'radio' ? 'radio' : 'TV',
          startTime: new Date(x.start_datetime || x.startTime),
          durationSec: Number(x.duration_sec || x.durationSec || 30),
          certificateNo: x.certificate_no || x.certificateNo || null,
          brand: x.brand || 'Unknown',
          category: x.category || 'general',
          programName: x.program_name || x.programName || null,
          programDurationSec: x.program_duration_sec ? Number(x.program_duration_sec) : null,
          isLiveSport: Boolean(x.is_live_sport ?? x.isLiveSport),
          inSportBreak: x.in_sport_break !== false && x.inSportBreak !== false,
          isShoppingChannel: Boolean(x.is_shopping_channel ?? x.isShoppingChannel),
        }));
      } else {
        parsedSlots = parseBroadcastCsv(content);
      }
    } else if (Array.isArray(req.body.slots)) {
      parsedSlots = req.body.slots.map((x: any) => ({
        channel: x.channel,
        type: String(x.type || 'TV').toLowerCase() === 'radio' ? 'radio' : 'TV',
        startTime: new Date(x.start_datetime || x.startTime),
        durationSec: Number(x.duration_sec || x.durationSec || 30),
        certificateNo: x.certificate_no || x.certificateNo || null,
        brand: x.brand || 'Unknown',
        category: x.category || 'general',
        programName: x.program_name || x.programName || null,
        programDurationSec: x.program_duration_sec ? Number(x.program_duration_sec) : null,
        isLiveSport: Boolean(x.is_live_sport ?? x.isLiveSport),
        inSportBreak: x.in_sport_break !== false && x.inSportBreak !== false,
        isShoppingChannel: Boolean(x.is_shopping_channel ?? x.isShoppingChannel),
      }));
    } else {
      return res.status(400).json({ error: 'CSV yoki JSON fayl yuklang' });
    }

    if (parsedSlots.length === 0) {
      return res.status(400).json({ error: 'Faylda to‘g‘ri efir yozuvlari topilmadi' });
    }

    const batchId = `upload-${Date.now()}`;
    const stored: BroadcastSlotInput[] = [];
    for (const s of parsedSlots) {
      const row = await prisma.broadcastSlot.create({
        data: {
          channel: s.channel,
          type: s.type,
          startTime: s.startTime,
          durationSec: s.durationSec,
          certificateNo: s.certificateNo ?? null,
          brand: s.brand,
          category: s.category,
          programName: s.programName ?? null,
          programDurationSec: s.programDurationSec ?? null,
          isLiveSport: Boolean(s.isLiveSport),
          inSportBreak: s.inSportBreak !== false,
          isShoppingChannel: Boolean(s.isShoppingChannel),
          batchId,
        },
      });
      stored.push({ ...s, id: row.id });
    }

    const generated = evaluateBroadcastSlots(stored);
    for (const a of generated) {
      await prisma.liveAlert.create({
        data: {
          slotId: a.slotId ?? null,
          ruleId: a.ruleId,
          article: a.article,
          severity: a.severity,
          verdict: a.verdict,
          title: a.title,
          description: a.description,
          status: 'OPEN',
        },
      });
    }

    await writeAuditLog({
      actorId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'LIVE_BROADCAST_LOG_UPLOADED',
      entityType: 'BroadcastSlot',
      details: { batchId, slotCount: stored.length, alertsGenerated: generated.length },
      ipAddress: req.ip,
    });

    return res.status(201).json({
      slotsImported: stored.length,
      alertsGenerated: generated.length,
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/live/observations — Inspector checks an online post or outdoor billboard photo
liveMonitorRouter.post('/observations', upload.single('file'), async (req, res, next) => {
  try {
    const source = req.body.source === 'outdoor' ? 'outdoor' : 'online';
    const channel = req.body.channel || (source === 'outdoor' ? 'outdoor' : 'telegram');
    const url = req.body.url || null;
    const textContent = req.body.textContent || '';
    const place = req.body.place || null;
    const brand = req.body.brand || 'Observed Brand';
    const category = req.body.category || 'general';
    const suppliedQr = req.body.certificateNo || null;

    let mediaPath: string | null = null;
    let mediaSha256: string | null = null;
    const mediaFiles: any[] = [];

    if (req.file) {
      mediaPath = `/uploads/${req.file.filename}`;
      mediaSha256 = computeSha256File(req.file.path);
      mediaFiles.push({
        id: 'live-media',
        originalName: req.file.originalname,
        path: mediaPath,
        mime: req.file.mimetype || 'image/png',
        sha256: mediaSha256,
      });
    }

    // Run through the same AI pipeline (Gemini or Mock)
    const provider = getActiveAIProvider();
    let aiReport = null;
    try {
      aiReport = await provider.analyzeSubmission({
        id: `live-${Date.now()}`,
        type: source === 'outdoor' ? 'banner' : 'social',
        title: `${brand} (${source})`,
        brand,
        category,
        languages: ['uz-Latn'],
        channels: [source === 'outdoor' ? 'outdoor' : 'telegram'],
        socialPlatform: source === 'online' ? 'telegram' : null,
        socialText: textContent,
        mediaFiles,
      });
    } catch {
      aiReport = null;
    }

    const extractedQrFromAi = aiReport?.extraction?.qr_or_certificate_text || null;
    const match = await matchObservationToClearance({
      extractedQr: suppliedQr || extractedQrFromAi,
      textContent,
      mediaSha256,
      brand,
    });

    const observation = await prisma.liveObservation.create({
      data: {
        source,
        channel,
        url,
        textContent: textContent || null,
        mediaPath,
        mediaSha256,
        place,
        brand,
        category,
        matchStatus: match.matchStatus,
        certificateId: match.certificateId,
        extractedQr: match.extractedQr,
        reportJson: aiReport ? JSON.stringify(aiReport) : null,
      },
    });

    const createdAlerts = [];

    // 1. Clearance alert
    if (match.matchStatus !== 'MATCHED') {
      createdAlerts.push(
        await prisma.liveAlert.create({
          data: {
            observationId: observation.id,
            ruleId: 'LIVE-NO-CLEARANCE',
            article: 'Ruxsatnoma tartibi',
            severity: match.matchStatus === 'DIFFERS_FROM_CLEARED' ? 'HIGH' : 'MEDIUM',
            verdict: 'VIOLATION',
            title:
              match.matchStatus === 'DIFFERS_FROM_CLEARED'
                ? 'Live ad differs from cleared certificate'
                : 'Live ad running without valid pre-clearance QR',
            description: `"${brand}" uchun amaldagi QR-ruxsatnoma topilmadi (${match.matchStatus}).`,
            status: 'OPEN',
          },
        })
      );
    }

    // 2. Deterministic live rules for outdoor / online categories
    if (isZeroAlcoholBeer(brand, category, textContent)) {
      createdAlerts.push(
        await prisma.liveAlert.create({
          data: {
            observationId: observation.id,
            ruleId: 'LIVE-ZERO-ALCOHOL',
            article: '38–39-modda',
            severity: 'MEDIUM',
            verdict: 'NEEDS_HUMAN_ATTENTION',
            title: '0% pivo brendi — mutaxassis qarori kerak',
            description: `"${brand}" pivo brendining alkogolsiz turini reklama qilmoqda. Avtomatik qoidabuzarlik emas — mutaxassis ko‘rib chiqadi.`,
            status: 'OPEN',
          },
        })
      );
    } else if (source === 'outdoor' && isEnergyDrink(brand, category, textContent)) {
      createdAlerts.push(
        await prisma.liveAlert.create({
          data: {
            observationId: observation.id,
            ruleId: 'LIVE-ENERGY-OUTDOOR',
            article: '37-modda',
            severity: 'HIGH',
            verdict: 'VIOLATION',
            title: 'Energetik ichimlik tashqi reklamada',
            description: `"${place || 'noma’lum joy'}" dagi suratda energetik ichimlik "${brand}" reklamasi bor. 37-moddaga ko‘ra taqiqlangan.`,
            status: 'OPEN',
          },
        })
      );
    } else if (source === 'outdoor' && isBeerOrWine(brand, category, textContent)) {
      createdAlerts.push(
        await prisma.liveAlert.create({
          data: {
            observationId: observation.id,
            ruleId: 'LIVE-BEER-PLACES',
            article: '39-modda',
            severity: 'HIGH',
            verdict: 'VIOLATION',
            title: 'Pivo/vino tashqi reklamada',
            description: `Pivo va vino tashqi reklamada berilishi mumkin emas (39-modda).`,
            status: 'OPEN',
          },
        })
      );
    } else if (isStrongAlcohol(brand, category, textContent)) {
      createdAlerts.push(
        await prisma.liveAlert.create({
          data: {
            observationId: observation.id,
            ruleId: 'LIVE-ALCOHOL-OTHER',
            article: '38-modda',
            severity: 'HIGH',
            verdict: 'VIOLATION',
            title: 'Taqiqlangan alkogol reklamasi',
            description: `"${brand}" kuchli alkogol reklamasi aniqlandi (38-modda).`,
            status: 'OPEN',
          },
        })
      );
    }

    // 3. Banking / financial ad terms check
    if (category === 'financial_services') {
      const hasZeroClaim = /(0%|komissiyasiz|foizsiz|no commission)/i.test(textContent);
      const hasTerms = /(stavka|muddat|oy|yil|shartnoma|rate|term)/i.test(textContent);
      if (hasZeroClaim && !hasTerms) {
        createdAlerts.push(
          await prisma.liveAlert.create({
            data: {
              observationId: observation.id,
              ruleId: 'LIVE-FIN-TERMS',
              article: '43-modda',
              severity: 'HIGH',
              verdict: 'VIOLATION',
              title: 'Bank reklamasi “0%” deydi, lekin muhim shartlar yo‘q',
              description: `"${brand}" moliyaviy postida 43-modda talab qilgan muhim shartlar yo‘q.`,
              status: 'OPEN',
            },
          })
        );
      }
    }

    // 4. Propagate hard FAILs from AI pipeline
    if (aiReport) {
      for (const rr of aiReport.ruleResults.filter((r) => r.verdict === 'FAIL')) {
        createdAlerts.push(
          await prisma.liveAlert.create({
            data: {
              observationId: observation.id,
              ruleId: rr.ruleId,
              article: rr.articleNo ? `${rr.articleNo}-modda` : rr.ruleId,
              articleQuote: rr.articleQuote || null,
              severity: 'HIGH',
              verdict: 'VIOLATION',
              title: rr.title,
              description: rr.explanationEn || rr.explanationUz,
              status: 'OPEN',
            },
          })
        );
      }
    }

    await writeAuditLog({
      actorId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'LIVE_OBSERVATION_CREATED',
      entityType: 'LiveObservation',
      entityId: observation.id,
      details: { source, brand, matchStatus: match.matchStatus, alerts: createdAlerts.length },
      ipAddress: req.ip,
    });

    return res.status(201).json({
      observation,
      alerts: createdAlerts,
    });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/live/alerts/:id — Confirm (adds to FailedRegistryEntry source=LIVE), Dismiss, or Assign
liveMonitorRouter.patch('/alerts/:id', async (req, res, next) => {
  try {
    const action = String(req.body.action || '').toUpperCase();
    const note = String(req.body.note || '').trim();
    const assignedToId = req.body.assignedToId ? String(req.body.assignedToId) : null;

    const alert = await prisma.liveAlert.findUnique({
      where: { id: String(req.params.id) },
      include: { slot: true, observation: true },
    });
    if (!alert) return res.status(404).json({ error: 'Ogohlantirish topilmadi' });

    if (action === 'DISMISS' && note.length < 3) {
      return res.status(400).json({ error: 'Rad etish sababini yozing.' });
    }

    let status = alert.status;
    if (action === 'CONFIRM') status = 'CONFIRMED';
    else if (action === 'DISMISS') status = 'DISMISSED';

    const updated = await prisma.liveAlert.update({
      where: { id: alert.id },
      data: {
        status,
        note: note || alert.note,
        assignedToId: action === 'ASSIGN' ? assignedToId : alert.assignedToId,
      },
    });

    let failedEntry = null;
    if (action === 'CONFIRM') {
      const brand = alert.slot?.brand || alert.observation?.brand || 'Observed Brand';
      const category = alert.slot?.category || alert.observation?.category || 'general';
      const channel = alert.slot?.channel || alert.observation?.channel || 'live';

      failedEntry = await prisma.failedRegistryEntry.create({
        data: {
          liveObservationId: alert.observationId ?? null,
          liveAlertId: alert.id,
          source: 'LIVE',
          agencyName: `Live Monitor (${channel})`,
          brand,
          category,
          channelsJson: JSON.stringify([channel]),
          brokenArticlesJson: JSON.stringify([alert.article]),
          summary: `${alert.title} — ${alert.description}`,
          note: note || `Confirmed by ${req.user?.name}`,
        },
      });
    }

    await writeAuditLog({
      actorId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: `LIVE_ALERT_${action}`,
      entityType: 'LiveAlert',
      entityId: alert.id,
      details: { status, note, assignedToId, failedRegistryEntryId: failedEntry?.id ?? null },
      ipAddress: req.ip,
    });

    return res.json({ alert: updated, failedEntry });
  } catch (err) {
    return next(err);
  }
});
