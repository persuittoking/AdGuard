import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { prisma } from '../db/prisma';

export const SESSION_COOKIE_NAME = 'adguard_session';

export const ROLES = [
  'agency_user',
  'agency_admin',
  'inspector',
  'senior_inspector',
  'head',
  'deputy_head',
  'system_admin',
] as const;

export type UserRole = (typeof ROLES)[number];

export const AGENCY_ROLES: UserRole[] = ['agency_user', 'agency_admin'];
export const OFFICIAL_ROLES: UserRole[] = ['inspector', 'senior_inspector', 'head', 'deputy_head'];

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  agencyId: string | null;
  agencyName: string | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export async function createSession(userId: string): Promise<{ rawToken: string; expiresAt: Date }> {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days
  await prisma.session.create({
    data: {
      tokenHash,
      userId,
      expiresAt,
    },
  });
  return { rawToken, expiresAt };
}

export async function attachUser(req: Request, _res: Response, next: NextFunction) {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (!rawToken || typeof rawToken !== 'string') {
      return next();
    }
    const tokenHash = hashToken(rawToken);
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: { user: { include: { agency: true } } },
    });
    if (!session || session.expiresAt < new Date() || !session.user.active) {
      if (session) {
        await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
      }
      return next();
    }
    req.user = {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
      role: session.user.role as UserRole,
      agencyId: session.user.agencyId,
      agencyName: session.user.agency?.name ?? null,
    };
    return next();
  } catch (err) {
    return next(err);
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  return next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions for this action' });
    }
    return next();
  };
}

export function isAgencyRole(role: string): boolean {
  return AGENCY_ROLES.includes(role as UserRole);
}

export function isOfficialRole(role: string): boolean {
  return OFFICIAL_ROLES.includes(role as UserRole);
}
