// POST /api/auth/login (spec `logIn`, rows 4a, 4b; D10, D69): one success
// and one test per error status. 400 is left to signup and verify, which
// share parseBody.
import request = require('supertest');
import { describe, expect, it } from '@jest/globals';
import type { Express } from 'express';
import { expectError, expectEmailOnly, setCookieLines, signedUpApp, validBody, verifiedApp } from './helpers';

const FIFTEEN_MIN_MS = 15 * 60 * 1000;

function postLogin(app: Express, email: string, password: string) {
  return request(app).post('/api/auth/login').send({ email, password });
}

const wrongPassword = 'not the right password at all';

describe('POST /api/auth/login', () => {
  it('a verified account logs in: 200, its email, both cookies httpOnly and SameSite=Lax', async () => {
    const { app } = await verifiedApp();
    const res = await postLogin(app, validBody.email, validBody.password);
    expectEmailOnly(res, 200, validBody.email);
    const cookies = setCookieLines(res);
    expect(cookies.map((c) => c.split('=')[0]).sort()).toEqual(['access_token', 'refresh_token']);
    for (const c of cookies) expect(c).toMatch(/HttpOnly/);
    for (const c of cookies) expect(c).toMatch(/SameSite=Lax/);
  });

  it('401: a wrong password and an unknown email get the same answer (no hint which account exists)', async () => {
    const { app } = await verifiedApp();
    const wrong = await postLogin(app, validBody.email, wrongPassword);
    const unknown = await postLogin(app, 'nobody@example.com', validBody.password);
    expectError(wrong, 401, 'INVALID_CREDENTIALS');
    expect(unknown.body).toEqual(wrong.body);
    expect(setCookieLines(wrong)).toEqual([]);
  });

  it('403: the right password on an account not verified yet', async () => {
    const { app } = await signedUpApp();
    const res = await postLogin(app, validBody.email, validBody.password);
    expectError(res, 403, 'EMAIL_NOT_VERIFIED');
    expect(setCookieLines(res)).toEqual([]);
  });

  it('429 after 5 failures for one email, even with the right password; 15 minutes later it works', async () => {
    const { app, clock } = await verifiedApp();
    for (let i = 0; i < 5; i += 1) {
      expect((await postLogin(app, validBody.email, wrongPassword)).status).toBe(401);
    }
    const blocked = await postLogin(app, validBody.email, validBody.password);
    expectError(blocked, 429, 'TOO_MANY_ATTEMPTS');
    const wait = Number(blocked.headers['retry-after']);
    expect(wait).toBeGreaterThanOrEqual(1);
    expect(wait).toBeLessThanOrEqual(15 * 60);
    clock.advance(FIFTEEN_MIN_MS + 1);
    expect((await postLogin(app, validBody.email, validBody.password)).status).toBe(200);
  });

  it('429 after 20 failures from one IP, spread over 20 emails', async () => {
    const { app } = await verifiedApp();
    for (let i = 0; i < 20; i += 1) {
      expect((await postLogin(app, `guess${i}@example.com`, wrongPassword)).status).toBe(401);
    }
    expectError(await postLogin(app, validBody.email, validBody.password), 429, 'TOO_MANY_ATTEMPTS');
  });
});
