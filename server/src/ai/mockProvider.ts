import { AIProvider, ComplianceReportOutput, RuleResultInput, SubmissionForAnalysis } from './types';

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class MockProvider implements AIProvider {
  name = 'mock' as const;

  async analyzeSubmission(submission: SubmissionForAnalysis): Promise<ComplianceReportOutput> {
    const start = Date.now();
    // Simulate ~3s AI analysis in dev/demo, instant in automated tests
    const delayMs = process.env.NODE_ENV === 'test' ? 20 : 2800;
    await sleep(delayMs);

    const lowerTitle = submission.title.toLowerCase();
    const lowerText = (submission.socialText || '').toLowerCase();
    const isFail =
      lowerTitle.includes('fail') ||
      lowerTitle.includes('bet') ||
      lowerTitle.includes('qimor') ||
      submission.category === 'betting_gambling';
    const isWarn =
      !isFail &&
      (lowerTitle.includes('warn') ||
        lowerTitle.includes('№1') ||
        lowerTitle.includes('#1') ||
        lowerText.includes('kafolatlangan'));

    const results: RuleResultInput[] = [
      {
        ruleId: 'R-LANG-01',
        section: 'Davlat tili',
        title: 'Reklama davlat tilida (o‘zbek tilida) bo‘lishi shart',
        kind: 'hard',
        verdict: 'PASS',
        confidence: 0.96,
        evidence: [
          {
            kind: submission.type === 'social' ? 'text_span' : 'box',
            ref: submission.type === 'social' ? submission.title : '[80,100,200,900]',
            box_2d: submission.type === 'social' ? undefined : [80, 100, 200, 900],
            excerpt: submission.title,
          },
        ],
        articleNo: '6',
        articleQuote: "O'zbekiston Respublikasi hududida reklama O'zbekiston Respublikasining davlat tilida tarqatiladi.",
        explanationUz: "Reklama matni O'zbekiston Respublikasining davlat tilida berilgan.",
        explanationEn: 'Advertisement text is presented in the state language of Uzbekistan.',
      },
      {
        ruleId: 'R-LABEL-01',
        section: 'Reklamani identifikatsiya qilish',
        title: 'Reklama oddiy axborotdan aniq ajralib turishi shart',
        kind: submission.type === 'social' ? 'hard' : 'judgement',
        verdict: 'PASS',
        confidence: 0.92,
        evidence: [
          {
            kind: submission.type === 'social' ? 'text_span' : 'box',
            ref: submission.type === 'social' ? 'Reklama' : '[20,760,75,970]',
            box_2d: submission.type === 'social' ? undefined : [20, 760, 75, 970],
            excerpt: 'Reklama',
          },
        ],
        articleNo: submission.type === 'social' ? '31' : '18',
        articleQuote: "Reklama uni tarqatish shaklidan va vositasidan qat'i nazar, maxsus bilimlarsiz yoki texnik vositalarni qo'llamasdan reklama sifatida tanib olinishi kerak.",
        explanationUz: 'Reklama belgisi aniq ajralib turadi.',
        explanationEn: 'Advertising label is clearly recognizable.',
      },
      {
        ruleId: 'R-GAMBLING-01',
        section: 'Taqiqlangan toifalar',
        title: 'Lotereya, qimor va tavakkalchilik o‘yinlari reklamasi taqiqlanadi',
        kind: 'hard',
        verdict: isFail ? 'FAIL' : 'PASS',
        confidence: 0.97,
        evidence: isFail
          ? [
              {
                kind: submission.type === 'social' ? 'text_span' : 'box',
                ref: submission.type === 'social' ? submission.title : '[220,140,480,860]',
                box_2d: submission.type === 'social' ? undefined : [220, 140, 480, 860],
                excerpt: `${submission.brand} — ${submission.title}`,
              },
            ]
          : [],
        articleNo: '46',
        articleQuote: "O'zbekiston Respublikasi hududida qimor o'yinlari va tavakkalchilikka asoslangan boshqa o'yinlarni reklama qilish taqiqlanadi.",
        explanationUz: isFail
          ? "Reklamada qimor o'yinlari yoki bukmekerlik xizmatlari targ'ib qilinmoqda. 46-moddaga muvofiq qat'iyan taqiqlangan."
          : "Qimor o'yinlari yoki tavakkalchilikka asoslangan o'yinlar alomatlari aniqlanmadi.",
        explanationEn: isFail
          ? 'The advertisement promotes gambling or betting services, strictly prohibited under Article 46.'
          : 'No gambling, lottery, or risk-based game promotion detected.',
        howToFixUz: isFail
          ? "Qimor o'yinlari, bukmekerlik va pul tikish bilan bog'liq barcha elementlarni reklama materialidan to'liq olib tashlang."
          : null,
        howToFixEn: isFail
          ? 'Remove all gambling, betting, and wagering promotion; such advertisements are prohibited.'
          : null,
      },
      {
        ruleId: 'R-TRUTH-01',
        section: 'Haqqoniylik',
        title: 'Yolg‘on, tekshirib bo‘lmaydigan yoki chalg‘ituvchi da’volar taqiqlanadi',
        kind: 'judgement',
        verdict: isWarn ? 'NEEDS_HUMAN_ATTENTION' : 'PASS',
        confidence: isWarn ? 0.78 : 0.9,
        evidence: isWarn
          ? [
              {
                kind: submission.type === 'social' ? 'text_span' : 'box',
                ref: submission.type === 'social' ? submission.title : '[450,120,620,880]',
                box_2d: submission.type === 'social' ? undefined : [450, 120, 620, 880],
                excerpt: submission.title,
              },
            ]
          : [],
        articleNo: '16',
        articleQuote: "Noto'g'ri reklama, ya'ni noaniqligi, ikki xil ma'noni anglatishi, bo'rttirib yuborishi tufayli reklama foydalanuvchilarini chalg'itadigan reklama taqiqlanadi.",
        explanationUz: isWarn
          ? "Tasdiqlanmagan ustunlik yoki bo'rttirib ko'rsatilgan da'vo mavjud. Inspektor tomonidan qo'shimcha tekshiruv talab etiladi."
          : "Chalg'ituvchi yoki tasdiqlanmagan da'volar aniqlanmadi.",
        explanationEn: isWarn
          ? 'Contains a potentially unverified superiority or misleading claim requiring official review.'
          : 'No misleading or unverifiable claims detected.',
        howToFixUz: isWarn
          ? "Tasdiqlovchi hujjatlar taqdim eting yoki ustunlik da'vosini yumshating."
          : null,
        howToFixEn: isWarn
          ? 'Provide substantiating documentation or remove unverified superiority claims.'
          : null,
      },
      {
        ruleId: 'R-EVENTS-01',
        section: 'Konsert va tadbirlar',
        title: 'Konsert reklamasida jonli ijro yoki fonogramma ko‘rsatilishi shart',
        kind: 'hard',
        verdict: submission.category === 'events_concerts' ? 'PASS' : 'NOT_APPLICABLE',
        confidence: 0.95,
        evidence: [],
        articleNo: '44',
        articleQuote: "Konsert-tomosha tadbirining reklamasida ijrochining fonogrammadan foydalanishi to'g'risidagi axborot ko'rsatilishi shart.",
        explanationUz:
          submission.category === 'events_concerts'
            ? "Jonli ijro yoki fonogramma haqida ma'lumot ko'rsatilgan."
            : "Ushbu toifa uchun qo'llanilmaydi.",
        explanationEn:
          submission.category === 'events_concerts'
            ? 'Live performance / phonogram notice is present.'
            : 'Not applicable to this product category.',
      },
    ];

    const hasHardFail = results.some((r) => r.kind === 'hard' && r.verdict === 'FAIL');
    const overall = hasHardFail ? 'AI_FAILED' : 'ELIGIBLE';

    return {
      provider: 'mock',
      model: 'mock-provider-v1',
      thinkingLevel: 'low',
      promptVersion: 'mock-v1',
      rulesVersion: 1,
      lawVersion: 'O‘RQ-776 (mock)',
      overall,
      summaryUz: hasHardFail
        ? "Qat'iy qonun talablaridan biri buzilgan (46-modda). Reklama rad etildi va rad etilganlar reyestriga kiritildi."
        : isWarn
          ? "Qat'iy talablar bajarildi, ammo baholash qoidasi bo'yicha mutaxassis e'tibori talab etiladi. Rasmiy ko'rib chiqish uchun mos."
          : "Barcha qat'iy talablar bajarildi. Rasmiy ko'rib chiqish uchun mos.",
      summaryEn: hasHardFail
        ? 'Majburiy talab buzildi (46-modda). Reklama rad etildi va reyestrga yozildi.'
        : isWarn
          ? 'All hard rules passed; judgement items flagged for official review. Eligible for official review.'
          : 'All applicable hard rules passed. Eligible for official review.',
      extraction: {
        detected_text_blocks: [
          {
            text: `${submission.brand} — ${submission.title}`,
            language: submission.languages[0] || 'uz-Latn',
            box_2d: [180, 140, 450, 860],
            role: 'headline',
          },
        ],
        full_transcript_or_text: `${submission.brand} — ${submission.title} ${submission.socialText || ''}`.trim(),
        languages_detected: submission.languages.length ? submission.languages : ['uz-Latn'],
        detected_brand: submission.brand,
        detected_category: submission.category,
        has_advertising_label: true,
        advertising_label_text: 'Reklama',
        people_or_children_shown: 'None detected (mock)',
        claims_made: isWarn ? [submission.title] : [],
        warnings_found: [],
        qr_or_certificate_text: null,
        visual_description: `Mock extraction for ${submission.type} ad "${submission.title}" by ${submission.brand}.`,
      },
      ruleResults: results,
      latencyMs: Date.now() - start,
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
    };
  }
}
