import fs from 'fs';
import yaml from 'js-yaml';
import { prisma } from '../db/prisma';
import { env } from '../config/env';

export interface LiveRuleDef {
  id: string;
  article: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  verdict: 'VIOLATION' | 'NEEDS_HUMAN_ATTENTION';
  effective_from: string;
  title: string;
  description: string;
}

interface LiveRulesYaml {
  version: number;
  timezone: string;
  rules: LiveRuleDef[];
}

export interface BroadcastSlotInput {
  id?: string;
  channel: string;
  type: 'TV' | 'radio';
  startTime: Date;
  durationSec: number;
  certificateNo?: string | null;
  brand: string;
  category: string; // e.g. energy_drink, beer_wine, zero_alcohol_beer, spirits, financial_services, gambling, general
  programName?: string | null;
  programDurationSec?: number | null;
  isLiveSport?: boolean;
  inSportBreak?: boolean;
  isShoppingChannel?: boolean;
}

export interface GeneratedLiveAlert {
  slotId?: string;
  ruleId: string;
  article: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  verdict: 'VIOLATION' | 'NEEDS_HUMAN_ATTENTION';
  title: string;
  description: string;
}

export function loadLiveRules(): LiveRuleDef[] {
  const raw = fs.readFileSync(env.liveRulesYamlPath, 'utf-8');
  const doc = yaml.load(raw) as LiveRulesYaml;
  return doc.rules || [];
}

/**
 * Extract YYYY-MM-DD, hour (0..23), minute (0..59) in Asia/Tashkent time zone.
 */
export function getTashkentParts(date: Date): {
  dateStr: string;
  hour: number;
  minute: number;
} {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tashkent',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  let hour = Number(get('hour'));
  if (hour === 24) hour = 0;
  const minute = Number(get('minute'));
  return {
    dateStr: `${year}-${month}-${day}`,
    hour,
    minute,
  };
}

export function isRuleEffectiveOn(rule: LiveRuleDef, date: Date): boolean {
  const eff = new Date(`${rule.effective_from}T00:00:00+05:00`);
  return date.getTime() >= eff.getTime();
}

export function isZeroAlcoholBeer(brand: string, category: string, text = ''): boolean {
  const combined = `${brand} ${category} ${text}`.toLowerCase();
  if (category === 'zero_alcohol_beer') return true;
  return (
    /(0%|0\.0%|non-alcoholic|alkogolsiz|безалкогольн)/i.test(combined) &&
    /(beer|pivo|lager|пиво|ale|malt)/i.test(combined)
  );
}

export function isEnergyDrink(brand: string, category: string, text = ''): boolean {
  const combined = `${brand} ${category} ${text}`.toLowerCase();
  return (
    category === 'energy_drink' ||
    /(energy\s*drink|energetik|энергетик|turbovolt|red\s*bull|flash\s*up|gorilla\s*energy)/i.test(combined)
  );
}

export function isBeerOrWine(brand: string, category: string, text = ''): boolean {
  const combined = `${brand} ${category} ${text}`.toLowerCase();
  if (isZeroAlcoholBeer(brand, category, text)) return false;
  return (
    category === 'beer_wine' ||
    /(beer|pivo|lager|wine|vino|shampan|пиво|вино)/i.test(combined)
  );
}

export function isStrongAlcohol(brand: string, category: string, text = ''): boolean {
  const combined = `${brand} ${category} ${text}`.toLowerCase();
  if (isZeroAlcoholBeer(brand, category, text) || isBeerOrWine(brand, category, text)) return false;
  return (
    category === 'spirits' ||
    category === 'alcohol_tobacco' ||
    /(vodka|whisky|whiskey|cognac|konyak|aroq|водка|коньяк)/i.test(combined)
  );
}

/**
 * Deterministic Broadcast Airing Log Evaluator (Asia/Tashkent).
 */
export function evaluateBroadcastSlots(slots: BroadcastSlotInput[]): GeneratedLiveAlert[] {
  const rules = loadLiveRules();
  const ruleById = new Map(rules.map((r) => [r.id, r]));
  const alerts: GeneratedLiveAlert[] = [];

  // Track hourly & daily aggregates per channel
  const hourlyTotals = new Map<string, { channel: string; type: 'TV' | 'radio'; dateStr: string; hour: number; totalSec: number; sampleSlotId?: string; sampleDate: Date; isShopping: boolean }>();
  const dailyTotals = new Map<string, { channel: string; type: 'TV' | 'radio'; dateStr: string; totalSec: number; sampleSlotId?: string; sampleDate: Date; isShopping: boolean }>();

  for (const slot of slots) {
    const { dateStr, hour, minute } = getTashkentParts(slot.startTime);
    const timeLabel = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

    const pushRule = (ruleId: string, desc: string) => {
      const rule = ruleById.get(ruleId);
      if (!rule || !isRuleEffectiveOn(rule, slot.startTime)) return;
      alerts.push({
        slotId: slot.id,
        ruleId: rule.id,
        article: rule.article,
        severity: rule.severity,
        verdict: rule.verdict,
        title: rule.title,
        description: desc,
      });
    };

    // 1. "0% alcohol" beer brand -> ALWAYS NEEDS_HUMAN_ATTENTION, NEVER automatic violation
    if (isZeroAlcoholBeer(slot.brand, slot.category)) {
      pushRule(
        'LIVE-ZERO-ALCOHOL',
        `${slot.channel} (${timeLabel}): "${slot.brand}" — 0% pivo brendi reklamasi. Qonunda alkogolsiz pivo uchun alohida norma yo‘q — mutaxassis ko‘rib chiqadi.`
      );
    }
    // 2. Energy drinks on TV/radio between 07:00 and 22:00 -> Art. 37 violation
    else if (isEnergyDrink(slot.brand, slot.category)) {
      if (hour >= 7 && hour < 22) {
        pushRule(
          'LIVE-ENERGY-TIME',
          `${slot.channel} (${timeLabel}): energetik ichimlik "${slot.brand}" taqiqlangan 07:00–22:00 oralig‘ida efirga chiqdi (37-modda).`
        );
      }
    }
    // 3. Beer / natural & sparkling wine allowed ONLY 23:00–07:00 -> Art. 39 violation if 07:00–22:59
    else if (isBeerOrWine(slot.brand, slot.category)) {
      if (hour >= 7 && hour < 23) {
        pushRule(
          'LIVE-BEER-TIME',
          `${slot.channel} (${timeLabel}): pivo/vino reklamasi "${slot.brand}" ruxsat etilgan 23:00–07:00 oralig‘idan tashqarida efirga chiqdi (39-modda).`
        );
      }
    }
    // 4. Strong alcohol -> Art. 38
    else if (isStrongAlcohol(slot.brand, slot.category)) {
      pushRule(
        'LIVE-ALCOHOL-OTHER',
        `${slot.channel} (${timeLabel}): taqiqlangan alkogol reklamasi "${slot.brand}" (38-modda).`
      );
    }

    // 5. Gambling anywhere -> Art. 46
    if (slot.category === 'betting_gambling' || slot.category === 'gambling') {
      pushRule(
        'LIVE-GAMBLING',
        `${slot.channel} (${timeLabel}): taqiqlangan qimor/bukmeker reklamasi "${slot.brand}" (46-modda).`
      );
    }

    // 6. Interrupting short programme (< 10 min = 600s)
    if (slot.programDurationSec != null && slot.programDurationSec > 0 && slot.programDurationSec < 600) {
      pushRule(
        'LIVE-SHORT-PROGRAM',
        `${slot.channel} (${timeLabel}): "${slot.brand}" reklamasi "${slot.programName || 'ko‘rsatuv'}" ko‘rsatuvini uzdi (${Math.round(slot.programDurationSec / 60)} daq < 10 daq).`
      );
    }

    // 7. Interrupting live sports outside official breaks
    if (slot.isLiveSport && slot.inSportBreak === false) {
      pushRule(
        'LIVE-LIVE-SPORT',
        `${slot.channel} (${timeLabel}): "${slot.brand}" reklamasi jonli sport efiri "${slot.programName || 'Sport'}" paytida tanaffusdan tashqari berildi (27/28-modda).`
      );
    }

    // 8. Banking / financial without clearance certificate
    if (slot.category === 'financial_services' && !slot.certificateNo) {
      const finRuleId = isRuleEffectiveOn(ruleById.get('LIVE-FIN-TERMS-2027')!, slot.startTime)
        ? 'LIVE-FIN-TERMS-2027'
        : 'LIVE-FIN-TERMS';
      pushRule(
        finRuleId,
        `${slot.channel} (${timeLabel}): bank/moliya reklamasi "${slot.brand}" ruxsatnomasiz efirga chiqdi (42–43-modda).`
      );
    }

    // Accumulate hourly & daily totals (skip shopping channels for TV caps)
    const hKey = `${slot.channel}|${slot.type}|${dateStr}|${hour}`;
    const hCur = hourlyTotals.get(hKey) || {
      channel: slot.channel,
      type: slot.type,
      dateStr,
      hour,
      totalSec: 0,
      sampleSlotId: slot.id,
      sampleDate: slot.startTime,
      isShopping: Boolean(slot.isShoppingChannel),
    };
    hCur.totalSec += slot.durationSec;
    hourlyTotals.set(hKey, hCur);

    const dKey = `${slot.channel}|${slot.type}|${dateStr}`;
    const dCur = dailyTotals.get(dKey) || {
      channel: slot.channel,
      type: slot.type,
      dateStr,
      totalSec: 0,
      sampleSlotId: slot.id,
      sampleDate: slot.startTime,
      isShopping: Boolean(slot.isShoppingChannel),
    };
    dCur.totalSec += slot.durationSec;
    dailyTotals.set(dKey, dCur);
  }

  // Evaluate 20% hourly cap (> 720s out of 3600s)
  for (const h of hourlyTotals.values()) {
    if (h.isShopping) continue;
    if (h.totalSec > 720) {
      const ruleId = h.type === 'radio' ? 'LIVE-RADIO-HOURLY-CAP' : 'LIVE-TV-HOURLY-CAP';
      const rule = ruleById.get(ruleId);
      if (rule && isRuleEffectiveOn(rule, h.sampleDate)) {
        const pct = ((h.totalSec / 3600) * 100).toFixed(1);
        alerts.push({
          slotId: h.sampleSlotId,
          ruleId: rule.id,
          article: rule.article,
          severity: rule.severity,
          verdict: rule.verdict,
          title: rule.title,
          description: `${h.channel}, ${h.dateStr}, ${String(h.hour).padStart(2, '0')}:00–${String(h.hour).padStart(2, '0')}:59: ${h.totalSec} soniya reklama (${pct}% > 20% chegara, ${rule.article}).`,
        });
      }
    }
  }

  // Evaluate 15% daily cap (> 12960s out of 86400s)
  for (const d of dailyTotals.values()) {
    if (d.isShopping) continue;
    if (d.totalSec > 12960) {
      const ruleId = d.type === 'radio' ? 'LIVE-RADIO-DAILY-CAP' : 'LIVE-TV-DAILY-CAP';
      const rule = ruleById.get(ruleId);
      if (rule && isRuleEffectiveOn(rule, d.sampleDate)) {
        const pct = ((d.totalSec / 86400) * 100).toFixed(1);
        alerts.push({
          slotId: d.sampleSlotId,
          ruleId: rule.id,
          article: rule.article,
          severity: rule.severity,
          verdict: rule.verdict,
          title: rule.title,
          description: `${d.channel}, ${d.dateStr}: ${d.totalSec} soniya reklama (${pct}% > 15% sutkalik chegara, ${rule.article}).`,
        });
      }
    }
  }

  return alerts;
}

/**
 * Match a live online/outdoor observation against issued clearances:
 * 1) Extracted QR/certificate number -> 2) Exact file SHA-256 -> 3) Brand similarity
 */
export async function matchObservationToClearance(params: {
  extractedQr?: string | null;
  textContent?: string | null;
  mediaSha256?: string | null;
  brand?: string | null;
}): Promise<{
  matchStatus: 'MATCHED' | 'NO_CLEARANCE' | 'DIFFERS_FROM_CLEARED';
  certificateId: string | null;
  extractedQr: string | null;
}> {
  const combinedText = `${params.extractedQr || ''} ${params.textContent || ''}`;
  const certMatch = combinedText.match(/AG-UZ-\d{4}-\d{6}/i);
  const certNo = certMatch ? certMatch[0].toUpperCase() : null;

  // 1. Certificate number / QR found
  if (certNo) {
    const cert = await prisma.certificate.findUnique({
      where: { number: certNo },
      include: { submission: true },
    });
    if (cert && !cert.revoked && cert.validUntil >= new Date()) {
      // If we have a brand mismatch or revoked cert -> DIFFERS_FROM_CLEARED
      const hashes: Array<{ sha256: string }> = JSON.parse(cert.fileHashesJson || '[]');
      if (params.mediaSha256 && hashes.some((h) => h.sha256 === params.mediaSha256)) {
        return { matchStatus: 'MATCHED', certificateId: cert.id, extractedQr: certNo };
      }
      // Outdoor photo of a cleared banner with valid QR code matches by QR + brand
      if (
        !params.brand ||
        cert.submission.brand.toLowerCase().includes(params.brand.toLowerCase()) ||
        params.brand.toLowerCase().includes(cert.submission.brand.toLowerCase())
      ) {
        return { matchStatus: 'MATCHED', certificateId: cert.id, extractedQr: certNo };
      }
      return { matchStatus: 'DIFFERS_FROM_CLEARED', certificateId: cert.id, extractedQr: certNo };
    }
    if (cert) {
      return { matchStatus: 'DIFFERS_FROM_CLEARED', certificateId: cert.id, extractedQr: certNo };
    }
  }

  // 2. Exact file SHA-256 match
  if (params.mediaSha256) {
    const certByHash = await prisma.certificate.findFirst({
      where: {
        fileHashesJson: { contains: params.mediaSha256 },
        revoked: false,
        validUntil: { gte: new Date() },
      },
    });
    if (certByHash) {
      return {
        matchStatus: 'MATCHED',
        certificateId: certByHash.id,
        extractedQr: certByHash.number,
      };
    }
  }

  // 3. Brand match against cleared certificates -> DIFFERS_FROM_CLEARED (looks like cleared brand, no QR/hash match)
  if (params.brand && params.brand.trim().length >= 3) {
    const brandCert = await prisma.certificate.findFirst({
      where: {
        revoked: false,
        submission: { brand: { contains: params.brand.trim() } },
      },
    });
    if (brandCert) {
      return {
        matchStatus: 'DIFFERS_FROM_CLEARED',
        certificateId: brandCert.id,
        extractedQr: null,
      };
    }
  }

  return { matchStatus: 'NO_CLEARANCE', certificateId: null, extractedQr: certNo };
}

/**
 * Parse simple CSV broadcast log into BroadcastSlotInput[].
 * Expected columns: channel,type,start_datetime,duration_sec,certificate_no,brand,category,program_name,is_live_sport,in_sport_break,program_duration_sec
 */
export function parseBroadcastCsv(csvText: string): BroadcastSlotInput[] {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const idx = (name: string) => headers.indexOf(name);

  const slots: BroadcastSlotInput[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim());
    const startRaw = cols[idx('start_datetime')] || cols[idx('starttime')];
    const dt = new Date(startRaw);
    if (isNaN(dt.getTime())) continue;

    slots.push({
      channel: cols[idx('channel')] || 'Unknown Channel',
      type: (cols[idx('type')] || 'TV').toLowerCase() === 'radio' ? 'radio' : 'TV',
      startTime: dt,
      durationSec: Number(cols[idx('duration_sec')] || cols[idx('durationsec')] || 30),
      certificateNo: cols[idx('certificate_no')] || cols[idx('certificateno')] || null,
      brand: cols[idx('brand')] || 'Unknown Brand',
      category: cols[idx('category')] || 'general',
      programName: cols[idx('program_name')] || cols[idx('programname')] || null,
      programDurationSec: cols[idx('program_duration_sec')]
        ? Number(cols[idx('program_duration_sec')])
        : null,
      isLiveSport: ['true', '1', 'yes'].includes((cols[idx('is_live_sport')] || '').toLowerCase()),
      inSportBreak: !['false', '0', 'no'].includes((cols[idx('in_sport_break')] || 'true').toLowerCase()),
      isShoppingChannel: ['true', '1', 'yes'].includes(
        (cols[idx('is_shopping_channel')] || '').toLowerCase()
      ),
    });
  }
  return slots;
}

/**
 * Seed realistic 3-channel × 7-day broadcast log + live online/outdoor demo observations.
 */
export async function seedLiveMonitorDemoData() {
  // Clean previous seeded live batch cleanly
  const prevBatchSlots = await prisma.broadcastSlot.findMany({
    where: { batchId: 'seed-live-batch-1' },
    select: { id: true },
  });
  if (prevBatchSlots.length > 0) {
    await prisma.liveAlert.deleteMany({
      where: { slotId: { in: prevBatchSlots.map((s) => s.id) } },
    });
    await prisma.broadcastSlot.deleteMany({ where: { batchId: 'seed-live-batch-1' } });
  }

  const prevObs = await prisma.liveObservation.findMany({
    where: { id: { startsWith: 'seed-obs-' } },
    select: { id: true },
  });
  if (prevObs.length > 0) {
    await prisma.liveAlert.deleteMany({
      where: { observationId: { in: prevObs.map((o) => o.id) } },
    });
    await prisma.liveObservation.deleteMany({ where: { id: { startsWith: 'seed-obs-' } } });
  }

  // Build 7 days anchored in Asia/Tashkent
  const nowParts = getTashkentParts(new Date());
  const baseDate = new Date(`${nowParts.dateStr}T00:00:00+05:00`);
  const tashkentTime = (daysBack: number, hour: number, minute: number) => {
    const d = new Date(baseDate.getTime() - daysBack * 86400000);
    d.setTime(d.getTime() + hour * 3600000 + minute * 60000);
    return d;
  };

  const channels: Array<{ name: string; type: 'TV' | 'radio' }> = [
    { name: 'Milliy TV', type: 'TV' },
    { name: "Zo'r TV", type: 'TV' },
    { name: 'Oriat Dono', type: 'radio' },
  ];

  const slotsToInsert: Array<BroadcastSlotInput & { batchId: string }> = [];

  // Normal compliant spots across 3 channels × 7 days
  for (let day = 0; day < 7; day++) {
    for (const ch of channels) {
      slotsToInsert.push(
        {
          channel: ch.name,
          type: ch.type,
          startTime: tashkentTime(day, 9, 15),
          durationSec: 45,
          certificateNo: 'AG-UZ-2026-000001',
          brand: 'Choyxona Gold',
          category: 'food_drinks',
          programName: 'Tonggi Yangiliklar',
          programDurationSec: 1800,
          isLiveSport: false,
          inSportBreak: true,
          batchId: 'seed-live-batch-1',
        },
        {
          channel: ch.name,
          type: ch.type,
          startTime: tashkentTime(day, 14, 20),
          durationSec: 60,
          certificateNo: 'AG-UZ-2026-000001',
          brand: 'Atlas Market',
          category: 'general',
          programName: 'Kunduzgi Efir',
          programDurationSec: 2400,
          isLiveSport: false,
          inSportBreak: true,
          batchId: 'seed-live-batch-1',
        },
        {
          channel: ch.name,
          type: ch.type,
          startTime: tashkentTime(day, 23, 30),
          durationSec: 30,
          certificateNo: 'AG-UZ-2026-000001',
          brand: 'Tashkent Lager',
          category: 'beer_wine', // Permitted 23:00-07:00!
          programName: 'Tungi Kino',
          programDurationSec: 5400,
          isLiveSport: false,
          inSportBreak: true,
          batchId: 'seed-live-batch-1',
        }
      );
    }
  }

  // SPECIFIC DEMO VIOLATIONS (today, day = 0):
  // 1) Energy-drink TV spot at 18:30 Asia/Tashkent -> Art. 37 violation
  slotsToInsert.push({
    channel: 'Milliy TV',
    type: 'TV',
    startTime: tashkentTime(0, 18, 30),
    durationSec: 30,
    certificateNo: null,
    brand: 'TurboVolt Energy',
    category: 'energy_drink',
    programName: 'Kechki Shou',
    programDurationSec: 3600,
    isLiveSport: false,
    inSportBreak: true,
    batchId: 'seed-live-batch-1',
  });

  // 2) Beer spot at 21:00 Asia/Tashkent -> Art. 39 violation
  slotsToInsert.push({
    channel: "Zo'r TV",
    type: 'TV',
    startTime: tashkentTime(0, 21, 0),
    durationSec: 30,
    certificateNo: null,
    brand: 'Tashkent Lager',
    category: 'beer_wine',
    programName: 'Kechki Serial',
    programDurationSec: 2700,
    isLiveSport: false,
    inSportBreak: true,
    batchId: 'seed-live-batch-1',
  });

  // 3) "0% alcohol" beer-brand spot at 20:15 -> NEEDS_HUMAN_ATTENTION (Art. 38-39, never auto-violation)
  slotsToInsert.push({
    channel: "Zo'r TV",
    type: 'TV',
    startTime: tashkentTime(0, 20, 15),
    durationSec: 30,
    certificateNo: null,
    brand: 'Tashkent Lager 0%',
    category: 'zero_alcohol_beer',
    programName: 'Oilaviy Dastur',
    programDurationSec: 3600,
    isLiveSport: false,
    inSportBreak: true,
    batchId: 'seed-live-batch-1',
  });

  // 4) Hour > 20% ad time (> 720s) on Milliy TV during 19:00 hour -> Art. 27 violation (5 x 165s = 825s = 22.9%)
  for (let m = 5; m <= 50; m += 11) {
    slotsToInsert.push({
      channel: 'Milliy TV',
      type: 'TV',
      startTime: tashkentTime(0, 19, m),
      durationSec: 165,
      certificateNo: 'AG-UZ-2026-000001',
      brand: 'MegaMall Savdo',
      category: 'general',
      programName: 'Prime Time',
      programDurationSec: 3600,
      isLiveSport: false,
      inSportBreak: true,
      batchId: 'seed-live-batch-1',
    });
  }

  // 5) Live sports broadcast interrupted outside a break -> Art. 27 violation
  slotsToInsert.push({
    channel: "Zo'r TV",
    type: 'TV',
    startTime: tashkentTime(0, 17, 42),
    durationSec: 25,
    certificateNo: null,
    brand: 'MilliyFin Bank',
    category: 'financial_services',
    programName: 'Superliga Futbol (Live)',
    programDurationSec: 5400,
    isLiveSport: true,
    inSportBreak: false,
    batchId: 'seed-live-batch-1',
  });

  // 6) Radio banking ad without clearance
  slotsToInsert.push({
    channel: 'Oriat Dono',
    type: 'radio',
    startTime: tashkentTime(0, 12, 10),
    durationSec: 40,
    certificateNo: null,
    brand: 'OltinBank Kredit',
    category: 'financial_services',
    programName: 'Peshin Efir',
    programDurationSec: 1800,
    isLiveSport: false,
    inSportBreak: true,
    batchId: 'seed-live-batch-1',
  });

  const createdSlots: BroadcastSlotInput[] = [];
  for (const s of slotsToInsert) {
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
        batchId: s.batchId,
      },
    });
    createdSlots.push({
      id: row.id,
      channel: row.channel,
      type: row.type as 'TV' | 'radio',
      startTime: row.startTime,
      durationSec: row.durationSec,
      certificateNo: row.certificateNo,
      brand: row.brand,
      category: row.category,
      programName: row.programName,
      programDurationSec: row.programDurationSec,
      isLiveSport: row.isLiveSport,
      inSportBreak: row.inSportBreak,
      isShoppingChannel: row.isShoppingChannel,
    });
  }

  const slotAlerts = evaluateBroadcastSlots(createdSlots);
  for (const a of slotAlerts) {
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

  // Seed Live Online Posts & Outdoor Photos (including Banking Ads view!)
  const validCert = await prisma.certificate.findUnique({ where: { number: 'AG-UZ-2026-000001' } });

  const obs1 = await prisma.liveObservation.create({
    data: {
      id: 'seed-obs-bank-1',
      source: 'online',
      channel: 'telegram',
      url: 'https://t.me/milliyfin_demo/412',
      textContent: "MilliyFin Bank — 0% komissiya bilan tezkor onlayn kredit! 5 daqiqada kartangizga tushadi! (Shartlar ko'rsatilmagan, QR yo'q)",
      brand: 'MilliyFin Bank',
      category: 'financial_services',
      matchStatus: 'NO_CLEARANCE',
      observedAt: tashkentTime(0, 11, 20),
    },
  });
  await prisma.liveAlert.create({
    data: {
      observationId: obs1.id,
      ruleId: 'LIVE-FIN-TERMS',
      article: '43-modda',
      severity: 'HIGH',
      verdict: 'VIOLATION',
      title: 'Bank reklamasi ruxsatnomasiz va muhim shartlarsiz',
      description: 'MilliyFin Bank Telegram posti "0% komissiya" deydi, lekin shartnoma shartlarini ochmaydi va QR-ruxsatnomasi yo‘q.',
      status: 'OPEN',
    },
  });

  const obs2 = await prisma.liveObservation.create({
    data: {
      id: 'seed-obs-bank-2',
      source: 'online',
      channel: 'instagram',
      url: 'https://instagram.com/p/demo_oltinbank',
      textContent: "OltinBank Avtokredit — yillik 19%, muddat 36 oy, boshlang'ich to'lov 25%. Sertifikat yo'q.",
      brand: 'OltinBank',
      category: 'financial_services',
      matchStatus: 'NO_CLEARANCE',
      observedAt: tashkentTime(0, 13, 45),
    },
  });
  await prisma.liveAlert.create({
    data: {
      observationId: obs2.id,
      ruleId: 'LIVE-NO-CLEARANCE',
      article: '43-modda / Ruxsatnoma',
      severity: 'MEDIUM',
      verdict: 'VIOLATION',
      title: 'Moliyaviy post QR-ruxsatnomasiz',
      description: 'OltinBank Instagram reklamasida stavka va muddat bor, lekin amaldagi QR-ruxsatnoma yo‘q.',
      status: 'OPEN',
    },
  });

  const obs3 = await prisma.liveObservation.create({
    data: {
      id: 'seed-obs-outdoor-energy',
      source: 'outdoor',
      channel: 'outdoor',
      place: 'Toshkent, Amir Temur shoh ko‘chasi 108 (41.3111, 69.2797)',
      textContent: 'TurboVolt Energy — Quvvat manbai! (Tashqi bilbord)',
      brand: 'TurboVolt Energy',
      category: 'energy_drink',
      matchStatus: 'NO_CLEARANCE',
      observedAt: tashkentTime(0, 10, 5),
    },
  });
  await prisma.liveAlert.create({
    data: {
      observationId: obs3.id,
      ruleId: 'LIVE-ENERGY-OUTDOOR',
      article: '37-modda',
      severity: 'HIGH',
      verdict: 'VIOLATION',
      title: 'Energetik ichimlik bilbordda',
      description: 'TurboVolt Energy bilbordi Amir Temur ko‘chasi 108 da suratga olindi; energetik ichimlikni tashqi reklamada berish 37-moddaga ko‘ra taqiqlangan.',
      status: 'OPEN',
    },
  });

  await prisma.liveObservation.create({
    data: {
      id: 'seed-obs-outdoor-matched',
      source: 'outdoor',
      channel: 'outdoor',
      place: 'Toshkent, Navoiy ko‘chasi 22 (41.3220, 69.2544)',
      textContent: 'Choyxona Gold — Bahorgi Taomlar · QR: AG-UZ-2026-000001',
      brand: 'Choyxona Gold',
      category: 'food_drinks',
      matchStatus: 'MATCHED',
      certificateId: validCert?.id ?? null,
      extractedQr: 'AG-UZ-2026-000001',
      observedAt: tashkentTime(0, 9, 30),
    },
  });

  return { slots: createdSlots.length, alerts: slotAlerts.length + 3 };
}
