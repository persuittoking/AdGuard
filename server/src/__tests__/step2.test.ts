import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { createApp } from '../app';
import { prisma } from '../db/prisma';
import { seedBaseUsersAndAgencies } from '../../prisma/seed';

const app = createApp();

describe('Step 2: Agency Submissions, Validation, MockProvider, Resubmit, Contest & Rate Limit', () => {
  let samplePng: Buffer;
  const createdIds: string[] = [];

  beforeAll(async () => {
    await seedBaseUsersAndAgencies();
    samplePng = await sharp({
      create: { width: 400, height: 300, channels: 3, background: { r: 240, g: 245, b: 255 } },
    })
      .png()
      .toBuffer();
  });

  afterAll(async () => {
    if (createdIds.length > 0) {
      await prisma.failedRegistryEntry.deleteMany({ where: { submissionId: { in: createdIds } } });
      await prisma.submission.deleteMany({ where: { id: { in: createdIds } } });
    }
    await prisma.$disconnect();
  });

  async function loginAs(email: string) {
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/login').send({ email, password: 'demo1234' });
    expect(res.status).toBe(200);
    return agent;
  }

  it('rejects a spoofed non-image file uploaded as a banner', async () => {
    const agent = await loginAs('agency@mediapro.uz');
    const fakeFile = Buffer.from('not really a png file at all');

    const res = await agent
      .post('/api/submissions?sync=true')
      .field('type', 'banner')
      .field('title', 'Spoofed Banner')
      .field('brand', 'TestBrand')
      .field('category', 'general')
      .field('languages', JSON.stringify(['uz-Latn']))
      .field('channels', JSON.stringify(['outdoor']))
      .field('declaredAuthorized', 'true')
      .attach('files', fakeFile, 'fake.png');

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/format|file/i);
  });

  it('processes a clean banner -> ELIGIBLE report and auto-transitions to L1_REVIEW', async () => {
    const agent = await loginAs('agency@mediapro.uz');

    const res = await agent
      .post('/api/submissions?sync=true')
      .field('type', 'banner')
      .field('title', 'Clean Cafe Test Banner')
      .field('brand', 'Choyxona Gold')
      .field('category', 'food_drinks')
      .field('languages', JSON.stringify(['uz-Latn']))
      .field('channels', JSON.stringify(['outdoor', 'instagram']))
      .field('declaredAuthorized', 'true')
      .attach('files', samplePng, 'clean.png');

    expect(res.status).toBe(201);
    const sub = res.body.submission;
    createdIds.push(sub.id);

    expect(sub.status).toBe('L1_REVIEW');
    expect(sub.mediaFiles[0].sha256).toHaveLength(64);
    expect(sub.reports[0].overall).toBe('ELIGIBLE');
  });

  it('handles fail test -> AI_FAILED + FailedRegistryEntry + Resubmit v2 + Contest -> L1_REVIEW (CONTESTED)', async () => {
    const agent = await loginAs('agency@mediapro.uz');

    const res = await agent
      .post('/api/submissions?sync=true')
      .field('type', 'banner')
      .field('title', 'Fail Test Gambling Promo')
      .field('brand', 'BetDemo')
      .field('category', 'general')
      .field('languages', JSON.stringify(['uz-Latn']))
      .field('channels', JSON.stringify(['telegram']))
      .field('declaredAuthorized', 'true')
      .attach('files', samplePng, 'fail.png');

    expect(res.status).toBe(201);
    const sub1 = res.body.submission;
    createdIds.push(sub1.id);
    expect(sub1.status).toBe('AI_FAILED');

    const failedEntry = await prisma.failedRegistryEntry.findFirst({
      where: { submissionId: sub1.id },
    });
    expect(failedEntry).not.toBeNull();
    expect(JSON.parse(failedEntry!.brokenArticlesJson)).toContain('Art. 46');

    // Contest v1
    const contestRes = await agent
      .post(`/api/submissions/${sub1.id}/contest`)
      .send({ reason: 'This is a sports merchandise store, not a betting site.' });
    expect(contestRes.status).toBe(200);
    expect(contestRes.body.submission.status).toBe('L1_REVIEW');
    expect(JSON.parse(contestRes.body.submission.tagsJson)).toContain('CONTESTED');

    // Resubmit as v2 linked to sub1
    const v2Res = await agent
      .post('/api/submissions?sync=true')
      .field('type', 'banner')
      .field('title', 'Fixed Clean Banner v2')
      .field('brand', 'SportShop')
      .field('category', 'general')
      .field('languages', JSON.stringify(['uz-Latn']))
      .field('channels', JSON.stringify(['telegram']))
      .field('declaredAuthorized', 'true')
      .field('parentId', sub1.id)
      .attach('files', samplePng, 'v2.png');

    expect(v2Res.status).toBe(201);
    const sub2 = v2Res.body.submission;
    createdIds.push(sub2.id);
    expect(sub2.version).toBe(2);
    expect(sub2.lineageId).toBe(sub1.lineageId);
    expect(sub2.status).toBe('L1_REVIEW');
  });

  it('blocks the 6th submission in the same lineage within 24 hours with 429', async () => {
    const agent = await loginAs('agency@brightads.uz');
    let lastId: string | null = null;

    for (let i = 1; i <= 5; i++) {
      const reqBuilder = agent
        .post('/api/submissions?sync=true')
        .field('type', 'social')
        .field('title', `Rate Limit Attempt ${i}`)
        .field('brand', 'BrightTea')
        .field('category', 'food_drinks')
        .field('languages', JSON.stringify(['uz-Latn']))
        .field('channels', JSON.stringify(['telegram']))
        .field('socialPlatform', 'telegram')
        .field('socialText', `Reklama: BrightTea yangi ta'm #${i}`)
        .field('declaredAuthorized', 'true');
      if (lastId) reqBuilder.field('parentId', lastId);

      const res = await reqBuilder;
      expect(res.status).toBe(201);
      lastId = res.body.submission.id;
      createdIds.push(lastId!);
    }

    // 6th attempt in same lineage must be blocked
    const res6 = await agent
      .post('/api/submissions?sync=true')
      .field('type', 'social')
      .field('title', 'Rate Limit Attempt 6')
      .field('brand', 'BrightTea')
      .field('category', 'food_drinks')
      .field('languages', JSON.stringify(['uz-Latn']))
      .field('channels', JSON.stringify(['telegram']))
      .field('socialPlatform', 'telegram')
      .field('socialText', 'Reklama: BrightTea attempt 6')
      .field('declaredAuthorized', 'true')
      .field('parentId', lastId!);

    expect(res6.status).toBe(429);
    expect(res6.body.error).toMatch(/5 submissions/i);
  });
});
