// Who may call with POST /api/calls: not an account that has ended, and
// with the 22 demo places full only a real customer (D125, D201). Also what
// the answer says when the call changed while support was being mailed.

import { expect, it, jest } from '@jest/globals';
import { claimLink } from '../src/services/calls';
import { callApp, codeOf, postCall } from './call-helpers';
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

it('401 for an account that has ended or is deleted, though its login still works', async () => {
  for (const deleted of [false, true]) {
    const { app, clock, customer, mailer, store } = await callApp();
    const account = await store.getAccount(customer.email);
    if (!account) throw new Error('no account');
    // MongoDB deletes an ended account about a minute late.
    const ended = deleted ? undefined : { ...account, expiresAt: clock.now() };
    expect(await store.swapAccount(customer.email, account, ended)).toBe(true);
    const res = await postCall(app, customer.cookie, { topic: 'other' });
    expectError(res, 401, 'NOT_LOGGED_IN');
    expect(mailer.invites).toHaveLength(0);
  }
});

it('a slow mail: the seconds left are counted after it, and gone once support joined', async () => {
  for (const joins of [false, true]) {
    const { app, clock, customer, mailer, store } = await callApp();
    jest.spyOn(mailer, 'sendCallInvite').mockImplementation(async (_to, _topic, link) => {
      clock.advance(9000);
      if (joins) await claimLink(store, codeOf(link), undefined, clock.now());
    });
    const res = await postCall(app, customer.cookie, { topic: 'other' });
    expect(res.status).toBe(201);
    expect(res.body.answerWithinSeconds).toBe(joins ? undefined : 891);
  }
});

it('a database error after the mail: a 500, not "not mailed", and the link still works', async () => {
  const { app, clock, customer, mailer, store } = await callApp();
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(store, 'markCallMailed').mockRejectedValueOnce(new Error('database down'));
  const res = await postCall(app, customer.cookie, { topic: 'other' });
  expect(res.status).toBe(500);
  expect(JSON.stringify(log.mock.calls)).not.toContain('not mailed');
  log.mockRestore();
  const code = codeOf(mailer.invites[0]?.link);
  expect(await claimLink(store, code, undefined, clock.now())).toBeDefined();
  expect((await postCall(app, customer.cookie, { topic: 'other' })).status).toBe(201);
});
