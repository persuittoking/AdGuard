import { Router } from 'express';
import { prisma } from '../db/prisma';
import { requireAuth, requireRole } from '../middleware/auth';
import {
  BroadcastSlotInput,
  evaluateBroadcastSlots,
  getTashkentParts,
} from '../services/liveMonitorEngine';

/**
 * GET /api/live/now — ads on air at this moment.
 *
 * Demo note: real airing data would come from broadcasters' logs or stream capture.
 * For the demo we keep a rolling "ad break" rotation (every 15 min per channel, 2 x 60 s spots,
 * staggered by channel) generated lazily around the current time, so "On air now" is never empty
 * and always contains realistic compliant and non-compliant spots for the current hour.
 */
export const liveNowRouter = Router();
liveNowRouter.use(requireAuth);
liveNowRouter.use(requireRole('inspector', 'senior_inspector', 'head', 'deputy_head'));

const PERIOD_MS = 15 * 60 * 1000;
const SPOT_SEC = 60;
const CERT = 'AG-UZ-2026-000001';

const DEMO_CHANNELS: Array<{ name: string; type: 'TV' | 'radio'; offsetMin: number }> = [
  { name: 'Milliy TV', type: 'TV', offsetMin: 0 },
  { name: "Zo'r TV", type: 'TV', offsetMin: 5 },
  { name: 'Oriat Dono', type: 'radio', offsetMin: 10 },
];

interface Spot {
  brand: string;
  category: string;
  cert: string | null;
  program: string;
}

function rotationSpots(channel: string, hour: number, block: number): Spot[] {
  const day = hour >= 7 && hour < 22; // energy drinks banned on TV/radio (Art. 37)
  const beerAllowed = hour >= 23 || hour < 7; // beer/wine only 23:00–07:00 (Art. 39)
  if (channel === 'Milliy TV') {
    return [
      { brand: 'Choyxona Gold', category: 'food_drinks', cert: CERT, program: 'Efir' },
      day && block % 2 === 0
        ? { brand: 'TurboVolt Energy', category: 'energy_drink', cert: null, program: 'Efir' }
        : { brand: 'Atlas Market', category: 'general', cert: CERT, program: 'Efir' },
    ];
  }
  if (channel === "Zo'r TV") {
    return [
      { brand: 'OltinBank Kredit', category: 'financial_services', cert: block % 3 === 0 ? null : CERT, program: 'Efir' },
      beerAllowed
        ? { brand: 'Tashkent Lager', category: 'beer_wine', cert: CERT, program: 'Tungi efir' }
        : block % 2 === 1
          ? { brand: 'Tashkent Lager', category: 'beer_wine', cert: null, program: 'Efir' }
          : { brand: 'MegaMall Savdo', category: 'general', cert: CERT, program: 'Efir' },
    ];
  }
  return [
    { brand: 'Atlas Market', category: 'general', cert: CERT, program: 'Radio efir' },
    block % 4 === 2
      ? { brand: 'Tashkent Lager 0%', category: 'zero_alcohol_beer', cert: null, program: 'Radio efir' }
      : { brand: 'Choyxona Gold', category: 'food_drinks', cert: CERT, program: 'Radio efir' },
  ];
}

async function ensureDemoRotation(now: Date) {
  const current = Math.floor(now.getTime() / PERIOD_MS);
  const created: BroadcastSlotInput[] = [];

  for (let b = current - 4; b <= current + 1; b++) {
    const batchId = `rot-${b}`;
    const exists = await prisma.broadcastSlot.count({ where: { batchId } });
    if (exists > 0) continue;

    for (const ch of DEMO_CHANNELS) {
      const first = new Date(b * PERIOD_MS + ch.offsetMin * 60000);
      const hour = getTashkentParts(first).hour;
      const spots = rotationSpots(ch.name, hour, b);
      for (let i = 0; i < spots.length; i++) {
        const s = spots[i];
        const startTime = new Date(first.getTime() + i * SPOT_SEC * 1000);
        const row = await prisma.broadcastSlot.create({
          data: {
            channel: ch.name,
            type: ch.type,
            startTime,
            durationSec: SPOT_SEC,
            certificateNo: s.cert,
            brand: s.brand,
            category: s.category,
            programName: s.program,
            programDurationSec: 3600,
            isLiveSport: false,
            inSportBreak: true,
            isShoppingChannel: false,
            batchId,
          },
        });
        created.push({
          id: row.id,
          channel: ch.name,
          type: ch.type,
          startTime,
          durationSec: SPOT_SEC,
          certificateNo: s.cert,
          brand: s.brand,
          category: s.category,
          programName: s.program,
          programDurationSec: 3600,
          isLiveSport: false,
          inSportBreak: true,
          isShoppingChannel: false,
        });
      }
    }
  }

  if (created.length > 0) {
    const generated = evaluateBroadcastSlots(created);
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
  }
}

/** Approved ads go on air at the time the advertiser asked for (TV / radio). Idempotent. */
async function ensureScheduledAds(now: Date) {
  const due = await prisma.submission.findMany({
    where: {
      status: 'CLEARED',
      campaignStart: { gte: new Date(now.getTime() - 6 * 60 * 60 * 1000), lte: now },
    },
    include: { certificate: true },
  });

  for (const ad of due) {
    if (!ad.certificate || ad.certificate.revoked || !ad.campaignStart) continue;
    const wanted: string[] = JSON.parse(ad.channelsJson || '[]');
    for (const ch of [
      { id: 'tv', name: 'Milliy TV', type: 'TV' },
      { id: 'radio', name: 'Oriat Dono', type: 'radio' },
    ]) {
      if (!wanted.includes(ch.id)) continue;
      const batchId = `ad-${ad.id}-${ch.id}`;
      if (await prisma.broadcastSlot.count({ where: { batchId } })) continue;
      await prisma.broadcastSlot.create({
        data: {
          channel: ch.name,
          type: ch.type,
          startTime: ad.campaignStart,
          durationSec: SPOT_SEC,
          certificateNo: ad.certificate.number,
          brand: ad.brand,
          category: ad.category,
          programName: ad.title,
          programDurationSec: 3600,
          batchId,
        },
      });
    }
  }
}

liveNowRouter.get('/', async (_req, res, next) => {
  try {
    const now = new Date();
    await ensureDemoRotation(now);
    await ensureScheduledAds(now);

    const hourAgo = new Date(now.getTime() - 60 * 60 * 1000);
    const slots = await prisma.broadcastSlot.findMany({
      where: { startTime: { gte: new Date(now.getTime() - 6 * 60 * 60 * 1000), lte: now } },
      include: { alerts: true },
      orderBy: { startTime: 'desc' },
    });

    const certNumbers = Array.from(new Set(slots.map((s) => s.certificateNo).filter((n): n is string => !!n)));
    const certs = certNumbers.length
      ? await prisma.certificate.findMany({
          where: { number: { in: certNumbers } },
          select: { number: true, revoked: true, validUntil: true },
        })
      : [];
    const validCert = new Set(certs.filter((c) => !c.revoked && c.validUntil > now).map((c) => c.number));

    const isOnAir = (s: { startTime: Date; durationSec: number }) =>
      s.startTime <= now && s.startTime.getTime() + s.durationSec * 1000 > now.getTime();

    const fmt = (s: (typeof slots)[number]) => ({
      id: s.id,
      channel: s.channel,
      type: s.type,
      brand: s.brand,
      category: s.category,
      programName: s.programName,
      startTime: s.startTime.toISOString(),
      endTime: new Date(s.startTime.getTime() + s.durationSec * 1000).toISOString(),
      durationSec: s.durationSec,
      certificateNo: s.certificateNo,
      clearance: s.certificateNo && validCert.has(s.certificateNo) ? 'MATCHED' : 'NO_CLEARANCE',
      onAir: isOnAir(s),
      alerts: s.alerts.map((a) => ({
        id: a.id,
        ruleId: a.ruleId,
        article: a.article,
        severity: a.severity,
        verdict: a.verdict,
        title: a.title,
        description: a.description,
        status: a.status,
      })),
    });

    const channelNames = Array.from(new Set([...DEMO_CHANNELS.map((c) => c.name), ...slots.map((s) => s.channel)]));
    const channels = channelNames.map((name) => {
      const chSlots = slots.filter((s) => s.channel === name);
      const demo = DEMO_CHANNELS.find((c) => c.name === name);
      let nextBreakInMin: number | null = null;
      if (demo) {
        const period = PERIOD_MS;
        const offset = demo.offsetMin * 60000;
        let next = Math.floor((now.getTime() - offset) / period) * period + offset;
        while (next <= now.getTime()) next += period;
        nextBreakInMin = Math.ceil((next - now.getTime()) / 60000);
      }
      return {
        channel: name,
        type: chSlots[0]?.type ?? demo?.type ?? 'TV',
        onAir: chSlots.filter(isOnAir).map(fmt),
        last: chSlots[0] ? fmt(chSlots[0]) : null,
        nextBreakInMin,
      };
    });

    const observations = await prisma.liveObservation.findMany({
      where: { observedAt: { gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) } },
      include: { alerts: true, certificate: { select: { number: true } } },
      orderBy: { observedAt: 'desc' },
      take: 30,
    });

    return res.json({
      now: now.toISOString(),
      tashkent: getTashkentParts(now),
      channels,
      recent: slots.filter((s) => s.startTime >= hourAgo).map(fmt),
      observations: observations.map((o) => ({
        id: o.id,
        source: o.source,
        channel: o.channel,
        brand: o.brand,
        category: o.category,
        place: o.place,
        url: o.url,
        observedAt: o.observedAt.toISOString(),
        matchStatus: o.matchStatus,
        certificateNo: o.certificate?.number ?? null,
        alerts: o.alerts.map((a) => ({
          id: a.id,
          article: a.article,
          verdict: a.verdict,
          title: a.title,
          status: a.status,
        })),
      })),
    });
  } catch (err) {
    return next(err);
  }
});
