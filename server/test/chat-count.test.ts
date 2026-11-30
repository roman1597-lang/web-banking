// The chat service's counting when the database fails partway (D141): no
// message that never reached the model may keep a count. It calls the
// service directly; the caps themselves are tested in chat.test.ts.
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import type { Deps } from '../src/app';
import { answerChat, countMessage } from '../src/services/chat';
import type { Cap } from '../src/services/chat-caps';
import type { Taken } from '../src/services/limiter';
import { FakeLlm } from './chat-helpers';

/** A cap whose limiter is fake: `take` gives this answer or throws it. */
function fakeCap(id: string, answer: Taken | Error = { wait: 0, id }) {
  const take = jest.fn(async () => {
    if (answer instanceof Error) throw answer;
    return answer;
  });
  const giveBack = jest.fn(async (_taken: Taken) => {});
  // `as unknown as` = only these two methods are used.
  const limit = { take, giveBack } as unknown as Cap['limit'];
  return { take, giveBack, cap: { limit, key: 'k', refusal: `${id} full` } };
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe('counting a chat message', () => {
  it('a database error gives the earlier counts back', async () => {
    const own = fakeCap('own');
    const site = fakeCap('site', new Error('database down'));
    const count = countMessage([own.cap, site.cap], 0);
    await expect(count).rejects.toThrow('database down');
    expect(own.giveBack).toHaveBeenCalledWith({ wait: 0, id: 'own' });
  });

  it('a failed give-back: still 429, and the others go back', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const own = fakeCap('own');
    own.giveBack.mockRejectedValue(new Error('down for dana@example.com'));
    const shared = fakeCap('shared');
    const site = fakeCap('site', { wait: 60, id: undefined });
    const count = countMessage([own.cap, shared.cap, site.cap], 0);
    await expect(count).rejects.toMatchObject({
      status: 429,
      headers: { 'Retry-After': '60' },
    });
    expect(shared.giveBack).toHaveBeenCalledTimes(1);
    // Logged, with no email from the error's message.
    expect(log).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(log.mock.calls)).not.toContain('dana@');
  });

  it('the saved chat is read before anything is counted', async () => {
    const own = fakeCap('own');
    const getChat = async () => Promise.reject(new Error('database down'));
    const deps = { store: { getChat }, chat: { llm: new FakeLlm(), rules: '' } };
    const now = new Date(0);
    const asker = { owner: 'o', caps: [own.cap], now, expiresAt: new Date(1) };
    // `as unknown as Deps` = the service uses only these parts.
    const answer = answerChat(deps as unknown as Deps, asker, 'Hi');
    await expect(answer).rejects.toThrow('database down');
    expect(own.take).not.toHaveBeenCalled();
  });
});
