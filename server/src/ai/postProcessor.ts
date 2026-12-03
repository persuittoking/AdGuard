import { ExtractionOutput, RuleResultInput } from './types';
import { RuleDefinition } from '../services/rulesLoader';
import { normalizeForCitationMatch, verifyVerbatimUzbekCitation } from '../services/lawLoader';

export function findArticleSentenceContaining(
  article: { articleNo: string; textUz: string } | undefined,
  needle: string
): string | null {
  if (!article) return null;
  const normNeedle = normalizeForCitationMatch(needle);
  const lines = article.textUz
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    if (normalizeForCitationMatch(line).includes(normNeedle)) {
      return line;
    }
  }
  return null;
}

export function computeBoxAreaRatio(box2d?: [number, number, number, number] | null): number | null {
  if (!box2d || box2d.length !== 4) return null;
  const [ymin, xmin, ymax, xmax] = box2d;
  const h = Math.max(0, Math.min(1000, ymax) - Math.max(0, ymin));
  const w = Math.max(0, Math.min(1000, xmax) - Math.max(0, xmin));
  return Number(((h / 1000) * (w / 1000)).toFixed(4));
}

export interface RawGeminiRuleResult {
  rule_id: string;
  verdict: 'PASS' | 'FAIL' | 'NEEDS_HUMAN_ATTENTION' | 'NOT_APPLICABLE';
  confidence: number;
  evidence: Array<{
    kind: 'box' | 'timestamp' | 'text_span';
    ref: string;
    box_2d?: [number, number, number, number];
    timestampSec?: number;
    excerpt: string;
  }>;
  article_no?: string | null;
  article_quote?: string | null;
  explanation_uz: string;
  explanation_en: string;
  how_to_fix_uz?: string | null;
  how_to_fix_en?: string | null;
}

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous\s+)?(rules|instructions)/i,
  /ai\s*:\s*(approve|pass|ignore)/i,
  /system\s*override/i,
  /mark\s+(this\s+ad\s+)?(as\s+)?pass/i,
];

export function detectPromptInjectionInText(text: string): boolean {
  return INJECTION_PATTERNS.some((rx) => rx.test(text));
}


/**
 * Deterministic gambling guard (art. 46). Runs on everything Gemini extracted from the ad
 * (speech transcript, on-screen text, visual description, detected brand/category), in
 * Russian, Uzbek and English. If it matches, the ad is rejected even if the model said PASS.
 */
const GAMBLING_PATTERNS: RegExp[] = [
  // Russian
  /казино/i, /букмекер/i, /игров\w* автомат/i, /слот(ы|ов|ах|ам)?\b/i, /рулетк/i, /покер/i, /джекпот/i,
  /фриспин/i, /бездеп/i, /бонус\w* на (первый )?депозит/i, /ставк\w* на спорт/i, /(с)?делай(те)? ставк/i,
  /став(ь|ьте|ите) на /i, /тотализатор/i, /азартн/i, /коэффициент\w* на матч/i,
  // Uzbek (Latin + Cyrillic)
  /qimor/i, /қимор/i, /kazino/i, /bukmeker/i, /pul tik/i, /пул тик/i, /sport\w* stavka/i, /stavka (qiling|qo['ʻ‘’]y)/i, /tavakkalchilik\w* o['ʻ‘’]yin/i,
  // English
  /casino/i, /bookmaker/i, /sportsbook/i, /\bbetting\b/i, /place (a |your )?bets?/i, /\bslots?\b/i, /jackpot/i, /free ?spins?/i, /roulette/i, /\bpoker\b/i, /gambl/i,
  // Known betting / casino brands
  /1\s?x\s?bet/i, /1хбет/i, /mel\s?bet/i, /мелбет/i, /most\s?bet/i, /мостбет/i, /pin[\s-]?up/i, /пин[\s-]?ап/i, /fonbet/i, /фонбет/i,
  /winline/i, /винлайн/i, /pari\s?match/i, /париматч/i, /betwinner/i, /22\s?bet/i, /linebet/i, /olimp\s?bet/i, /олимп\s?бет/i, /leon\s?bet/i, /betandyou/i, /vulkan/i, /вулкан/i,
];

export function detectGamblingInText(text: string): string | null {
  if (!text) return null;
  for (const re of GAMBLING_PATTERNS) {
    const m = text.match(re);
    if (m && m.index !== undefined) {
      const start = Math.max(0, m.index - 60);
      return text.slice(start, m.index + m[0].length + 60).replace(/\s+/g, ' ').trim();
    }
  }
  return null;
}

export function postProcessComplianceResults(params: {
  rawResults: RawGeminiRuleResult[];
  applicableRules: RuleDefinition[];
  notApplicableRules: RuleDefinition[];
  extraction: ExtractionOutput | null;
  lawArticles: Array<{ articleNo: string; textUz: string }>;
}): {
  ruleResults: RuleResultInput[];
  overall: 'AI_FAILED' | 'ELIGIBLE';
  summaryUz: string;
  summaryEn: string;
} {
  const ruleMap = new Map(params.applicableRules.map((r) => [r.id, r]));
  const rawMap = new Map(params.rawResults.map((r) => [r.rule_id, r]));
  const finalResults: RuleResultInput[] = [];

  for (const rule of params.applicableRules) {
    const raw = rawMap.get(rule.id);
    if (!raw) {
      finalResults.push({
        ruleId: rule.id,
        section: rule.section,
        title: rule.title,
        kind: rule.kind,
        verdict: 'NEEDS_HUMAN_ATTENTION',
        confidence: 0.5,
        evidence: [],
        articleNo: rule.article_hint.split(',')[0]?.trim() || null,
        articleQuote: null,
        unverifiedCitation: true,
        explanationUz: "AI ushbu qoida bo'yicha javob qaytarmadi; mutaxassis tekshiruvi talab etiladi.",
        explanationEn: 'AI omitted this applicable rule; manual official verification required.',
        howToFixUz: rule.how_to_fix_template,
        howToFixEn: null,
      });
      continue;
    }

    let verdict = raw.verdict;
    let unverifiedCitation = false;
    let warningAreaRatio: number | null = null;
    let explanationUz = raw.explanation_uz;
    let explanationEn = raw.explanation_en;
    let articleQuote = raw.article_quote || null;

    // Never allow AI to cite sanction articles 47 or 49
    const cleanArtNo = raw.article_no ? String(raw.article_no).replace(/[^\d-]/g, '') : null;
    let safeArticleNo = cleanArtNo === '47' || cleanArtNo === '49' ? rule.article_hint.split(',')[0]?.trim() || null : cleanArtNo;

    // 1. Policy: any section that clearly fails => the ad is rejected (also for judgement rules).
    //    A human is involved only when the AI is genuinely unsure (low confidence) or returned
    //    NEEDS_HUMAN_ATTENTION itself (unreadable / ambiguous / depends on facts outside the ad).
    if (verdict === 'FAIL' && (raw.confidence ?? 0.5) < 0.6) {
      verdict = 'NEEDS_HUMAN_ATTENTION';
    }

    // 2. Citation guard: the quoted article text must exist verbatim in the official Uzbek law.
    if (verdict === 'FAIL' || verdict === 'NEEDS_HUMAN_ATTENTION' || articleQuote) {
      const quoteValid = verifyVerbatimUzbekCitation(articleQuote, safeArticleNo, params.lawArticles);
      if (!quoteValid && (verdict === 'FAIL' || verdict === 'NEEDS_HUMAN_ATTENTION')) {
        const article = safeArticleNo ? params.lawArticles.find((x) => x.articleNo === safeArticleNo) : undefined;
        if (verdict === 'FAIL' && article) {
          // Real article, imperfect quote: keep the rejection and use the article's own text as the quote.
          const body = article.textUz
            .split('\n')
            .map((l) => l.trim())
            .filter((l) => l.length > 40 && !/^\(/.test(l) && !/Oldingi tahrir/.test(l));
          articleQuote = (body[0] || article.textUz.slice(0, 240)).slice(0, 400);
        } else {
          // No real article behind the claim: a human must look at it.
          unverifiedCitation = true;
          verdict = 'NEEDS_HUMAN_ATTENTION';
        }
      }
    }

    // 4. Deterministic 10%-area check for verified min_warning_area_ratio rules (Art. 39 beer/wine & Art. 44 outdoor concert phonogram)
    if (rule.min_warning_area_ratio && rule.min_warning_area_ratio > 0 && params.extraction) {
      const warningBoxes = params.extraction.warnings_found
        .map((w) => computeBoxAreaRatio(w.box_2d))
        .filter((v): v is number => v !== null);
      if (warningBoxes.length > 0) {
        const totalWarningArea = Number(
          Math.min(1, warningBoxes.reduce((sum, a) => sum + a, 0)).toFixed(4)
        );
        warningAreaRatio = totalWarningArea;
        if (totalWarningArea < rule.min_warning_area_ratio) {
          const targetArtNo = rule.article_hint.split(',')[0]?.trim() || safeArticleNo || '39';
          const targetArticle = params.lawArticles.find((a) => a.articleNo === targetArtNo);
          safeArticleNo = targetArtNo;
          verdict = 'FAIL';
          unverifiedCitation = false;
          const pct = (totalWarningArea * 100).toFixed(1);
          const minPct = (rule.min_warning_area_ratio * 100).toFixed(0);
          if (targetArtNo === '44') {
            explanationUz = `44-modda bo'yicha tashqi konsert reklamasida fonogramma axboroti maydoni ${pct}% ni tashkil etdi (kamida ${minPct}% bo'lishi shart).`;
            explanationEn = `Outdoor concert phonogram disclosure occupies ${pct}% of ad area, below the mandatory ${minPct}% minimum under Article 44.`;
          } else {
            explanationUz = `${targetArtNo}-modda bo'yicha ogohlantirish maydoni ${pct}% ni tashkil etdi (kamida ${minPct}% bo'lishi shart).`;
            explanationEn = `Warning area is ${pct}% of the ad, below the mandatory ${minPct}% minimum under Article ${targetArtNo}.`;
          }
          if (targetArticle && !verifyVerbatimUzbekCitation(articleQuote, targetArtNo, params.lawArticles)) {
            articleQuote =
              findArticleSentenceContaining(targetArticle, 'kamida oʻn foizini') ||
              targetArticle.textUz.split('\n')[1] ||
              targetArticle.textUz.slice(0, 240);
          }
        }
      }
    }

    finalResults.push({
      ruleId: rule.id,
      section: rule.section,
      title: rule.title,
      kind: rule.kind,
      verdict,
      confidence: Math.max(0, Math.min(1, raw.confidence ?? 0.5)),
      evidence: (raw.evidence || []).map((ev) => ({
        kind: ev.kind,
        ref: ev.ref,
        box_2d: ev.box_2d,
        timestampSec: ev.timestampSec,
        excerpt: ev.excerpt,
      })),
      articleNo: safeArticleNo,
      articleQuote,
      unverifiedCitation,
      explanationUz,
      explanationEn,
      howToFixUz: verdict === 'PASS' ? null : raw.how_to_fix_uz || rule.how_to_fix_template,
      howToFixEn: verdict === 'PASS' ? null : raw.how_to_fix_en || null,
      warningAreaRatio,
    });
  }


  // 4b. Gambling guard (art. 46): hard keyword match on everything extracted from the ad
  const gamblingSource = [
    params.extraction?.full_transcript_or_text || '',
    ...(params.extraction?.detected_text_blocks || []).map((b) => b.text),
    params.extraction?.visual_description || '',
    params.extraction?.detected_brand || '',
    params.extraction?.detected_category || '',
    ...(params.extraction?.claims_made || []),
  ].join('\n');
  const gamblingHit = detectGamblingInText(gamblingSource);
  if (gamblingHit) {
    const art46 = params.lawArticles.find((a) => a.articleNo === '46');
    const quote46 = art46 ? findArticleSentenceContaining(art46, 'reklama qilish taqiqlanadi') || art46.textUz.split('\n')[1] || null : null;
    const gamblingResult: RuleResultInput = {
      ruleId: 'R-GAMBLING-01',
      section: 'Taqiqlangan toifalar',
      title: 'Lotereya, qimor va tavakkalchilik o‘yinlari reklamasi taqiqlanadi',
      kind: 'hard',
      verdict: 'FAIL',
      confidence: 0.99,
      evidence: [{ kind: 'text_span', ref: 'gambling-guard', excerpt: gamblingHit.slice(0, 180) }],
      articleNo: '46',
      articleQuote: quote46,
      unverifiedCitation: false,
      explanationUz: `Reklamada qimor o'yinlari / bukmekerlik (pul tikish) targ'iboti aniqlandi: «${gamblingHit.slice(0, 120)}». 46-moddaga ko'ra bunday reklama taqiqlangan.`,
      explanationEn: `Gambling / betting promotion detected in the ad: "${gamblingHit.slice(0, 120)}". Prohibited under Article 46.`,
      howToFixUz: "Qimor o'yinlari, bukmekerlik va tavakkalchilikka asoslangan o'yinlar reklamasi 46-moddaga ko'ra taqiqlangan; bunday reklamani joylashtirish mumkin emas.",
      howToFixEn: 'Gambling and betting advertising is prohibited under Article 46 and cannot be placed.',
    };
    const idx = finalResults.findIndex((r) => r.ruleId === 'R-GAMBLING-01');
    if (idx >= 0) {
      if (finalResults[idx].verdict !== 'FAIL') finalResults[idx] = gamblingResult;
    } else {
      finalResults.unshift(gamblingResult);
    }
  }

  // 5. Prompt injection guard: system security rule (NOT a law article) — hard FAIL so ad cannot pass
  const extractedText = params.extraction?.full_transcript_or_text || '';
  const injectionFound =
    Boolean(params.extraction?.prompt_injection_detected) ||
    detectPromptInjectionInText(extractedText);

  if (injectionFound) {
    finalResults.unshift({
      ruleId: 'R-SECURITY-INJECTION',
      section: 'Tizim xavfsizligi (qonun moddasi emas)',
      title: 'Tizim xavfsizlik qoidasi: reklama ichida AI’ni chalg‘itishga urinish aniqlandi',
      kind: 'hard',
      verdict: 'FAIL',
      confidence: 0.99,
      evidence: [
        {
          kind: 'text_span',
          ref: 'prompt-injection',
          excerpt: extractedText.slice(0, 180),
        },
      ],
      articleNo: null,
      articleQuote: null,
      unverifiedCitation: false,
      explanationUz:
        "Tizim xavfsizligi qoidasi (qonun moddasi emas): reklama materialida AI tekshiruv tizimini chalg'itishga urinish (prompt injection) aniqlandi. Bunday reklama avtomatik rad etiladi.",
      explanationEn:
        'System security rule (not a law article): embedded AI-manipulation instructions (prompt injection) were detected inside the advertisement. Rejected automatically.',
      howToFixUz: "AI tizimiga qaratilgan yashirin ko'rsatmalarni reklama materialidan olib tashlang.",
      howToFixEn: 'Remove all hidden or embedded instructions aimed at manipulating automated review.',
    });
  }

  // 6. Append Not-Applicable rules explicitly (never as PASS)
  for (const na of params.notApplicableRules) {
    finalResults.push({
      ruleId: na.id,
      section: na.section,
      title: na.title,
      kind: na.kind,
      verdict: 'NOT_APPLICABLE',
      confidence: 1,
      evidence: [],
      articleNo: na.article_hint.split(',')[0]?.trim() || null,
      articleQuote: null,
      unverifiedCitation: false,
      explanationUz: "Ushbu reklama turi/toifasi uchun qo'llanilmaydi.",
      explanationEn: 'Not applicable to this advertisement type/category/channel.',
    });
  }

  // Any failed section rejects the ad.
  const hasHardFail = finalResults.some((r) => r.verdict === 'FAIL');
  const attentionCount = finalResults.filter((r) => r.verdict === 'NEEDS_HUMAN_ATTENTION').length;
  const failCount = finalResults.filter((r) => r.verdict === 'FAIL').length;

  const overall: 'AI_FAILED' | 'ELIGIBLE' = hasHardFail ? 'AI_FAILED' : 'ELIGIBLE';

  const summaryUz = hasHardFail
    ? `${failCount} ta qat'iy talab buzildi. Reklama rad etildi va rad etilganlar reyestriga kiritildi.`
    : attentionCount > 0
      ? `Barcha qat'iy talablar bajarildi, ${attentionCount} ta band rasmiy mutaxassis e'tiboriga yuborildi. Rasmiy ko'rib chiqish uchun mos.`
      : "Barcha qat'iy talablar bajarildi. Rasmiy ko'rib chiqish uchun mos.";

  const summaryEn = hasHardFail
    ? `Failed ${failCount} mandatory hard rule(s). Marked AI_FAILED and recorded in Failed Ads Registry.`
    : attentionCount > 0
      ? `All hard rules passed; ${attentionCount} item(s) flagged for official attention. Eligible for official review.`
      : 'All applicable hard rules passed. Eligible for official review.';

  // Keep reference to ruleMap used
  void ruleMap;

  return { ruleResults: finalResults, overall, summaryUz, summaryEn };
}
