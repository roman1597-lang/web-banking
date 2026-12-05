// The assistant's graph (phase 9): agent -> tools -> agent, built by a
// function that takes its model, checkpointer and tools (D81, D168). The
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
import {
  type Checkpointers,
  openCheckpointers,
} from '../src/store/mongo/checkpointers';
import { testDatabase } from './mongo';
import { ScriptedModel, toolCall } from './scripted-model';

const RULES = 'Rules: banking help only.';
const BALANCE = '{"balanceAgorot":523400}';
const ANSWER = '{"kind":"answered","answer":"₪5,234.00"}';
// A tool = a function the model may ask us to run. These take no arguments.
const none = { description: 'A test tool.', schema: z.object({}) };
const getBalance = tool(async () => BALANCE, { name: 'get_balance', ...none });
const broken = tool(async (): Promise<string> => {
  throw new Error('mongo down at db-1.internal');
}, { name: 'broken', ...none });
const tools = [getBalance, broken];

// LangGraph finds a run's saved state by this id alone.
const thread = (id: string) => ({ configurable: { thread_id: id } });
const ask = (text: string) => ({ messages: [new HumanMessage(text)] });
/** Each message as "kind:text", such as "tool:{...}". */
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
  const parts = { model, checkpointer, tools, system: RULES };
  return { model, graph: buildAssistantGraph(parts) };
}

describe('buildAssistantGraph', () => {
  it('runs agent, tools, agent, with the tools bound strict', async () => {
    const reply = new AIMessage(ANSWER);
    const { model, graph } = build(toolCall('get_balance'), reply);
    const { messages } = await graph.invoke(ask('My balance?'), thread('t-1'));
    const turn = ['human:My balance?', 'ai:', `tool:${BALANCE}`];
    expect(brief(messages)).toEqual([...turn, `ai:${ANSWER}`]);
    // `strict` = Claude's tool arguments must match the tool's schema.
    expect(model.bound).toEqual({ tools, options: { strict: true } });
    // The same rules open every call; account data is in a tool result only.
    expect(brief(model.seen[0])).toEqual([`system:${RULES}`, turn[0]]);
    expect(brief(model.seen[1])).toEqual([`system:${RULES}`, ...turn]);
  });

  it('the checkpointer is its memory: the next message gets it', async () => {
    const first = build(new AIMessage(ANSWER));
    await first.graph.invoke(ask('one'), thread('t-2'));
    // A new graph and model, as after a restart: only the saver is shared.
    const { model, graph } = build(new AIMessage(ANSWER));
    await graph.invoke(ask('two'), thread('t-2'));
    const saved = ['human:one', `ai:${ANSWER}`, 'human:two'];
    expect(brief(model.seen[0])).toEqual([`system:${RULES}`, ...saved]);
    // The rules are sent on each call and never saved with the thread.
    const { values } = await graph.getState(thread('t-2'));
    expect(brief(values.messages)).toEqual([...saved, `ai:${ANSWER}`]);
  });

  it('a tool that throws fails the run; the model never sees why', async () => {
    // D169: not LangGraph's default, which hands the model the error's text.
    const { model, graph } = build(toolCall('broken'));
    const run = graph.invoke(ask('My balance?'), thread('t-3'));
    await expect(run).rejects.toThrow('mongo down');
    expect(model.seen).toHaveLength(1); // no second call got the error's text
    // Nor was it saved for a later call: the thread holds no tool result.
    const { values } = await graph.getState(thread('t-3'));
    expect(brief(values.messages)).toEqual(['human:My balance?', 'ai:']);
  });
});
