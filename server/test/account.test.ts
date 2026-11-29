// GET /api/account (spec `getAccount`, rows 3a-3c; D5, D94) and the auth
// middleware every protected route uses: one success, then each way the
// access cookie can be bad. Signed amounts (5c) are in transfers.test.ts.
// `describe` groups tests; `it` defines one test; `expect` checks values.
import request = require('supertest');
import { describe, expect, it } from '@jest/globals';
import type { Express } from 'express';
// `SignJWT` builds a signed token; the tests use it to make forged tokens.
import { SignJWT } from 'jose';
import { expectError, validBody } from './helpers';
import { loggedIn } from './session';

// Sends GET /api/account. If an access token is given, it goes in the Cookie
// header. `access?` = the parameter is optional.
function getAccount(app: Express, access?: string) {
  // `const req` = the request so far (nothing sent yet).
  const req = request(app).get('/api/account');
  // Ternary: no token -> send as is; token -> add a Cookie header.
  return access === undefined
    ? req
    : req.set('Cookie', `access_token=${access}`);
}

// Turns an object into base64url text, so a test can build a token by hand.
// `(o: object)` = any object; `=>` = arrow function.
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');

// `describe('name', () => {...})` = a named group of tests.
describe('GET /api/account', () => {
  // `it(name, async () => {...})` = one test. `async` lets it `await`.
  it(
    '200: email, phone, a D10 starting balance in whole' +
      ' shekels, no transactions yet, not a demo',
    async () => {
      // Destructure: take `app` and `access` out of the logged-in setup.
      const { app, access } = await loggedIn();
      const res = await getAccount(app, access);
      expect(res.status).toBe(200);
      // `expect.any(Number)` = matches any number, so the balance is not fixed.
      expect(res.body).toEqual({
        email: validBody.email,
        phone: validBody.phone,
        balanceAgorot: expect.any(Number),
        transactions: [],
        demo: false, // WB-126 R18: the server says it, the client never guesses
      });
      // `as number` = the body is untyped here, so we state the type.
      const balance = res.body.balanceAgorot as number;
      // `%` = remainder: 0 means the balance is whole shekels (in agorot).
      expect(balance % 100).toBe(0);
      // Range check: 1,000 to 10,000 shekels in agorot (D10).
      expect(balance).toBeGreaterThanOrEqual(100_000);
      expect(balance).toBeLessThanOrEqual(1_000_000);
    },
  );

  // A test with no cookie must be refused.
  it('401 NOT_LOGGED_IN with no access cookie', async () => {
    const { app } = await loggedIn();
    expectError(await getAccount(app), 401, 'NOT_LOGGED_IN');
  });

  // `clock.advance` moves the fake time past the 15-minute token lifetime.
  it('401 once the access token is older than 15 minutes', async () => {
    const { app, clock, access } = await loggedIn();
    // 15 min in ms, plus one second extra.
    clock.advance(15 * 60 * 1000 + 1000);
    expectError(await getAccount(app, access), 401, 'NOT_LOGGED_IN');
  });

  // The test tries two forged tokens; both must be refused.
  it(
    '401 for forged tokens: alg "none", and HS256 with ' + 'another secret',
    async () => {
      const { app, clock } = await loggedIn();
      // Current time in whole seconds (JWT times are seconds).
      const nowS = Math.floor(clock.now().getTime() / 1000);
      // The claims: who it is about (sub), issued (iat), expires (exp).
      const claims = { sub: validBody.email, iat: nowS, exp: nowS + 600 };
      // alg "none" = a token with no signature at all: `header.payload.` with
      // an empty third part. The server must refuse it.
      const unsigned = `${b64({ alg: 'none', typ: 'JWT' })}.${b64(claims)}.`;
      // Same claims, signed with a secret the server does not know.
      const otherKey = await new SignJWT(claims)
        .setProtectedHeader({ alg: 'HS256' })
        .sign(
          new TextEncoder().encode(
            'an attacker key that is not the server secret',
          ),
        );
      // `for ... of` loops over the two forged tokens; each must get a 401.
      for (const forged of [unsigned, otherKey]) {
        expectError(await getAccount(app, forged), 401, 'NOT_LOGGED_IN');
      }
    },
  );
});
