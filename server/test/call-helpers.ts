// Shared by the call tests: an empty `calls` collection, a fixed clock, and
// the app with calls on, its tokens checked as 8x8 checks them.

import { generateKeyPairSync } from 'node:crypto';
import request = require('supertest');
import type { Express } from 'express';
import { jwtVerify } from 'jose';
import type { Store } from '../src/store/store';
import { demoLogin } from './chat-helpers';
import { buildApp } from './helpers';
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
export async function callApp() {
  const calls = { appId, keyId: `${appId}/4f4910`, privateKey, mailTo: SUPPORT };
  const built = await buildApp({}, undefined, undefined, undefined, calls);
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
