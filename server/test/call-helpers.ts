// Shared by the call tests: an empty `calls` collection, a fixed clock, and
// the app with calls on, its tokens checked as 8x8 checks them.

import { generateKeyPairSync } from 'node:crypto';
import { jest } from '@jest/globals';
import request = require('supertest');
import type { Express } from 'express';
import { jwtVerify } from 'jose';
import type { Config } from '../src/config';
import type { Store } from '../src/store/store';
import { demoLogin } from './chat-helpers';
import { buildApp, setCookieLines } from './helpers';
import { fileStore } from './mongo';

// Far in the future: the TTL monitor deletes by the real clock.
const T0 = Date.parse('2100-01-01T12:00:00.000Z');
/** `minutes` (and `ms`) after the test's start. */
export const at = (minutes: number, ms = 0) =>
  new Date(T0 + minutes * 60_000 + ms);

export async function emptyCalls(): Promise<Store> {
  const { connection, store } = await fileStore();
  await connection.collection('calls').deleteMany({});
  return store;
}

/** The code in a mailed link, `<APP_ORIGIN>/call#<code>`. */
export const codeOf = (link = '') => link.split('#')[1] ?? '';

// A throwaway key pair made for this run.
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const appId = 'vpaas-magic-cookie-0123abcd';
export const SUPPORT = 'support@example.com';

/** The app with calls on, and a demo customer logged in. */
export async function callApp(config: Partial<Config> = {}) {
  const calls = { appId, keyId: `${appId}/4f4910`, privateKey, mailTo: SUPPORT };
  const built = await buildApp(config, undefined, undefined, undefined, calls);
  const customer = await demoLogin(built.app);
  /** Reads a token as 8x8 would: its room, and who it says you are. */
  async function read(token: string) {
    const { payload } = await jwtVerify(token, publicKey, {
      currentDate: built.clock.now(),
    });
    const { user } = payload.context as {
      user: { name: string; moderator: string };
    };
    return { room: payload.room, name: user.name, moderator: user.moderator };
  }
  /** Runs `act` with a key that can't sign: a public one. */
  async function unsigned<T>(act: () => PromiseLike<T>): Promise<T> {
    calls.privateKey = publicKey;
    try {
      return await act();
    } finally {
      calls.privateKey = privateKey;
    }
  }
  return { ...built, customer, read, unsigned };
}

/** POST /api/calls with a login cookie ('' = logged out). */
export function postCall(app: Express, cookie: string, body: object) {
  const post = request(app).post('/api/calls').send(body);
  return cookie ? post.set('Cookie', cookie) : post;
}

/** A customer in a new call; `code` is the mailed link's. */
export async function startedCall(config?: Partial<Config>) {
  const built = await callApp(config);
  const res = await postCall(built.app, built.customer.cookie, { topic: 'transfer' });
  const call = res.body as { callId: string; appId: string; room: string };
  return { ...built, call, code: codeOf(built.mailer.invites.at(-1)?.link) };
}

const invited = (path: string) => (app: Express, code: string, cookie = '') => {
  const post = request(app).post(`/api/calls/invited${path}`).send({ code });
  // Only `name=value`, as a browser sends it.
  return cookie ? post.set('Cookie', cookie.split(';')[0] ?? '') : post;
};
/** Support presses Join, in the browser with `cookie` ('' = none). */
export const postInvited = invited('');
/** Support hangs up. */
export const postEnd = invited('/end');

/** The `call_invite` line of a response's Set-Cookie, or ''. */
export const cookieLine = (res: request.Response) =>
  setCookieLines(res).find((line) => line.startsWith('call_invite=')) ?? '';

/** The account of `email` ends now, or is gone. MongoDB deletes an ended
 * one about a minute late, so the server must tell by itself. */
export async function endAccount(
  { store, clock }: { store: Store; clock: { now(): Date } },
  email: string,
  deleted: boolean,
) {
  const account = await store.getAccount(email);
  if (!account) throw new Error('no account');
  const ended = deleted ? undefined : { ...account, expiresAt: clock.now() };
  await store.swapAccount(email, account, ended);
}

/** Every line the server logs from now on. A room, a token or a link in one
 * would let its reader into the call, so the tests compare them exactly. */
export function spyLogs() {
  const spies = (['log', 'info', 'warn', 'error'] as const).map((level) =>
    jest.spyOn(console, level).mockImplementation(() => {}),
  );
  return () => spies.flatMap((spy) => spy.mock.calls);
}
