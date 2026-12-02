import fs from 'fs';
import path from 'path';
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app';
import { prisma } from '../db/prisma';
import { env } from '../config/env';
import { seedBaseUsersAndAgencies } from '../../prisma/seed';
import { detectMimeByMagicBytes, isMimeAllowedForType } from '../utils/fileValidation';
import { loadDemoLabelsCsv } from '../services/evalRunner';

const app = createApp();

describe('Step 6 & Step 8: Demo Ads Eval Runner & Video/Audio Validation', () => {
  beforeAll(async () => {
    await seedBaseUsersAndAgencies();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('has all 11 generated synthetic demo_ads files and labels.csv present', () => {
    const cases = loadDemoLabelsCsv();
    expect(cases.length).toBeGreaterThanOrEqual(11);
    for (const c of cases) {
      expect(fs.existsSync(path.join(env.demoAdsDir, c.file))).toBe(true);
    }
  });

  it('runs /api/admin/eval/run and persists last_eval_run for instant reload', async () => {
    const sysadmin = request.agent(app);
    const login = await sysadmin
      .post('/api/auth/login')
      .send({ email: 'sysadmin@committee.uz', password: 'demo1234' });
    expect(login.status).toBe(200);

    const runRes = await sysadmin.post('/api/admin/eval/run');
    expect(runRes.status).toBe(200);
    expect(runRes.body.lastRun.totalCases).toBeGreaterThanOrEqual(11);

    const getRes = await sysadmin.get('/api/admin/eval');
    expect(getRes.status).toBe(200);
    expect(getRes.body.lastRun).not.toBeNull();
    expect(getRes.body.lastRun.totalCases).toBe(runRes.body.lastRun.totalCases);
  });

  it('validates MP4, MP3, and WAV magic bytes for beta video/audio submissions', () => {
    // MP4 ftyp header
    const mp4Buf = Buffer.from([0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
    expect(detectMimeByMagicBytes(mp4Buf)).toBe('video/mp4');
    expect(isMimeAllowedForType('video', 'video/mp4')).toBe(true);
    expect(isMimeAllowedForType('banner', 'video/mp4')).toBe(false);

    // MP3 ID3 header
    const mp3Buf = Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
    expect(detectMimeByMagicBytes(mp3Buf)).toBe('audio/mpeg');
    expect(isMimeAllowedForType('audio', 'audio/mpeg')).toBe(true);

    // WAV RIFF....WAVE header
    const wavBuf = Buffer.from('RIFF1234WAVEfmt ', 'ascii');
    expect(detectMimeByMagicBytes(wavBuf)).toBe('audio/wav');
    expect(isMimeAllowedForType('audio', 'audio/wav')).toBe(true);
  });
});
