// Box 93: a reply cut off (at `max_tokens`) is a 503, and its turn leaves
// the thread as a refused one does (D147): Claude never reads a question
// whose answer the user never saw, and a tool call it was still writing
// never runs. After a payment the turn stays: the money moved (D177).
import { beforeAll, describe, expect, it } from '@jest/globals';
import { AIMessage, type BaseMessage, ToolMessage } from '@langchain/core/messages';
import { isCut } from '../src/assistant/context';
import { addAccount, card, carded, openAsk, quietErrors, setUp, store } from './assistant-ask-helpers';
import { ANSWER, sendCall } from './assistant-transfer-helpers';
import { ScriptedModel, toolCall } from './scripted-model';

beforeAll(openAsk);
const logged = quietErrors();

/** `reply` as Claude sends it when `max_tokens` cut it off. */
const cut = (reply: AIMessage) => Object.assign(reply, { response_metadata: { stop_reason: 'max_tokens' } });
const textOf = (sent: BaseMessage[] | undefined) => (sent ?? []).map((m) => m.text).join('\n');
const CUT = 'Assistant: the reply was cut off';
// A new message each time: LangGraph gives a saved message an id, and a
// message saved again with that id replaces the first.
const answered = () => new AIMessage(ANSWER.text);

// Only a finished answer, a tool call or a refusal is whole; a fake
// model's reply, with no reason, too (#306's review).
it.each([
  [undefined, false], ['end_turn', false], ['tool_use', false], ['refusal', false],
  ['max_tokens', true], ['pause_turn', true], ['stop_sequence', true], ['model_context_window_exceeded', true],
])('stop reason %s: cut is %s', (stop, expected) => {
  const metadata = stop === undefined ? {} : { stop_reason: stop };
  expect(isCut(new AIMessage({ content: 'x', response_metadata: metadata }))).toBe(expected);
});

const DAX = { toEmail: 'dax@example.com', amountAgorot: 1050 }; // a receiver of its own
const isCall = (m: BaseMessage) => AIMessage.isInstance(m) && (m.tool_calls?.length ?? 0) > 0;

describe('a reply cut off', () => {
  it('is a 503, and the next message is sent without its question or its words', async () => {
    const model = new ScriptedModel([answered(), cut(new AIMessage('{"kind":"answered","answer":"Your bal')), answered()]);
    const { ask } = await setUp('cal@example.com', model);
    await ask('First question');
    await expect(ask('Cut question')).rejects.toMatchObject({ status: 503, code: 'CHAT_UNAVAILABLE' });
    await ask('Third question');
    const sent = textOf(model.seen[2]);
    expect(sent).toContain('First question');
    expect(sent).toContain('Third question');
    expect(sent).not.toContain('Cut question');
    expect(sent).not.toContain('Your bal');
    expect(logged()).toEqual([CUT]);
  });

  it('never runs a tool call it was still writing', async () => {
    const model = new ScriptedModel([cut(toolCall('get_balance')), ANSWER]);
    const { ask } = await setUp('cid@example.com', model);
    await expect(ask('My balance?')).rejects.toMatchObject({ status: 503 });
    expect(model.seen).toHaveLength(1); // no tool result went back to Claude
    expect(logged()).toEqual([CUT]);
  });

  it('after the yes paid: the turn stays, the payment told in our words', async () => {
    await addAccount('dov@example.com', 0);
    const after = cut(new AIMessage('{"kind":"answered","answer":"Dov now has'));
    const model = new ScriptedModel([card, after, ANSWER]);
    const { answer, ask } = await carded('cy@example.com', [], model);
    expect(await answer(true)).toMatchObject({ kind: 'answered', transfer: { status: 'sent' }, votable: false });
    expect((await store.getAccount('dov@example.com'))?.balanceAgorot).toBe(1050); // paid once
    await expect(answer(true)).rejects.toMatchObject({ status: 404 });
    await ask('Thanks');
    const sent = model.seen.at(-1) ?? [];
    expect(sent.some((m) => ToolMessage.isInstance(m) && m.name === 'send_money')).toBe(true);
    expect(textOf(sent)).not.toContain('Dov now has');
    expect(logged()).toEqual([CUT]);
  });

  it('a transfer call cut off: no card, nothing waits, nothing sent', async () => {
    await addAccount('dax@example.com', 0);
    const model = new ScriptedModel([cut(sendCall(DAX)), answered()]);
    const { ask } = await setUp('cam@example.com', model);
    await expect(ask('Send Dax ₪10.50')).rejects.toMatchObject({ status: 503 });
    expect(await ask('Hi')).toMatchObject({ kind: 'answered', answer: 'ok' });
    expect(model.seen[1]?.some(isCall)).toBe(false);
    expect((await store.getAccount('dax@example.com'))?.balanceAgorot).toBe(0);
    expect(logged()).toEqual([CUT]);
  });

  it('after a no: our cancelled words, and the cut words leave', async () => {
    await addAccount('dov@example.com', 0);
    const after = cut(new AIMessage('{"kind":"answered","answer":"Fine, I dropped'));
    const model = new ScriptedModel([card, after, answered()]);
    const { answer, ask } = await carded('cod@example.com', [], model);
    expect(await answer(false)).toMatchObject({ kind: 'answered', transfer: { status: 'cancelled' } });
    await ask('Thanks');
    expect(textOf(model.seen.at(-1))).not.toContain('Fine, I dropped');
    expect(logged()).toEqual([CUT]);
  });

  it('a new message cut while a card waits: the card cancelled in our words, the message gone', async () => {
    await addAccount('dov@example.com', 0);
    const later = cut(new AIMessage('{"kind":"answered","answer":"About that'));
    const model = new ScriptedModel([card, later, answered()]);
    const { ask } = await carded('cuz@example.com', [], model);
    expect(await ask('Something else')).toMatchObject({ kind: 'answered', transfer: { status: 'cancelled' } });
    await ask('Thanks');
    const sent = textOf(model.seen.at(-1));
    expect(sent).not.toContain('Something else');
    expect(sent).not.toContain('About that');
    expect(logged()).toEqual([CUT]);
  });
});
