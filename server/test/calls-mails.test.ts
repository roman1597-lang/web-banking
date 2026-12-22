// The site's limit on call mails (D212): 30 in any 24 hours, whoever calls.
// A new call takes one; a return to an open call never needs one. Resend's
// free 100 mails a day carry the sign-up passcodes too.

import { afterEach, expect, it, jest } from '@jest/globals';
import { MailNotSentError } from '../src/mailer';
import { callApp, postCall } from './call-helpers';
import { demoLogin } from './chat-helpers';
import { expectError } from './helpers';
import { fileStore } from './mongo';

const DAY_S = 24 * 60 * 60;
const topic = { topic: 'other' };

// The store is this file's one store: a spy left on it reaches the next test.
afterEach(() => {
  jest.restoreAllMocks();
});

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

it('a mail the provider refused to send is given back; one that timed out may have gone out', async () => {
  for (const [error, left] of [
    [new MailNotSentError('answered 500'), 29],
    [new Error('timed out'), 30],
  ] as const) {
    const { app, customer, mailer, store } = await appAfter(29);
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    mailer.failNextSend(error);
    // Even when the clean-up after it fails.
    jest.spyOn(store, 'dropUnsentCall').mockRejectedValueOnce(new Error('database down'));
    expect((await postCall(app, customer.cookie, topic)).status).toBe(500);
    log.mockRestore();
    expect((await counted('call:mail:all')).counts).toBe(left);
  }
});

it("a second tab while the 30th mail is being sent: the 503 of D210, not a day's wait", async () => {
  const { app, customer, mailer } = await appAfter(29);
  let second: Awaited<ReturnType<typeof postCall>> | undefined;
  jest.spyOn(mailer, 'sendCallInvite').mockImplementationOnce(async () => {
    second = await postCall(app, customer.cookie, topic);
  });
  expect((await postCall(app, customer.cookie, topic)).status).toBe(201);
  if (!second) throw new Error('no second press');
  expectError(second, 503, 'SUPPORT_UNREACHABLE');
});

it('a call that ended unanswered is a new call: refused, and counted in no cap', async () => {
  const { app, clock, customer } = await appAfter(29);
  expect((await postCall(app, customer.cookie, topic)).status).toBe(201);
  // Not by the clock: 15 minutes end the login too.
  const { connection } = await fileStore();
  await connection.collection('calls').updateOne({}, { $set: { endsAt: clock.now() } });
  expectError(await postCall(app, customer.cookie, topic), 429, 'TOO_MANY_CALLS');
  expect((await counted(`call:account:${customer.email}`)).counts).toBe(1);
});

it('two customers want the last mail at once: never 31', async () => {
  const { app, customer, mailer, store } = await appAfter(29);
  const other = await demoLogin(app);
  // Each read of the count waits until the other customer has read too.
  const read = store.attemptsSince.bind(store);
  let release: (() => void) | undefined;
  jest.spyOn(store, 'attemptsSince').mockImplementation(async (key, since) => {
    const times = await read(key, since);
    if (key !== 'call:mail:all') return times;
    if (release) {
      release();
      release = undefined;
    } else await new Promise<void>((resolve) => (release = resolve));
    return times;
  });
  await Promise.all([customer, other].map((c) => postCall(app, c.cookie, topic)));
  expect(mailer.invites.length).toBeLessThanOrEqual(1);
  expect((await counted('call:mail:all')).counts).toBeLessThanOrEqual(30);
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
