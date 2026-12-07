// The assistant's memory survives a server restart (phase 9; D142, D168).
// A "restart" here: the first connection is closed, a new one opened,
// the savers' setup runs again, and a new graph is built with a new
// model. Nothing is kept in the process. What must come back from
// MongoDB: the thread's earlier turns, which Claude's next call holds,
// and a transfer paused for a yes, which then pays on that yes, as its
// card said. Both savers: accounts' and demo threads' (D165).
import { describe, expect, it } from '@jest/globals';
import {
  AIMessage,
  type BaseMessage,
  HumanMessage,
} from '@langchain/core/messages';
import { Command } from '@langchain/langgraph';
import type { Connection } from 'mongoose';
import { buildAssistantGraph } from '../src/assistant/graph';
import { accountTools, bankAccount, userConfig } from '../src/assistant/tools';
import { bankPaid, bankPay, bankReceives } from '../src/assistant/bank';
import { type ConfirmCard, SEND_MONEY } from '../src/assistant/transfer';
import { openCheckpointers } from '../src/store/mongo/checkpointers';
import { createMongoStore } from '../src/store/mongo/store';
import { newVersion } from '../src/store/store';
import { FakeClock } from './helpers';
import { reopen, testDatabase } from './mongo';
import { ScriptedModel } from './scripted-model';

type Saver = 'account' | 'demo';
const NOA = 'noa@example.com';
const DAN = 'dan@example.com';
const clock = new FakeClock();
const answer = (text: string) =>
  new AIMessage(JSON.stringify({ kind: 'answered', answer: text }));
const send = { toEmail: DAN, amountAgorot: 1050 };
const sendCall = new AIMessage({
  content: '',
  tool_calls: [{ name: SEND_MONEY, args: send, id: 'call-0' }],
});
const ask = (text: string) => ({ messages: [new HumanMessage(text)] });
/** Each message as "kind:text", such as "human:one". */
const brief = (messages: BaseMessage[] = []) =>
  messages.map((message) => `${message.getType()}:${message.text}`);

/** One server process on `connection`: its store, `saver` and graph,
 * with a model that plays `script`. */
async function start(connection: Connection, saver: Saver, ...script: AIMessage[]) {
  const store = await createMongoStore(connection);
  const savers = await openCheckpointers(connection);
  if (!savers) throw new Error('no savers');
  const model = new ScriptedModel(script);
  const deps = { store, clock, notifier: { transferReceived: () => {} } };
  const graph = buildAssistantGraph({
    model,
    checkpointer: savers[saver],
    tools: accountTools(bankAccount(deps)),
    system: 'Rules.',
    transfer: {
      pay: bankPay(deps),
      paid: bankPaid(deps),
      receives: bankReceives(deps),
      now: () => clock.now(),
    },
  });
  const balances = async () => Promise.all([NOA, DAN].map(async (email) =>
    (await store.getAccount(email))?.balanceAgorot));
  return { store, model, graph, balances };
}

describe("the assistant's memory across a restart", () => {
  // `it.each` = the same test once per value; `%s` prints the value.
  it.each<Saver>(['account', 'demo'])('the %s saver: earlier turns and a ' +
    'paused transfer come back; the yes pays', async (saver) => {
    const first = await testDatabase(); // empty, a fresh database each time
    const on = userConfig('r-1', NOA);
    let card: ConfirmCard | undefined;
    try {
      const before = await start(first, saver, answer('You have 1,000.'), sendCall);
      for (const [email, balanceAgorot] of [[NOA, 100_000], [DAN, 5_000]] as const) {
        const account = { email, verified: true, balanceAgorot, phone: '0501234567' };
        await before.store.swapAccount(email, undefined, { ...account, version: newVersion() });
      }
      await before.graph.invoke(ask('What is my balance?'), on);
      const paused = await before.graph.invoke(ask('Send Dan 10.50'), on);
      const { __interrupt__: waits } = paused as { __interrupt__?: { value: ConfirmCard }[] };
      card = waits?.[0]?.value;
      expect(await before.balances()).toEqual([100_000, 5_000]); // nothing yet
    } finally {
      await first.close(); // the server stops
    }
    if (!card) throw new Error('the run did not pause');

    const second = await reopen(first);
    try {
      const after = await start(second, saver, answer('Sent.'), answer('Your balance.'));
      const state = await after.graph.getState(on);
      expect(state.next).toEqual(['confirm']); // still waiting for the yes
      expect(state.values.confirming).toEqual(card); // the card we pay from
      // LangGraph's own record of the pause, kept in the writes collection.
      const confirm = state.tasks.find((task) => task.name === 'confirm');
      expect(confirm?.interrupts[0]?.value).toEqual(card);
      const yes = { id: card.id, confirm: true };
      const resume = new Command({ resume: yes }) as Command<unknown, never, never>;
      await after.graph.invoke(resume, userConfig('r-1', NOA, yes));
      expect(await after.balances()).toEqual([98_950, 6_050]); // once
      // The next question: Claude's call holds the turns from before, in
      // order (two earlier turns are sent, and this thread has two).
      await after.graph.invoke(ask('What did I ask first?'), on);
      expect(brief(after.model.seen.at(-1)).slice(1)).toEqual([
        'human:What is my balance?',
        'ai:{"kind":"answered","answer":"You have 1,000."}',
        'human:Send Dan 10.50',
        'ai:', // the send_money call, which has no text
        'tool:{"status":"sent"}',
        'ai:{"kind":"answered","answer":"Sent."}',
        'human:What did I ask first?',
      ]);
      const call = after.model.seen.at(-1)?.[4]; // [0] is the rules
      expect(AIMessage.isInstance(call) && call.tool_calls?.[0]?.args).toEqual(send);
      expect(after.model.seen).toHaveLength(2); // the yes's wording, then this
    } finally {
      await second.close();
    }
  });
});
