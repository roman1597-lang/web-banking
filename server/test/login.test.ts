// POST /api/auth/login (spec `logIn`, rows 4a, 4b; D10, D69): one success
// and one test per error status. 400 is left to signup and verify, which
// share parseBody.
import request = require('supertest');
import { describe, expect, it } from '@jest/globals';
import type { Express } from 'express';
// Helpers from helpers.ts; each one is explained where it is defined.
import {
  expectError,
  expectEmailOnly,
  setCookieLines,
  signedUpApp,
  validBody,
  verifiedApp,
} from './helpers';
import { cookieValue } from './session';

// 15 minutes in ms; the lockout lasts this long.
const FIFTEEN_MIN_MS = 15 * 60 * 1000;

// Sends a login request with the given email and password.
// Shorthand `{ email, password }` = `{ email: email, password: password }`.
function postLogin(app: Express, email: string, password: string) {
  return request(app).post('/api/auth/login').send({ email, password });
}

// A password that is certainly wrong for the test account.
const wrongPassword = 'not the right password at all';

// `describe` = the group; each `it` below is one test.
describe('POST /api/auth/login', () => {
  it(
    'a verified account logs in: 200, its email, both ' +
      'cookies httpOnly and SameSite=Lax',
    async () => {
      const { app } = await verifiedApp();
      const res = await postLogin(app, validBody.email, validBody.password);
      expectEmailOnly(res, 200, validBody.email);
      // The two cookie lines the server sent back.
      const cookies = setCookieLines(res);
      // `c.split('=')[0]` = the cookie name before the `=`.
      expect(cookies.map((c) => c.split('=')[0]).sort()).toEqual([
        'access_token',
        'refresh_token',
      ]);
      // `/HttpOnly/` = a regular expression: the text must contain HttpOnly.
      for (const c of cookies) expect(c).toMatch(/HttpOnly/);
      for (const c of cookies) expect(c).toMatch(/SameSite=Lax/);
      // Logging in again with the old cookie (WB-135): the new cookies
      // replace it, so the old refresh token is revoked, not left 7 days.
      const old = cookieValue(res, 'refresh_token');
      await postLogin(app, validBody.email, validBody.password).set(
        'Cookie',
        `refresh_token=${old}`,
      );
      const reuse = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', `refresh_token=${old}`);
      expectError(reuse, 401, 'INVALID_REFRESH');
    },
  );

  it(
    '401: a wrong password and an unknown email get the' +
      ' same answer (no hint which account exists)',
    async () => {
      const { app } = await verifiedApp();
      const wrong = await postLogin(app, validBody.email, wrongPassword);
      const unknown = await postLogin(
        app,
        'nobody@example.com',
        validBody.password,
      );
      expectError(wrong, 401, 'INVALID_CREDENTIALS');
      // The two replies must be identical, so no email is revealed.
      expect(unknown.body).toEqual(wrong.body);
      // A failed login sets no cookies.
      expect(setCookieLines(wrong)).toEqual([]);
      // ...and leaves a live session alone (WB-135): its token still works.
      const ok = await postLogin(app, validBody.email, validBody.password);
      const live = cookieValue(ok, 'refresh_token');
      await postLogin(app, validBody.email, wrongPassword).set(
        'Cookie',
        `refresh_token=${live}`,
      );
      const still = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', `refresh_token=${live}`);
      expect(still.status).toBe(204);
    },
  );

  it('403: the right password on an account not verified yet', async () => {
    // signedUpApp = signed up but NOT verified.
    const { app } = await signedUpApp();
    const res = await postLogin(app, validBody.email, validBody.password);
    expectError(res, 403, 'EMAIL_NOT_VERIFIED');
    expect(setCookieLines(res)).toEqual([]);
  });

  it(
    '429 after 5 failures for one email, even with the ' +
      'right password; 15 minutes later it works',
    async () => {
      const { app, clock } = await verifiedApp();
      // Five wrong tries. Each must return 401.
      for (let i = 0; i < 5; i += 1) {
        expect(
          (await postLogin(app, validBody.email, wrongPassword)).status,
        ).toBe(401);
      }
      // The sixth try, even with the right password, is refused with 429.
      const blocked = await postLogin(app, validBody.email, validBody.password);
      expectError(blocked, 429, 'TOO_MANY_ATTEMPTS');
      // `Number(...)` turns the Retry-After header text into seconds.
      const wait = Number(blocked.headers['retry-after']);
      expect(wait).toBeGreaterThanOrEqual(1);
      expect(wait).toBeLessThanOrEqual(15 * 60);
      // Move the fake clock past the 15-minute window; then login works again.
      clock.advance(FIFTEEN_MIN_MS + 1);
      expect(
        (await postLogin(app, validBody.email, validBody.password)).status,
      ).toBe(200);
    },
  );

  it('429 after 20 failures from one IP, spread over 20 emails', async () => {
    const { app } = await verifiedApp();
    // Twenty different emails from the same IP: the per-IP limit is 20.
    for (let i = 0; i < 20; i += 1) {
      expect(
        (await postLogin(app, `guess${i}@example.com`, wrongPassword)).status,
      ).toBe(401);
    }
    // The next try from that IP is refused, even for the real account.
    expectError(
      await postLogin(app, validBody.email, validBody.password),
      429,
      'TOO_MANY_ATTEMPTS',
    );
  });
});
