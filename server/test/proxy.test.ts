// Behind Render every request arrives from a proxy's address. `req.ip`
// must be the caller's own address, so the per-IP login limit (20 per 15
// minutes, D10) counts each caller on its own, and an address the caller
// wrote into X-Forwarded-For itself does not escape the limit.
// D119 set `trust proxy` = 1 hop; on Render that gave the load balancer's
// address, shared by everyone (measured 2026-11-25, WB-112). Production now
// trusts Render's and Cloudflare's proxies by address range ('render').
import request = require('supertest');
import { describe, expect, it } from '@jest/globals';
import type { Express } from 'express';
import { trustRender } from '../src/trusted-proxies';
import { buildApp, expectError } from './helpers';

// Documentation addresses (RFC 5737): never real machines.
const CALLER_A = '203.0.113.5';
const CALLER_B = '198.51.100.7';

// The X-Forwarded-For chains seen on the live API (WB-112). Straight to the
// API: caller, Cloudflare edge, Render load balancer. Through the static
// site's /api/* rewrite: caller, Cloudflare (twice), Render's static-site
// egress, Cloudflare, load balancer. The odd missing space is as measured.
const direct = (ip: string) => `${ip}, 104.23.122.51, 10.28.245.115`;
const proxied = (ip: string) =>
  `${ip}, 172.71.146.21, 172.71.146.21,74.220.48.4, 172.71.95.124, 10.24.205.99`;

// One failed login, sent as if the proxies forwarded it.
// `.set(name, value)` adds a request header.
function failFrom(app: Express, forwardedFor: string, i: number) {
  return request(app)
    .post('/api/auth/login')
    .set('X-Forwarded-For', forwardedFor)
    .send({ email: `guess${i}@example.com`, password: 'wrong password!' });
}

// Spends 20 tries for one chain; each fails with 401 (no such account).
async function spendTwenty(app: Express, forwardedFor: string) {
  for (let i = 0; i < 20; i += 1) {
    expect((await failFrom(app, forwardedFor, i)).status).toBe(401);
  }
}

describe('trust proxy = a hop count (TRUST_PROXY_HOPS)', () => {
  it('each forwarded caller has its own per-IP limit', async () => {
    const { app } = await buildApp({ trustProxy: 1 });
    await spendTwenty(app, CALLER_A);
    // A is now blocked; B, behind the same proxy, still gets a real answer.
    expectError(await failFrom(app, CALLER_A, 20), 429, 'TOO_MANY_ATTEMPTS');
    expect((await failFrom(app, CALLER_B, 21)).status).toBe(401);
  });

  it('a forged left-most address does not reset the limit', async () => {
    const { app } = await buildApp({ trustProxy: 1 });
    await spendTwenty(app, CALLER_A);
    // The caller writes a fake address first; the proxy appends the real one.
    const forged = `10.9.9.9, ${CALLER_A}`;
    expectError(await failFrom(app, forged, 20), 429, 'TOO_MANY_ATTEMPTS');
  });
});

describe("trust proxy = Render's ranges (WB-112)", () => {
  it('straight to the API: the caller, not the load balancer', async () => {
    const { app } = await buildApp({ trustProxy: 'render' });
    await spendTwenty(app, direct(CALLER_A));
    expectError(
      await failFrom(app, direct(CALLER_A), 20),
      429,
      'TOO_MANY_ATTEMPTS',
    );
    // B shares every proxy with A, but not A's counter.
    expect((await failFrom(app, direct(CALLER_B), 21)).status).toBe(401);
  });

  it('through the static site: the same caller, one counter', async () => {
    const { app } = await buildApp({ trustProxy: 'render' });
    await spendTwenty(app, proxied(CALLER_A));
    // A's direct calls count against the same address.
    expectError(
      await failFrom(app, direct(CALLER_A), 20),
      429,
      'TOO_MANY_ATTEMPTS',
    );
    expect((await failFrom(app, proxied(CALLER_B), 21)).status).toBe(401);
  });

  it('a forged address left of the caller is never reached', async () => {
    const { app } = await buildApp({ trustProxy: 'render' });
    await spendTwenty(app, proxied(CALLER_A));
    // Cloudflare appends to whatever the caller sent, so the fake comes
    // first; the walk from the right stops at A, the first untrusted one.
    const forged = proxied(`192.0.2.9, ${CALLER_A}`);
    expectError(await failFrom(app, forged, 20), 429, 'TOO_MANY_ATTEMPTS');
  });

  it("an address before the Workers' own is never reached (WB-141)", async () => {
    const { app } = await buildApp({ trustProxy: 'render' });
    // Cloudflare's docs give this address for any customer's Worker. That
    // it also lands in this header is assumed, not measured.
    const worker = (fake: string) =>
      direct(`${fake}, 2a06:98c0:3600::103`);
    await spendTwenty(app, worker(CALLER_A));
    // A new fake address is still the same Worker address.
    const next = worker(CALLER_B);
    expectError(await failFrom(app, next, 20), 429, 'TOO_MANY_ATTEMPTS');
    // Nor did the Worker use up the tries of the address it named.
    expect((await failFrom(app, direct(CALLER_A), 21)).status).toBe(401);
  });

  it("leaves out only the Workers' address, not its range (WB-141)", () => {
    expect(trustRender('2a06:98c0:3600::103', 1)).toBe(false);
    // The next address: an edge case for the test, not a known proxy.
    expect(trustRender('2a06:98c0:3600::104', 1)).toBe(true);
  });
});
