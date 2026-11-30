// GET /api/chat (D142): the saved turns, shown after a reload, only the
// caller's own.
import request = require('supertest');
import { describe, expect, it } from '@jest/globals';
import type { Express } from 'express';
import { newVersion } from '../src/store/store';
import { chatApp, demoLogin, FakeLlm, postChat } from './chat-helpers';
import { buildApp, expectError } from './helpers';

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
