import { env } from '../config/env';
import { prisma } from '../db/prisma';
import { writeAuditLog } from '../services/audit';
import { AIProvider, ComplianceReportOutput, computeRiskScore, SubmissionForAnalysis } from './types';
import { MockProvider } from './mockProvider';

let customProvider: AIProvider | null = null;

export function registerGeminiProvider(provider: AIProvider) {
  customProvider = provider;
}

export function getActiveAIProvider(): AIProvider {
  if (env.aiProvider === 'gemini' && customProvider) {
    return customProvider;
  }
  return new MockProvider();
}

export async function runSubmissionAnalysis(submissionId: string): Promise<void> {
  const submission = await prisma.submission.findUnique({
    where: { id: submissionId },
    include: {
      agency: true,
      mediaFiles: true,
    },
  });

  if (!submission) return;

  // Transition UPLOADED -> ANALYSING
  await prisma.submission.update({
    where: { id: submissionId },
    data: { status: 'ANALYSING' },
  });

  await writeAuditLog({
    actorEmail: 'system-ai',
    actorRole: 'system',
    action: 'AI_ANALYSIS_STARTED',
    entityType: 'Submission',
    entityId: submissionId,
    details: { provider: env.aiProvider, model: env.geminiModel },
  });

  const payload: SubmissionForAnalysis = {
    id: submission.id,
    type: submission.type,
    title: submission.title,
    brand: submission.brand,
    category: submission.category,
    languages: JSON.parse(submission.languagesJson || '[]'),
    channels: JSON.parse(submission.channelsJson || '[]'),
    socialPlatform: submission.socialPlatform,
    socialText: submission.socialText,
    description: submission.description,
    // product certificates (role = 'certificate') are for officials, not analysed as ad content
    mediaFiles: submission.mediaFiles.filter((f) => f.role !== 'certificate').map((f) => ({
      id: f.id,
      originalName: f.originalName,
      path: f.path,
      mime: f.mime,
      sha256: f.sha256,
      width: f.width,
      height: f.height,
    })),
  };

  const provider = getActiveAIProvider();
  let reportOut: ComplianceReportOutput | null = null;
  let lastError: string | null = null;

  // Attempt + 1 retry on failure
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      reportOut = await provider.analyzeSubmission(payload);
      break;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      if (attempt === 2) {
        reportOut = null;
      }
    }
  }

  // Fallback on AI failure: move to L1_REVIEW with AI_UNAVAILABLE (never silently passes)
  if (!reportOut || reportOut.overall === 'AI_UNAVAILABLE') {
    const riskScore = computeRiskScore({
      category: submission.category,
      needsAttentionCount: 1,
      failedCount: 0,
      repeatViolator: submission.agency.repeatViolatorFlag,
      contested: false,
      aiUnavailable: true,
    });

    const tags = ['AI_UNAVAILABLE'];
    if (submission.agency.repeatViolatorFlag) tags.push('REPEAT_VIOLATOR');

    await prisma.complianceReport.create({
      data: {
        submissionId,
        provider: provider.name,
        model: reportOut?.model || env.geminiModel,
        thinkingLevel: env.geminiThinkingLevel,
        promptVersion: reportOut?.promptVersion || 'v1',
        rulesVersion: reportOut?.rulesVersion || 1,
        lawVersion: reportOut?.lawVersion || 'unknown',
        overall: 'AI_UNAVAILABLE',
        summaryUz: "AI tahlili vaqtincha ishlamadi. Ariza qo'lda tekshirish uchun L1 inspektorga yuborildi.",
        summaryEn: 'AI analysis unavailable after retry. Routed to L1 Inspector for manual review.',
        rawError: reportOut?.rawError || lastError || 'Unknown AI error',
        latencyMs: reportOut?.latencyMs || 0,
      },
    });

    await prisma.submission.update({
      where: { id: submissionId },
      data: {
        status: 'L1_REVIEW',
        tagsJson: JSON.stringify(tags),
        riskScore,
        queuedAt: new Date(),
      },
    });

    await writeAuditLog({
      actorEmail: 'system-ai',
      actorRole: 'system',
      action: 'AI_UNAVAILABLE_ROUTED_L1',
      entityType: 'Submission',
      entityId: submissionId,
      details: { error: reportOut?.rawError || lastError },
    });
    return;
  }

  // Persist report & rule results
  await prisma.complianceReport.create({
    data: {
      submissionId,
      provider: reportOut.provider,
      model: reportOut.model,
      thinkingLevel: reportOut.thinkingLevel,
      promptVersion: reportOut.promptVersion,
      rulesVersion: reportOut.rulesVersion,
      lawVersion: reportOut.lawVersion,
      overall: reportOut.overall,
      summaryUz: reportOut.summaryUz,
      summaryEn: reportOut.summaryEn,
      extractionJson: reportOut.extraction ? JSON.stringify(reportOut.extraction) : null,
      latencyMs: reportOut.latencyMs,
      inputTokens: reportOut.inputTokens,
      outputTokens: reportOut.outputTokens,
      costUsd: reportOut.costUsd,
      ruleResults: {
        create: reportOut.ruleResults.map((r) => ({
          ruleId: r.ruleId,
          section: r.section,
          title: r.title,
          kind: r.kind,
          verdict: r.verdict,
          confidence: r.confidence,
          evidenceJson: JSON.stringify(r.evidence || []),
          articleNo: r.articleNo ?? null,
          articleQuote: r.articleQuote ?? null,
          unverifiedCitation: Boolean(r.unverifiedCitation),
          explanationUz: r.explanationUz,
          explanationEn: r.explanationEn,
          howToFixUz: r.howToFixUz ?? null,
          howToFixEn: r.howToFixEn ?? null,
          warningAreaRatio: r.warningAreaRatio ?? null,
        })),
      },
    },
  });

  const failedRules = reportOut.ruleResults.filter((r) => r.verdict === 'FAIL');
  const attentionRules = reportOut.ruleResults.filter((r) => r.verdict === 'NEEDS_HUMAN_ATTENTION');
  const hasUnverified = reportOut.ruleResults.some((r) => r.unverifiedCitation);
  const hasSecurityAlert = failedRules.some((r) => r.ruleId === 'R-SECURITY-INJECTION');

  const tags: string[] = [];
  if (hasSecurityAlert) tags.push('SECURITY_ALERT');
  if (attentionRules.length > 0) tags.push('NEEDS_HUMAN_ATTENTION');
  if (hasUnverified) tags.push('UNVERIFIED_CITATION');
  if (submission.agency.repeatViolatorFlag) tags.push('REPEAT_VIOLATOR');

  const riskScore = computeRiskScore({
    category: submission.category,
    needsAttentionCount: attentionRules.length,
    failedCount: failedRules.length,
    repeatViolator: submission.agency.repeatViolatorFlag,
    contested: false,
  });

  if (reportOut.overall === 'AI_FAILED') {
    await prisma.submission.update({
      where: { id: submissionId },
      data: {
        status: 'AI_FAILED',
        tagsJson: JSON.stringify(tags),
        riskScore,
      },
    });

    // Automatically log in Failed Ads Registry so officials can inspect anytime
    const brokenArticles = Array.from(
      new Set(
        failedRules
          .map((r) =>
            r.ruleId === 'R-SECURITY-INJECTION'
              ? 'SECURITY_ALERT'
              : r.articleNo
                ? `${r.articleNo}-modda`
                : r.ruleId
          )
          .filter(Boolean)
      )
    );

    await prisma.failedRegistryEntry.create({
      data: {
        submissionId: submission.id,
        source: 'PRECHECK',
        agencyId: submission.agencyId,
        agencyName: submission.agency.name,
        brand: submission.brand,
        category: submission.category,
        channelsJson: submission.channelsJson,
        brokenArticlesJson: JSON.stringify(brokenArticles),
        summary: reportOut.summaryEn || reportOut.summaryUz || 'Failed AI hard-rule check',
      },
    });

    await writeAuditLog({
      actorEmail: 'system-ai',
      actorRole: 'system',
      action: 'AI_ANALYSIS_FAILED',
      entityType: 'Submission',
      entityId: submissionId,
      details: { brokenArticles, riskScore, provider: reportOut.provider },
    });
  } else {
    // Auto-transition ELIGIBLE -> L1_REVIEW immediately (per spec & user decision #4)
    await prisma.submission.update({
      where: { id: submissionId },
      data: {
        status: 'L1_REVIEW',
        tagsJson: JSON.stringify(tags),
        riskScore,
        queuedAt: new Date(),
      },
    });

    await writeAuditLog({
      actorEmail: 'system-ai',
      actorRole: 'system',
      action: 'AI_ELIGIBLE_ROUTED_L1',
      entityType: 'Submission',
      entityId: submissionId,
      details: {
        advisoryVerdict: 'ELIGIBLE',
        nextStatus: 'L1_REVIEW',
        tags,
        riskScore,
        provider: reportOut.provider,
      },
    });
  }
}
