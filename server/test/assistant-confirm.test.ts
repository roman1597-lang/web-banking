// POST /chat/confirmations (phase 9; D173, D170, D64, D174, D177),
// through the service the route calls (setup: assistant-ask-helpers.ts):
// the real store, savers and bank, Claude played by a scripted model.
import { beforeAll, describe, expect, it, jest } from '@jest/globals';
import { AIMessage, type BaseMessage } from '@langchain/core/messages';
import { answerCard } from '../src/assistant/confirm';
import { addAccount, card, carded, chatOf, clock, connection, openAsk, quietErrors, store } from './assistant-ask-helpers';
import { ANSWER, sendCall } from './assistant-transfer-helpers';
import { counted, fillCap } from './chat-helpers';
import { ScriptedModel } from './scripted-model';

beforeAll(async () => {
  await openAsk();
  await addAccount('dov@example.com', 0);
});
// The expected failure logs, silenced and checked (his pick, WB-193).
const logged = quietErrors();
const balanceOf = async (email: string) => (await store.getAccount(email))?.balanceAgorot;
const cap = (email: string) => counted(`chat:account:${email}`);

describe('the answer to a transfer card', () => {
  it("a yes pays once: Claude's words, our outcome; then the card is gone", async () => {
    const { answer } = await carded('kim@example.com');
    const sent = { transfer: { status: 'sent' } };
    expect(await answer(true)).toEqual({ id: expect.any(String), kind: 'answered', answer: 'ok', votable: false, ...sent });
    expect(await balanceOf('kim@example.com')).toBe(100_000 - 1050);
    await expect(answer(true)).rejects.toMatchObject({ status: 404, code: 'CONFIRMATION_NOT_FOUND' });
    expect(await cap('kim@example.com')).toBe(2); // the card and the yes; a 404 counts nothing
    const turns = ((await chatOf('kim@example.com'))?.turns ?? []).slice(2);
    expect(turns.map((t) => [t.content, t.transfer?.status])).toEqual([['Yes, send it.', undefined], ['ok', 'sent']]);
  });

  it.each([
    ['a no', false, 0, 'cancelled'],
    ['a yes past the 5 minutes (D170)', true, 5 * 60_000 + 1, 'expired'],
  ])('%s moves nothing', async (_name, confirm, wait, status) => {
    const email = `${status}@example.com`;
    const { answer } = await carded(email);
    clock.advance(wait);
    expect(await answer(confirm)).toMatchObject({ kind: 'answered', transfer: { status } });
    expect(await balanceOf(email)).toBe(100_000);
    await expect(answer(confirm)).rejects.toMatchObject({ status: 404 }); // settled: gone
  });

  it("another card's id is a 404 that counts nothing; the card still waits", async () => {
    const { answer } = await carded('lee@example.com');
    await expect(answer(true, '00000000-0000-4000-8000-000000000000')).rejects.toMatchObject({ status: 404 });
    expect(await cap('lee@example.com')).toBe(1);
    expect(await answer(true)).toMatchObject({ transfer: { status: 'sent' } });
  });

  it('a message while the yes runs is a 409 (D174); nothing is lost', async () => {
    /** Claude's answer after the payment waits until `open`. */
    class SlowAfterPay extends ScriptedModel {
      open!: () => void;
      private readonly gate = new Promise<void>((go) => (this.open = go));
      override async _generate(messages: BaseMessage[]) {
        if (this.seen.length > 0) await this.gate;
        return super._generate(messages);
      }
    }
    // A fresh reply for 'Hi': the same message object twice on one thread
    // keeps one id, and LangGraph's reducer replaces it, not appends.
    const model = new SlowAfterPay([card, ANSWER, new AIMessage(ANSWER.text)]);
    const { answer, ask } = await carded('max@example.com', [], model);
    const yes = answer(true);
    while ((await balanceOf('max@example.com')) === 100_000) await new Promise((go) => setTimeout(go, 5));
    await expect(ask('Hi')).rejects.toMatchObject({ status: 409, code: 'THREAD_BUSY' });
    model.open();
    expect(await yes).toMatchObject({ transfer: { status: 'sent' } });
    expect(await ask('Hi')).toMatchObject({ kind: 'answered' });
    expect((await chatOf('max@example.com'))?.turns).toHaveLength(6);
  });

  it('past the cap a yes is a 429: nothing moves, the card still waits', async () => {
    const { answer } = await carded('ned@example.com');
    await fillCap('chat:account:ned@example.com', 30, clock.now());
    await expect(answer(true)).rejects.toMatchObject({ status: 429 });
    expect(await cap('ned@example.com')).toBe(31);
    expect(await balanceOf('ned@example.com')).toBe(100_000);
    await connection.collection('loginattempts').deleteMany({ key: 'chat:account:ned@example.com' });
    expect(await answer(true)).toMatchObject({ transfer: { status: 'sent' } }); // it waited
  });

  it('the bank paid, then the run died: a 503, the card waits; even a no then reads sent (D64)', async () => {
    // A first card answered no: the thread keeps that older outcome, which
    // must never be told for the second card.
    const again = sendCall({ toEmail: 'dov@example.com', amountAgorot: 1050 });
    const model = new ScriptedModel([card, ANSWER, again, new AIMessage(ANSWER.text)]);
    const { answer, ask, assistant, asker } = await carded('oli@example.com', [], model);
    expect(await answer(false)).toMatchObject({ transfer: { status: 'cancelled' } });
    const { confirmation } = await ask('Send it after all.');
    const confirmationId = String(confirmation?.confirmationId);
    const reply = (confirm: boolean) => answerCard({ store }, assistant, asker, 'oli@example.com', { confirmationId, confirm });
    const commit = store.transfer.bind(store);
    jest.spyOn(store, 'transfer').mockImplementationOnce(async (...args) => {
      await commit(...args);
      throw new Error('died after the commit');
    });
    await expect(reply(true)).rejects.toMatchObject({ status: 503, code: 'CHAT_UNAVAILABLE' });
    expect(logged()).toEqual(['Assistant: the run failed: Error']); // never 'died after the commit'
    expect(await balanceOf('oli@example.com')).toBe(100_000 - 1050);
    expect(await reply(false)).toMatchObject({ transfer: { status: 'sent' } }); // the key's replay
    expect(await balanceOf('oli@example.com')).toBe(100_000 - 1050);
  });
});
