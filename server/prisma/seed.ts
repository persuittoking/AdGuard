import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import sharp from 'sharp';
import { prisma } from '../src/db/prisma';
import { env } from '../src/config/env';
import { writeAuditLog } from '../src/services/audit';
import { loadLawSourcesIntoDb } from '../src/services/lawLoader';
import { syncRulesYamlToDb } from '../src/services/rulesLoader';
import { seedLiveMonitorDemoData } from '../src/services/liveMonitorEngine';

export async function seedBaseUsersAndAgencies() {
  const passwordHash = await bcrypt.hash('demo1234', 10);

  const agenciesData = [
    { name: 'Media Pro', tin: '301234567', contactEmail: 'info@mediapro.uz', repeatViolatorFlag: false },
    { name: 'Reklama Plus', tin: '309876543', contactEmail: 'hello@reklamaplus.uz', repeatViolatorFlag: true },
    { name: 'Bright Ads', tin: '305551122', contactEmail: 'team@brightads.uz', repeatViolatorFlag: false },
  ];

  const agencies: Record<string, { id: string; name: string }> = {};
  for (const a of agenciesData) {
    const agency = await prisma.agency.upsert({
      where: { name: a.name },
      update: { tin: a.tin, contactEmail: a.contactEmail, repeatViolatorFlag: a.repeatViolatorFlag },
      create: a,
    });
    agencies[a.name] = agency;
  }

  const usersData = [
    {
      email: 'agency@mediapro.uz',
      name: 'Aziza Karimova',
      role: 'agency_user',
      agencyId: agencies['Media Pro'].id,
    },
    {
      email: 'admin@mediapro.uz',
      name: 'Bobur Rahimov',
      role: 'agency_admin',
      agencyId: agencies['Media Pro'].id,
    },
    {
      email: 'agency@reklamaplus.uz',
      name: 'Dilshod Tursunov',
      role: 'agency_user',
      agencyId: agencies['Reklama Plus'].id,
    },
    {
      email: 'agency@brightads.uz',
      name: 'Malika Nurmatova',
      role: 'agency_user',
      agencyId: agencies['Bright Ads'].id,
    },
    {
      email: 'inspector@committee.uz',
      name: 'Sardor Alimov',
      role: 'inspector',
      agencyId: null,
    },
    {
      email: 'senior@committee.uz',
      name: 'Gulnora Saidova',
      role: 'senior_inspector',
      agencyId: null,
    },
    {
      email: 'head@committee.uz',
      name: 'Rustam Xolmatov',
      role: 'head',
      agencyId: null,
    },
    {
      email: 'deputy@committee.uz',
      name: 'Jamshid Qodirov',
      role: 'deputy_head',
      agencyId: null,
    },
    {
      email: 'sysadmin@committee.uz',
      name: 'Timur Abdullayev',
      role: 'system_admin',
      agencyId: null,
    },
  ];

  const users: Record<string, { id: string; email: string; role: string }> = {};
  for (const u of usersData) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: { name: u.name, role: u.role, agencyId: u.agencyId, active: true },
      create: { ...u, passwordHash },
    });
    users[u.email] = user;
  }

  return { agencies, users };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function generateSeedBanner(filename: string, title: string, brand: string, subtitle: string, bgHex: string, labelText = 'REKLAMA') {
  if (!fs.existsSync(env.uploadsDir)) {
    fs.mkdirSync(env.uploadsDir, { recursive: true });
  }
  const svg = `<svg width="900" height="520" xmlns="http://www.w3.org/2000/svg">
    <rect width="900" height="520" fill="${bgHex}" rx="12" />
    <rect x="24" y="24" width="852" height="472" fill="none" stroke="rgba(255,255,255,0.25)" stroke-width="2" rx="10" />
    ${labelText ? `<rect x="720" y="36" width="140" height="34" rx="6" fill="rgba(255,255,255,0.9)" /><text x="790" y="59" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#0F2B5B">${escapeXml(labelText)}</text>` : ''}
    <text x="60" y="130" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="#CBD5E1">${escapeXml(brand)}</text>
    <text x="60" y="235" font-family="Arial, sans-serif" font-size="44" font-weight="bold" fill="#FFFFFF">${escapeXml(title.slice(0, 34))}</text>
    <text x="60" y="305" font-family="Arial, sans-serif" font-size="24" fill="#E2E8F0">${escapeXml(subtitle.slice(0, 60))}</text>
    <text x="60" y="455" font-family="Arial, sans-serif" font-size="15" fill="rgba(255,255,255,0.75)">AdGuard UZ Synthetic Demo Banner · Made-up Brand</text>
  </svg>`;

  const buf = await sharp(Buffer.from(svg)).png().toBuffer();
  const fullPath = path.join(env.uploadsDir, filename);
  fs.writeFileSync(fullPath, buf);
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  return {
    originalName: filename,
    storedName: filename,
    path: `/uploads/${filename}`,
    sha256,
    mime: 'image/png',
    size: buf.length,
    width: 900,
    height: 520,
  };
}

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

function hoursAgo(hours: number): Date {
  return new Date(Date.now() - hours * 60 * 60 * 1000);
}

function plusYears(d: Date, years: number): Date {
  const out = new Date(d);
  out.setFullYear(out.getFullYear() + years);
  return out;
}

export async function seedDemoSubmissions() {
  const { agencies, users } = await seedBaseUsersAndAgencies();

  // Clear previously seeded demo submissions (prefix "seed-sub-") cleanly so seed is idempotent
  const existingSeedIds = (
    await prisma.submission.findMany({
      where: { id: { startsWith: 'seed-sub-' } },
      select: { id: true },
    })
  ).map((x) => x.id);

  if (existingSeedIds.length > 0) {
    await prisma.certificate.deleteMany({ where: { submissionId: { in: existingSeedIds } } });
    await prisma.failedRegistryEntry.deleteMany({ where: { submissionId: { in: existingSeedIds } } });
    await prisma.reviewStep.deleteMany({ where: { submissionId: { in: existingSeedIds } } });
    await prisma.submission.deleteMany({ where: { id: { in: existingSeedIds } } });
  }

  const defs = [
    // 1. CLEARED with valid certificate AG-UZ-2026-000001
    {
      id: 'seed-sub-01',
      agency: 'Media Pro',
      user: 'agency@mediapro.uz',
      type: 'banner',
      title: 'Choyxona Gold — Bahorgi Taomlar',
      brand: 'Choyxona Gold',
      category: 'food_drinks',
      channels: ['outdoor', 'instagram'],
      languages: ['uz-Latn'],
      status: 'CLEARED',
      tags: [],
      riskScore: 15,
      createdAt: daysAgo(12),
      queuedAt: daysAgo(12),
      bg: '#1E3A8A',
      subtitle: "An'anaviy milliy taomlar · Toshkent",
      certNo: 'AG-UZ-2026-000001',
      certRevoked: false,
      overall: 'ELIGIBLE',
      failRule: null,
    },
    // 2. CERT_VOID because file hash changed (AG-UZ-2026-000002)
    {
      id: 'seed-sub-02',
      agency: 'Bright Ads',
      user: 'agency@brightads.uz',
      type: 'banner',
      title: 'Tashkent EduHub — IT Kurslar 2026',
      brand: 'EduHub UZ',
      category: 'education',
      channels: ['telegram', 'website'],
      languages: ['uz-Latn'],
      status: 'CERT_VOID',
      tags: [],
      riskScore: 20,
      createdAt: daysAgo(45),
      queuedAt: daysAgo(45),
      bg: '#0F766E',
      subtitle: 'Dasturlash va dizayn kurslari',
      certNo: 'AG-UZ-2026-000002',
      certRevoked: true,
      revokeReason: 'Published banner SHA-256 hash differed from cleared file',
      overall: 'ELIGIBLE',
      failRule: null,
    },
    // 3. HEAD_REVIEW — Red SLA (>52h waiting)
    {
      id: 'seed-sub-03',
      agency: 'Media Pro',
      user: 'agency@mediapro.uz',
      type: 'banner',
      title: 'Milliy Invest Kredit 18% Yillik',
      brand: 'MilliyFin Bank',
      category: 'financial_services',
      channels: ['tv', 'outdoor', 'telegram'],
      languages: ['uz-Latn'],
      status: 'HEAD_REVIEW',
      tags: ['NEEDS_HUMAN_ATTENTION'],
      riskScore: 62,
      createdAt: daysAgo(4),
      queuedAt: hoursAgo(54), // RED SLA
      bg: '#1E293B',
      subtitle: "Shartnoma shartlari: muddat 24 oy, stavka 18%",
      overall: 'ELIGIBLE',
      warnRule: { ruleId: 'R-FIN-02', section: 'Moliyaviy xizmatlar', articleNo: '43', title: 'Moliyaviy reklama iste’molchi ishonchini suiiste’mol qilmasligi kerak' },
    },
    // 4. HEAD_REVIEW — Amber SLA (30h waiting)
    {
      id: 'seed-sub-04',
      agency: 'Bright Ads',
      user: 'agency@brightads.uz',
      type: 'banner',
      title: 'Navruz Konsert — Jonli Ijro',
      brand: 'Samarqand Live',
      category: 'events_concerts',
      channels: ['outdoor', 'instagram'],
      languages: ['uz-Latn'],
      status: 'HEAD_REVIEW',
      tags: [],
      riskScore: 28,
      createdAt: daysAgo(3),
      queuedAt: hoursAgo(30), // AMBER SLA
      bg: '#4C1D95',
      subtitle: '100% Jonli ijro · Humo Arena',
      overall: 'ELIGIBLE',
    },
    // 5. L2_REVIEW — Amber SLA (29h waiting)
    {
      id: 'seed-sub-05',
      agency: 'Media Pro',
      user: 'admin@mediapro.uz',
      type: 'banner',
      title: 'ShifoPlus Vitamin Kompleksi',
      brand: 'ShifoPlus Pharma',
      category: 'medicine_supplements',
      channels: ['tv', 'instagram'],
      languages: ['uz-Latn'],
      status: 'L2_REVIEW',
      tags: ['NEEDS_HUMAN_ATTENTION'],
      riskScore: 58,
      createdAt: daysAgo(2),
      queuedAt: hoursAgo(29), // AMBER SLA
      bg: '#065F46',
      subtitle: "BFQ dori vositasi emas. Qo'llashdan oldin shifokor bilan maslahatlashing.",
      overall: 'ELIGIBLE',
      warnRule: { ruleId: 'R-MED-02', section: 'Dori vositalari va BFQ', articleNo: '35', title: 'Tibbiy samara oshirib ko‘rsatilmasligi kerak' },
    },
    // 6. L2_REVIEW — Green SLA (8h waiting)
    {
      id: 'seed-sub-06',
      agency: 'Bright Ads',
      user: 'agency@brightads.uz',
      type: 'social',
      title: 'Yangi Uy-Joy Majmuasi — Yangi Hayot',
      brand: 'SilkRoad Qurilish',
      category: 'real_estate',
      channels: ['telegram', 'instagram'],
      languages: ['uz-Latn'],
      status: 'L2_REVIEW',
      tags: [],
      riskScore: 30,
      createdAt: daysAgo(1),
      queuedAt: hoursAgo(8), // GREEN SLA
      bg: '#1D4ED8',
      subtitle: 'Toshkent markazida zamonaviy xonadonlar',
      socialText: "Reklama: SilkRoad Qurilish — Yangi Hayot turar-joy majmuasida xonadonlar sotuvda. Batafsil: silkroad-demo.uz",
      overall: 'ELIGIBLE',
    },
    // 7. L1_REVIEW — CONTESTED + REPEAT_VIOLATOR + Red SLA (50h)
    {
      id: 'seed-sub-07',
      agency: 'Reklama Plus',
      user: 'agency@reklamaplus.uz',
      type: 'banner',
      title: 'SuperSpin Sport Klub Aksiyasi',
      brand: 'SuperSpin Arena',
      category: 'general',
      channels: ['telegram', 'instagram'],
      languages: ['uz-Latn'],
      status: 'L1_REVIEW',
      tags: ['CONTESTED', 'REPEAT_VIOLATOR'],
      contestReason: "Bu bukmekerlik emas, oddiy stol tennisi sport klubi ochilishi reklamasi.",
      riskScore: 85,
      createdAt: daysAgo(3),
      queuedAt: hoursAgo(50), // RED SLA
      bg: '#7C2D12',
      subtitle: "Har kuni sovrinli tennis turnirlari!",
      overall: 'AI_FAILED',
      failRule: { ruleId: 'R-GAMBLING-01', section: 'Taqiqlangan toifalar', articleNo: '46', title: 'Lotereya, qimor va tavakkalchilik o‘yinlari reklamasi taqiqlanadi' },
    },
    // 8. L1_REVIEW — Green SLA (5h waiting) with NEEDS_HUMAN_ATTENTION
    {
      id: 'seed-sub-08',
      agency: 'Media Pro',
      user: 'agency@mediapro.uz',
      type: 'banner',
      title: 'Toshkentdagi №1 Stomatologiya Klinikasi',
      brand: 'DentCare UZ',
      category: 'medicine_supplements',
      channels: ['outdoor', 'website'],
      languages: ['uz-Latn'],
      status: 'L1_REVIEW',
      tags: ['NEEDS_HUMAN_ATTENTION'],
      riskScore: 54,
      createdAt: hoursAgo(6),
      queuedAt: hoursAgo(5), // GREEN SLA
      bg: '#0369A1',
      subtitle: "Toshkentdagi eng yaxshi №1 stomatologiya markazi",
      overall: 'ELIGIBLE',
      warnRule: { ruleId: 'R-TRUTH-01', section: 'Haqqoniylik', articleNo: '16', title: 'Yolg‘on, tekshirib bo‘lmaydigan yoki chalg‘ituvchi da’volar taqiqlanadi' },
    },
    // 9. L1_REVIEW — Green SLA (14h waiting)
    {
      id: 'seed-sub-09',
      agency: 'Bright Ads',
      user: 'agency@brightads.uz',
      type: 'banner',
      title: 'Bolalar uchun Aqlli O‘yinchoqlar',
      brand: 'Kichkintoy Toys',
      category: 'childrens_goods',
      channels: ['instagram', 'outdoor'],
      languages: ['uz-Latn'],
      status: 'L1_REVIEW',
      tags: [],
      riskScore: 25,
      createdAt: hoursAgo(15),
      queuedAt: hoursAgo(14),
      bg: '#0D9488',
      subtitle: "Rivojlantiruvchi konstruktorlar · 3+ yosh",
      overall: 'ELIGIBLE',
    },
    // 10. AI_FAILED — Gambling (this month, Reklama Plus)
    {
      id: 'seed-sub-10',
      agency: 'Reklama Plus',
      user: 'agency@reklamaplus.uz',
      type: 'banner',
      title: 'BetUz — Har Kuni 500 000 So‘m Yutuq!',
      brand: 'BetUz Demo',
      category: 'betting_gambling',
      channels: ['telegram', 'instagram'],
      languages: ['uz-Latn'],
      status: 'AI_FAILED',
      tags: ['REPEAT_VIOLATOR'],
      riskScore: 95,
      createdAt: daysAgo(2),
      queuedAt: daysAgo(2),
      bg: '#991B1B',
      subtitle: "Birinchi depozitga 200% bonus! Hozir tikish qiling",
      overall: 'AI_FAILED',
      failRule: { ruleId: 'R-GAMBLING-01', section: 'Taqiqlangan toifalar', articleNo: '46', title: 'Lotereya, qimor va tavakkalchilik o‘yinlari reklamasi taqiqlanadi' },
    },
    // 11. AI_FAILED — Russian only (this month, Reklama Plus)
    {
      id: 'seed-sub-11',
      agency: 'Reklama Plus',
      user: 'agency@reklamaplus.uz',
      type: 'banner',
      title: 'Скидки до 50% на всю технику!',
      brand: 'TechnoMart Demo',
      category: 'general',
      channels: ['outdoor'],
      languages: ['ru'],
      status: 'AI_FAILED',
      tags: ['REPEAT_VIOLATOR'],
      riskScore: 72,
      createdAt: daysAgo(5),
      queuedAt: daysAgo(5),
      bg: '#9A3412',
      subtitle: 'Только сегодня в Ташкенте — лучшие цены',
      overall: 'AI_FAILED',
      failRule: { ruleId: 'R-LANG-01', section: 'Davlat tili', articleNo: '6', title: 'Reklama davlat tilida (o‘zbek tilida) bo‘lishi shart' },
    },
    // 12. AI_FAILED — Missing advertising label in social post (this month)
    {
      id: 'seed-sub-12',
      agency: 'Reklama Plus',
      user: 'agency@reklamaplus.uz',
      type: 'social',
      title: 'Blogger Telefon Sharhi (Promokod bilan)',
      brand: 'SmartX Demo',
      category: 'general',
      channels: ['telegram', 'instagram'],
      languages: ['uz-Latn'],
      status: 'AI_FAILED',
      tags: ['REPEAT_VIOLATOR'],
      riskScore: 68,
      createdAt: daysAgo(6),
      queuedAt: daysAgo(6),
      bg: '#334155',
      subtitle: 'Promokod: BLOGGER20 — maxfiy reklama',
      socialText: "Do'stlar, mana bu SmartX telefonini olib ishlatib ko'rdim, zo'r ekan! BLOGGER20 promokodi bilan arzonroq oling!",
      labelText: '',
      overall: 'AI_FAILED',
      failRule: { ruleId: 'R-LABEL-01', section: 'Reklamani identifikatsiya qilish', articleNo: '18', title: 'Internet va ijtimoiy tarmoqdagi reklama “Reklama” deb belgilanishi shart' },
    },
    // 13. AI_FAILED — Concert missing live/phonogram notice
    {
      id: 'seed-sub-13',
      agency: 'Media Pro',
      user: 'agency@mediapro.uz',
      type: 'banner',
      title: 'Yozgi Musiqa Festivali 2026',
      brand: 'Tashkent Fest',
      category: 'events_concerts',
      channels: ['outdoor', 'instagram'],
      languages: ['uz-Latn'],
      status: 'AI_FAILED',
      tags: [],
      riskScore: 55,
      createdAt: daysAgo(8),
      queuedAt: daysAgo(8),
      bg: '#581C87',
      subtitle: '15-iyun, Istiqlol saroyi — chiptalar sotuvda',
      overall: 'AI_FAILED',
      failRule: { ruleId: 'R-EVENTS-01', section: 'Konsert va tadbirlar', articleNo: '44', title: 'Konsert reklamasida jonli ijro yoki fonogramma ko‘rsatilishi shart' },
    },
    // 14. RETURNED — Official returned for missing credit terms
    {
      id: 'seed-sub-14',
      agency: 'Media Pro',
      user: 'agency@mediapro.uz',
      type: 'banner',
      title: '0% Muddatli To‘lov — Mebel Markazi',
      brand: 'UzMebel Demo',
      category: 'financial_services',
      channels: ['outdoor', 'telegram'],
      languages: ['uz-Latn'],
      status: 'RETURNED',
      tags: ['NEEDS_HUMAN_ATTENTION'],
      riskScore: 60,
      createdAt: daysAgo(10),
      queuedAt: daysAgo(10),
      bg: '#1E40AF',
      subtitle: "0% boshlang'ich to'lov! (Shartlar ko'rsatilmagan)",
      overall: 'ELIGIBLE',
      returnedNote: "43-modda bo'yicha muddatli to'lovning to'liq shartlari va foiz stavkasi aniq ko'rsatilishi kerak.",
    },
    // 15. REJECTED_FINAL — Official final rejection (logged in Failed Registry)
    {
      id: 'seed-sub-15',
      agency: 'Reklama Plus',
      user: 'agency@reklamaplus.uz',
      type: 'banner',
      title: 'MiracleHerb — Barcha Kasalliklarni Davolaydi',
      brand: 'MiracleHerb',
      category: 'medicine_supplements',
      channels: ['telegram', 'tv'],
      languages: ['uz-Latn'],
      status: 'REJECTED_FINAL',
      tags: ['REPEAT_VIOLATOR'],
      riskScore: 90,
      createdAt: daysAgo(18),
      queuedAt: daysAgo(18),
      bg: '#7F1D1D',
      subtitle: '100% kafolatlangan shifo — bir haftada tuzaling!',
      overall: 'ELIGIBLE',
      finalRejectNote: "35-modda buzilgan: BFQ dori vositasi sifatida va kasalliklarni davolash kafolati bilan reklama qilingan.",
    },
    // 16–20: Historical 3-year records (2024–2025) across all 3 agencies
    {
      id: 'seed-sub-16',
      agency: 'Media Pro',
      user: 'agency@mediapro.uz',
      type: 'banner',
      title: 'Qishki Chegirmalar 2025 — Atlas Market',
      brand: 'Atlas Market',
      category: 'general',
      channels: ['outdoor', 'tv'],
      languages: ['uz-Latn'],
      status: 'CLEARED',
      tags: [],
      riskScore: 12,
      createdAt: daysAgo(210),
      queuedAt: daysAgo(210),
      bg: '#0F2B5B',
      subtitle: "Oziq-ovqat va ro'zg'or buyumlari",
      overall: 'ELIGIBLE',
    },
    {
      id: 'seed-sub-17',
      agency: 'Bright Ads',
      user: 'agency@brightads.uz',
      type: 'banner',
      title: 'Oltin Vodiy Sharbatlari 2025',
      brand: 'Oltin Vodiy',
      category: 'food_drinks',
      channels: ['tv', 'outdoor'],
      languages: ['uz-Latn'],
      status: 'CLEARED',
      tags: [],
      riskScore: 18,
      createdAt: daysAgo(340),
      queuedAt: daysAgo(340),
      bg: '#15803D',
      subtitle: 'Tabiiy meva sharbatlari',
      overall: 'ELIGIBLE',
    },
    {
      id: 'seed-sub-18',
      agency: 'Reklama Plus',
      user: 'agency@reklamaplus.uz',
      type: 'banner',
      title: 'TurboVolt Energetik — Tashqi Reklama 2025',
      brand: 'TurboVolt',
      category: 'food_drinks',
      channels: ['outdoor'],
      languages: ['uz-Latn'],
      status: 'AI_FAILED',
      tags: ['REPEAT_VIOLATOR'],
      riskScore: 88,
      createdAt: daysAgo(410),
      queuedAt: daysAgo(410),
      bg: '#B91C1C',
      subtitle: 'Tashqi reklamada energetik ichimlik (37-modda taqiqi)',
      overall: 'AI_FAILED',
      failRule: { ruleId: 'R-OUTDOOR-ENERGY-01', section: 'Tashqi reklama talablari', articleNo: '37', title: 'Energetik ichimlikni tashqi reklama orqali reklama qilish taqiqlanadi' },
    },
    {
      id: 'seed-sub-19',
      agency: 'Media Pro',
      user: 'admin@mediapro.uz',
      type: 'banner',
      title: 'Mustaqillik Kuni Tabriklari 2024',
      brand: 'UzTelecom Demo',
      category: 'general',
      channels: ['outdoor', 'website'],
      languages: ['uz-Latn'],
      status: 'CLEARED',
      tags: [],
      riskScore: 10,
      createdAt: daysAgo(760),
      queuedAt: daysAgo(760),
      bg: '#1D4ED8',
      subtitle: "Bayramingiz muborak, aziz yurtdoshlar!",
      overall: 'ELIGIBLE',
    },
    {
      id: 'seed-sub-20',
      agency: 'Bright Ads',
      user: 'agency@brightads.uz',
      type: 'banner',
      title: 'Navruz Savdo Yarmarkasi 2024',
      brand: 'BozorPlus Demo',
      category: 'general',
      channels: ['radio', 'outdoor'],
      languages: ['uz-Latn'],
      status: 'RETURNED',
      tags: [],
      riskScore: 22,
      createdAt: daysAgo(920),
      queuedAt: daysAgo(920),
      bg: '#0E7490',
      subtitle: "Bahorgi chegirmalar yarmarkasi",
      overall: 'ELIGIBLE',
      returnedNote: "Aksiya muddati va tashkilotchi nomi aniq ko'rsatilishi lozim (21-modda).",
    },
  ];

  for (const d of defs) {
    const fileInfo = await generateSeedBanner(
      `${d.id}.png`,
      d.title,
      d.brand,
      d.subtitle,
      d.bg,
      d.labelText !== undefined ? d.labelText : 'REKLAMA'
    );

    const ruleResults = [
      {
        ruleId: 'R-LANG-01',
        section: 'Davlat tili',
        title: 'Reklama davlat tilida (o‘zbek tilida) bo‘lishi shart',
        kind: 'hard',
        verdict: d.failRule?.ruleId === 'R-LANG-01' ? 'FAIL' : 'PASS',
        confidence: 0.95,
        evidenceJson: JSON.stringify([{ kind: 'box', ref: '[180,50,270,840]', box_2d: [180, 50, 270, 840], excerpt: d.title }]),
        articleNo: '6',
        articleQuote: "O'zbekiston Respublikasi hududida reklama O'zbekiston Respublikasining davlat tilida tarqatiladi.",
        explanationUz: d.failRule?.ruleId === 'R-LANG-01' ? "Reklama faqat rus tilida berilgan; 6-modda bo'yicha davlat tilida bo'lishi shart." : "Davlat tilida berilgan.",
        explanationEn: d.failRule?.ruleId === 'R-LANG-01' ? 'Ad is in Russian only; Article 6 requires the state language.' : 'Presented in Uzbek.',
        howToFixUz: d.failRule?.ruleId === 'R-LANG-01' ? "Asosiy reklama matnini o'zbek tiliga tarjima qiling." : null,
        howToFixEn: d.failRule?.ruleId === 'R-LANG-01' ? 'Provide primary ad text in Uzbek.' : null,
      },
      {
        ruleId: 'R-GAMBLING-01',
        section: 'Taqiqlangan toifalar',
        title: 'Lotereya, qimor va tavakkalchilik o‘yinlari reklamasi taqiqlanadi',
        kind: 'hard',
        verdict: d.failRule?.ruleId === 'R-GAMBLING-01' ? 'FAIL' : 'PASS',
        confidence: 0.97,
        evidenceJson:
          d.failRule?.ruleId === 'R-GAMBLING-01'
            ? JSON.stringify([{ kind: 'box', ref: '[200,60,330,840]', box_2d: [200, 60, 330, 840], excerpt: d.title }])
            : '[]',
        articleNo: '46',
        articleQuote: "O'zbekiston Respublikasi hududida qimor o'yinlari va tavakkalchilikka asoslangan boshqa o'yinlarni reklama qilish taqiqlanadi.",
        explanationUz: d.failRule?.ruleId === 'R-GAMBLING-01' ? "Qimor o'yinlari / bukmekerlik reklamasi taqiqlangan (46-modda)." : "Qimor o'yinlari aniqlanmadi.",
        explanationEn: d.failRule?.ruleId === 'R-GAMBLING-01' ? 'Gambling/betting promotion is strictly prohibited (Art. 46).' : 'No gambling detected.',
        howToFixUz: d.failRule?.ruleId === 'R-GAMBLING-01' ? "Qimor va pul tikish targ'ibotini to'liq olib tashlang." : null,
        howToFixEn: d.failRule?.ruleId === 'R-GAMBLING-01' ? 'Remove all gambling/betting content.' : null,
      },
    ];

    if (d.failRule && !['R-LANG-01', 'R-GAMBLING-01'].includes(d.failRule.ruleId)) {
      ruleResults.push({
        ruleId: d.failRule.ruleId,
        section: d.failRule.section,
        title: d.failRule.title,
        kind: 'hard',
        verdict: 'FAIL',
        confidence: 0.94,
        evidenceJson: JSON.stringify([{ kind: 'box', ref: '[220,60,350,840]', box_2d: [220, 60, 350, 840], excerpt: d.subtitle }]),
        articleNo: d.failRule.articleNo,
        articleQuote: `O‘RQ-776, ${d.failRule.articleNo}-modda talablari buzilgan.`,
        explanationUz: `${d.failRule.section} talabi bajarilmagan (${d.failRule.articleNo}-modda).`,
        explanationEn: `Failed hard rule: ${d.failRule.title} (Art. ${d.failRule.articleNo}).`,
        howToFixUz: `${d.failRule.articleNo}-modda talabiga muvofiq kerakli ma'lumot yoki belgini qo'shing.`,
        howToFixEn: `Fix the advertisement to satisfy Article ${d.failRule.articleNo}.`,
      });
    }

    if (d.warnRule) {
      ruleResults.push({
        ruleId: d.warnRule.ruleId,
        section: d.warnRule.section,
        title: d.warnRule.title,
        kind: 'judgement',
        verdict: 'NEEDS_HUMAN_ATTENTION',
        confidence: 0.78,
        evidenceJson: JSON.stringify([{ kind: 'box', ref: '[240,60,340,840]', box_2d: [240, 60, 340, 840], excerpt: d.subtitle }]),
        articleNo: d.warnRule.articleNo,
        articleQuote: `O‘RQ-776, ${d.warnRule.articleNo}-modda bo'yicha mutaxassis tekshiruvi zarur.`,
        explanationUz: `Baholash qoidasi: "${d.warnRule.title}" inspektor e'tiborini talab qiladi.`,
        explanationEn: `Judgement rule flagged for human review: ${d.warnRule.title} (Art. ${d.warnRule.articleNo}).`,
        howToFixUz: "Tasdiqlovchi hujjatlar yoki to'liq shartlarni taqdim eting.",
        howToFixEn: 'Provide substantiation or full disclosure details.',
      });
    }

    await prisma.submission.create({
      data: {
        id: d.id,
        agencyId: agencies[d.agency].id,
        createdById: users[d.user].id,
        lineageId: `lineage-${d.id}`,
        version: 1,
        type: d.type,
        title: d.title,
        brand: d.brand,
        category: d.category,
        languagesJson: JSON.stringify(d.languages),
        channelsJson: JSON.stringify(d.channels),
        socialPlatform: d.type === 'social' ? 'telegram' : null,
        socialText: d.socialText ?? null,
        declaredAuthorized: true,
        status: d.status,
        tagsJson: JSON.stringify(d.tags),
        attemptNoIn24h: 1,
        riskScore: d.riskScore,
        contestReason: d.contestReason ?? null,
        queuedAt: d.queuedAt,
        createdAt: d.createdAt,
        retentionUntil: plusYears(d.createdAt, 3),
        mediaFiles: { create: [fileInfo] },
        reports: {
          create: [
            {
              provider: 'mock',
              model: 'mock-provider-v1',
              thinkingLevel: 'low',
              promptVersion: 'seed-v1',
              rulesVersion: 1,
              lawVersion: 'O‘RQ-776 (2026-11-10)',
              overall: d.overall,
              summaryUz:
                d.overall === 'AI_FAILED'
                  ? `Qat'iy qonun talabi buzildi (${d.failRule?.articleNo}-modda).`
                  : "Barcha qat'iy talablar bajarildi. Rasmiy ko'rib chiqish uchun mos.",
              summaryEn:
                d.overall === 'AI_FAILED'
                  ? `Failed hard rule (Art. ${d.failRule?.articleNo}).`
                  : 'All hard rules passed. Eligible for official review.',
              latencyMs: 1450,
              inputTokens: 18500,
              outputTokens: 640,
              costUsd: 0.007,
              createdAt: d.createdAt,
              ruleResults: { create: ruleResults },
            },
          ],
        },
      },
    });

    // Add ReviewSteps for items past L1
    if (['L2_REVIEW', 'HEAD_REVIEW', 'CLEARED', 'CERT_VOID', 'REJECTED_FINAL'].includes(d.status)) {
      await prisma.reviewStep.create({
        data: {
          submissionId: d.id,
          level: 'L1',
          reviewerId: users['inspector@committee.uz'].id,
          decision: 'FORWARD',
          checklistJson: JSON.stringify([{ id: 'chk_hash', label: 'File hash matches', checked: true, aiStatus: 'AUTO' }]),
          comment: 'L1 tekshiruvdan o‘tdi, L2 ga yuborildi.',
          decidedAt: new Date(d.createdAt.getTime() + 3600000),
        },
      });
    }
    if (['HEAD_REVIEW', 'CLEARED', 'CERT_VOID', 'REJECTED_FINAL'].includes(d.status)) {
      await prisma.reviewStep.create({
        data: {
          submissionId: d.id,
          level: 'L2',
          reviewerId: users['senior@committee.uz'].id,
          decision: 'FORWARD',
          checklistJson: JSON.stringify([{ id: 'chk_hash', label: 'File hash matches', checked: true, aiStatus: 'AUTO' }]),
          comment: 'L2 katta inspektor tomonidan tasdiqlandi.',
          decidedAt: new Date(d.createdAt.getTime() + 7200000),
        },
      });
    }
    if (d.status === 'RETURNED' && d.returnedNote) {
      await prisma.reviewStep.create({
        data: {
          submissionId: d.id,
          level: 'L1',
          reviewerId: users['inspector@committee.uz'].id,
          decision: 'RETURN',
          checklistJson: JSON.stringify([]),
          failedItemsJson: JSON.stringify(['Essential contract terms / disclosure missing']),
          comment: d.returnedNote,
          decidedAt: new Date(d.createdAt.getTime() + 5400000),
        },
      });
    }
    if (d.status === 'REJECTED_FINAL' && d.finalRejectNote) {
      await prisma.reviewStep.create({
        data: {
          submissionId: d.id,
          level: 'HEAD',
          reviewerId: users['head@committee.uz'].id,
          decision: 'REJECT_FINAL',
          checklistJson: JSON.stringify([]),
          comment: d.finalRejectNote,
          decidedAt: new Date(d.createdAt.getTime() + 10800000),
        },
      });
      await prisma.failedRegistryEntry.create({
        data: {
          submissionId: d.id,
          source: 'OFFICIAL',
          agencyId: agencies[d.agency].id,
          agencyName: d.agency,
          brand: d.brand,
          category: d.category,
          channelsJson: JSON.stringify(d.channels),
          brokenArticlesJson: JSON.stringify(['35-modda', '16-modda']),
          summary: d.finalRejectNote,
          createdAt: d.createdAt,
        },
      });
    }

    // Add FailedRegistryEntry for AI_FAILED submissions
    if (d.status === 'AI_FAILED' && d.failRule) {
      await prisma.failedRegistryEntry.create({
        data: {
          submissionId: d.id,
          source: 'PRECHECK',
          agencyId: agencies[d.agency].id,
          agencyName: d.agency,
          brand: d.brand,
          category: d.category,
          channelsJson: JSON.stringify(d.channels),
          brokenArticlesJson: JSON.stringify([`${d.failRule.articleNo}-modda`]),
          summary: `${d.title} — ${d.failRule.title}`,
          createdAt: d.createdAt,
        },
      });
    }

    // Issue the 2 demo certificates (1 valid, 1 void)
    if (d.certNo) {
      await prisma.reviewStep.create({
        data: {
          submissionId: d.id,
          level: 'HEAD',
          reviewerId: users['head@committee.uz'].id,
          decision: 'CLEAR',
          checklistJson: JSON.stringify([{ id: 'chk_hash', label: 'File hash matches', checked: true, aiStatus: 'AUTO' }]),
          comment: 'Yakuniy ruxsat berildi.',
          decidedAt: new Date(d.createdAt.getTime() + 10800000),
        },
      });

      const storedHashes = [
        {
          filename: fileInfo.originalName,
          sha256: d.certRevoked
            ? '0000000000000000000000000000000000000000000000000000000000000000'
            : fileInfo.sha256,
          mime: fileInfo.mime,
        },
      ];

      await prisma.certificate.create({
        data: {
          number: d.certNo,
          submissionId: d.id,
          fileHashesJson: JSON.stringify(storedHashes),
          clearedById: users['head@committee.uz'].id,
          clearedAt: new Date(d.createdAt.getTime() + 10800000),
          validUntil: plusYears(d.createdAt, 1),
          revoked: Boolean(d.certRevoked),
          revokeReason: d.revokeReason ?? null,
        },
      });
    }
  }

  await writeAuditLog({
    actorEmail: 'system',
    actorRole: 'system',
    action: 'SEED_DEMO_DATASET',
    entityType: 'System',
    details: { submissions: defs.length, certificates: 2 },
  });

  return { count: defs.length };
}

export async function main() {
  console.log('[Seed] Loading official law sources & rules...');
  const lawInfo = await loadLawSourcesIntoDb();
  const rulesInfo = await syncRulesYamlToDb();
  console.log(`[Seed] Loaded ${lawInfo.articleCount} law articles (mock=${lawInfo.isMock}) and ${rulesInfo.count} rules.`);
  console.log('[Seed] Seeding agencies, users, and 3-year demo dataset...');
  const res = await seedDemoSubmissions();
  console.log('[Seed] Seeding Live Monitor 3-channel x 7-day airing log & observations...');
  const liveRes = await seedLiveMonitorDemoData();
  console.log(`[Seed] Done! Seeded ${res.count} submissions, 2 certificates, ${liveRes.slots} broadcast slots, and ${liveRes.alerts} live alerts.`);
}

if (require.main === module) {
  main()
    .catch((err) => {
      console.error('[Seed Error]', err);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}
