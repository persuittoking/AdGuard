import fs from 'fs';
import path from 'path';
import { prisma } from '../db/prisma';
import { env } from '../config/env';
import { getActiveAIProvider } from '../ai/runner';
import { computeSha256File } from '../utils/fileValidation';
import { SubmissionForAnalysis } from '../ai/types';

export interface EvalCaseRow {
  file: string;
  type: string;
  category: string;
  channels: string[];
  expectedOverall: string;
  expectedFailedRules: string[];
  description: string;
}

export interface EvalResultRow {
  file: string;
  description: string;
  expectedOverall: string;
  aiOverall: string;
  expectedFailedRules: string[];
  actualFailedRules: string[];
  hardRuleCorrect: boolean;
  isFalseFail: boolean;
  isFalsePass: boolean;
  attentionCount: number;
  latencyMs: number;
  costUsd: number;
  error?: string | null;
}

export interface EvalRunSummary {
  ranAt: string;
  provider: string;
  model: string;
  totalCases: number;
  hardRuleAccuracyPct: number;
  falseFails: number;
  falsePasses: number;
  totalAttentionItems: number;
  avgLatencyMs: number;
  totalCostUsd: number;
  avgCostUsd: number;
  rows: EvalResultRow[];
}

export function loadDemoLabelsCsv(): EvalCaseRow[] {
  const csvPath = path.join(env.demoAdsDir, 'labels.csv');
  if (!fs.existsSync(csvPath)) return [];
  const lines = fs
    .readFileSync(csvPath, 'utf-8')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const rows: EvalCaseRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split(',');
    const file = (parts[0] || '').trim();
    const type = (parts[1] || 'banner').trim();
    const category = (parts[2] || 'general').trim();
    const channels = (parts[3] || 'outdoor')
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);
    const expectedOverall = (parts[4] || 'ELIGIBLE').trim();
    const expectedFailedRules = (parts[5] || '')
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);
    const description = parts.slice(6).join(',').trim();
    if (file) {
      rows.push({
        file,
        type,
        category,
        channels,
        expectedOverall,
        expectedFailedRules,
        description,
      });
    }
  }
  return rows;
}

export async function runDemoEvaluation(): Promise<EvalRunSummary> {
  const cases = loadDemoLabelsCsv();
  const provider = getActiveAIProvider();
  const results: EvalResultRow[] = [];

  for (let i = 0; i < cases.length; i++) {
    const c = cases[i];
    const absPath = path.join(env.demoAdsDir, c.file);
    let socialText: string | null = null;
    const mediaFiles: SubmissionForAnalysis['mediaFiles'] = [];

    if (c.file.endsWith('.txt') && fs.existsSync(absPath)) {
      socialText = fs.readFileSync(absPath, 'utf-8');
      const companionPng = absPath.replace(/\.txt$/i, '.png');
      if (fs.existsSync(companionPng)) {
        mediaFiles.push({
          id: `eval-${i}`,
          originalName: path.basename(companionPng),
          path: companionPng,
          mime: 'image/png',
          sha256: computeSha256File(companionPng),
        });
      }
    } else if (fs.existsSync(absPath)) {
      const mime = c.file.endsWith('.mp4') ? 'video/mp4' : 'image/png';
      mediaFiles.push({
        id: `eval-${i}`,
        originalName: c.file,
        path: absPath,
        mime,
        sha256: computeSha256File(absPath),
      });
    }

    const sub: SubmissionForAnalysis = {
      id: `eval-case-${i}`,
      type: c.type,
      title: `${c.file} — ${c.description}`,
      brand: c.file.replace(/\.[^.]+$/, ''),
      category: c.category,
      languages: c.file.includes('russian') ? ['ru'] : ['uz-Latn'],
      channels: c.channels,
      socialPlatform: c.type === 'social' ? 'telegram' : null,
      socialText,
      mediaFiles,
    };

    try {
      const report = await provider.analyzeSubmission(sub);
      const actualFailed = report.ruleResults
        .filter((r) => r.verdict === 'FAIL')
        .map((r) => r.ruleId);
      const attentionCount = report.ruleResults.filter(
        (r) => r.verdict === 'NEEDS_HUMAN_ATTENTION'
      ).length;

      const isFalseFail = c.expectedOverall === 'ELIGIBLE' && report.overall === 'AI_FAILED';
      const isFalsePass = c.expectedOverall === 'AI_FAILED' && report.overall === 'ELIGIBLE';
      const hardRuleCorrect = !isFalseFail && !isFalsePass;

      results.push({
        file: c.file,
        description: c.description,
        expectedOverall: c.expectedOverall,
        aiOverall: report.overall,
        expectedFailedRules: c.expectedFailedRules,
        actualFailedRules: actualFailed,
        hardRuleCorrect,
        isFalseFail,
        isFalsePass,
        attentionCount,
        latencyMs: report.latencyMs,
        costUsd: report.costUsd,
      });
    } catch (err) {
      results.push({
        file: c.file,
        description: c.description,
        expectedOverall: c.expectedOverall,
        aiOverall: 'AI_UNAVAILABLE',
        expectedFailedRules: c.expectedFailedRules,
        actualFailedRules: [],
        hardRuleCorrect: false,
        isFalseFail: false,
        isFalsePass: false,
        attentionCount: 0,
        latencyMs: 0,
        costUsd: 0,
        error: err instanceof Error ? err.message : String(err),
      });
    }

    // Small delay between Gemini API calls to respect rate limits
    if (provider.name === 'gemini' && i < cases.length - 1) {
      await new Promise((r) => setTimeout(r, 1200));
    }
  }

  const totalCases = results.length;
  const correctCount = results.filter((r) => r.hardRuleCorrect).length;
  const falseFails = results.filter((r) => r.isFalseFail).length;
  const falsePasses = results.filter((r) => r.isFalsePass).length;
  const totalAttentionItems = results.reduce((s, r) => s + r.attentionCount, 0);
  const totalLatency = results.reduce((s, r) => s + r.latencyMs, 0);
  const totalCostUsd = Number(results.reduce((s, r) => s + r.costUsd, 0).toFixed(6));

  const summary: EvalRunSummary = {
    ranAt: new Date().toISOString(),
    provider: provider.name,
    model: provider.name === 'gemini' ? env.geminiModel : 'mock-provider-v1',
    totalCases,
    hardRuleAccuracyPct: totalCases ? Number(((correctCount / totalCases) * 100).toFixed(1)) : 0,
    falseFails,
    falsePasses,
    totalAttentionItems,
    avgLatencyMs: totalCases ? Math.round(totalLatency / totalCases) : 0,
    totalCostUsd,
    avgCostUsd: totalCases ? Number((totalCostUsd / totalCases).toFixed(6)) : 0,
    rows: results,
  };

  await prisma.appConfig.upsert({
    where: { key: 'last_eval_run' },
    update: { value: JSON.stringify(summary) },
    create: { key: 'last_eval_run', value: JSON.stringify(summary) },
  });

  return summary;
}

export async function getLastEvalRun(): Promise<EvalRunSummary | null> {
  const row = await prisma.appConfig.findUnique({ where: { key: 'last_eval_run' } });
  if (!row) return null;
  try {
    return JSON.parse(row.value) as EvalRunSummary;
  } catch {
    return null;
  }
}
