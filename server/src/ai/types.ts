export interface EvidenceItem {
  kind: 'box' | 'timestamp' | 'text_span';
  ref: string; // box: "[ymin,xmin,ymax,xmax]" | timestamp: "00:12-00:18" | text_span: "0:42" or matched substring
  box_2d?: [number, number, number, number];
  timestampSec?: number;
  excerpt: string;
}

export interface RuleResultInput {
  ruleId: string;
  section: string;
  title: string;
  kind: 'hard' | 'judgement';
  verdict: 'PASS' | 'FAIL' | 'NEEDS_HUMAN_ATTENTION' | 'NOT_APPLICABLE';
  confidence: number;
  evidence: EvidenceItem[];
  articleNo?: string | null;
  articleQuote?: string | null;
  unverifiedCitation?: boolean;
  explanationUz: string;
  explanationEn: string;
  howToFixUz?: string | null;
  howToFixEn?: string | null;
  warningAreaRatio?: number | null;
}

export interface ExtractionBlock {
  text: string;
  language: string;
  box_2d?: [number, number, number, number];
  timestampSec?: number;
  role?: 'headline' | 'body' | 'warning' | 'label' | 'price' | 'qr' | 'other';
}

export interface ExtractionOutput {
  detected_text_blocks: ExtractionBlock[];
  full_transcript_or_text: string;
  languages_detected: string[];
  detected_brand: string;
  detected_category: string;
  has_advertising_label: boolean;
  advertising_label_text?: string | null;
  people_or_children_shown: string;
  claims_made: string[];
  warnings_found: Array<{
    text: string;
    box_2d?: [number, number, number, number];
    timestampSec?: number;
    legible: boolean;
  }>;
  qr_or_certificate_text?: string | null;
  visual_description: string;
  prompt_injection_detected?: boolean;
}

export interface ComplianceReportOutput {
  provider: 'mock' | 'gemini';
  model: string;
  thinkingLevel: string;
  promptVersion: string;
  rulesVersion: number;
  lawVersion: string;
  overall: 'AI_FAILED' | 'ELIGIBLE' | 'AI_UNAVAILABLE';
  summaryUz: string;
  summaryEn: string;
  extraction?: ExtractionOutput | null;
  ruleResults: RuleResultInput[];
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  rawError?: string | null;
}

export interface SubmissionForAnalysis {
  id: string;
  type: string;
  title: string;
  brand: string;
  category: string;
  languages: string[];
  channels: string[];
  socialPlatform?: string | null;
  socialText?: string | null;
  description?: string | null;
  mediaFiles: Array<{
    id: string;
    originalName: string;
    path: string;
    mime: string;
    sha256: string;
    width?: number | null;
    height?: number | null;
  }>;
}

export interface AIProvider {
  name: 'mock' | 'gemini';
  analyzeSubmission(submission: SubmissionForAnalysis): Promise<ComplianceReportOutput>;
}

const HIGH_RISK_CATEGORIES = new Set([
  'betting_gambling',
  'alcohol_tobacco',
  'medicine_supplements',
  'financial_services',
]);

const MEDIUM_RISK_CATEGORIES = new Set([
  'food_drinks',
  'childrens_goods',
  'real_estate',
  'events_concerts',
]);

export function computeRiskScore(params: {
  category: string;
  needsAttentionCount: number;
  failedCount: number;
  repeatViolator: boolean;
  contested: boolean;
  aiUnavailable?: boolean;
}): number {
  let score = 10;
  if (HIGH_RISK_CATEGORIES.has(params.category)) score += 30;
  else if (MEDIUM_RISK_CATEGORIES.has(params.category)) score += 15;

  score += params.needsAttentionCount * 12;
  score += params.failedCount * 20;
  if (params.repeatViolator) score += 20;
  if (params.contested) score += 15;
  if (params.aiUnavailable) score += 25;

  return Math.min(100, Math.max(0, score));
}
