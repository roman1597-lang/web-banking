// POST /api/transfers (spec `createTransfer`, rows 5a-5c; D4, D10): one
// success, then each rule. 401 is left to account.test.ts (same middleware).
import request = require('supertest');
import { describe, expect, it } from '@jest/globals';
import type { Express } from 'express';
import { expectError, postSignUp, postVerify, validBody } from './helpers';
import { cookieValue, loggedIn } from './session';

const receiver = 'noa@example.com';

/** Signs up and verifies `email` in `app`; returns its access cookie. */
async function addVerified(app: Express, mailer: { sent: { to: string; code: string }[] }, email: string) {
  expect((await postSignUp(app, { ...validBody, email })).status).toBe(201);
  const code = mailer.sent.filter((m) => m.to === email).at(-1)?.code ?? '';
  const res = await postVerify(app, { email, passcode: code, password: validBody.password });
  expect(res.status).toBe(200);
  return cookieValue(res, 'access_token');
}

const send = (app: Express, access: string, body: object) =>
  request(app).post('/api/transfers').set('Cookie', `access_token=${access}`).send(body);
const account = async (app: Express, access: string) =>
  (await request(app).get('/api/account').set('Cookie', `access_token=${access}`)).body;

async function twoUsers() {
  const built = await loggedIn();
  const receiverAccess = await addVerified(built.app, built.mailer, receiver);
  return { ...built, receiverAccess, balance: (await account(built.app, built.access)).balanceAgorot as number };
}

describe('POST /api/transfers', () => {
  it('201 with the sender view (-1050); the receiver sees +1050; balances move by exactly 1050', async () => {
    const { app, access, receiverAccess, balance } = await twoUsers();
    const before = (await account(app, receiverAccess)).balanceAgorot as number;
    const res = await send(app, access, { toEmail: receiver, amountAgorot: 1050 });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: expect.any(String), amountAgorot: -1050, counterpartyEmail: receiver, createdAt: expect.any(String) });
    const mine = await account(app, access);
    const theirs = await account(app, receiverAccess);
    expect(mine.balanceAgorot).toBe(balance - 1050);
    expect(theirs.balanceAgorot).toBe(before + 1050);
    expect(mine.transactions[0]).toEqual(res.body);
    expect(theirs.transactions[0]).toMatchObject({ id: res.body.id, amountAgorot: 1050, counterpartyEmail: validBody.email });
  });

  it('two transfers of the whole balance at once: one 201, one 422 INSUFFICIENT_FUNDS, balance 0', async () => {
    const { app, access, balance } = await twoUsers();
    const body = { toEmail: receiver, amountAgorot: balance };
    const results = await Promise.all([send(app, access, body), send(app, access, body)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 422]);
    expectError(results.find((r) => r.status === 422) as request.Response, 422, 'INSUFFICIENT_FUNDS');
    expect((await account(app, access)).balanceAgorot).toBe(0);
  });

  it('422 RECEIVER_NOT_FOUND for an unknown email and for an account not verified yet', async () => {
    const { app, access, balance } = await twoUsers();
    expect((await postSignUp(app, { ...validBody, email: 'pending@example.com' })).status).toBe(201);
    for (const toEmail of ['nobody@example.com', 'pending@example.com']) {
      expectError(await send(app, access, { toEmail, amountAgorot: 100 }), 422, 'RECEIVER_NOT_FOUND');
    }
    expect((await account(app, access)).balanceAgorot).toBe(balance);
  });

  it('422 SELF_TRANSFER to your own email, in any letter case', async () => {
    const { app, access } = await twoUsers();
    const res = await send(app, access, { toEmail: validBody.email.toUpperCase(), amountAgorot: 100 });
    expectError(res, 422, 'SELF_TRANSFER');
  });

  it('400 VALIDATION_FAILED for a zero, negative, fractional or text amount', async () => {
    const { app, access, balance } = await twoUsers();
    for (const amountAgorot of [0, -100, 10.5, '100']) {
      expectError(await send(app, access, { toEmail: receiver, amountAgorot }), 400, 'VALIDATION_FAILED');
    }
    expect((await account(app, access)).balanceAgorot).toBe(balance);
  });
});
