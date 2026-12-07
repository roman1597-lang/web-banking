// Shared setup for the assistant's transfer tests (phase 9): accounts in
// the in-memory MongoDB (D100), the bank's real `sendMoney` behind the
// graph, a scripted model, and the real MongoDBSaver, since a pause lives
// in the checkpointer.
import {
  AIMessage,
  type BaseMessage,
  HumanMessage,
} from '@langchain/core/messages';
import { Command } from '@langchain/langgraph';
import { expect } from '@jest/globals';
import { buildAssistantGraph } from '../src/assistant/graph';
import { accountTools, bankAccount, userConfig } from '../src/assistant/tools';
import { bankPaid, bankPay, bankReceiver } from '../src/assistant/bank';
import type { Paid, Pay } from '../src/assistant/bank';
import { type ConfirmCard, SEND_MONEY } from '../src/assistant/transfer';
import {
  type Checkpointers,
  openCheckpointers,
} from '../src/store/mongo/checkpointers';
import { type Account, newVersion, type Store } from '../src/store/store';
import { FakeClock } from './helpers';
import { fileStore } from './mongo';
import { ScriptedModel } from './scripted-model';

export const NOA = 'noa@example.com';
export const DAN = 'dan@example.com';
export const ANSWER = new AIMessage('{"kind":"answered","answer":"ok"}');
export const clock = new FakeClock();
/** Who got phase 7's `transfer:received`, in order. */
export const notices: string[] = [];
const notifier = { transferReceived: (email: string) => notices.push(email) };
/** The payer the graph gets: the bank's, watched. `keys` = the key of
 * each try; `down` = the next tries throw, as a lost database does;
 * `dies` = the next tries pay, then throw, as a run that dies after the
 * bank committed. */
export const bank = { keys: [] as string[], down: false, dies: false };

let store: Store;
let checkpointer: Checkpointers['account'];

/** Noa with ₪1,000 and Dan with ₪50, on an empty database. */
export async function setUp(): Promise<void> {
  const file = await fileStore();
  store = file.store;
  const savers = await openCheckpointers(file.connection);
  if (!savers) throw new Error('no savers');
  checkpointer = savers.account;
  await addAccount(NOA, 100_000);
  await addAccount(DAN, 5_000);
}

export async function addAccount(
  email: string,
  balanceAgorot: number,
  more: Partial<Account> = {},
) {
  const account = { email, verified: true, balanceAgorot, phone: '0501234567' };
  const saved = { ...account, ...more, version: newVersion() };
  await store.swapAccount(email, undefined, saved);
}

export const balance = async (email: string) =>
  (await store.getAccount(email))?.balanceAgorot;

/** An AI message that asks for these tools: `[name, args]` each. */
export function calls(...asked: [string, object][]): AIMessage {
  const toolCalls = asked.map(([name, args], i) => ({
    name,
    args,
    id: `call-${i}`,
  }));
  return new AIMessage({ content: '', tool_calls: toolCalls });
}
/** An AI message that asks for one transfer. */
export const sendCall = (args: object) => calls([SEND_MONEY, args]);

/** A new graph on the shared saver and the bank's own tools, as after a
 * restart, with a model that plays `script`. */
export function build(...script: AIMessage[]) {
  const model = new ScriptedModel(script);
  const deps = { store, clock, notifier };
  const receiver = bankReceiver(deps);
  const pay: Pay = async (from, input, key) => {
    bank.keys.push(key);
    if (bank.down) throw new Error('the database is down');
    const outcome = await bankPay(deps)(from, input, key);
    if (bank.dies) throw new Error('the run died after the payment');
    return outcome;
  };
  const graph = buildAssistantGraph({
    model,
    checkpointer,
    tools: accountTools(bankAccount(deps)),
    system: 'Rules.',
    transfer: { pay, paid, receiver, now: () => clock.now() },
  });
  return { model, graph };
}

/** Whether the bank holds a payment by this sender under this key. */
export const paid: Paid = (from, key, input) =>
  bankPaid({ store })(from, key, input);

/** A run's settings on `thread`, for `user` (Noa unless named). */
export const on = (thread: string, user = NOA) => userConfig(thread, user);
export const ask = (text: string) => ({ messages: [new HumanMessage(text)] });
/** Resumes a paused run. The answer rides along as the resume value
 * too, as a route might send it: the graph must not read it from there.
 * The cast: `invoke` types a Command by the graph's state and nodes. */
export const resume = (answer: object) =>
  new Command({ resume: answer }) as Command<unknown, never, never>;

/** What a run paused with; undefined when it ran to its end. LangGraph
 * returns it beside the state, in a field its types leave out. */
export function pause(run: object): ConfirmCard | undefined {
  const { __interrupt__: waits } = run as { __interrupt__?: unknown[] };
  return (waits?.[0] as { value?: ConfirmCard } | undefined)?.value;
}
/** The card of a paused run; throws if the run did not pause. */
export function cardOf(run: object): ConfirmCard {
  const card = pause(run);
  if (!card) throw new Error('the run did not pause');
  return card;
}
/** The tool results in `messages`, as text. */
export const results = (messages: BaseMessage[]) =>
  messages.filter((m) => m.getType() === 'tool').map((m) => m.text);

/** Asks for a transfer on `thread` and returns the paused run's card. */
export async function propose(thread: string, args: object, user = NOA) {
  const { graph } = build(sendCall(args));
  return cardOf(await graph.invoke(ask('Send it.'), on(thread, user)));
}
/** Answers `thread`'s card on a new graph, with the id and `yes` (and
 * `more`, if a browser sent more); returns the run's tool result. */
export async function confirm(
  thread: string,
  id: string,
  yes: unknown,
  user = NOA,
  more: object = {},
) {
  const { model, graph } = build(ANSWER);
  const answer = { id, confirm: yes, ...more };
  const settings = userConfig(thread, user, answer);
  const run = await graph.invoke(resume(answer), settings);
  expect(model.seen).toHaveLength(1); // Claude words the answer from it
  return results(run.messages).slice(-1); // this run's own result
}
