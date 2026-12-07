// Box 93: a reply cut off (at `max_tokens`) is a 503, and its turn leaves
// the thread as a refused one does (D147): Claude never reads a question
// whose answer the user never saw, and a tool call it was still writing
// never runs. After a payment the turn stays: the money moved (D177).
import { beforeAll, describe, expect, it } from '@jest/globals';
import { AIMessage, type BaseMessage, ToolMessage } from '@langchain/core/messages';
import { addAccount, card, carded, openAsk, quietErrors, setUp } from './assistant-ask-helpers';
import { ANSWER } from './assistant-transfer-helpers';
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
    await ask('Thanks');
    const sent = model.seen.at(-1) ?? [];
    expect(sent.some((m) => ToolMessage.isInstance(m) && m.name === 'send_money')).toBe(true);
    expect(textOf(sent)).not.toContain('Dov now has');
    expect(logged()).toEqual([CUT]);
  });
});
