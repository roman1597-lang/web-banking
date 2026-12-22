// POST /api/calls/invited (spec `joinInvitedCall`, D205, D208, D210):
// support joins a customer's call from the mailed link, with no login.

import { afterEach, describe, expect, it, jest } from '@jest/globals';
import {
  callApp, cookieLine, endAccount, postCall, postInvited, spyLogs, startedCall,
} from './call-helpers';
import { demoLogin } from './chat-helpers';
import { buildApp, expectError } from './helpers';

const MINUTE_MS = 60_000;
afterEach(() => {
  jest.restoreAllMocks();
});

describe('POST /api/calls/invited', () => {
  it('201: the same room, as support and the only moderator, in one browser', async () => {
    const { app, clock, call, code, read } = await startedCall();
    const logs = spyLogs();
    const res = await postInvited(app, code);
    expect(res.status).toBe(201);
    expect(logs()).toEqual([]);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({
      callId: call.callId, appId: call.appId, room: call.room, token: expect.any(String),
    });
    expect(await read(res.body.token)).toEqual({
      room: call.room, name: 'Support', moderator: 'true',
    });
    // Out of scripts' reach, sent to these two routes only, for 24 hours.
    const cookie = cookieLine(res);
    for (const part of ['HttpOnly', 'SameSite=Lax', 'Path=/api/calls/invited', 'Max-Age=86400'])
      expect(cookie).toContain(part);
    // A rejoin: a new token, and the cookie stays as it is.
    clock.advance(59 * MINUTE_MS);
    const again = await postInvited(app, code, cookie);
    expect(again.status).toBe(201);
    expect(again.body.token).not.toBe(res.body.token);
    expect(cookieLine(again)).toBe('');
  });

  it("two customers' links in one browser: both still open (D210)", async () => {
    const { app, code, mailer } = await startedCall();
    const cookie = cookieLine(await postInvited(app, code));
    const omer = await demoLogin(app);
    await postCall(app, omer.cookie, { topic: 'other' });
    const second = mailer.invites[1]?.link.split('#')[1] ?? '';
    const res = await postInvited(app, second, cookie);
    // The same value, for 24 more hours.
    expect(cookieLine(res).split(';')[0]).toBe(cookie.split(';')[0]);
    expect((await postInvited(app, code, cookie)).status).toBe(201);
    expect((await postInvited(app, second, cookie)).status).toBe(201);
  });

  it('404, one answer for every link that opens nothing', async () => {
    const { app, clock, code, customer } = await startedCall();
    const cookie = cookieLine(await postInvited(app, code));
    const refused = [
      await postInvited(app, 'wrong-code', cookie),
      await postInvited(app, code), // used, and no cookie
      await postInvited(app, code, 'call_invite=another'),
      // The customer's own login opens nothing here.
      await postInvited(app, code, customer.cookie),
    ];
    clock.advance(60 * MINUTE_MS);
    refused.push(await postInvited(app, code, cookie)); // over
    for (const res of refused) {
      expectError(res, 404, 'INVITE_NOT_FOUND');
      expect(res.body).toEqual(refused[0]?.body);
    }
  });

  it("404 once the customer's demo account has ended, deleted yet or not", async () => {
    for (const deleted of [false, true]) {
      const started = await startedCall();
      await endAccount(started, started.customer.email, deleted);
      expectError(await postInvited(started.app, started.code), 404, 'INVITE_NOT_FOUND');
    }
  });

  it('two browsers at once: one joins, the other gets no token (D205)', async () => {
    const { app, code, store } = await startedCall();
    // Both have found the unused link before either one claims it.
    const claimCall = store.claimCall.bind(store);
    let waiting = 0;
    let open = () => {};
    const both = new Promise<void>((done) => (open = done));
    jest.spyOn(store, 'claimCall').mockImplementation(async (...args) => {
      waiting += 1;
      if (waiting === 2) open();
      await both;
      return claimCall(...args);
    });
    const joins = await Promise.all([postInvited(app, code), postInvited(app, code)]);
    const [won, lost] = joins.sort((a, b) => a.status - b.status);
    expect(won?.status).toBe(201);
    if (lost) expectError(lost, 404, 'INVITE_NOT_FOUND');
    expect(lost?.body).not.toHaveProperty('token');
  });

  it('deployed, the cookie goes over HTTPS only', async () => {
    const { app, code } = await startedCall({ secureCookies: true });
    expect(cookieLine(await postInvited(app, code))).toContain('Secure');
  });

  it('a token that fails leaves the link working (D210)', async () => {
    const { app, code, unsigned } = await startedCall();
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    expect((await unsigned(() => postInvited(app, code))).status).toBe(500);
    log.mockRestore();
    expect((await postInvited(app, code)).status).toBe(201);
  });

  it('400 with no code; 503 with calls off', async () => {
    const { app } = await callApp();
    for (const body of [undefined, '', 'x'.repeat(101)])
      expectError(await postInvited(app, body as string), 400, 'VALIDATION_FAILED');
    // The longest text allowed is read as a code, and is a wrong one.
    expectError(await postInvited(app, 'x'.repeat(100)), 404, 'INVITE_NOT_FOUND');
    const off = await buildApp();
    expectError(await postInvited(off.app, 'any-code'), 503, 'CALLS_UNAVAILABLE');
  });
});
