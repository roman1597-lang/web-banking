// The site's limit on call mails (D212): 30 in any 24 hours, whoever calls.
// A new call takes one; a return to an open call never needs one. Resend's
// free 100 mails a day carry the sign-up passcodes too.

import { expect, it, jest } from '@jest/globals';
import { claimLink } from '../src/services/calls';
import { callApp, codeOf, postCall } from './call-helpers';
import { demoLogin } from './chat-helpers';
import { expectError } from './helpers';
import { fileStore } from './mongo';

const DAY_S = 24 * 60 * 60;
const topic = { topic: 'other' };

/** The app after `used` call mails, all sent now by other customers. */
async function appAfter(used: number) {
  const built = await callApp();
  const now = built.clock.now();
  const ends = new Date(now.getTime() + DAY_S * 1000);
  for (let i = 0; i < used; i += 1) {
    await built.store.addAttempt('call:mail:all', now, ends);
  }
  return built;
}

/** How many documents the limits hold for `key`, and who has a place. */
async function counted(key: string) {
  const { connection } = await fileStore();
  const places = await connection.collection('callplaces').findOne({});
  return {
    counts: await connection.collection('loginattempts').countDocuments({ key }),
    places: ((places?.callers ?? []) as unknown[]).length,
  };
}

it('the 30th mail of the day goes out; the 31st call waits for the day to pass', async () => {
  const { app, clock, customer, mailer } = await appAfter(29);
  expect((await postCall(app, customer.cookie, topic)).status).toBe(201);
  const late = await demoLogin(app);
  const res = await postCall(app, late.cookie, topic);
  expectError(res, 429, 'TOO_MANY_CALLS');
  expect(res.body.message).toMatch(/daily limit/);
  expect(Number(res.headers['retry-after'])).toBe(DAY_S);
  expect(mailer.invites).toHaveLength(1);
  // Refused before the other caps: it holds no place for a month (D201).
  expect(await counted(`call:account:${late.email}`)).toEqual({ counts: 0, places: 1 });
  // A demo account ends after a day too, so a new visitor calls then.
  clock.advance(DAY_S * 1000);
  const next = await demoLogin(app);
  expect((await postCall(app, next.cookie, topic)).status).toBe(201);
});

it('with the mails used up, a customer still returns to their open call', async () => {
  const { app, customer, mailer } = await appAfter(29);
  const first = await postCall(app, customer.cookie, topic);
  const back = await postCall(app, customer.cookie, topic);
  expect(back.status).toBe(201);
  expect(back.body.callId).toBe(first.body.callId);
  expect(mailer.invites).toHaveLength(1);
});

it('a mail that failed is given back; one that support used is not', async () => {
  for (const joined of [false, true]) {
    const { app, clock, customer, mailer, store } = await appAfter(29);
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(mailer, 'sendCallInvite').mockImplementationOnce(async (_to, _topic, link) => {
      if (joined) await claimLink(store, codeOf(link), undefined, clock.now());
      throw new Error('timed out');
    });
    const res = await postCall(app, customer.cookie, topic);
    expect(res.status).toBe(joined ? 201 : 503);
    log.mockRestore();
    const { counts } = await counted('call:mail:all');
    expect(counts).toBe(joined ? 30 : 29);
  }
});

it('a token that fails takes no mail', async () => {
  const { app, customer, unsigned } = await appAfter(29);
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  expect((await unsigned(() => postCall(app, customer.cookie, topic))).status).toBe(500);
  log.mockRestore();
  expect((await postCall(app, customer.cookie, topic)).status).toBe(201);
});

it('the last mail goes to another customer meanwhile: 429, and no call is left', async () => {
  const { app, clock, customer, mailer, store } = await appAfter(29);
  // It lands between the first look at the limit and the mail.
  const putCall = store.putCall.bind(store);
  jest.spyOn(store, 'putCall').mockImplementationOnce(async (call) => {
    await store.addAttempt('call:mail:all', clock.now(), new Date(clock.now().getTime() + DAY_S * 1000));
    return putCall(call);
  });
  expectError(await postCall(app, customer.cookie, topic), 429, 'TOO_MANY_CALLS');
  expect(mailer.invites).toHaveLength(0);
  expect(await store.currentCall(customer.email)).toBeUndefined();
});
