import fs from 'fs';
import path from 'path';
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import { env } from './config/env';
import { attachUser } from './middleware/auth';
import { authRouter } from './routes/auth';
import { submissionsRouter } from './routes/submissions';
import { officialsRouter } from './routes/officials';
import { verifyRouter } from './routes/verify';
import { adminRouter } from './routes/admin';
import { liveMonitorRouter } from './routes/liveMonitor';
import { liveNowRouter } from './routes/liveNow';
import { registerGeminiProvider } from './ai/runner';
import { GeminiProvider } from './ai/geminiProvider';
import { prisma } from './db/prisma';

registerGeminiProvider(new GeminiProvider());

export function createApp() {
  const app = express();
  app.set('trust proxy', 1); // behind Railway's HTTPS proxy

  if (!fs.existsSync(env.uploadsDir)) {
    fs.mkdirSync(env.uploadsDir, { recursive: true });
  }

  const allowedOrigins = new Set([
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    env.publicBaseUrl,
  ]);
  try {
    allowedOrigins.add(new URL(env.publicBaseUrl).origin);
  } catch {
    // ignore malformed URL
  }
  const lanOriginRegex =
    /^https?:\/\/(192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d+)?$/;

  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || allowedOrigins.has(origin) || lanOriginRegex.test(origin)) {
          return cb(null, true);
        }
        return cb(null, false);
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  app.use(attachUser);

  app.use('/uploads', express.static(env.uploadsDir));

  app.get('/api/health', async (_req, res) => {
    const lawCount = await prisma.lawArticle.count().catch(() => 0);
    const mockLawCount = await prisma.lawArticle.count({ where: { isMock: true } }).catch(() => 0);
    const lawIsMock = lawCount === 0 || mockLawCount > 0;
    res.json({
      status: 'ok',
      aiProvider: env.aiProvider,
      geminiModel: env.geminiModel,
      lawArticlesLoaded: lawCount,
      lawIsMock,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRouter);
  // Public: full text of Law O'RQ-776 for the side panel in the agency form
  app.get('/api/law-articles', async (_req, res, next) => {
    try {
      const rows = await prisma.lawArticle.findMany({ select: { articleNo: true, title: true, textUz: true } });
      const n = (a: string) => parseFloat(a.replace('-', '.')) || 0;
      res.json({ articles: rows.sort((a, b) => n(a.articleNo) - n(b.articleNo)) });
    } catch (err) {
      next(err);
    }
  });
  app.use('/api/submissions', submissionsRouter);
  app.use('/api/officials', officialsRouter);
  app.use('/api/verify', verifyRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/live/now', liveNowRouter);
  app.use('/api/live', liveMonitorRouter);

  // Production: serve the built web app from the same server (one Railway service, one URL)
  if (fs.existsSync(path.join(env.webDistDir, 'index.html'))) {
    app.use(express.static(env.webDistDir, { index: false, maxAge: '1h' }));
    app.get(/^\/(?!api\/|uploads\/).*/, (_req, res) => {
      res.sendFile(path.join(env.webDistDir, 'index.html'));
    });
  }

  // Global error handler
  app.use((err: Error & { status?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = err.status || 500;
    if (process.env.NODE_ENV !== 'test') {
      console.error('[Server Error]', err);
    }
    res.status(status).json({
      error: status === 500 ? 'Serverda xatolik yuz berdi. Qayta urinib ko‘ring.' : err.message,
    });
  });

  return app;
}
