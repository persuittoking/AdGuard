import fs from 'fs';
import yaml from 'js-yaml';
import { prisma } from '../db/prisma';
import { env } from '../config/env';

/**
 * Keeps stored texts in Uzbek: records created before the rules were translated
 * (live alerts, rule results) are updated from the current rules.yaml / live_rules.yaml.
 * Idempotent — safe to run on every startup.
 */
const EN_MARK = /\b(is a|aired|without|outside|has no|the|ad|returned|observation|appears)\b/i;
const toModda = (s: string) => s.replace(/Art\.\s?([0-9–,\s]+?)(?=$|[^0-9–,\s])/g, (_m, n) => `${String(n).trim()}-modda`);

const OLD_TITLE_TO_UZ: Array<[string, string]> = [
  ["Clarity of financial contract terms", "Moliyaviy reklama iste’molchi ishonchini suiiste’mol qilmasligi kerak"],
  ["Dietary supplement claims verification", "Tibbiy samara oshirib ko‘rsatilmasligi kerak"],
  ["No advertising of gambling or betting", "Lotereya, qimor va tavakkalchilik o‘yinlari reklamasi taqiqlanadi"],
  ["No unverifiable #1 superiority claims", "Yolg‘on, tekshirib bo‘lmaydigan yoki chalg‘ituvchi da’volar taqiqlanadi"],
  ["Advertisement must be in the state language", "Reklama davlat tilida (o‘zbek tilida) bo‘lishi shart"],
  ["Advertising must be clearly labeled", "Internet va ijtimoiy tarmoqdagi reklama “Reklama” deb belgilanishi shart"],
  ["State live performance or phonogram use", "Konsert reklamasida jonli ijro yoki fonogramma ko‘rsatilishi shart"],
  ["Energy drinks prohibited in outdoor advertising", "Energetik ichimlikni tashqi reklama orqali reklama qilish taqiqlanadi"],
  [
    "Medicine/supplement ads must have legible warnings and no miracle cure claims",
    "Dori va BFQ reklamasida ogohlantirish shart, “mo‘jizaviy davo” va’dasi taqiqlanadi"
  ],
  [
    "Energy drinks: mandatory warning, no outdoor, no consumption/athletes/minors",
    "Energetik ichimlik: ogohlantirish shart, iste’mol, sportchi va bolalar tasviri taqiqlanadi"
  ],
  [
    "Alcohol advertising is prohibited (except narrow Art. 39 beer/wine cases)",
    "Alkogol reklamasi taqiqlanadi (39-moddadagi hollar bundan mustasno)"
  ],
  [
    "No unauthorized endorsement by state officials or misuse of state symbols",
    "Davlat xizmatchilari tavsiyasi va davlat ramzlaridan noto‘g‘ri foydalanish taqiqlanadi"
  ],
  [
    "Medical claims must not exaggerate efficacy or discourage medical care",
    "Tibbiy samara oshirib ko‘rsatilmasligi kerak"
  ],
  [
    "No false, unverifiable, or misleading claims (e.g. '#1', 'guaranteed')",
    "Yolg‘on, tekshirib bo‘lmaydigan yoki chalg‘ituvchi da’volar taqiqlanadi"
  ],
  [
    "Protect minors, human dignity, and avoid unfair competitor comparisons",
    "Voyaga yetmaganlarni himoya qilish, kamsitish va raqobatchini badnom qilish taqiqlanadi"
  ],
  [
    "Concert ads must state whether performance is live or uses phonogram",
    "Konsert reklamasida jonli ijro yoki fonogramma ko‘rsatilishi shart"
  ],
  [
    "Outdoor concert ads must give phonogram info at least 10% of ad area",
    "Tashqi konsert reklamasida fonogramma haqidagi axborot kamida 10% maydon"
  ],
  [
    "No advertising of lotteries, gambling, betting, or risk-based games",
    "Lotereya, qimor va tavakkalchilik o‘yinlari reklamasi taqiqlanadi"
  ],
  [
    "Promotional campaigns must state organizer, dates, and rules source",
    "Aksiya reklamasida tashkilotchi, muddat va qoidalar manbai ko‘rsatilishi shart"
  ],
  [
    "Ad must be recognizable as advertising without special knowledge",
    "Reklama oddiy axborotdan aniq ajralib turishi shart"
  ],
  [
    "Financial ad must not abuse trust or lack of financial knowledge",
    "Moliyaviy reklama iste’molchi ishonchini suiiste’mol qilmasligi kerak"
  ],
  [
    "Financial and credit ads must disclose essential contract terms",
    "Moliyaviy reklama shartnomaning muhim shartlarini ochib berishi shart"
  ],
  [
    "Beer and wine ad warning must occupy at least 10% of area/time",
    "Pivo va vino ogohlantirishi maydonning kamida 10% ini egallashi shart"
  ],
  [
    "Social and internet ads must be clearly marked as advertising",
    "Internet va ijtimoiy tarmoqdagi reklama “Reklama” deb belgilanishi shart"
  ],
  [
    "No advertising of weapons, pyrotechnics, or military goods",
    "Qurol, pirotexnika va harbiy mahsulot reklamasi taqiqlanadi"
  ],
  [
    "Advertisement must be clearly identifiable as advertising",
    "Reklama oddiy axborotdan aniq ajralib turishi shart"
  ],
  [
    "No advertising of gambling, betting, or risk-based games",
    "Lotereya, qimor va tavakkalchilik o‘yinlari reklamasi taqiqlanadi"
  ],
  [
    "No advertising of tobacco, vapes, or nicotine devices",
    "Tamaki va nikotin moslamalari reklamasi taqiqlanadi"
  ],
  [
    "Concerts must state live performance or phonogram use",
    "Konsert reklamasida jonli ijro yoki fonogramma ko‘rsatilishi shart"
  ],
  [
    "Advertisement must be in the state language (Uzbek)",
    "Reklama davlat tilida (o‘zbek tilida) bo‘lishi shart"
  ],
  [
    "No false, unverifiable, or misleading claims",
    "Yolg‘on, tekshirib bo‘lmaydigan yoki chalg‘ituvchi da’volar taqiqlanadi"
  ],
  [
    "Advertisement must be in the state language",
    "Reklama davlat tilida (o‘zbek tilida) bo‘lishi shart"
  ],
  [
    "No advertising of breast-milk substitutes",
    "Ona suti o‘rnini bosuvchi mahsulotlar reklamasi taqiqlanadi"
  ],
  [
    "No advertising of gambling or betting",
    "Lotereya, qimor va tavakkalchilik o‘yinlari reklamasi taqiqlanadi"
  ]
];

const OLD_SECTION_TO_UZ: Array<[string, string]> = [
  ['Energy drinks content rules', 'Energetik ichimliklar'],
  ['Identification of advertising', 'Reklamani identifikatsiya qilish'],
  ['Medicine, supplements, folk medicine', 'Dori vositalari va BFQ'],
  ['Medicine and supplements', 'Dori vositalari va BFQ'],
  ['Minors, dignity, comparative advertising', 'Voyaga yetmaganlar va qiyosiy reklama'],
  ['Officials and state symbols', 'Mansabdor shaxslar va davlat ramzlari'],
  ['Prohibited categories', 'Taqiqlangan toifalar'],
  ['Promotional campaigns', 'Rag‘batlantiruvchi aksiyalar'],
  ['Financial services', 'Moliyaviy xizmatlar'],
  ['Mandatory warnings', 'Majburiy ogohlantirishlar'],
  ['Events and concerts', 'Konsert va tadbirlar'],
  ['State language', 'Davlat tili'],
  ['Truthfulness', 'Haqqoniylik'],
];

export async function normalizeStoredTextsToUzbek() {
  const live = (yaml.load(fs.readFileSync(env.liveRulesYamlPath, 'utf-8')) as any)?.rules || [];
  const rules = (yaml.load(fs.readFileSync(env.rulesYamlPath, 'utf-8')) as any)?.rules || [];
  const liveById = new Map<string, any>(live.map((r: any) => [r.id, r]));
  const ruleById = new Map<string, any>(rules.map((r: any) => [r.id, r]));

  let alerts = 0;
  const allAlerts = await prisma.liveAlert.findMany({ select: { id: true, ruleId: true, article: true, title: true, description: true } });
  for (const a of allAlerts) {
    const r = liveById.get(a.ruleId);
    const data: Record<string, string> = {};
    if (r) {
      if (a.title !== r.title) data.title = r.title;
      if (a.article !== r.article) data.article = r.article;
      if (EN_MARK.test(a.description || '')) data.description = r.description;
    } else if (/Art\./.test(a.article)) {
      data.article = toModda(a.article);
    }
    if (Object.keys(data).length) {
      await prisma.liveAlert.update({ where: { id: a.id }, data });
      alerts++;
    }
  }

  let results = 0;
  const allResults = await prisma.ruleResult.findMany({ select: { id: true, ruleId: true, section: true, title: true, explanationUz: true } });
  for (const rr of allResults) {
    const r = ruleById.get(rr.ruleId);
    let section: string | null = null;
    let title: string | null = null;
    if (r) {
      section = r.section;
      title = r.title;
    } else if (rr.ruleId === 'R-SECURITY-INJECTION') {
      section = 'Tizim xavfsizligi (qonun moddasi emas)';
      title = 'Tizim xavfsizlik qoidasi: reklama ichida AI’ni chalg‘itishga urinish aniqlandi';
    }
    let explanationUz = rr.explanationUz || '';
    for (const [en, uz] of OLD_SECTION_TO_UZ) if (explanationUz.includes(en)) explanationUz = explanationUz.split(en).join(uz);
    const data: Record<string, string> = {};
    if (section && title && (rr.section !== section || rr.title !== title)) {
      data.section = section;
      data.title = title;
    }
    if (explanationUz !== (rr.explanationUz || '')) data.explanationUz = explanationUz;
    if (Object.keys(data).length) {
      await prisma.ruleResult.update({ where: { id: rr.id }, data });
      results++;
    }
  }
  let registry = 0;
  const entries = await prisma.failedRegistryEntry.findMany({ select: { id: true, summary: true, brokenArticlesJson: true } });
  for (const e of entries) {
    let summary = e.summary || '';
    for (const [en, uz] of OLD_TITLE_TO_UZ) if (summary.includes(en)) summary = summary.split(en).join(uz);
    summary = toModda(summary);
    const articles = toModda(e.brokenArticlesJson || '[]');
    if (summary !== (e.summary || '') || articles !== (e.brokenArticlesJson || '[]')) {
      await prisma.failedRegistryEntry.update({ where: { id: e.id }, data: { summary, brokenArticlesJson: articles } });
      registry++;
    }
  }
  return { alerts, results, registry };
}
