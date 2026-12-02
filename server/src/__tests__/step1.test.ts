import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app';
import { prisma } from '../db/prisma';
import { seedBaseUsersAndAgencies } from '../../prisma/seed';

const app = createApp();

describe('Step 1: Auth, RBAC, AuditLog, and Agency Tenant Isolation', () => {
  let mediaProSubId = '';

  beforeAll(async () => {
    const { agencies, users } = await seedBaseUsersAndAgencies();
    const now = new Date();
    const retentionUntil = new Date(now);
    retentionUntil.setFullYear(retentionUntil.getFullYear() + 3);

    const sub = await prisma.submission.create({
      data: {
        agencyId: agencies['Media Pro'].id,
        createdById: users['agency@mediapro.uz'].id,
        lineageId: 'test-lineage-step1',
        version: 1,
        type: 'banner',
        title: 'Step 1 Isolation Test Banner',
        brand: 'Choyxona Gold',
        category: 'food_drinks',
        languagesJson: JSON.stringify(['uz-Latn']),
        channelsJson: JSON.stringify(['outdoor']),
        declaredAuthorized: true,
        status: 'L1_REVIEW',
        retentionUntil,
      },
    });
    mediaProSubId = sub.id;
  });

  afterAll(async () => {
    if (mediaProSubId) {
      await prisma.submission.delete({ where: { id: mediaProSubId } }).catch(() => {});
    }
    await prisma.$disconnect();
  });

  it('rejects wrong password with 401 and logs audit event', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'agency@mediapro.uz', password: 'wrongpassword' });

    expect(res.status).toBe(401);
    const audit = await prisma.auditLog.findFirst({
      where: { action: 'LOGIN_FAILED', actorEmail: 'agency@mediapro.uz' },
      orderBy: { createdAt: 'desc' },
    });
    expect(audit).not.toBeNull();
  });

  it('allows agency 1 to read its own submission', async () => {
    const agent = request.agent(app);
    const loginRes = await agent
      .post('/api/auth/login')
      .send({ email: 'agency@mediapro.uz', password: 'demo1234' });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.role).toBe('agency_user');

    const getRes = await agent.get(`/api/submissions/${mediaProSubId}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.submission.id).toBe(mediaProSubId);
  });

  it('returns 404 when agency 2 tries to read agency 1 submission', async () => {
    const agent2 = request.agent(app);
    const loginRes = await agent2
      .post('/api/auth/login')
      .send({ email: 'agency@reklamaplus.uz', password: 'demo1234' });
    expect(loginRes.status).toBe(200);

    const getRes = await agent2.get(`/api/submissions/${mediaProSubId}`);
    expect(getRes.status).toBe(404);

    const listRes = await agent2.get('/api/submissions');
    expect(listRes.status).toBe(200);
    const found = listRes.body.submissions.find((s: { id: string }) => s.id === mediaProSubId);
    expect(found).toBeUndefined();
  });

  it('blocks system_admin from reviewing submissions with 403', async () => {
    const sysAgent = request.agent(app);
    await sysAgent
      .post('/api/auth/login')
      .send({ email: 'sysadmin@committee.uz', password: 'demo1234' });

    const res = await sysAgent.get(`/api/submissions/${mediaProSubId}`);
    expect(res.status).toBe(403);
  });
});
