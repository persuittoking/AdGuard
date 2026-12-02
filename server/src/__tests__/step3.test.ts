import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { createApp } from '../app';
import { prisma } from '../db/prisma';
import { seedBaseUsersAndAgencies } from '../../prisma/seed';

const app = createApp();

describe('Step 3: State Machine, Checklist Enforcement, Separation of Duties, Delegation & /verify', () => {
  let cleanPng: Buffer;
  let editedPng: Buffer;
  const createdSubIds: string[] = [];
  const createdDelIds: string[] = [];

  beforeAll(async () => {
    await seedBaseUsersAndAgencies();
    cleanPng = await sharp({
      create: { width: 400, height: 300, channels: 3, background: { r: 220, g: 240, b: 255 } },
    })
      .png()
      .toBuffer();
    editedPng = await sharp({
      create: { width: 400, height: 300, channels: 3, background: { r: 255, g: 200, b: 200 } },
    })
      .png()
      .toBuffer();
  });

  afterAll(async () => {
    if (createdDelIds.length) {
      await prisma.delegation.deleteMany({ where: { id: { in: createdDelIds } } });
    }
    if (createdSubIds.length) {
      await prisma.certificate.deleteMany({ where: { submissionId: { in: createdSubIds } } });
      await prisma.failedRegistryEntry.deleteMany({ where: { submissionId: { in: createdSubIds } } });
      await prisma.reviewStep.deleteMany({ where: { submissionId: { in: createdSubIds } } });
      await prisma.submission.deleteMany({ where: { id: { in: createdSubIds } } });
    }
    await prisma.$disconnect();
  });

  async function loginAs(email: string) {
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/login').send({ email, password: 'demo1234' });
    expect(res.status).toBe(200);
    return agent;
  }

  async function submitBanner(title: string) {
    const agency = await loginAs('agency@mediapro.uz');
    const res = await agency
      .post('/api/submissions?sync=true')
      .field('type', 'banner')
      .field('title', title)
      .field('brand', 'Navruz Cafe')
      .field('category', 'food_drinks')
      .field('languages', JSON.stringify(['uz-Latn']))
      .field('channels', JSON.stringify(['outdoor']))
      .field('declaredAuthorized', 'true')
      .attach('files', cleanPng, 'ad.png');
    expect(res.status).toBe(201);
    createdSubIds.push(res.body.submission.id);
    return res.body.submission;
  }

  it('blocks incomplete checklist and amber items without notes, blocks illegal transitions with 409, and completes L1 -> L2 -> Head -> Certificate -> /verify', async () => {
    const sub = await submitBanner('Step 3 Warn Full Flow');
    expect(sub.status).toBe('L1_REVIEW');

    const inspector = await loginAs('inspector@committee.uz');
    const senior = await loginAs('senior@committee.uz');
    const head = await loginAs('head@committee.uz');

    // Illegal transition: Senior tries to act while in L1_REVIEW -> 409
    const wrongLevel = await senior
      .post(`/api/officials/cases/${sub.id}/decide`)
      .send({ decision: 'FORWARD', checklist: [] });
    expect(wrongLevel.status).toBe(409);

    // Illegal transition: Inspector tries CLEAR -> 409
    const illegalClear = await inspector
      .post(`/api/officials/cases/${sub.id}/decide`)
      .send({ decision: 'CLEAR', checklist: [] });
    expect(illegalClear.status).toBe(409);

    // Fetch checklist
    const caseRes = await inspector.get(`/api/officials/cases/${sub.id}`);
    expect(caseRes.status).toBe(200);
    const checklist = caseRes.body.checklist;
    expect(checklist.length).toBeGreaterThan(2);

    // Incomplete checklist -> 400
    const incompleteRes = await inspector
      .post(`/api/officials/cases/${sub.id}/decide`)
      .send({ decision: 'FORWARD', checklist });
    expect(incompleteRes.status).toBe(400);

    // Ticked all, but amber item missing note -> 400
    const tickedNoNote = checklist.map((c: any) => ({ ...c, checked: true, note: '' }));
    const missingNoteRes = await inspector
      .post(`/api/officials/cases/${sub.id}/decide`)
      .send({ decision: 'FORWARD', checklist: tickedNoNote });
    expect(missingNoteRes.status).toBe(400);

    // Ticked all + written notes on amber items -> L2_REVIEW
    const completedChecklist = checklist.map((c: any) => ({
      ...c,
      checked: true,
      note: c.requiresNote ? 'Checked claim documentation, acceptable for review' : '',
    }));
    const l1Forward = await inspector
      .post(`/api/officials/cases/${sub.id}/decide`)
      .send({ decision: 'FORWARD', checklist: completedChecklist, comment: 'Looks good at L1' });
    expect(l1Forward.status).toBe(200);
    expect(l1Forward.body.submission.status).toBe('L2_REVIEW');

    // L2 forwards -> HEAD_REVIEW
    const l2Forward = await senior
      .post(`/api/officials/cases/${sub.id}/decide`)
      .send({ decision: 'FORWARD', checklist: completedChecklist, comment: 'Verified at L2' });
    expect(l2Forward.status).toBe(200);
    expect(l2Forward.body.submission.status).toBe('HEAD_REVIEW');

    // Head clears -> CLEARED + Certificate
    const headClear = await head
      .post(`/api/officials/cases/${sub.id}/decide`)
      .send({ decision: 'CLEAR', checklist: completedChecklist, comment: 'Final approval granted' });
    expect(headClear.status).toBe(200);
    expect(headClear.body.submission.status).toBe('CLEARED');
    const certNumber = headClear.body.certificate.number;
    expect(certNumber).toMatch(/^AG-UZ-\d{4}-\d{6}$/);

    // Public /verify by certificate number
    const verifyNum = await request(app).get(`/api/verify?c=${certNumber}`);
    expect(verifyNum.status).toBe(200);
    expect(verifyNum.body.matched).toBe(true);

    // Public /verify/file with exact PNG -> matched true
    const verifyGoodFile = await request(app)
      .post('/api/verify/file')
      .field('certificateNo', certNumber)
      .attach('file', cleanPng, 'ad.png');
    expect(verifyGoodFile.status).toBe(200);
    expect(verifyGoodFile.body.matched).toBe(true);

    // Public /verify/file with edited PNG -> matched false
    const verifyEditedFile = await request(app)
      .post('/api/verify/file')
      .field('certificateNo', certNumber)
      .attach('file', editedPng, 'edited.png');
    expect(verifyEditedFile.status).toBe(200);
    expect(verifyEditedFile.body.matched).toBe(false);
  });

  it('enforces Deputy Head delegation and Return requires failed items + reason', async () => {
    const sub = await submitBanner('Step 3 Delegation Case');
    const inspector = await loginAs('inspector@committee.uz');
    const deputy = await loginAs('deputy@committee.uz');
    const head = await loginAs('head@committee.uz');

    const caseRes = await inspector.get(`/api/officials/cases/${sub.id}`);
    const completedChecklist = caseRes.body.checklist.map((c: any) => ({
      ...c,
      checked: true,
      note: c.requiresNote ? 'Verified' : '',
    }));

    // Return without failedItems -> 400
    const badReturn = await inspector
      .post(`/api/officials/cases/${sub.id}/decide`)
      .send({ decision: 'RETURN', failedItems: [], comment: 'Needs fix' });
    expect(badReturn.status).toBe(400);

    // Escalate straight to HEAD_REVIEW
    const escRes = await inspector
      .post(`/api/officials/cases/${sub.id}/decide`)
      .send({ decision: 'ESCALATE', checklist: completedChecklist, comment: 'Escalating for urgent check' });
    expect(escRes.status).toBe(200);
    expect(escRes.body.submission.status).toBe('HEAD_REVIEW');

    // Ensure no active delegations for deputy
    await prisma.delegation.updateMany({ where: { active: true }, data: { active: false } });

    // Deputy tries CLEAR without delegation -> 409
    const unauthClear = await deputy
      .post(`/api/officials/cases/${sub.id}/decide`)
      .send({ decision: 'CLEAR', checklist: completedChecklist });
    expect(unauthClear.status).toBe(409);

    // Head delegates to Deputy
    const depUser = await prisma.user.findUnique({ where: { email: 'deputy@committee.uz' } });
    const today = new Date().toISOString().slice(0, 10);
    const delRes = await head.post('/api/officials/delegations').send({
      deputyId: depUser!.id,
      fromDate: today,
      toDate: today,
      reason: 'Delegation test',
    });
    expect(delRes.status).toBe(201);
    createdDelIds.push(delRes.body.delegation.id);

    // Now Deputy can CLEAR and delegatedFromId is recorded!
    const depClear = await deputy
      .post(`/api/officials/cases/${sub.id}/decide`)
      .send({ decision: 'CLEAR', checklist: completedChecklist, comment: 'Approved under delegation' });
    expect(depClear.status).toBe(200);
    expect(depClear.body.submission.status).toBe('CLEARED');
    expect(depClear.body.certificate.delegatedFromId).toBeTruthy();
  });
});
