// GET /api/account (spec `getAccount`, rows 3a-3c; D5, D94) and the auth
// middleware every protected route uses: one success, then each way the
// access cookie can be bad. Signed amounts (5c) are in transfers.test.ts.
import request = require('supertest');
import { describe, expect, it } from '@jest/globals';
import type { Express } from 'express';
import { SignJWT } from 'jose';
import { expectError, validBody } from './helpers';
import { loggedIn } from './session';

function getAccount(app: Express, access?: string) {
  const req = request(app).get('/api/account');
  return access === undefined ? req : req.set('Cookie', `access_token=${access}`);
}

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');

describe('GET /api/account', () => {
  it('200: email, phone, a D10 starting balance in whole shekels, no transactions yet', async () => {
    const { app, access } = await loggedIn();
    const res = await getAccount(app, access);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ email: validBody.email, phone: validBody.phone, balanceAgorot: expect.any(Number), transactions: [] });
    const balance = res.body.balanceAgorot as number;
    expect(balance % 100).toBe(0);
    expect(balance).toBeGreaterThanOrEqual(100_000);
    expect(balance).toBeLessThanOrEqual(1_000_000);
  });

  it('401 NOT_LOGGED_IN with no access cookie', async () => {
    const { app } = await loggedIn();
    expectError(await getAccount(app), 401, 'NOT_LOGGED_IN');
  });

  it('401 once the access token is older than 15 minutes', async () => {
    const { app, clock, access } = await loggedIn();
    clock.advance(15 * 60 * 1000 + 1000);
    expectError(await getAccount(app, access), 401, 'NOT_LOGGED_IN');
  });

  it('401 for forged tokens: alg "none", and HS256 with another secret', async () => {
    const { app, clock } = await loggedIn();
    const nowS = Math.floor(clock.now().getTime() / 1000);
    const claims = { sub: validBody.email, iat: nowS, exp: nowS + 600 };
    const unsigned = `${b64({ alg: 'none', typ: 'JWT' })}.${b64(claims)}.`;
    const otherKey = await new SignJWT(claims)
      .setProtectedHeader({ alg: 'HS256' })
      .sign(new TextEncoder().encode('an attacker key that is not the server secret'));
    for (const forged of [unsigned, otherKey]) {
      expectError(await getAccount(app, forged), 401, 'NOT_LOGGED_IN');
    }
  });
});
