import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

function findServerRoot(): string {
  let dir = __dirname;
  for (let i = 0; i < 6; i++) {
    if (fs.existsSync(path.join(dir, 'rules.yaml')) || fs.existsSync(path.join(dir, 'prisma', 'schema.prisma'))) {
      return dir;
    }
    dir = path.dirname(dir);
  }
  return path.resolve(__dirname, '../..');
}

const serverRoot = findServerRoot();
const repoRoot = path.resolve(serverRoot, '..');

// Load root .env so all workspaces share one single .env file
dotenv.config({ path: path.join(repoRoot, '.env') });

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = 'file:./dev.db';
}

export const env = {
  port: Number(process.env.PORT || 4000),
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || 'http://localhost:5173').replace(/\/+$/, ''),
  databaseUrl: process.env.DATABASE_URL,
  sessionSecret: process.env.SESSION_SECRET || 'adguard-uz-demo-session-secret',
  aiProvider: (process.env.AI_PROVIDER || (process.env.GEMINI_API_KEY ? 'gemini' : 'mock')).toLowerCase() as 'mock' | 'gemini',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  geminiFallbackModel: process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.1-flash-lite',
  geminiThinkingLevel: (process.env.GEMINI_THINKING_LEVEL || 'low').toLowerCase() as 'minimal' | 'low' | 'medium' | 'high',
  lowRiskShortcut: String(process.env.LOW_RISK_SHORTCUT || 'false').toLowerCase() === 'true',
  serverRoot,
  repoRoot,
  // On Railway point this to the mounted volume, e.g. UPLOADS_DIR=/data/uploads
  uploadsDir: process.env.UPLOADS_DIR || path.join(serverRoot, 'uploads'),
  // Built React app (served by the API server in production)
  webDistDir: path.join(repoRoot, 'web', 'dist'),
  isProduction: process.env.NODE_ENV === 'production',
  lawSourcesDir: path.join(repoRoot, 'law_sources'),
  demoAdsDir: path.join(repoRoot, 'demo_ads'),
  rulesYamlPath: path.join(serverRoot, 'rules.yaml'),
  liveRulesYamlPath: path.join(serverRoot, 'live_rules.yaml'),
  promptsDir: path.join(serverRoot, 'src', 'ai', 'prompts'),
  mockLawPath: path.join(serverRoot, 'src', 'data', 'mock_law_DEMO_ONLY.txt'),
};
