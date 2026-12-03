import { env } from './config/env';
import { createApp } from './app';
import { loadLawSourcesIntoDb } from './services/lawLoader';
import { syncRulesYamlToDb } from './services/rulesLoader';
import { normalizeStoredTextsToUzbek } from './services/uzNormalize';
import { prisma } from './db/prisma';

async function bootstrap() {
  // First start on a fresh database (e.g. a new Railway volume): load demo accounts and data once.
  if ((await prisma.user.count()) === 0) {
    console.log('[AdGuard UZ] Empty database — seeding demo data...');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const seed = require('../prisma/seed');
    await seed.main();
  }
  // Review is now two levels (Inspector -> Head): move old L2 items to the Head and switch off the L2 account.
  const movedL2 = await prisma.submission.updateMany({ where: { status: 'L2_REVIEW' }, data: { status: 'HEAD_REVIEW' } });
  // Only Inspector and Head remain: switch off the senior inspector and deputy head accounts.
  await prisma.user.updateMany({ where: { role: { in: ['senior_inspector', 'deputy_head'] } }, data: { active: false } });
  await prisma.delegation.updateMany({ where: { active: true }, data: { active: false } });
  if (movedL2.count) console.log(`[AdGuard UZ] Moved ${movedL2.count} L2 case(s) to the Head`);
  const lawInfo = await loadLawSourcesIntoDb();
  const rulesInfo = await syncRulesYamlToDb();
  try {
    const n = await normalizeStoredTextsToUzbek();
    if (n.alerts || n.results || n.registry) console.log(`[AdGuard UZ] Uzbek text normalization: ${n.alerts} alerts, ${n.results} rule results, ${n.registry} registry entries updated`);
  } catch (e) {
    console.warn('[AdGuard UZ] Uzbek text normalization skipped:', e);
  }
  console.log(
    `[AdGuard UZ] Loaded ${lawInfo.articleCount} law articles (mock=${lawInfo.isMock}) and ${rulesInfo.count} rules (v${rulesInfo.version})`
  );

  const app = createApp();
  app.listen(env.port, () => {
    console.log(
      `[AdGuard UZ] Server running on port ${env.port} (AI_PROVIDER=${env.aiProvider}, MODEL=${env.geminiModel})`
    );
  });
}

bootstrap().catch((err) => {
  console.error('[Bootstrap Error]', err);
  process.exit(1);
});
