// The thread stays valid after a pause or a failure (phase 9; D169).
// Claude refuses a history where a tool call has no result. So the next
// message first answers every call the last run left: a card still
// waiting is cancelled, a call of a run that failed gets "failed". (A
// payment the bank already committed: assistant-repair-paid.test.ts.)
// Watch AI: "a tool call with no result sent to Claude".
import { beforeAll, describe, expect, it } from '@jest/globals';
import type { BaseMessage } from '@langchain/core/messages';
import { runInput } from '../src/assistant/thread';
import { userConfig } from '../src/assistant/tools';
import {
  ANSWER,
  ask,
  balance,
  bank,
  build,
  calls,
  confirm,
  DAN,
  NOA,
  on,
  paid,
  propose,
  resume,
  setUp,
} from './assistant-transfer-helpers';

beforeAll(setUp);
const TEN_FIFTY = { toEmail: DAN, amountAgorot: 1050 };
const FAILED = 'tool:{"status":"failed"}';
const brief = (messages: BaseMessage[] = []) =>
  messages.map((message) => `${message.getType()}:${message.text}`);
const both = async () => [await balance(NOA), await balance(DAN)];

/** Asks `text` on `thread` as the route will, through `runInput`;
 * returns what Claude received, without the rules. */
async function next(thread: string, text: string, user = NOA) {
  const { model, graph } = build(ANSWER);
  const input = await runInput(graph, thread, [], text, paid, NOA);
  await graph.invoke(input, on(thread, user));
  return brief(model.seen[0]).slice(1);
}

describe('the next message after a pause or a failure', () => {
  it('a waiting card: its call gets cancelled; nothing moves', async () => {
    const before = await both();
    const card = await propose('w-1', TEN_FIFTY);
    expect(await next('w-1', 'Never mind.')).toEqual([
      'human:Send it.',
      'ai:', // the send_money call
      'tool:{"status":"cancelled"}',
      'human:Never mind.',
    ]);
    // The card is gone: its yes now moves nothing.
    const { values } = await build().graph.getState(on('w-1'));
    expect(values.confirming).toBeNull();
    const yes = { id: card.id, confirm: true };
    const answered = userConfig('w-1', NOA, yes);
    await build(ANSWER).graph.invoke(resume(yes), answered);
    expect(await both()).toEqual(before);
  });

  it('a run that failed: each call it left gets "failed"', async () => {
    // A read for a user with no account throws: the run fails (D169).
    const ghost = 'ghost@example.com';
    const reads = calls(['get_balance', {}], ['get_recent_transactions', {}]);
    const run = build(reads).graph.invoke(ask('Balance?'), on('f-1', ghost));
    await expect(run).rejects.toThrow();
    expect(await next('f-1', 'Again?', ghost)).toEqual([
      'human:Balance?',
      'ai:',
      FAILED,
      FAILED,
      'human:Again?',
    ]);
  });

  it('a payment that never happened, then a message: cancelled', async () => {
    const before = await both();
    const card = await propose('n-1', TEN_FIFTY);
    bank.down = true;
    try {
      await expect(confirm('n-1', card.id, true)).rejects.toThrow('down');
    } finally {
      bank.down = false;
    }
    expect((await next('n-1', 'Did it go?')).at(-2))
      .toBe('tool:{"status":"cancelled"}');
    expect(await both()).toEqual(before);
  });

  it('a transfer call with no card (no user bound): "failed"', async () => {
    const unbound = { configurable: { thread_id: 'c-1' } };
    const asks = build(calls(['send_money', TEN_FIFTY])).graph;
    await expect(asks.invoke(ask('Send it.'), unbound)).rejects.toThrow();
    expect((await next('c-1', 'Again?')).at(-2)).toBe(FAILED);
  });
});
