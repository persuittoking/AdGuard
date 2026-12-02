import fs from 'fs';
import yaml from 'js-yaml';
import { prisma } from '../db/prisma';
import { env } from '../config/env';

export interface RuleDefinition {
  id: string;
  section: string;
  title: string;
  kind: 'hard' | 'judgement';
  check_by: 'gemini' | 'deterministic' | 'both';
  applies_to_types: string[];
  applies_to_categories: string[];
  applies_to_channels: string[];
  article_hint: string;
  pass_if: string;
  fail_if: string;
  how_to_fix_template: string;
  min_warning_area_ratio?: number | null;
}

interface RulesYamlDoc {
  version: number;
  law_code: string;
  rules: RuleDefinition[];
}

export function readRulesYaml(): RulesYamlDoc {
  const raw = fs.readFileSync(env.rulesYamlPath, 'utf-8');
  return yaml.load(raw) as RulesYamlDoc;
}

export async function syncRulesYamlToDb(): Promise<{ count: number; version: number }> {
  const doc = readRulesYaml();
  const existingVer = await prisma.appConfig.findUnique({ where: { key: 'rules_version' } });
  const version = existingVer ? Number(existingVer.value) : doc.version || 1;

  for (const r of doc.rules) {
    await prisma.rule.upsert({
      where: { ruleCode: r.id },
      update: {
        section: r.section,
        title: r.title,
        kind: r.kind,
        checkBy: r.check_by,
        appliesToTypesJson: JSON.stringify(r.applies_to_types),
        appliesToCategoriesJson: JSON.stringify(r.applies_to_categories),
        appliesToChannelsJson: JSON.stringify(r.applies_to_channels),
        articleHint: String(r.article_hint),
        passIf: r.pass_if,
        failIf: r.fail_if,
        howToFixTemplate: r.how_to_fix_template,
        minWarningAreaRatio: r.min_warning_area_ratio ?? null,
        version,
      },
      create: {
        ruleCode: r.id,
        section: r.section,
        title: r.title,
        kind: r.kind,
        checkBy: r.check_by,
        appliesToTypesJson: JSON.stringify(r.applies_to_types),
        appliesToCategoriesJson: JSON.stringify(r.applies_to_categories),
        appliesToChannelsJson: JSON.stringify(r.applies_to_channels),
        articleHint: String(r.article_hint),
        passIf: r.pass_if,
        failIf: r.fail_if,
        howToFixTemplate: r.how_to_fix_template,
        minWarningAreaRatio: r.min_warning_area_ratio ?? null,
        version,
        active: true,
      },
    });
  }

  if (!existingVer) {
    await prisma.appConfig.create({
      data: { key: 'rules_version', value: String(version) },
    });
  }

  return { count: doc.rules.length, version };
}

export async function getActiveRulesFromDb(): Promise<{ rules: RuleDefinition[]; version: number }> {
  let rows = await prisma.rule.findMany({ where: { active: true }, orderBy: { ruleCode: 'asc' } });
  if (rows.length === 0) {
    await syncRulesYamlToDb();
    rows = await prisma.rule.findMany({ where: { active: true }, orderBy: { ruleCode: 'asc' } });
  }
  const verRow = await prisma.appConfig.findUnique({ where: { key: 'rules_version' } });
  const version = verRow ? Number(verRow.value) : 1;

  return {
    version,
    rules: rows.map((r) => ({
      id: r.ruleCode,
      section: r.section,
      title: r.title,
      kind: r.kind as 'hard' | 'judgement',
      check_by: r.checkBy as 'gemini' | 'deterministic' | 'both',
      applies_to_types: JSON.parse(r.appliesToTypesJson),
      applies_to_categories: JSON.parse(r.appliesToCategoriesJson),
      applies_to_channels: JSON.parse(r.appliesToChannelsJson),
      article_hint: r.articleHint,
      pass_if: r.passIf,
      fail_if: r.failIf,
      how_to_fix_template: r.howToFixTemplate,
      min_warning_area_ratio: r.minWarningAreaRatio,
    })),
  };
}

export function partitionRulesForSubmission(
  rules: RuleDefinition[],
  submission: { type: string; category: string; channels: string[] }
): { applicable: RuleDefinition[]; notApplicable: RuleDefinition[] } {
  const applicable: RuleDefinition[] = [];
  const notApplicable: RuleDefinition[] = [];

  for (const r of rules) {
    const typeMatch =
      r.applies_to_types.includes('all') || r.applies_to_types.includes(submission.type);
    const catMatch =
      r.applies_to_categories.includes('all') ||
      r.applies_to_categories.includes(submission.category);
    const channelMatch =
      r.applies_to_channels.includes('all') ||
      submission.channels.some((ch) => r.applies_to_channels.includes(ch));

    if (typeMatch && catMatch && channelMatch) {
      applicable.push(r);
    } else {
      notApplicable.push(r);
    }
  }

  return { applicable, notApplicable };
}
