// POST /api/calls and the site's places (D201): the 22 demo places full, a
// demo visitor is refused and a real customer still gets in.

import { expect, it } from '@jest/globals';
import { callApp, postCall } from './call-helpers';
import { demoLogin } from './chat-helpers';
import { expectError } from './helpers';

it('22 demo callers: the next demo is refused, a real account is not', async () => {
  const { app, clock, customer, mailer, store } = await callApp();
  const at = clock.now();
  const places = { since: new Date(at.getTime() - 60_000), demo: 22, site: 25 };
  for (let i = 0; i < 22; i += 1) {
    await store.takeCallPlace({ email: `d${i}@example.com`, demo: true, at }, places);
  }
  const res = await postCall(app, customer.cookie, { topic: 'other' });
  expectError(res, 429, 'TOO_MANY_CALLS');
  expect(mailer.invites).toHaveLength(0);
  // The same login, its account made a real one.
  const real = await demoLogin(app);
  const account = await store.getAccount(real.email);
  if (!account) throw new Error('no account');
  const { demo: _demo, expiresAt: _expiresAt, ...rest } = account;
  expect(await store.swapAccount(real.email, account, rest)).toBe(true);
  expect((await postCall(app, real.cookie, { topic: 'other' })).status).toBe(201);
});
