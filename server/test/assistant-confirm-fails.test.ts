// POST /chat/confirmations once the bank has acted and something fails
// (phase 9; D177, #297's reviews): the user is still told the outcome,
// and the thread keeps its record of it.
import { beforeAll, describe, expect, it, jest } from '@jest/globals';
import { type BaseMessage, ToolMessage } from '@langchain/core/messages';
import { SEND_MONEY } from '../src/assistant/transfer';
import { DECLINE } from '../src/llm-claude';
import { addAccount, carded, chatOf, openAsk, quietErrors, setUp, store } from './assistant-ask-helpers';
import { calls } from './assistant-transfer-helpers';
import { refusal, ScriptedModel } from './scripted-model';

beforeAll(async () => {
  await openAsk();
  await addAccount('dov@example.com', 0);
});
// The expected failure logs, silenced and checked (his pick, WB-193).
const logged = quietErrors();
const SENT = 'Sent ₪10.50 to dov@example.com.';
const reply = (answer: string, status: string) =>
  ({ id: expect.any(String), kind: 'answered', answer, votable: false, transfer: { status } });

describe('after the card settled', () => {
  it.each([
    ['fails', true, [], SENT, 'sent'],
    ['refuses', true, [refusal()], `${SENT} ${DECLINE}`, 'sent'],
  ])('Claude %s after a yes: a 200 in our words; the thread keeps the payment', async (name, confirm, after, words, status) => {
    const email = `${name}@example.com`;
    const { answer, assistant } = await carded(email, after);
    expect(await answer(confirm)).toEqual(reply(words, status));
    expect(logged()).toEqual(name === 'fails' ? ['Assistant: the run failed: Error'] : []);
    // A refusal drops its turn (D147), but never a payment's.
    const thread = { configurable: { thread_id: (await chatOf(email))?.threadId } };
    const { messages } = (await assistant.graphs.account.getState(thread)).values;
    const result = messages.find((m: BaseMessage) => ToolMessage.isInstance(m) && m.name === SEND_MONEY);
    expect(JSON.parse(result?.text ?? '{}')).toEqual({ status });
  });

  it("a no after a dead run's paid yes, then Claude fails: our words say why it reads sent", async () => {
    const { answer } = await carded('una@example.com', []);
    const commit = store.transfer.bind(store);
    jest.spyOn(store, 'transfer').mockImplementationOnce(async (...args) => {
      await commit(...args);
      throw new Error('died after the commit');
    });
    await expect(answer(true)).rejects.toMatchObject({ status: 503 });
    expect(logged()).toEqual(['Assistant: the run failed: Error']); // never 'died after the commit'
    const why = 'Your earlier yes had already sent ₪10.50 to dov@example.com, so it could not be cancelled.';
    expect(await answer(false)).toEqual(reply(why, 'sent'));
    expect(logged()).toEqual(['Assistant: the run failed: Error']); // Claude had no reply left
  });

  it('a refused transfer is no payment: a refusal after it drops the turn (D147)', async () => {
    const mixed = calls([SEND_MONEY, { toEmail: 'dov@example.com', amountAgorot: 100 }], ['get_balance', {}]);
    const { ask, assistant } = await setUp('uri@example.com', new ScriptedModel([mixed, refusal()]));
    expect(await ask('Send Dov ₪1 and show my balance.')).toMatchObject({ kind: 'off_topic', answer: DECLINE });
    const thread = { configurable: { thread_id: (await chatOf('uri@example.com'))?.threadId } };
    expect((await assistant.graphs.account.getState(thread)).values.messages).toEqual([]);
  });

  it('the save fails: a 200 with the outcome all the same, unsaved', async () => {
    const { answer } = await carded('sam@example.com');
    const saved = (await chatOf('sam@example.com'))?.turns.length;
    jest.spyOn(store, 'addToChat').mockRejectedValueOnce(new Error('down'));
    expect(await answer(true)).toEqual(reply('ok', 'sent'));
    expect((await chatOf('sam@example.com'))?.turns).toHaveLength(saved ?? -1);
    expect(logged()).toEqual(['Assistant: the answer was not saved: Error']); // never 'down'
  });

  it("the run fails and the thread can't be read: the bank's answer, sent", async () => {
    const { answer, assistant } = await carded('tal@example.com', []);
    const graph = assistant.graphs.account;
    const read = graph.getState.bind(graph);
    // The check before the run reads it; the read after the run fails.
    jest.spyOn(graph, 'getState').mockImplementationOnce(read).mockRejectedValueOnce(new Error('down'));
    expect(await answer(true)).toEqual(reply(SENT, 'sent'));
    expect((await store.getAccount('tal@example.com'))?.balanceAgorot).toBe(100_000 - 1050);
    expect(logged()).toEqual(['Assistant: the run failed: Error']);
  });
});
