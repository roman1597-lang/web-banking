// D7 (2026-11-22, exports/123): the client runs on app.<domain> (static site),
// the API on api.<domain> (Render). One site, so the SameSite=Lax login
// cookies still ride on fetch; two origins, so the browser asks CORS first.
// The API answers CORS for exactly one origin, APP_ORIGIN, with credentials.
// A POST whose Origin names any other origin gets 403 FOREIGN_ORIGIN: the
// CSRF defence on top of Lax. No Origin = not a browser (curl, Postman).

import request = require('supertest');
import { describe, expect, it } from '@jest/globals';
import type { Express } from 'express';
import {
  buildApp,
  expectError,
  postSignUp,
  TEST_APP_ORIGIN,
  validBody,
} from './helpers';

// Origins a hand-written check lets through by mistake. Each differs from
// TEST_APP_ORIGIN ('https://app.bank.test') in one way.
const NEAR_MISSES = [
  'https://evil.example', // another site
  'http://app.bank.test', // another scheme
  'https://app.bank.test:8443', // another port
  'https://app.bank.test.evil.example', // passes a startsWith check
  'https://api.bank.test', // a sibling: same site, so Lax sends cookies
  'null', // a sandboxed frame or a file:// page
];

// The browser's question before a JSON POST: "may this origin send it,
// with these headers?" (a preflight, method OPTIONS).
function preflight(app: Express, origin: string) {
  return request(app)
    .options('/api/transfers')
    .set('Origin', origin)
    .set('Access-Control-Request-Method', 'POST')
    .set('Access-Control-Request-Headers', 'content-type,idempotency-key');
}

describe('CORS for one origin, with credentials (D7)', () => {
  it('APP_ORIGIN: a preflight may POST JSON + Idempotency-Key', async () => {
    const { app } = await buildApp();
    const res = await preflight(app, TEST_APP_ORIGIN);
    expect(res.status).toBe(204);
    // The exact origin, never `*`: browsers refuse `*` with credentials.
    expect(res.headers['access-control-allow-origin']).toBe(TEST_APP_ORIGIN);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
    // Only what the spec uses: its methods and its two request headers.
    expect(res.headers['access-control-allow-methods']).toBe('GET,POST');
    expect(res.headers['access-control-allow-headers']).toBe(
      'Content-Type,Idempotency-Key',
    );
    // A cache must keep one answer per Origin.
    expect(res.headers.vary).toMatch(/Origin/);
  });

  it('APP_ORIGIN can read an error answer too (its code)', async () => {
    const { app } = await buildApp();
    const res = await request(app)
      .get('/api/account')
      .set('Origin', TEST_APP_ORIGIN);
    expectError(res, 401, 'NOT_LOGGED_IN');
    expect(res.headers['access-control-allow-origin']).toBe(TEST_APP_ORIGIN);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
    // Across origins a page reads only safelisted headers (Fetch standard).
    // Retry-After is not one: without this the 429 waits read as null.
    expect(res.headers['access-control-expose-headers']).toBe('Retry-After');
  });

  it('a near-miss origin gets no Allow-Origin: answer hidden', async () => {
    const { app } = await buildApp();
    for (const origin of NEAR_MISSES) {
      const res = await preflight(app, origin);
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    }
  });
});

describe('403 FOREIGN_ORIGIN: a POST from another origin (D7, CSRF)', () => {
  it('each near-miss origin is refused, and nothing happens', async () => {
    const { app, mailer } = await buildApp();
    for (const origin of NEAR_MISSES) {
      const res = await postSignUp(app, validBody).set('Origin', origin);
      expectError(res, 403, 'FOREIGN_ORIGIN');
    }
    // No passcode mail went out, and no account was made: the first real
    // sign-up is 201 (new), not 200 (a resend for an unverified one).
    expect(mailer.calls).toBe(0);
    expect((await postSignUp(app, validBody)).status).toBe(201);
  });

  // A POST with no Origin (curl, Postman) passes: every other test file.
  it('a POST from APP_ORIGIN passes', async () => {
    const { app } = await buildApp();
    const res = await postSignUp(app, validBody).set(
      'Origin',
      TEST_APP_ORIGIN,
    );
    expect(res.status).toBe(201);
    expect(res.headers['access-control-allow-origin']).toBe(TEST_APP_ORIGIN);
  });
});
