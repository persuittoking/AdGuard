import fs from 'fs';
import path from 'path';
import { prisma } from '../db/prisma';
import { env } from '../config/env';

export interface ParsedArticle {
  articleNo: string;
  title: string;
  text: string;
}

export interface ParsedLawFile {
  lawCode: string;
  lawTitle: string;
  sourceUrl: string;
  versionDate: string;
  language: 'uz' | 'ru';
  articles: ParsedArticle[];
}

/**
 * Normalize Uzbek/Latin text for verbatim citation verification:
 * collapses whitespace, normalizes all apostrophe variants (ʻ ʼ ‘ ’ ' ` ´) and quotes, lowercases.
 */
export function normalizeForCitationMatch(input: string): string {
  return input
    .toLowerCase()
    .replace(/[\u02BB\u02BC\u2018\u2019\u0060\u00B4\u2032']/g, "'")
    .replace(/[«»""„‟]/g, '"')
    .replace(/[—–−]/g, '-')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseLawText(raw: string, filename: string): ParsedLawFile {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  let sourceUrl = 'https://lex.uz';
  let versionDate = new Date().toISOString().slice(0, 10);

  for (const line of lines.slice(0, 10)) {
    const srcMatch = line.match(/^Source:\s*(.+)$/i);
    if (srcMatch) sourceUrl = srcMatch[1].trim();
    const dlMatch = line.match(/^Downloaded:\s*(.+)$/i);
    if (dlMatch) versionDate = dlMatch[1].trim();
  }

  const isRu = /_ru\.txt$/i.test(filename) || /\bСтатья\s+1\./.test(raw);
  const language: 'uz' | 'ru' = isRu ? 'ru' : 'uz';
  const baseName = path.basename(filename, '.txt').replace(/_(uz|ru)$/i, '');
  const lawCode = /reklama/i.test(baseName) ? 'ORQ-776' : baseName.toUpperCase();
  const lawTitle =
    lawCode === 'ORQ-776'
      ? "O'zbekiston Respublikasining \"Reklama to'g'risida\"gi Qonuni (O'RQ-776)"
      : baseName;

  const headingRegex = isRu
    ? /^Статья\s+(\d+(?:-\d+)?)\.\s*(.*)$/
    : /^(\d+(?:-\d+)?)-modda\.\s*(.*)$/i;

  const articles: ParsedArticle[] = [];
  let current: ParsedArticle | null = null;
  const bodyLines: string[] = [];

  const flush = () => {
    if (current) {
      current.text = bodyLines.join('\n').trim();
      articles.push(current);
      bodyLines.length = 0;
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    const match = trimmed.match(headingRegex);
    if (match) {
      flush();
      current = {
        articleNo: match[1],
        title: (match[2] || '').trim(),
        text: '',
      };
      bodyLines.push(trimmed);
    } else if (current) {
      if (trimmed) {
        bodyLines.push(trimmed);
      }
    }
  }
  flush();

  return { lawCode, lawTitle, sourceUrl, versionDate, language, articles };
}

export async function loadLawSourcesIntoDb(): Promise<{
  articleCount: number;
  isMock: boolean;
  lawVersion: string;
}> {
  const dir = env.lawSourcesDir;
  let txtFiles: string[] = [];
  if (fs.existsSync(dir)) {
    txtFiles = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.txt') && !f.toLowerCase().includes('mock_law_demo_only'));
  }

  if (txtFiles.length === 0) {
    // Fallback to mock law file and flag isMock = true (triggers red banner)
    const mockPath = env.mockLawPath;
    const raw = fs.readFileSync(mockPath, 'utf-8');
    const parsed = parseLawText(raw, 'mock_law_DEMO_ONLY.txt');
    await prisma.lawArticle.deleteMany({});
    for (const art of parsed.articles) {
      await prisma.lawArticle.create({
        data: {
          lawCode: 'MOCK-DEMO',
          lawTitle: 'DEMO LAW DATA — NOT OFFICIAL TEXT',
          articleNo: art.articleNo,
          title: art.title,
          textUz: art.text,
          textRu: null,
          sourceUrl: parsed.sourceUrl,
          versionDate: parsed.versionDate,
          isMock: true,
        },
      });
    }
    return { articleCount: parsed.articles.length, isMock: true, lawVersion: 'MOCK-DEMO' };
  }

  // Group files by lawCode (Uzbek authoritative, Russian display-only)
  const grouped = new Map<
    string,
    { uz?: ParsedLawFile; ru?: ParsedLawFile }
  >();

  for (const fname of txtFiles) {
    const fullPath = path.join(dir, fname);
    const raw = fs.readFileSync(fullPath, 'utf-8');
    const parsed = parseLawText(raw, fname);
    const entry = grouped.get(parsed.lawCode) || {};
    if (parsed.language === 'uz') entry.uz = parsed;
    else entry.ru = parsed;
    grouped.set(parsed.lawCode, entry);
  }

  // Clear any old mock rows when real laws are loaded
  await prisma.lawArticle.deleteMany({ where: { isMock: true } });

  let totalUpserted = 0;
  let versionDate = new Date().toISOString().slice(0, 10);

  for (const [lawCode, pair] of grouped.entries()) {
    const primary = pair.uz || pair.ru;
    if (!primary) continue;
    versionDate = primary.versionDate;

    const ruMap = new Map<string, ParsedArticle>();
    if (pair.ru) {
      for (const a of pair.ru.articles) ruMap.set(a.articleNo, a);
    }

    for (const art of primary.articles) {
      const ruArt = ruMap.get(art.articleNo);
      await prisma.lawArticle.upsert({
        where: { lawCode_articleNo: { lawCode, articleNo: art.articleNo } },
        update: {
          lawTitle: primary.lawTitle,
          title: art.title,
          textUz: art.text,
          textRu: ruArt?.text ?? null,
          sourceUrl: primary.sourceUrl,
          versionDate: primary.versionDate,
          isMock: false,
        },
        create: {
          lawCode,
          lawTitle: primary.lawTitle,
          articleNo: art.articleNo,
          title: art.title,
          textUz: art.text,
          textRu: ruArt?.text ?? null,
          sourceUrl: primary.sourceUrl,
          versionDate: primary.versionDate,
          isMock: false,
        },
      });
      totalUpserted++;
    }
  }

  await prisma.appConfig.upsert({
    where: { key: 'law_version' },
    update: { value: `ORQ-776 (${versionDate})` },
    create: { key: 'law_version', value: `ORQ-776 (${versionDate})` },
  });

  return { articleCount: totalUpserted, isMock: false, lawVersion: `ORQ-776 (${versionDate})` };
}

export async function getAuthoritativeUzbekLawArticles() {
  let articles = await prisma.lawArticle.findMany({
    orderBy: [{ lawCode: 'asc' }, { articleNo: 'asc' }],
  });
  if (articles.length === 0) {
    await loadLawSourcesIntoDb();
    articles = await prisma.lawArticle.findMany({
      orderBy: [{ lawCode: 'asc' }, { articleNo: 'asc' }],
    });
  }
  return articles;
}

export function buildFullLawContextText(
  articles: Array<{ articleNo: string; textUz: string }>
): string {
  // Exclude financial sanction articles 47 and 49 from AI context so AI never cites/proposes fines
  return articles
    .filter((a) => a.articleNo !== '47' && a.articleNo !== '49')
    .map((a) => a.textUz)
    .join('\n\n');
}

/**
 * Citation Guard: verifies that `quote` literally appears in the authoritative Uzbek law text
 * after normalizing whitespace, quotes, and Uzbek apostrophe variants.
 */
export function verifyVerbatimUzbekCitation(
  quote: string | null | undefined,
  articleNo: string | null | undefined,
  articles: Array<{ articleNo: string; textUz: string }>
): boolean {
  if (!quote) return false;
  const normQuote = normalizeForCitationMatch(quote);
  // Require meaningful quote length (avoid trivial 1-word matches)
  if (normQuote.length < 15) return false;

  // If articleNo is specified, check that article first
  if (articleNo) {
    const cleanNo = String(articleNo).replace(/[^\d-]/g, '');
    const matching = articles.find((a) => a.articleNo === cleanNo);
    if (matching) {
      const normArticle = normalizeForCitationMatch(matching.textUz);
      if (normArticle.includes(normQuote)) return true;
    }
  }

  // Fall back to searching all authoritative Uzbek articles (excluding sanctions 47/49)
  for (const a of articles) {
    if (a.articleNo === '47' || a.articleNo === '49') continue;
    if (normalizeForCitationMatch(a.textUz).includes(normQuote)) {
      return true;
    }
  }
  return false;
}
