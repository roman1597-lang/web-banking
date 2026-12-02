// POST /api/chat and its model: what happens when the model is off or fails
// (D143), and what it is never sent: account data (D135) and refused
// questions (D147).
import request = require('supertest');
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { LlmCutOffError, LlmUnavailableError } from '../src/llm';
import {
  chatApp,
  counted,
  demoCounts,
  demoLogin,
  FakeLlm,
  postChat,
} from './chat-helpers';
import { buildApp, expectError } from './helpers';
import { loggedIn } from './session';
import { addVerified, receiver, send } from './transfer-helpers';

const SITE = 'chat:site:all';

afterEach(() => {
  jest.restoreAllMocks();
});

describe('POST /api/chat and its model', () => {
  it('503 CHAT_UNAVAILABLE: off counts nothing; a failure counts', async () => {
    const off = await buildApp(); // no model and rules
    const { cookie } = await demoLogin(off.app);
    const refused = await postChat(off.app, cookie, 'Hi');
    expectError(refused, 503, 'CHAT_UNAVAILABLE');
    expect(await counted(SITE)).toBe(0);
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    for (const error of [
      new LlmUnavailableError('Claude: RateLimitError 429'),
      new LlmCutOffError('Claude: cut off at max_tokens'),
    ]) {
      const { app, store, clock } = await chatApp(new FakeLlm([error]));
      const demo = await demoLogin(app);
      const res = await postChat(app, demo.cookie, 'My secret question');
      expectError(res, 503, 'CHAT_UNAVAILABLE');
      // The cause goes to our log, not to the user; the question to neither.
      expect(res.text).not.toContain('Claude');
      expect(JSON.stringify(log.mock.calls)).toContain(error.message);
      expect(JSON.stringify(log.mock.calls)).not.toContain('secret');
      // It was sent, so it counts in every cap; nothing is saved.
      expect(await demoCounts(demo.email)).toEqual([1, 1, 1]);
      const owner = `account:${demo.email}`;
      expect(await store.getChat(owner, clock.now())).toBeUndefined();
    }
  });

  it('never sends a refused question again, but shows it (D147)', async () => {
    const no = { kind: 'off_topic', answer: 'No.', refused: true } as const;
    const llm = new FakeLlm([
      no,
      { answer: 'A2' },
      { answer: 'A3' },
      no,
      { kind: 'off_topic', answer: 'A5' }, // Claude's own answer: it is sent
      {},
    ]);
    const { app } = await chatApp(llm);
    const { email, cookie } = await demoLogin(app);
    const replies = [];
    for (const question of ['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6']) {
      replies.push(await postChat(app, cookie, question));
    }
    const sent = llm.requests.map((r) => r.turns.map((t) => t.content));
    // Nothing of Q1. Of Q4, nothing either, and it takes no place: Q5 still
    // gets 4 turns from before it.
    expect(sent.slice(1)).toEqual([
      ['Q2'],
      ['Q2', 'A2', 'Q3'],
      ['Q2', 'A2', 'Q3', 'A3', 'Q4'],
      ['Q2', 'A2', 'Q3', 'A3', 'Q5'],
      ['Q3', 'A3', 'Q5', 'A5', 'Q6'],
    ]);
    // A refused question went to Claude once, so it counts in every cap.
    expect(await demoCounts(email)).toEqual([6, 6, 6]);
    // The user sees both refused turns, and never the mark.
    const id = expect.any(String);
    expect(replies[3]?.body).toEqual({
      id,
      kind: 'off_topic',
      answer: 'No.',
      votable: false, // the fake model sends no trace
    });
    const saved = await request(app).get('/api/chat').set('Cookie', cookie);
    const createdAt = expect.any(String);
    expect(saved.body.turns).toHaveLength(12);
    expect(saved.body.turns.slice(6, 8)).toEqual([
      { id, role: 'user', content: 'Q4', createdAt },
      {
        id,
        role: 'assistant',
        content: 'No.',
        kind: 'off_topic',
        votable: false, // the fake model sends no trace
        createdAt,
      },
    ]);
  });

  it('never sends the model account data (D135)', async () => {
    const llm = new FakeLlm();
    // A real account with a balance, a password, a phone and one transfer.
    const built = await loggedIn({ llm, rules: 'R' });
    const { access, store, app: bank } = built;
    await addVerified(bank, built.mailer, receiver);
    const paid = await send(bank, access, {
      toEmail: receiver,
      amountAgorot: 12_345,
    });
    expect(paid.status).toBe(201);
    for (const message of ['What is my balance?', 'And my transfers?']) {
      const res = await postChat(bank, `access_token=${access}`, message);
      expect(res.status).toBe(200);
    }
    const sent = JSON.stringify(llm.requests);
    expect(llm.requests).toHaveLength(2);
    const account = (await store.getAccount('dana@example.com'))!;
    for (const secret of [
      account.email,
      receiver,
      account.phone,
      account.passwordHash,
      account.version,
      String(account.balanceAgorot),
      '12345',
      (paid.body as { id: string }).id,
    ]) {
      // A missing value would make the check pass for nothing.
      expect(secret).toBeTruthy();
      expect(sent).not.toContain(secret);
    }
  });
});
