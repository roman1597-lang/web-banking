// The assistant's thread (phase 9): what a run starts from and what each
// model call gets. A thread with no checkpoint starts from phase 8's saved
// turns, once (D142, D165); a question Claude refuses leaves the thread
// (D147, D168); earlier turns go back whole, without their thinking. The
// model is a scripted fake; the checkpointer is the real MongoDBSaver on
// the in-memory replica set (D100).
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import {
  AIMessage,
  type BaseMessage,
  HumanMessage,
} from '@langchain/core/messages';
import { tool } from '@langchain/core/tools';
import type { Connection } from 'mongoose';
import { z } from 'zod';
import { buildAssistantGraph } from '../src/assistant/graph';
import { runInput } from '../src/assistant/thread';
import {
  type Checkpointers,
  openCheckpointers,
} from '../src/store/mongo/checkpointers';
import type { ChatTurn } from '../src/store/store';
import { testDatabase } from './mongo';
import { refusal, ScriptedModel, toolCall } from './scripted-model';

const RULES = 'Rules.';
const ANSWER = '{"kind":"answered","answer":"ok"}';
const getBalance = tool(async () => '{"balanceAgorot":100}', {
  name: 'get_balance',
  description: 'A test tool.',
  schema: z.object({}),
});
const broken = tool(async (): Promise<string> => {
  throw new Error('down');
}, { name: 'broken', description: 'A test tool.', schema: z.object({}) });
const at = new Date('2026-12-06T10:00:00Z');
/** A saved question and its answer, as phase 8 stores them. */
function pair(text: string, refused?: true): ChatTurn[] {
  const mark = refused ? { refused } : {};
  return [
    { id: `q-${text}`, role: 'user', content: text, ...mark, at },
    { id: `a-${text}`, role: 'assistant', content: `re ${text}`, ...mark, at },
  ];
}

/** No payment in these threads. */
const NOT_PAID = async () => false;
/** The run's user; each thread here is hers. */
const USER = 'noa@example.com';
const thread = (id: string) => ({ configurable: { thread_id: id } });
const ask = (text: string) => ({ messages: [new HumanMessage(text)] });
/** Each message as "kind:text", such as "human:one". */
const brief = (messages: BaseMessage[] = []) =>
  messages.map((message) => `${message.getType()}:${message.text}`);

let connection: Connection;
let checkpointer: Checkpointers['account'];
beforeAll(async () => {
  connection = await testDatabase();
  const savers = await openCheckpointers(connection);
  if (!savers) throw new Error('no savers');
  checkpointer = savers.account;
});
afterAll(() => connection.close());

/** A new graph on the shared saver, with a model that plays `script`. */
function build(...script: AIMessage[]) {
  const model = new ScriptedModel(script);
  const parts = { model, checkpointer, tools: [getBalance, broken], system: RULES };
  return { model, graph: buildAssistantGraph(parts) };
}

describe("the assistant's thread", () => {
  it('starts from the saved turns once; then the checkpointer', async () => {
    const turns = [
      ...pair('zero'), // older than the turns a new thread takes
      ...pair('one'),
      ...pair('no', true), // refused in phase 8: never sent again (D147)
      ...pair('two'),
    ];
    const first = build(new AIMessage(ANSWER));
    const opening = await runInput(first.graph, 't-1', turns, 'three', NOT_PAID, USER);
    await first.graph.invoke(opening, thread('t-1'));
    const seeded = ['human:one', 'ai:re one', 'human:two', 'ai:re two'];
    expect(brief(first.model.seen[0])).toEqual([
      `system:${RULES}`,
      ...seeded,
      'human:three',
    ]);
    // A new graph, as after a restart. The saved turns are passed again
    // and not used: the checkpointer has the thread now.
    const { model, graph } = build(new AIMessage(ANSWER));
    const second = await runInput(graph, 't-1', turns, 'four', NOT_PAID, USER);
    await graph.invoke(second, thread('t-1'));
    const third = ['human:three', `ai:${ANSWER}`];
    const { values } = await graph.getState(thread('t-1'));
    expect(brief(values.messages)).toEqual([
      ...seeded, // once: nothing doubled
      ...third,
      'human:four',
      `ai:${ANSWER}`,
    ]);
    // A call gets two earlier turns, whole, and the one in progress.
    expect(brief(model.seen[0])).toEqual([
      `system:${RULES}`,
      'human:two',
      'ai:re two',
      ...third,
      'human:four',
    ]);
  });

  it('a refused question leaves the thread, mid-turn too', async () => {
    // A thread that starts from a saved turn. Its first question gets a
    // tool call, then Claude refuses.
    const { graph } = build(toolCall('get_balance'), refusal());
    const opening = await runInput(graph, 't-2', pair('one'), 'bad', NOT_PAID, USER);
    const run = await graph.invoke(opening, thread('t-2'));
    expect(run.refused).toBe(true);
    // The whole turn is gone: the question, the tool call and its result.
    const kept = ['human:one', 'ai:re one'];
    expect(brief(run.messages)).toEqual(kept);
    const next = build(new AIMessage(ANSWER));
    const after = await next.graph.invoke(ask('two'), thread('t-2'));
    expect(after.refused).toBe(false);
    expect(brief(next.model.seen[0])).toEqual([
      `system:${RULES}`,
      ...kept,
      'human:two',
    ]);
  });

  it('a refusal ends the run, after a run that failed too', async () => {
    // The failed run left a tool call with no result (D169), which is the
    // thread's last message again once the refused turn is gone.
    const { graph } = build(toolCall('broken'), refusal());
    await expect(graph.invoke(ask('one'), thread('t-4'))).rejects.toThrow();
    const run = await graph.invoke(ask('bad'), thread('t-4'));
    expect(run.refused).toBe(true); // and `broken` did not run again
  });

  it('a thread left empty by a refusal starts from the chat again', async () => {
    const { model, graph } = build(refusal(), new AIMessage(ANSWER));
    const opening = await runInput(graph, 't-5', [], 'bad', NOT_PAID, USER);
    await graph.invoke(opening, thread('t-5'));
    // The chat now holds the refused pair, marked (D147): not brought in.
    const next = await runInput(graph, 't-5', pair('bad', true), 'two', NOT_PAID, USER);
    await graph.invoke(next, thread('t-5'));
    expect(brief(model.seen[1])).toEqual([`system:${RULES}`, 'human:two']);
  });

  it('an earlier turn goes back without its thinking blocks', async () => {
    const thinking = { type: 'thinking', thinking: 'hm', signature: 'sig' };
    const hidden = { type: 'redacted_thinking', data: 'x' };
    const text = { type: 'text', text: ANSWER };
    const { model, graph } = build(
      toolCall('get_balance', 'call-1', [thinking, hidden]),
      new AIMessage({ content: [thinking, text] }),
      new AIMessage({ content: [thinking] }), // cut off: thinking only
      new AIMessage(ANSWER),
    );
    await graph.invoke(ask('one'), thread('t-3'));
    // In the turn in progress nothing changes: Claude needs its thinking
    // back, beside the tool result.
    expect(model.seen[1]![2]!.content).toEqual([thinking, hidden]);
    await graph.invoke(ask('two'), thread('t-3'));
    // system, human, ai (the tool call), tool, ai (the answer), human.
    const [, , called, , answered] = model.seen[2]!;
    expect(called!.content).toEqual([]);
    expect(AIMessage.isInstance(called) && called.tool_calls).toHaveLength(1);
    expect(answered!.content).toEqual([text]);
    await graph.invoke(ask('three'), thread('t-3'));
    // The second answer was only thinking: cut, it would be an empty
    // message, which Claude answers 400 to, so it is not sent at all.
    const first = ['human:one', 'ai:', 'tool:{"balanceAgorot":100}'];
    expect(brief(model.seen[3])).toEqual([
      `system:${RULES}`,
      ...first,
      `ai:${ANSWER}`,
      'human:two',
      'human:three',
    ]);
  });
});
