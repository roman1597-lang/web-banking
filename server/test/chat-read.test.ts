// GET /api/chat and GET /api/chat/visitor (D142): the saved turns, shown
// after a reload, only the caller's own.
import request = require('supertest');
import { describe, expect, it } from '@jest/globals';
import type { Express } from 'express';
import { newVersion } from '../src/store/store';
import {
  chatApp,
  counted,
  demoLogin,
  FakeLlm,
  postChat,
} from './chat-helpers';
import { buildApp, expectError, setCookieLines } from './helpers';
import { cookieValue } from './session';

const getChat = (app: Express, cookie = '') => {
  const get = request(app).get('/api/chat');
  return cookie ? get.set('Cookie', cookie) : get;
};

describe('GET /api/chat', () => {
  it('200: the own saved turns only, masked, until they expire', async () => {
    const llm = new FakeLlm([{}, { kind: 'off_topic', answer: 'Only banking.' }]);
    const { app, store, clock } = await chatApp(llm);
    const mine = await demoLogin(app);
    const other = await demoLogin(app);
    const at = clock.now().toISOString();
    const empty = await getChat(app, mine.cookie);
    expect(empty.status).toBe(200);
    expect(empty.body).toEqual({ turns: [] });
    // With a trace id, which must stay on the server.
    const end = new Date(clock.now().getTime() + 1000);
    await store.addToChat(
      `account:${mine.email}`,
      { question: 'Is 482913 valid?', answer: 'Yes.', kind: 'answered', traceId: 't1' },
      clock.now(),
      end,
    );
    await postChat(app, other.cookie, "The other's question");
    const res = await getChat(app, mine.cookie);
    expect(res.headers['cache-control']).toBe('no-store');
    // Exactly these fields: no owner, thread id or trace id.
    const id = expect.any(String);
    expect(res.body).toEqual({
      turns: [
        { id, role: 'user', content: 'Is [code] valid?', createdAt: at },
        {
          id,
          role: 'assistant',
          content: 'Yes.',
          kind: 'answered',
          votable: true, // traced, and logged in (D145)
          createdAt: at,
        },
      ],
    });
    // A query names nothing: only the login finds a chat.
    const asked = await request(app)
      .get(`/api/chat?owner=account:${other.email}`)
      .set('Cookie', mine.cookie);
    expect(asked.body).toEqual(res.body);
    // Reading never moves the end, and at the end the chat is over.
    clock.advance(1000);
    expect((await getChat(app, mine.cookie)).body).toEqual({ turns: [] });
    expect(llm.requests).toHaveLength(1); // only the other's question
    // It works with chat off, too (D143): a new app with no model.
    const off = await buildApp();
    const demo = await demoLogin(off.app);
    await off.store.addToChat(
      `account:${demo.email}`,
      { question: 'Hi', answer: 'Hello.', kind: 'answered' },
      off.clock.now(),
      new Date(off.clock.now().getTime() + 1000),
    );
    expect((await getChat(off.app, demo.cookie)).body.turns).toHaveLength(2);
  });

  it('401 NOT_LOGGED_IN: logged out, or the demo has ended', async () => {
    const { app, store, clock } = await chatApp();
    expectError(await getChat(app), 401, 'NOT_LOGGED_IN');
    const { email, cookie } = await demoLogin(app);
    const demo = (await store.getAccount(email))!;
    const ended = { ...demo, expiresAt: clock.now(), version: newVersion() };
    await store.swapAccount(email, demo, ended);
    expectError(await getChat(app, cookie), 401, 'NOT_LOGGED_IN');
  });
});

describe('GET /api/chat/visitor', () => {
  it("200: the cookie's own turns only; no cookie set, nothing counted", async () => {
    const { app, clock } = await chatApp();
    const get = (cookie = '') => {
      const req = request(app).get('/api/chat/visitor');
      return cookie ? req.set('Cookie', cookie) : req;
    };
    const ask = (message: string) =>
      request(app).post('/api/chat/visitor').send({ message });
    const mine = cookieValue(await ask('Mine'), 'chat_visitor');
    const other = cookieValue(await ask('Not mine'), 'chat_visitor');
    const { cookie } = await demoLogin(app);
    await postChat(app, cookie, "An account's");
    // A login sent with it changes nothing.
    const res = await get(`chat_visitor=${mine}; ${cookie}`);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(setCookieLines(res)).toEqual([]);
    const createdAt = clock.now().toISOString();
    const id = expect.any(String);
    const answer = 'A passcode is valid for 5 minutes.';
    expect(res.body).toEqual({
      turns: [
        { id, role: 'user', content: 'Mine', createdAt },
        {
          id,
          role: 'assistant',
          content: answer,
          kind: 'answered',
          votable: false, // a visitor never votes (D145)
          createdAt,
        },
      ],
    });
    // A login alone, no cookie, or a wrong one: no turns and no new cookie.
    for (const sent of [cookie, '', 'chat_visitor=x', `chat_visitor=${other}A`]) {
      const none = await get(sent);
      expect(none.status).toBe(200);
      expect(none.headers['cache-control']).toBe('no-store');
      expect(none.body).toEqual({ turns: [] });
      expect(setCookieLines(none)).toEqual([]);
    }
    // Only the three messages counted. At its end, the chat is over.
    expect(await counted('chat:site:all')).toBe(3);
    clock.advance(24 * 60 * 60 * 1000);
    expect((await get(`chat_visitor=${mine}`)).body).toEqual({ turns: [] });
  });

  it('400 VALIDATION_FAILED for a body that is not JSON', async () => {
    const { app } = await chatApp();
    const res = await request(app)
      .get('/api/chat/visitor')
      .set('Content-Type', 'application/json')
      .send('{');
    expectError(res, 400, 'VALIDATION_FAILED');
  });
});
