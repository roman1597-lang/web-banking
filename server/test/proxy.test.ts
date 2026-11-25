// Behind Render's proxy every request arrives from the proxy's address
// (D119). With `trust proxy` = 1 hop, `req.ip` is the last address the
// proxy added to X-Forwarded-For, so the per-IP login limit (20 per 15
// minutes, D10) counts each caller on its own, and an address the caller
// wrote into the header itself does not escape the limit.
import request = require('supertest');
import { describe, expect, it } from '@jest/globals';
import type { Express } from 'express';
import { buildApp, expectError } from './helpers';

// Documentation addresses (RFC 5737): never real machines.
const CALLER_A = '203.0.113.5';
const CALLER_B = '198.51.100.7';

// One failed login, sent as if the proxy forwarded it.
// `.set(name, value)` adds a request header.
function failFrom(app: Express, forwardedFor: string, i: number) {
  return request(app)
    .post('/api/auth/login')
    .set('X-Forwarded-For', forwardedFor)
    .send({ email: `guess${i}@example.com`, password: 'wrong password!' });
}

// Spends caller A's 20 tries; each fails with 401 (no such account).
async function spendTwenty(app: Express) {
  for (let i = 0; i < 20; i += 1) {
    expect((await failFrom(app, CALLER_A, i)).status).toBe(401);
  }
}

describe('trust proxy = 1 hop (D119)', () => {
  it('each forwarded caller has its own per-IP limit', async () => {
    const { app } = await buildApp({ trustProxyHops: 1 });
    await spendTwenty(app);
    // A is now blocked; B, behind the same proxy, still gets a real answer.
    expectError(await failFrom(app, CALLER_A, 20), 429, 'TOO_MANY_ATTEMPTS');
    expect((await failFrom(app, CALLER_B, 21)).status).toBe(401);
  });

  it('a forged left-most address does not reset the limit', async () => {
    const { app } = await buildApp({ trustProxyHops: 1 });
    await spendTwenty(app);
    // The caller writes a fake address first; the proxy appends the real one.
    const forged = `10.9.9.9, ${CALLER_A}`;
    expectError(await failFrom(app, forged, 20), 429, 'TOO_MANY_ATTEMPTS');
  });
});
