import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../db/prisma';
import {
  createSession,
  hashToken,
  requireAuth,
  SESSION_COOKIE_NAME,
} from '../middleware/auth';
import { writeAuditLog } from '../services/audit';

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: process.env.NODE_ENV === 'test' ? 1000 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Juda ko‘p urinish. Bir daqiqadan so‘ng qayta urinib ko‘ring.' },
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

authRouter.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Email va parolni to‘g‘ri kiriting' });
    }
    const email = parsed.data.email.trim().toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email },
      include: { agency: true },
    });

    if (!user || !user.active) {
      await writeAuditLog({
        actorEmail: email,
        action: 'LOGIN_FAILED',
        entityType: 'Auth',
        details: { reason: 'user_not_found_or_inactive' },
        ipAddress: req.ip,
      });
      return res.status(401).json({ error: 'Email yoki parol noto‘g‘ri' });
    }

    const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!valid) {
      await writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: 'LOGIN_FAILED',
        entityType: 'Auth',
        details: { reason: 'invalid_password' },
        ipAddress: req.ip,
      });
      return res.status(401).json({ error: 'Email yoki parol noto‘g‘ri' });
    }

    const { rawToken, expiresAt } = await createSession(user.id);
    res.cookie(SESSION_COOKIE_NAME, rawToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: false, // localhost HTTP demo
      expires: expiresAt,
      path: '/',
    });

    await writeAuditLog({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'LOGIN_SUCCESS',
      entityType: 'User',
      entityId: user.id,
      ipAddress: req.ip,
    });

    return res.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        agencyId: user.agencyId,
        agencyName: user.agency?.name ?? null,
      },
    });
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/logout', requireAuth, async (req, res, next) => {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (rawToken) {
      await prisma.session.deleteMany({ where: { tokenHash: hashToken(rawToken) } });
    }
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    await writeAuditLog({
      actorId: req.user?.id,
      actorEmail: req.user?.email,
      actorRole: req.user?.role,
      action: 'LOGOUT',
      entityType: 'User',
      entityId: req.user?.id,
      ipAddress: req.ip,
    });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

authRouter.get('/me', async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'Tizimga kirilmagan' });
    }
    let activeDelegation = null;
    if (req.user.role === 'deputy_head' || req.user.role === 'head') {
      const now = new Date();
      activeDelegation = await prisma.delegation.findFirst({
        where: {
          active: true,
          fromDate: { lte: now },
          toDate: { gte: now },
          ...(req.user.role === 'deputy_head' ? { deputyId: req.user.id } : { headId: req.user.id }),
        },
        include: {
          head: { select: { id: true, name: true, email: true } },
          deputy: { select: { id: true, name: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
      });
    }
    return res.json({
      user: req.user,
      activeDelegation,
    });
  } catch (err) {
    return next(err);
  }
});

authRouter.get('/demo-accounts', async (_req, res, next) => {
  try {
    const users = await prisma.user.findMany({
      where: { active: true },
      include: { agency: { select: { name: true } } },
      orderBy: [{ role: 'asc' }, { email: 'asc' }],
    });
    return res.json({
      accounts: users.map((u) => ({
        email: u.email,
        name: u.name,
        role: u.role,
        agencyName: u.agency?.name ?? null,
      })),
    });
  } catch (err) {
    return next(err);
  }
});
