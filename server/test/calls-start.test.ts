// POST /api/calls (spec `startCall`, D207-D211): a customer starts a call
// with support, or gets back into it.

import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { claimLink } from '../src/services/calls';
import { callApp, codeOf, postCall, spyLogs, SUPPORT } from './call-helpers';
import { demoLogin } from './chat-helpers';
import { buildApp, expectError } from './helpers';

const MINUTE_MS = 60_000;
const topic = { topic: 'transfer' };
afterEach(() => {
  jest.restoreAllMocks();
});

describe('POST /api/calls', () => {
  it('201: a room, a customer token for it alone, and one mail to support', async () => {
    const { app, customer, mailer, read } = await callApp();
    const logs = spyLogs();
    const res = await postCall(app, customer.cookie, topic);
    expect(res.status).toBe(201);
    expect(logs()).toEqual([]);
    expect(res.headers['cache-control']).toBe('no-store');
    // Exactly the spec's fields: no email, link or topic beside them.
    expect(res.body).toEqual({
      callId: expect.any(String),
      appId: 'vpaas-magic-cookie-0123abcd',
      room: expect.stringMatching(/^[0-9a-f]{64}$/),
      token: expect.any(String),
      answerWithinSeconds: 900,
    });
    expect(await read(res.body.token)).toEqual({
      room: res.body.room, name: 'Customer', moderator: 'false',
    });
    expect(mailer.invites).toEqual([
      { to: SUPPORT, topic: 'transfer', link: expect.stringMatching(/\/call#[\w-]{43}$/) },
    ]);
    // The link is support's alone: the customer never sees its code.
    expect(JSON.stringify(res.body)).not.toContain(codeOf(mailer.invites[0]?.link));
  });

  it('again: the same call, a new token, no second mail; another customer has their own', async () => {
    const { app, clock, customer, mailer } = await callApp();
    const first = await postCall(app, customer.cookie, topic);
    clock.advance(MINUTE_MS);
    // A body that names somebody else changes nothing: the login decides.
    const again = await postCall(app, customer.cookie, {
      topic: 'other', email: 'omer@example.com',
    });
    expect(again.status).toBe(201);
    expect(again.body).toMatchObject({
      callId: first.body.callId, room: first.body.room, answerWithinSeconds: 840,
    });
    expect(again.body.token).not.toBe(first.body.token);
    expect(mailer.invites).toHaveLength(1);
    const omer = await postCall(app, (await demoLogin(app)).cookie, topic);
    expect(omer.body.room).not.toBe(first.body.room);
    expect(mailer.invites).toHaveLength(2);
  });

  it('401 logged out, before the 400 for a topic that is not on the list', async () => {
    const { app, customer, mailer } = await callApp();
    expectError(await postCall(app, '', { topic: 'nonsense' }), 401, 'NOT_LOGGED_IN');
    for (const body of [{}, { topic: 'nonsense' }, { topic: '' }]) {
      const res = await postCall(app, customer.cookie, body);
      expectError(res, 400, 'VALIDATION_FAILED');
    }
    expect(mailer.invites).toHaveLength(0);
  });

  it('503 with calls off', async () => {
    const { app } = await buildApp();
    const { cookie } = await demoLogin(app);
    expectError(await postCall(app, cookie, topic), 503, 'CALLS_UNAVAILABLE');
    // The body is checked first.
    expectError(await postCall(app, cookie, {}), 400, 'VALIDATION_FAILED');
  });

  it('429 over the caps, and support is not mailed (D201)', async () => {
    const { app, customer, mailer, store } = await callApp();
    let last = '';
    for (let i = 0; i < 20; i += 1) {
      const res = await postCall(app, customer.cookie, topic);
      expect(res.status).toBe(201);
      last = res.body.callId;
    }
    await store.removeCall(last); // it is over: a new one would mail
    const res = await postCall(app, customer.cookie, topic);
    expectError(res, 429, 'TOO_MANY_CALLS');
    expect(Number(res.headers['retry-after'])).toBe(60 * 60);
    expect(mailer.invites).toHaveLength(1);
  });

  it('503 when the mail fails: no call is kept, and the next press mails again (D210)', async () => {
    const { app, customer, mailer } = await callApp();
    const logs = spyLogs();
    mailer.failNextSend(new Error(`refused ${SUPPORT}`));
    const failed = await postCall(app, customer.cookie, topic);
    expectError(failed, 503, 'SUPPORT_UNREACHABLE');
    // Logged, with no address in it.
    expect(logs()).toEqual([['Support was not mailed: Error']]);
    expect((await postCall(app, customer.cookie, topic)).status).toBe(201);
    expect(mailer.invites).toHaveLength(1);
  });

  it('500 when the token fails: nobody is mailed, and the next press works', async () => {
    const { app, customer, mailer, unsigned } = await callApp();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const failed = await unsigned(() => postCall(app, customer.cookie, topic));
    expect(failed.status).toBe(500);
    expect(mailer.invites).toHaveLength(0);
    expect((await postCall(app, customer.cookie, topic)).status).toBe(201);
  });

  it('the mailer gives up, but support has the mail and joined: 201 (D210)', async () => {
    const { app, clock, customer, mailer, store } = await callApp();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(mailer, 'sendCallInvite').mockImplementation(async (_to, _topic, link) => {
      await claimLink(store, codeOf(link), undefined, clock.now());
      throw new Error('timed out');
    });
    const res = await postCall(app, customer.cookie, topic);
    expect(res.status).toBe(201);
    const again = await postCall(app, customer.cookie, topic);
    expect(again.body.callId).toBe(res.body.callId);
    // Support is in: there is no limit to answer in any more.
    expect(again.body).not.toHaveProperty('answerWithinSeconds');
  });

  it('support hangs up while the customer returns: a new call, not the closed one', async () => {
    const { app, customer, mailer, store } = await callApp();
    const first = await postCall(app, customer.cookie, topic);
    // The hang-up lands between finding the call and the check before a 201.
    const callById = store.callById.bind(store);
    jest.spyOn(store, 'callById').mockImplementationOnce(async (callId) => {
      await store.removeCall(callId);
      return callById(callId);
    });
    const back = await postCall(app, customer.cookie, topic);
    expect(back.status).toBe(201);
    expect(back.body.callId).not.toBe(first.body.callId);
    expect(mailer.invites).toHaveLength(2);
  });
});
