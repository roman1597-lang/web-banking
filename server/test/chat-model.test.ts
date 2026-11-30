// POST /api/chat and its model: what happens when the model is off or fails
// (D143), and what it is never sent (D135).
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { LlmCutOffError, LlmUnavailableError } from '../src/llm';
import {
  chatApp,
  counted,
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
  it('503 CHAT_UNAVAILABLE when chat is off: nothing is counted', async () => {
    const { app } = await buildApp(); // no model and rules
    const { cookie } = await demoLogin(app);
    const res = await postChat(app, cookie, 'Hi');
    expectError(res, 503, 'CHAT_UNAVAILABLE');
    expect(await counted(SITE)).toBe(0);
    // The rest of the bank works.
    expect((await demoLogin(app)).cookie).toMatch(/^access_token=./);
  });

  it.each([
    new LlmUnavailableError('Claude: RateLimitError 429'),
    new LlmCutOffError('Claude: cut off at max_tokens'),
  ])('503 when the model fails (%s): counted, not saved', async (error) => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { app, store, clock } = await chatApp(new FakeLlm([error]));
    const { email, cookie } = await demoLogin(app);
    const res = await postChat(app, cookie, 'My secret question');
    expectError(res, 503, 'CHAT_UNAVAILABLE');
    // The cause goes to our log, not to the user; the question to neither.
    expect(res.text).not.toContain('Claude');
    expect(JSON.stringify(log.mock.calls)).toContain(error.message);
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret');
    expect(await counted(SITE)).toBe(1);
    expect(
      await store.getChat(`account:${email}`, clock.now()),
    ).toBeUndefined();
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
