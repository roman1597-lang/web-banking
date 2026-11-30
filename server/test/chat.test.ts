// POST /api/chat (D140-D143): logged in, one question, one
// answer. The 503 and what the model is sent (D135) are in
// chat-model.test.ts.
import { describe, expect, it } from '@jest/globals';
import { newVersion } from '../src/store/store';
import {
  chatApp,
  demoLogin,
  FakeLlm,
  postChat,
  RULES,
} from './chat-helpers';
import { expectError } from './helpers';

const HOUR_MS = 60 * 60 * 1000;

describe('POST /api/chat', () => {
  it('200: answers, and the next question carries the last 4 turns', async () => {
    const llm = new FakeLlm([
      {},
      { kind: 'off_topic', answer: 'Only banking.' },
      {},
    ]);
    const { app, store, clock } = await chatApp(llm);
    const { email, cookie } = await demoLogin(app);
    // Spaces around the message are trimmed; a history or a role in the
    // body would be dropped (it never reaches the model).
    const first = await postChat(app, cookie, '  How long is my passcode? ');
    expect(first.status).toBe(200);
    expect(first.body).toEqual({
      id: expect.any(String),
      kind: 'answered',
      answer: 'A passcode is valid for 5 minutes.',
    });
    await postChat(app, cookie, 'Write a poem');
    await postChat(app, cookie, 'My code is 482913, is it valid?');
    // The rules, then the 4 saved turns, then the question as typed.
    expect(llm.requests[2]).toEqual({
      system: RULES,
      turns: [
        { role: 'user', content: 'How long is my passcode?' },
        { role: 'assistant', content: 'A passcode is valid for 5 minutes.' },
        { role: 'user', content: 'Write a poem' },
        { role: 'assistant', content: 'Only banking.' },
        { role: 'user', content: 'My code is 482913, is it valid?' },
      ],
    });
    await postChat(app, cookie, 'Thanks');
    // Still the last 4, and now the saved code is masked.
    const last = llm.requests[3]?.turns ?? [];
    expect(last.map((t) => t.content)).toEqual([
      'Write a poem',
      'Only banking.',
      'My code is [code], is it valid?',
      'A passcode is valid for 5 minutes.',
      'Thanks',
    ]);
    // The id is the saved answer's, and a demo's chat ends with its account.
    const chat = await store.getChat(`account:${email}`, clock.now());
    expect(chat?.turns[1]).toMatchObject({ id: first.body.id, kind: 'answered' });
    expect(chat?.expiresAt.getTime()).toBe(clock.now().getTime() + 24 * HOUR_MS);
  });

  it('401 NOT_LOGGED_IN: logged out, or the demo has ended', async () => {
    const llm = new FakeLlm();
    const { app, store, clock } = await chatApp(llm);
    expectError(await postChat(app, '', 'Hi'), 401, 'NOT_LOGGED_IN');
    // The account ends now; its access token is still valid, and MongoDB's
    // cleanup has not removed the account yet.
    const { email, cookie } = await demoLogin(app);
    const demo = (await store.getAccount(email))!;
    const ended = { ...demo, expiresAt: clock.now(), version: newVersion() };
    await store.swapAccount(email, demo, ended);
    expectError(await postChat(app, cookie, 'Hi'), 401, 'NOT_LOGGED_IN');
    expect(llm.requests).toHaveLength(0);
  });

  it('400 VALIDATION_FAILED: blank, not text, or over 1,000 characters', async () => {
    const llm = new FakeLlm();
    const { app } = await chatApp(llm);
    const { cookie } = await demoLogin(app);
    // An emoji is one character, though JavaScript's length says 2.
    for (const bad of [' \n ', 42, undefined, '🙂'.repeat(1001)]) {
      expectError(await postChat(app, cookie, bad), 400, 'VALIDATION_FAILED');
    }
    expect(llm.requests).toHaveLength(0);
    expect((await postChat(app, cookie, '🙂'.repeat(1000))).status).toBe(200);
  });
});
