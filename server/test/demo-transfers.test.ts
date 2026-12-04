// POST /api/transfers from a demo account (spec `createTransfer`, D125):
// it sends only to demo accounts, and its transfers end with it. An ended
// demo neither sends, receives nor reads its account (WB-164). These tests
// plant demo accounts in the store (demo.test.ts covers POST /auth/demo). They give them a password only to log in here; a
// real demo account has none.
import request = require('supertest');
import { describe, expect, it } from '@jest/globals';
import type { Express } from 'express';
import { hashPassword } from '../src/services/password';
import { newVersion, type Store } from '../src/store/store';
import { buildApp, expectError } from './helpers';
import { fileStore } from './mongo';
import { cookieValue } from './session';
import { account, addVerified, send } from './transfer-helpers';

const RECEIVER = 'demo-receiver@example.com'; // the spec's demo receiver
const PASSWORD = 'correct horse battery';
const DAY_MS = 24 * 60 * 60 * 1000;

/** Plants a demo account (no `expiresAt` = never ends, like the demo
 * receiver), logs it in, and returns its access cookie. */
async function plantDemo(
  app: Express,
  store: Store,
  email: string,
  expiresAt?: Date,
): Promise<string> {
  const made = await store.swapAccount(email, undefined, {
    email,
    verified: true,
    demo: true,
    ...(expiresAt && { expiresAt }),
    balanceAgorot: 100_000,
    // The tests' light Argon2 cost (helpers.ts, WB-46).
    passwordHash: await hashPassword(PASSWORD, { memoryCost: 1024, timeCost: 1 }),
    phone: '+972500000000',
    version: newVersion(),
  });
  expect(made).toBe(true);
  const login = await request(app)
    .post('/api/auth/login')
    .send({ email, password: PASSWORD });
  expect(login.status).toBe(200);
  return cookieValue(login, 'access_token');
}

describe('POST /api/transfers from a demo account', () => {
  it(
    "201 to the demo receiver and to another demo account; the row " +
      "carries the demo sender's expiresAt, a real sender's none",
    async () => {
      const { app, store, clock, mailer } = await buildApp();
      const end = new Date(clock.now().getTime() + DAY_MS);
      await plantDemo(app, store, RECEIVER); // never expires
      const other = 'demo-0000000000000002@example.com';
      await plantDemo(app, store, other, end);
      const visitor = 'demo-0000000000000001@example.com';
      const access = await plantDemo(app, store, visitor, end);
      const sent = await send(app, access, { toEmail: RECEIVER, amountAgorot: 1050 });
      expect(sent.status).toBe(201);
      expect(sent.body).toMatchObject({ amountAgorot: -1050, counterpartyEmail: RECEIVER });
      expect((await store.getAccount(RECEIVER))?.balanceAgorot).toBe(101_050);
      // Demo to demo is allowed too.
      expect((await send(app, access, { toEmail: other, amountAgorot: 100 })).status).toBe(201);
      // MongoDB's TTL index deletes the visitor's rows with the visitor.
      const transfers = (await fileStore()).connection.collection('transfers');
      const row = await transfers.findOne({ fromEmail: visitor, toEmail: RECEIVER });
      expect(row?.expiresAt).toEqual(end);
      expect(await transfers.indexes()).toContainEqual(
        expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 }),
      );
      // A real account may send to the demo receiver; its row stays.
      const real = await addVerified(app, mailer, 'dana@example.com');
      expect((await send(app, real, { toEmail: RECEIVER, amountAgorot: 100 })).status).toBe(201);
      const realRow = await transfers.findOne({ fromEmail: 'dana@example.com' });
      expect(realRow).not.toBeNull();
      expect(realRow).not.toHaveProperty('expiresAt');
    },
  );

  it(
    '422 DEMO_RECEIVER_ONLY to a real account and to an unknown email ' +
      'alike, no balance changes; 401 once the demo account is gone',
    async () => {
      const { app, store, clock, mailer } = await buildApp();
      const real = 'noa@example.com';
      await addVerified(app, mailer, real);
      const visitor = 'demo-0000000000000001@example.com';
      const end = new Date(clock.now().getTime() + DAY_MS);
      const access = await plantDemo(app, store, visitor, end);
      const realStart = (await store.getAccount(real))?.balanceAgorot;
      // The same answer either way: a visitor learns nothing about who exists.
      for (const to of [real, 'nobody@example.com']) {
        const res = await send(app, access, { toEmail: to, amountAgorot: 100 });
        expectError(res, 422, 'DEMO_RECEIVER_ONLY');
      }
      expect((await account(app, access)).balanceAgorot).toBe(100_000);
      expect((await store.getAccount(real))?.balanceAgorot).toBe(realStart);
      // The TTL deletes the account while its access cookie still works:
      // the transfer answers 401, not a 500.
      const stored = await store.getAccount(visitor);
      expect(await store.swapAccount(visitor, stored, undefined)).toBe(true);
      const gone = await send(app, access, { toEmail: RECEIVER, amountAgorot: 100 });
      expectError(gone, 401, 'NOT_LOGGED_IN');
    },
  );

  it(
    '401 NOT_LOGGED_IN once the demo has ended, though its account is ' +
      'still stored and its access cookie still works (WB-164): no money ' +
      'moves from it or to it, no account data; its last millisecond works',
    async () => {
      const { app, store, clock, mailer } = await buildApp();
      await plantDemo(app, store, RECEIVER); // never expires
      const real = await addVerified(app, mailer, 'dana@example.com');
      const live = await plantDemo(app, store, 'demo-0000000000000002@example.com');
      const visitor = 'demo-0000000000000001@example.com';
      // It ends in 5 minutes: before its 15-minute access cookie does.
      const end = new Date(clock.now().getTime() + 5 * 60 * 1000);
      const access = await plantDemo(app, store, visitor, end);
      const body = { toEmail: RECEIVER, amountAgorot: 100 };
      const read = () =>
        request(app).get('/api/account').set('Cookie', `access_token=${access}`);
      // The edge: the demo's last millisecond still works.
      clock.advance(5 * 60 * 1000 - 1);
      const toVisitor = { toEmail: visitor, amountAgorot: 100 };
      expect((await send(app, access, body)).status).toBe(201);
      expect((await send(app, real, toVisitor)).status).toBe(201);
      expect((await read()).status).toBe(200);
      // The end itself. MongoDB's cleanup has not removed the account yet.
      clock.advance(1);
      expect(await store.getAccount(visitor)).toBeDefined();
      expectError(await send(app, access, body), 401, 'NOT_LOGGED_IN');
      expectError(await read(), 401, 'NOT_LOGGED_IN');
      // Nor can money go TO it: MongoDB would delete it with the account.
      // A real sender hears "no such receiver"; a demo sender, its usual 422.
      expectError(await send(app, real, toVisitor), 422, 'RECEIVER_NOT_FOUND');
      expectError(await send(app, live, toVisitor), 422, 'DEMO_RECEIVER_ONLY');
      // Only the transfers before the end moved money: -100 and +100.
      expect((await store.getAccount(RECEIVER))?.balanceAgorot).toBe(100_100);
      expect((await store.getAccount(visitor))?.balanceAgorot).toBe(100_000);
    },
  );
});
