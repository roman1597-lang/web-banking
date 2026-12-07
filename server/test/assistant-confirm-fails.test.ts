// POST /chat/confirmations once the bank has acted and something fails
// (phase 9; D177, #297's reviews): the user is still told the outcome,
// and the thread keeps its record of it.
import { beforeAll, describe, expect, it, jest } from '@jest/globals';
import { type BaseMessage, ToolMessage } from '@langchain/core/messages';
import { SEND_MONEY } from '../src/assistant/transfer';
import { DECLINE } from '../src/llm-claude';
import { addAccount, carded, chatOf, openAsk, store } from './assistant-ask-helpers';
import { refusal } from './scripted-model';

beforeAll(async () => {
  await openAsk();
  await addAccount('dov@example.com', 0);
});
const SENT = 'Sent ₪10.50 to dov@example.com.';
const reply = (answer: string, status: string) =>
  ({ id: expect.any(String), kind: 'answered', answer, votable: false, transfer: { status } });

describe('after the card settled', () => {
  it.each([
    ['fails', true, [], SENT, 'sent'],
    ['refuses', false, [refusal()], `Cancelled ₪10.50 to dov@example.com. Nothing was sent. ${DECLINE}`, 'cancelled'],
  ])('Claude %s: a 200 in our words; the thread keeps the result', async (name, confirm, after, words, status) => {
    const email = `${name}@example.com`;
    const { answer, assistant } = await carded(email, after);
    expect(await answer(confirm)).toEqual(reply(words, status));
    // A refusal drops its turn (D147), but never a transfer's result.
    const thread = { configurable: { thread_id: (await chatOf(email))?.threadId } };
    const { messages } = (await assistant.graphs.account.getState(thread)).values;
    const result = messages.find((m: BaseMessage) => ToolMessage.isInstance(m) && m.name === SEND_MONEY);
    expect(JSON.parse(result?.text ?? '{}')).toEqual({ status });
  });

  it('the save fails: a 200 with the outcome all the same, unsaved', async () => {
    const { answer } = await carded('sam@example.com');
    const saved = (await chatOf('sam@example.com'))?.turns.length;
    jest.spyOn(store, 'addToChat').mockRejectedValueOnce(new Error('down'));
    expect(await answer(true)).toEqual(reply('ok', 'sent'));
    expect((await chatOf('sam@example.com'))?.turns).toHaveLength(saved ?? -1);
  });

  it("the run fails and the thread can't be read: the bank's answer, sent", async () => {
    const { answer, assistant } = await carded('tal@example.com', []);
    const graph = assistant.graphs.account;
    const read = graph.getState.bind(graph);
    // The check before the run reads it; the read after the run fails.
    jest.spyOn(graph, 'getState').mockImplementationOnce(read).mockRejectedValueOnce(new Error('down'));
    expect(await answer(true)).toEqual(reply(SENT, 'sent'));
    expect((await store.getAccount('tal@example.com'))?.balanceAgorot).toBe(100_000 - 1050);
  });
});
