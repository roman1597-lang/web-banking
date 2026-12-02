// POST /api/chat/visitor (D140-D142): logged out; the visitor is a cookie
// the server makes. 1 success and 5 errors (D140).
import request = require('supertest');
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { createHash } from 'node:crypto';
import type { Express } from 'express';
import { LlmUnavailableError } from '../src/llm';
import { chatApp, counted, demoLogin, FakeLlm, fillCap } from './chat-helpers';
import { buildApp, expectError, setCookieLines } from './helpers';
import { fileStore } from './mongo';
import { cookieValue } from './session';

const DAY_MS = 24 * 60 * 60 * 1000;
const SITE = 'chat:site:all';
const SHARED = 'chat:shared:all';
const IP = 'chat:ip:203.0.113.7';
// 1 = believe one proxy (Supertest's socket), so X-Forwarded-For is the IP.
const PROXY = { trustProxy: 1 };

/** POST /api/chat/visitor from one IP address; `cookie` = the header. */
function ask(app: Express, message: unknown, cookie = '', ip = '203.0.113.7') {
  const post = request(app)
    .post('/api/chat/visitor')
    .set('X-Forwarded-For', ip);
  return (cookie ? post.set('Cookie', cookie) : post).send({ message });
}
const visitor = (res: request.Response) =>
  `chat_visitor=${cookieValue(res, 'chat_visitor')}`;

afterEach(() => {
  jest.restoreAllMocks();
});

describe('POST /api/chat/visitor', () => {
  it('200: the cookie alone finds the chat; each answer renews it', async () => {
    const llm = new FakeLlm();
    const { app, store, clock } = await chatApp(llm, {
      ...PROXY,
      secureCookies: true,
    });
    const first = await ask(app, 'First');
    expect(first.status).toBe(200);
    expect(first.body).toEqual({
      id: expect.any(String),
      kind: 'answered',
      answer: 'A passcode is valid for 5 minutes.',
      votable: false, // no trace from the fake model; a visitor never votes
    });
    const [line] = setCookieLines(first);
    for (const part of [
      /^chat_visitor=[\w-]{43};/, // as long as 32 bytes in base64url
      /; HttpOnly/,
      /; Secure/,
      /; SameSite=Lax/,
      /; Path=\/api\/chat\/visitor(;|$)/,
      /; Max-Age=86400;/,
    ]) {
      expect(line).toMatch(part);
    }
    expect(line).not.toMatch(/; Domain=/i); // only for the host that set it
    // Only the hash is stored.
    const value = cookieValue(first, 'chat_visitor');
    const { connection } = await fileStore();
    const raw = await connection.collection('chats').find().toArray();
    expect(JSON.stringify(raw)).not.toContain(value);
    const hash = createHash('sha256').update(value).digest('hex');
    // The same cookie continues the chat, and both get 24 more hours. A
    // login sent with it changes nothing: the chat stays the visitor's.
    clock.advance(DAY_MS - 1000);
    const { email, cookie } = await demoLogin(app);
    const second = await ask(app, 'Second', `${visitor(first)}; ${cookie}`);
    expect(visitor(second)).toBe(visitor(first));
    expect(setCookieLines(second)[0]).toMatch(/; Max-Age=86400;/);
    expect(llm.requests[1]?.turns.map((t) => t.content)).toEqual([
      'First',
      'A passcode is valid for 5 minutes.',
      'Second',
    ]);
    const chat = await store.getChat(`visitor:${hash}`, clock.now());
    expect(chat?.turns).toHaveLength(4);
    expect(chat?.expiresAt.getTime()).toBe(clock.now().getTime() + DAY_MS);
    expect(await store.getChat(`account:${email}`, clock.now())).toBe(undefined);
    expect(await counted(`chat:account:${email}`)).toBe(0);
    // No cookie, or one not in the server's format (one character short or
    // long): a new chat.
    const wrong = ['', value.slice(1), `${value}A`].map(
      (v) => v && `chat_visitor=${v}`,
    );
    for (const other of wrong) {
      const fresh = await ask(app, 'Hi', other);
      expect(visitor(fresh)).toMatch(/^chat_visitor=[\w-]{43}$/);
      expect(visitor(fresh)).not.toBe(visitor(first));
      expect(llm.requests.at(-1)?.turns).toHaveLength(1);
    }
  });

  it('400 VALIDATION_FAILED: no cookie, nothing counted', async () => {
    const { app } = await chatApp(new FakeLlm(), PROXY);
    const res = await ask(app, ' ');
    expectError(res, 400, 'VALIDATION_FAILED');
    expect(setCookieLines(res)).toEqual([]);
    expect(await counted(SITE)).toBe(0);
  });

  it('429 on the 11th message of an IP: a new cookie does not help', async () => {
    const llm = new FakeLlm();
    const { app, clock } = await chatApp(llm, PROXY);
    const then = new Date(clock.now().getTime() - 59 * 60 * 1000);
    await fillCap(IP, 9, then);
    const tenth = await ask(app, 'The 10th');
    expect(tenth.status).toBe(200);
    // Not Secure where the config says so (a laptop's http).
    expect(setCookieLines(tenth)[0]).not.toMatch(/; Secure/);
    // Neither a new cookie nor a forged address on the left helps; the
    // forged one is logged.
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    for (const [cookie, ip] of [
      [visitor(tenth), '203.0.113.7'],
      ['', '192.0.2.9, 203.0.113.7'],
    ] as const) {
      const refused = await ask(app, 'The 11th', cookie, ip);
      expectError(refused, 429, 'TOO_MANY_MESSAGES');
      expect(refused.headers['retry-after']).toBe('60');
      expect(setCookieLines(refused)).toEqual([]);
    }
    expect(warn).toHaveBeenCalledTimes(1);
    expect(llm.requests).toHaveLength(1);
    expect([await counted(SHARED), await counted(SITE)]).toEqual([1, 1]);
    // Another address has its own count.
    expect((await ask(app, 'Hi', '', '203.0.113.8')).status).toBe(200);
  });

  // The order: the shared cap refuses first when both are full.
  it.each([
    { full: SHARED, places: 400, text: /demo accounts and visitors/ },
    { full: SITE, places: 500, text: /^The chat has reached its daily limit\./ },
  ])('429 when $full is full: nothing is used up', async (cap) => {
    const llm = new FakeLlm();
    const { app, clock } = await chatApp(llm, PROXY);
    await fillCap(cap.full, cap.places, clock.now());
    if (cap.full === SHARED) await fillCap(SITE, 500, clock.now());
    const before = [await counted(SHARED), await counted(SITE)];
    const refused = await ask(app, 'Hi');
    expectError(refused, 429, 'TOO_MANY_MESSAGES');
    expect((refused.body as { message: string }).message).toMatch(cap.text);
    expect(await counted(IP)).toBe(0);
    expect([await counted(SHARED), await counted(SITE)]).toEqual(before);
    // With the IP's own cap full too, that one refuses first.
    await fillCap(IP, 10, clock.now());
    const own = (await ask(app, 'Hi')).body as { message: string };
    expect(own.message).toMatch(/^Too many messages from this network/);
    expect(llm.requests).toHaveLength(0);
  });

  it('503: off counts nothing; a failure counts, and sets no cookie', async () => {
    const off = await buildApp(PROXY);
    expectError(await ask(off.app, 'Hi'), 503, 'CHAT_UNAVAILABLE');
    expect(await counted(IP)).toBe(0);
    const down = new FakeLlm([new LlmUnavailableError('Claude: down')]);
    const { app } = await chatApp(down, PROXY);
    const res = await ask(app, 'Hi');
    expectError(res, 503, 'CHAT_UNAVAILABLE');
    expect(setCookieLines(res)).toEqual([]);
    const counts = [await counted(IP), await counted(SHARED), await counted(SITE)];
    expect(counts).toEqual([1, 1, 1]);
  });
});
