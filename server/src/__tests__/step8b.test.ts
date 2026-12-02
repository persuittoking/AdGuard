import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app';
import { prisma } from '../db/prisma';
import { seedBaseUsersAndAgencies } from '../../prisma/seed';
import { evaluateBroadcastSlots, BroadcastSlotInput } from '../services/liveMonitorEngine';

const app = createApp();

describe('Step 8b: Live Monitor Time-Window Rules (Asia/Tashkent), Airtime Caps & Confirm -> Failed Registry', () => {
  beforeAll(async () => {
    await seedBaseUsersAndAgencies();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('flags 18:30 energy drink (Art. 37) and 21:00 beer (Art. 39), permits 23:30 beer & 22:30 energy drink, and marks 0% beer as NEEDS_HUMAN_ATTENTION', () => {
    const slots: BroadcastSlotInput[] = [
      // 18:30 Asia/Tashkent = 13:30 UTC -> Energy drink VIOLATION (07:00-22:00)
      {
        channel: 'Milliy TV',
        type: 'TV',
        startTime: new Date('2026-12-02T18:30:00+05:00'),
        durationSec: 30,
        brand: 'TurboVolt Energy',
        category: 'energy_drink',
      },
      // 22:30 Asia/Tashkent -> Energy drink PERMITTED
      {
        channel: 'Milliy TV',
        type: 'TV',
        startTime: new Date('2026-12-02T22:30:00+05:00'),
        durationSec: 30,
        brand: 'TurboVolt Energy',
        category: 'energy_drink',
      },
      // 21:00 Asia/Tashkent -> Beer VIOLATION (only 23:00-07:00 allowed)
      {
        channel: "Zo'r TV",
        type: 'TV',
        startTime: new Date('2026-12-02T21:00:00+05:00'),
        durationSec: 30,
        brand: 'Tashkent Lager',
        category: 'beer_wine',
      },
      // 23:30 Asia/Tashkent -> Beer PERMITTED
      {
        channel: "Zo'r TV",
        type: 'TV',
        startTime: new Date('2026-12-02T23:30:00+05:00'),
        durationSec: 30,
        brand: 'Tashkent Lager',
        category: 'beer_wine',
      },
      // 0% alcohol beer -> ALWAYS NEEDS_HUMAN_ATTENTION, NEVER VIOLATION
      {
        channel: "Zo'r TV",
        type: 'TV',
        startTime: new Date('2026-12-02T20:00:00+05:00'),
        durationSec: 30,
        brand: 'Tashkent Lager 0%',
        category: 'zero_alcohol_beer',
      },
    ];

    const alerts = evaluateBroadcastSlots(slots);
    const energyAlerts = alerts.filter((a) => a.ruleId === 'LIVE-ENERGY-TIME');
    expect(energyAlerts).toHaveLength(1);
    expect(energyAlerts[0].article).toBe('37-modda');

    const beerAlerts = alerts.filter((a) => a.ruleId === 'LIVE-BEER-TIME');
    expect(beerAlerts).toHaveLength(1);
    expect(beerAlerts[0].article).toBe('39-modda');

    const zeroBeerAlerts = alerts.filter((a) => a.ruleId === 'LIVE-ZERO-ALCOHOL');
    expect(zeroBeerAlerts).toHaveLength(1);
    expect(zeroBeerAlerts[0].verdict).toBe('NEEDS_HUMAN_ATTENTION');
  });

  it('flags TV hour > 20% (> 720s) and live-sport interruption outside break (Art. 27), plus radio daily cap > 15%', () => {
    const slots: BroadcastSlotInput[] = [];
    // 5 spots x 160s = 800s (> 720s = 20%) in 19:00 hour on TV
    for (let i = 0; i < 5; i++) {
      slots.push({
        channel: 'Milliy TV',
        type: 'TV',
        startTime: new Date(`2026-12-02T19:${String(i * 10).padStart(2, '0')}:00+05:00`),
        durationSec: 160,
        brand: 'MegaMall',
        category: 'general',
      });
    }
    // Live sport interrupted outside break
    slots.push({
      channel: 'Milliy TV',
      type: 'TV',
      startTime: new Date('2026-12-02T17:20:00+05:00'),
      durationSec: 20,
      brand: 'SportDrink',
      category: 'general',
      programName: 'Superliga Live',
      isLiveSport: true,
      inSportBreak: false,
    });
    // Radio daily > 15% (> 12960s): 20 hours x 700s = 14000s (each hour <= 720s, daily > 12960s)
    for (let h = 0; h < 20; h++) {
      slots.push({
        channel: 'Oriat Dono',
        type: 'radio',
        startTime: new Date(`2026-12-02T${String(h).padStart(2, '0')}:10:00+05:00`),
        durationSec: 700,
        brand: 'RadioShop',
        category: 'general',
      });
    }

    const alerts = evaluateBroadcastSlots(slots);
    expect(alerts.some((a) => a.ruleId === 'LIVE-TV-HOURLY-CAP' && a.article === '27-modda')).toBe(true);
    expect(alerts.some((a) => a.ruleId === 'LIVE-LIVE-SPORT')).toBe(true);
    expect(alerts.some((a) => a.ruleId === 'LIVE-RADIO-DAILY-CAP' && a.article === '28-modda')).toBe(true);
  });

  it('checks online bank post without QR -> NO_CLEARANCE alert, and confirming alert adds FailedRegistryEntry with source=LIVE', async () => {
    const inspector = request.agent(app);
    const login = await inspector
      .post('/api/auth/login')
      .send({ email: 'inspector@committee.uz', password: 'demo1234' });
    expect(login.status).toBe(200);

    const obsRes = await inspector
      .post('/api/live/observations')
      .field('source', 'online')
      .field('channel', 'telegram')
      .field('brand', 'TestDemoBank')
      .field('category', 'financial_services')
      .field('url', 'https://t.me/testdemobank/1')
      .field('textContent', '0% komissiya bilan kredit! Hozir oling!');

    expect(obsRes.status).toBe(201);
    expect(obsRes.body.observation.matchStatus).toBe('NO_CLEARANCE');
    expect(obsRes.body.alerts.length).toBeGreaterThanOrEqual(1);

    const alertId = obsRes.body.alerts[0].id;
    const confirmRes = await inspector
      .patch(`/api/live/alerts/${alertId}`)
      .send({ action: 'CONFIRM', note: 'Confirmed banking violation in test' });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.failedEntry).not.toBeNull();
    expect(confirmRes.body.failedEntry.source).toBe('LIVE');

    // Clean up test records
    await prisma.failedRegistryEntry.delete({ where: { id: confirmRes.body.failedEntry.id } }).catch(() => {});
    await prisma.liveObservation.delete({ where: { id: obsRes.body.observation.id } }).catch(() => {});
  });
});
