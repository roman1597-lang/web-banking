// POST /chat's assistant (phase 9; D173, D174, D177), through the service
// the route calls (setup: assistant-ask-helpers.ts). The last test sends
// one request through the route itself.
import { beforeAll, describe, expect, it } from '@jest/globals';
import { AIMessage } from '@langchain/core/messages';
import { assistantOn } from '../src/assistant/wiring';
import { CHECKPOINT_COLLECTIONS } from '../src/store/mongo/checkpointers';
import { addAccount, chatOf, clock, connection, GatedModel, openAsk, savers, setUp, store } from './assistant-ask-helpers';
import { ANSWER, sendCall } from './assistant-transfer-helpers';
import { counted, demoLogin, FakeLlm, postChat, RULES } from './chat-helpers';
import { buildApp } from './helpers';
import { ScriptedModel, toolCall } from './scripted-model';

beforeAll(openAsk);

describe('the assistant behind POST /chat', () => {
  it("answers from a tool, saves the pair, on the chat's own thread", async () => {
    const model = new ScriptedModel([toolCall('get_balance'), ANSWER]);
    const { ask } = await setUp('ann@example.com', model);
    const answer = await ask('My balance?');
    expect(answer).toEqual({ id: expect.any(String), kind: 'answered', answer: 'ok', votable: false });
    expect(model.seen[1]?.at(-1)?.text).toBe('{"balanceAgorot":100000}');
    const chat = await chatOf('ann@example.com');
    expect(chat?.turns.map((turn) => turn.content)).toEqual(['My balance?', 'ok']);
    const thread = { configurable: { thread_id: chat?.threadId } };
    expect(await savers.account.getTuple(thread)).toBeDefined();
  });

  it('a transfer is our card, nothing moves, and the next message settles it', async () => {
    await addAccount('ben@example.com', 0);
    const send = sendCall({ toEmail: 'ben@example.com', amountAgorot: 123_450 });
    const { ask } = await setUp('bea@example.com', new ScriptedModel([send, ANSWER]));
    const expiresAt = new Date(clock.now().getTime() + 5 * 60_000).toISOString();
    const sentence = 'Send ₪1,234.50 to ben@example.com? Confirm or cancel within 5 minutes.';
    const shown = { toEmail: 'ben@example.com', amountAgorot: 123_450, expiresAt };
    const confirmation = { confirmationId: expect.any(String), ...shown };
    expect(await ask('Send ₪1,234.50 to Ben.')).toEqual(
      { id: expect.any(String), kind: 'confirm', answer: sentence, votable: false, confirmation },
    );
    expect((await store.getAccount('bea@example.com'))?.balanceAgorot).toBe(100_000);
    const next = await ask('Never mind.');
    expect(next).toMatchObject({ kind: 'answered', transfer: { status: 'cancelled' } });
    expect(next).not.toHaveProperty('confirmation');
    const turns = (await chatOf('bea@example.com'))?.turns ?? [];
    const marks = turns.map((turn) => `${turn.kind}/${turn.transfer?.status}`);
    expect(marks).toEqual(['undefined/undefined', 'confirm/undefined', 'undefined/undefined', 'answered/cancelled']);
  });

  it('409 THREAD_BUSY while a run holds the thread; it counts nothing', async () => {
    const { assistant, asker, ask } = await setUp('cy@example.com', new ScriptedModel([ANSWER]));
    const threadId = await store.chatThread(asker.owner, asker.now, asker.expiresAt);
    assistant.locks.take(threadId);
    await expect(ask('Hi')).rejects.toMatchObject({ status: 409, code: 'THREAD_BUSY' });
    expect(await counted('chat:account:cy@example.com')).toBe(0);
    assistant.locks.free(threadId);
    expect(await ask('Hi')).toMatchObject({ kind: 'answered' });
  });

  it("two first messages at once meet one new chat's thread: one is refused", async () => {
    const model = new GatedModel([ANSWER]);
    const { ask } = await setUp('dee@example.com', model);
    const runs = [ask('one'), ask('two')];
    // The index of the first run to fail; a gated run cannot succeed yet.
    const loser = await Promise.race(runs.map((run, i) => run.then(() => -1, () => i)));
    model.open();
    const settled = await Promise.allSettled(runs);
    expect(settled[loser]).toMatchObject({ status: 'rejected', reason: { status: 409 } });
    expect(settled[1 - loser]).toMatchObject({ status: 'fulfilled' });
    expect((await chatOf('dee@example.com'))?.turns).toHaveLength(2);
  });

  it('503 CHAT_UNAVAILABLE for a failed run or a reply that is not our JSON', async () => {
    const words = new AIMessage('Your balance is fine.');
    const metadata = { stop_reason: 'max_tokens' }; // our JSON, but cut off
    const cut = new AIMessage({ content: ANSWER.text, response_metadata: metadata });
    const { ask } = await setUp('fay@example.com', new ScriptedModel([words, cut]));
    for (const text of ['one', 'two', 'three']) {
      // The third call finds no script left: the model throws.
      await expect(ask(text)).rejects.toMatchObject({ status: 503, code: 'CHAT_UNAVAILABLE' });
    }
    expect(await counted('chat:account:fay@example.com')).toBe(3);
    expect((await chatOf('fay@example.com'))?.turns).toEqual([]);
  });

  it('POST /api/chat: a demo account gets the assistant on the demo saver', async () => {
    const model = new ScriptedModel([ANSWER, new AIMessage(ANSWER.text)]);
    const chat = { llm: new FakeLlm(), rules: RULES };
    const built = await buildApp({}, chat, undefined, (bank) => assistantOn(bank, model, savers));
    const { email, cookie } = await demoLogin(built.app);
    const res = await postChat(built.app, cookie, 'Hi');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: expect.any(String), kind: 'answered', answer: 'ok', votable: false });
    const saved = await built.store.getChat(`account:${email}`, built.clock.now());
    const thread = { configurable: { thread_id: saved?.threadId } };
    expect(await savers.demo.getTuple(thread)).toBeDefined();
    expect(await savers.account.getTuple(thread)).toBeUndefined();
    // A second message: the demo saver keeps one checkpoint too (D179).
    expect((await postChat(built.app, cookie, 'Again')).status).toBe(200);
    const kept = { thread_id: saved?.threadId };
    expect(await connection.collection(CHECKPOINT_COLLECTIONS.demo.checkpoints).countDocuments(kept)).toBe(1);
  });
});
