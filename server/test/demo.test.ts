// POST /api/auth/demo (spec `startDemo`, D125): the "Try the demo" button.
// One success (the whole visit: dashboard, a transfer, no password, a
// click while logged in, the refresh token's 24-hour end), then 429 at
// the limit's edge, 403 and 400.
import request = require('supertest');
import { describe, expect, it } from '@jest/globals';
import type { Express } from 'express';
import { buildApp, expectError, setCookieLines, TEST_APP_ORIGIN } from './helpers';
import { fileStore } from './mongo';
import { cookieValue } from './session';
import { send } from './transfer-helpers';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
// The spec's demo receiver and demo email shape (`demo-` + 16 hex).
const RECEIVER = 'demo-receiver@example.com';
const DEMO_EMAIL = /^demo-[0-9a-f]{16}@example\.com$/;

// The button's request: no body, from the app's own page.
function postDemo(app: Express) {
  return request(app).post('/api/auth/demo').set('Origin', TEST_APP_ORIGIN);
}

function postRefresh(app: Express, refresh: string) {
  return request(app)
    .post('/api/auth/refresh')
    .set('Cookie', `refresh_token=${refresh}`);
}

describe('POST /api/auth/demo', () => {
  it(
    '200: a new verified demo account per call, logged in by both ' +
      'cookies; it can send, has no password, and ends at 24 hours',
    async () => {
      const { app, store, clock } = await buildApp();
      const first = await postDemo(app);
      expect(first.status).toBe(200);
      const email = (first.body as { email: string }).email;
      expect(first.body).toEqual({ email });
      expect(email).toMatch(DEMO_EMAIL);
      const cookies = setCookieLines(first);
      expect(cookies.map((c) => c.split('=')[0]).sort()).toEqual([
        'access_token',
        'refresh_token',
      ]);
      for (const c of cookies) expect(c).toMatch(/HttpOnly/);
      for (const c of cookies) expect(c).toMatch(/SameSite=Lax/);
      // The dashboard: a D90 balance (whole shekels 1,000-10,000, D4).
      const access = cookieValue(first, 'access_token');
      const dashboard = await request(app)
        .get('/api/account')
        .set('Cookie', `access_token=${access}`);
      expect(dashboard.body).toMatchObject({ email, transactions: [], demo: true });
      const balance = dashboard.body.balanceAgorot as number;
      expect(balance % 100).toBe(0);
      expect(balance).toBeGreaterThanOrEqual(100_000);
      expect(balance).toBeLessThanOrEqual(1_000_000);
      // Stored as a demo account with a 24-hour end; the receiver stays.
      const stored = await store.getAccount(email);
      expect(stored).toMatchObject({ verified: true, demo: true });
      expect(stored?.passwordHash).toBeUndefined();
      expect(stored?.expiresAt?.getTime()).toBe(clock.now().getTime() + DAY_MS);
      const receiver = await store.getAccount(RECEIVER);
      expect(receiver).toMatchObject({ verified: true, demo: true });
      expect(receiver?.expiresAt).toBeUndefined();
      const { connection } = await fileStore();
      expect(await connection.collection('accounts').indexes()).toContainEqual(
        expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 }),
      );
      // The visit's transfer works; no password opens the account.
      const sent = await send(app, access, { toEmail: RECEIVER, amountAgorot: 1050 });
      expect(sent.status).toBe(201);
      const login = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'correct horse battery' });
      expectError(login, 401, 'INVALID_CREDENTIALS');
      // A second click is another account: visitors never share one.
      const second = await postDemo(app);
      expect((second.body as { email: string }).email).not.toBe(email);
      // Clicked while logged in (WB-126 R17): the new cookies replace the
      // old ones, so the old refresh token is revoked, not left 7 days.
      const before = cookieValue(await postDemo(app), 'refresh_token');
      await postDemo(app).set('Cookie', `refresh_token=${before}`);
      expectError(await postRefresh(app, before), 401, 'INVALID_REFRESH');
      // Refresh tokens end with the account (D32 would give 7 days): one
      // minute before the end a refresh works, and the rotated token keeps
      // the old end; the second visit's first token ends then too.
      clock.advance(DAY_MS - 60_000);
      const rotated = await postRefresh(app, cookieValue(first, 'refresh_token'));
      expect(rotated.status).toBe(204);
      clock.advance(60_000);
      for (const token of [rotated, second].map((r) => cookieValue(r, 'refresh_token'))) {
        expectError(await postRefresh(app, token), 401, 'INVALID_REFRESH');
      }
    },
  );

  it(
    '429 TOO_MANY_DEMOS on the 21st call from one IP in an hour, with ' +
      'Retry-After; an hour later it works again',
    async () => {
      const { app, clock } = await buildApp();
      // The limit is 20: the 20th still passes (the edge).
      for (let i = 0; i < 20; i += 1) {
        expect((await postDemo(app)).status).toBe(200);
      }
      const refused = await postDemo(app);
      expectError(refused, 429, 'TOO_MANY_DEMOS');
      expect(setCookieLines(refused)).toEqual([]);
      const seconds = Number(refused.headers['retry-after']);
      expect(Number.isInteger(seconds)).toBe(true);
      expect(seconds).toBeGreaterThanOrEqual(1);
      expect(seconds).toBeLessThanOrEqual(3600);
      clock.advance(HOUR_MS + 1);
      expect((await postDemo(app)).status).toBe(200);
    },
  );

  it('403 FOREIGN_ORIGIN from another site: nothing is made', async () => {
    const { app, store } = await buildApp();
    const res = await request(app)
      .post('/api/auth/demo')
      .set('Origin', 'https://evil.example');
    expectError(res, 403, 'FOREIGN_ORIGIN');
    expect(setCookieLines(res)).toEqual([]);
    // The handler never ran: not even the receiver was made.
    expect(await store.getAccount(RECEIVER)).toBeUndefined();
  });

  it('400 VALIDATION_FAILED for a body that is not JSON: nothing is made', async () => {
    // No body is read, but express.json() parses one before the route
    // (WB-126 R15), so a broken one stops the call.
    const { app, store } = await buildApp();
    const res = await postDemo(app).set('Content-Type', 'application/json').send('{');
    expectError(res, 400, 'VALIDATION_FAILED');
    expect(setCookieLines(res)).toEqual([]);
    expect(await store.getAccount(RECEIVER)).toBeUndefined();
  });
});
