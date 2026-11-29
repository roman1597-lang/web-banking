// POST /api/auth/refresh (spec `refreshLogin`, row 6a; D32, D95): one
// success and one test per way the refresh cookie can be bad.
import request = require('supertest');
// `describe`, `expect`, `it`: Jest's test words (see helpers.ts).
import { describe, expect, it } from '@jest/globals';
import type { Express } from 'express';
import { expectError, setCookieLines, validBody } from './helpers';
import { cookieValue, loggedIn } from './session';

// Seven days in milliseconds: the refresh token's lifetime (D32).
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

// Sends the refresh request. `refresh?` is optional: with no value, no cookie
// is attached (this is how the "no cookie" test works).
function postRefresh(app: Express, refresh?: string) {
  const req = request(app).post('/api/auth/refresh');
  return refresh === undefined
    ? req
    : req.set('Cookie', `refresh_token=${refresh}`);
}

describe('POST /api/auth/refresh', () => {
  it(
    '204 with no body; sets a new access cookie and a ' +
      'new refresh cookie (rotation)',
    async () => {
      const { app, refresh } = await loggedIn();
      const res = await postRefresh(app, refresh);
      expect(res.status).toBe(204);
      // 204 = no body: the text is empty.
      expect(res.text).toBe('');
      // `.not.toBe('')` = the check is inverted: the value must NOT be empty.
      expect(cookieValue(res, 'access_token')).not.toBe('');
      // "Rotation": a new refresh token replaces the old one.
      const next = cookieValue(res, 'refresh_token');
      expect(next).not.toBe('');
      expect(next).not.toBe(refresh);
    },
  );

  it('401 INVALID_REFRESH with no refresh cookie; 400 for a body that is not JSON', async () => {
    const { app, refresh } = await loggedIn();
    expectError(await postRefresh(app), 401, 'INVALID_REFRESH');
    // WB-126 R15: express.json() refuses a broken body before the route,
    // so the token is not spent and still works.
    const broken = await postRefresh(app, refresh)
      .set('Content-Type', 'application/json')
      .send('{');
    expectError(broken, 400, 'VALIDATION_FAILED');
    expect((await postRefresh(app, refresh)).status).toBe(204);
  });

  it(
    '401 when the same refresh token is used twice ' + '(D32: each works once)',
    async () => {
      const { app, refresh } = await loggedIn();
      // The first use works.
      expect((await postRefresh(app, refresh)).status).toBe(204);
      // The second use with the same token must fail.
      const again = await postRefresh(app, refresh);
      expectError(again, 401, 'INVALID_REFRESH');
      // A refused refresh sets no cookies.
      expect(setCookieLines(again)).toEqual([]);
    },
  );

  it('401 when the refresh token is older than 7 days', async () => {
    const { app, clock, refresh } = await loggedIn();
    // Move the fake clock past seven days, then try the old token.
    clock.advance(SEVEN_DAYS_MS + 1);
    expectError(await postRefresh(app, refresh), 401, 'INVALID_REFRESH');
  });

  it('401 when the account is gone, its token still valid (D125)', async () => {
    // A demo account the TTL index deleted a moment before its last
    // refresh: no new tokens may come for an email with no account.
    const { app, store, refresh } = await loggedIn();
    const stored = await store.getAccount(validBody.email);
    expect(await store.swapAccount(validBody.email, stored, undefined)).toBe(true);
    const res = await postRefresh(app, refresh);
    expectError(res, 401, 'INVALID_REFRESH');
    expect(setCookieLines(res)).toEqual([]);
  });
});
