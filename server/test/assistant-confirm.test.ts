// POST /chat/confirmations (phase 9; D173, D170, D64, D174, D177),
// through the service the route calls (setup: assistant-ask-helpers.ts):
// the real store, savers and bank, Claude played by a scripted model.
import { beforeAll, describe, expect, it, jest } from '@jest/globals';
import type { AIMessage, BaseMessage } from '@langchain/core/messages';
import { answerCard } from '../src/assistant/confirm';
import { DECLINE } from '../src/llm-claude';
import { addAccount, chatOf, clock, openAsk, savers, setUp, store } from './assistant-ask-helpers';
import { ANSWER, sendCall } from './assistant-transfer-helpers';
import { counted, fillCap } from './chat-helpers';
import { refusal, ScriptedModel } from './scripted-model';

beforeAll(async () => {
  await openAsk();
  await addAccount('dov@example.com', 0);
});
const card = sendCall({ toEmail: 'dov@example.com', amountAgorot: 1050 });
const balanceOf = async (email: string) => (await store.getAccount(email))?.balanceAgorot;
const cap = (email: string) => counted(`chat:account:${email}`);

/** `email` (₪1,000) asks to send Dov ₪10.50 and gets the card; Claude
 * then plays the rest of `after`. `answer` is a confirmation from `email`. */
async function carded(email: string, after: AIMessage[] = [ANSWER], model?: ScriptedModel) {
  const parts = await setUp(email, model ?? new ScriptedModel([card, ...after]));
  const shown = await parts.ask('Send ₪10.50 to Dov.');
  const id = String(shown.confirmation?.confirmationId);
  const answer = (confirm: boolean, confirmationId = id) =>
    answerCard({ store }, parts.assistant, parts.asker, email, { confirmationId, confirm });
  return { ...parts, answer };
}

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
    const model = new SlowAfterPay([card, ANSWER, ANSWER]);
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
  });

  it('a 503 before the card settled: it waits, and the yes again pays once (D64)', async () => {
    const { answer } = await carded('oli@example.com');
    const down = jest.spyOn(savers.account, 'put').mockRejectedValue(new Error('down'));
    try {
      await expect(answer(true)).rejects.toMatchObject({ status: 503, code: 'CHAT_UNAVAILABLE' });
    } finally {
      down.mockRestore();
    }
    expect(await answer(true)).toMatchObject({ transfer: { status: 'sent' } });
    expect(await balanceOf('oli@example.com')).toBe(100_000 - 1050);
  });

  it.each([
    ['fails', true, [], 'Sent ₪10.50 to dov@example.com.', 'sent'],
    ['refuses', false, [refusal()], `Cancelled ₪10.50 to dov@example.com. Nothing was sent. ${DECLINE}`, 'cancelled'],
  ])('Claude %s after the card settled: a 200 in our words (D177)', async (name, confirm, after, words, status) => {
    const { answer } = await carded(`${name}@example.com`, after);
    const transfer = { status };
    expect(await answer(confirm)).toEqual({ id: expect.any(String), kind: 'answered', answer: words, votable: false, transfer });
  });
});
