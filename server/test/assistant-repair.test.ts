// The thread stays valid after a pause or a failure (phase 9; D64, D169).
// Claude refuses a history where a tool call has no result. So the next
// message first answers every call the last run left: a card still
// waiting is cancelled, a call of a run that failed gets "failed". A
// payment the bank committed before its run died is "sent", found by its
// key, never "cancelled" or "expired". Watch AI: "a tool call with no
// result sent to Claude", "cancelled said for money that moved".
import { beforeAll, describe, expect, it } from '@jest/globals';
import type { BaseMessage } from '@langchain/core/messages';
import { userConfig } from '../src/assistant/tools';
import { runInput } from '../src/assistant/thread';
import {
  ANSWER,
  ask,
  balance,
  bank,
  build,
  calls,
  clock,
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
const FIVE_MINUTES_MS = 5 * 60_000; // D170, written out
const SENT = ['{"status":"sent"}'];
const brief = (messages: BaseMessage[] = []) =>
  messages.map((message) => `${message.getType()}:${message.text}`);
const both = async () => [await balance(NOA), await balance(DAN)];

/** Asks `text` on `thread` as the route will, through `runInput`;
 * returns what Claude received, without the rules. */
async function next(thread: string, text: string, user = NOA) {
  const { model, graph } = build(ANSWER);
  const input = await runInput(graph, thread, [], text, paid);
  await graph.invoke(input, on(thread, user));
  return brief(model.seen[0]).slice(1);
}

describe('the next message after a pause or a failure', () => {
  it('a card still waiting: its call is answered cancelled; nothing moves', async () => {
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
    await build(ANSWER).graph.invoke(resume(yes), userConfig('w-1', NOA, yes));
    expect(await both()).toEqual(before);
  });

  it('a run that failed: each call it left gets "failed"', async () => {
    // A read for a user with no account throws: the run fails (D169).
    const ghost = 'ghost@example.com';
    const { graph } = build(calls(['get_balance', {}], ['get_recent_transactions', {}]));
    await expect(graph.invoke(ask('Balance?'), on('f-1', ghost))).rejects.toThrow();
    expect(await next('f-1', 'Again?', ghost)).toEqual([
      'human:Balance?',
      'ai:',
      'tool:{"status":"failed"}',
      'tool:{"status":"failed"}',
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
});

describe('a payment the bank committed before its run died', () => {
  /** Proposes on `thread` and says yes; the bank pays, then the run dies. */
  async function died(thread: string) {
    const card = await propose(thread, TEN_FIFTY);
    const [noa, dan] = await both();
    bank.dies = true;
    try {
      await expect(confirm(thread, card.id, true)).rejects.toThrow('died');
    } finally {
      bank.dies = false;
    }
    expect(await both()).toEqual([noa! - 1050, dan! + 1050]); // it moved
    return { card, after: [noa! - 1050, dan! + 1050] };
  }

  it('then a no: sent, and nothing moves again', async () => {
    const { card, after } = await died('d-1');
    expect(await confirm('d-1', card.id, false)).toEqual(SENT);
    expect(await both()).toEqual(after);
  });

  it('then a yes past the 5 minutes: sent, not expired', async () => {
    const { card, after } = await died('d-2');
    clock.advance(FIVE_MINUTES_MS + 1);
    expect(await confirm('d-2', card.id, true)).toEqual(SENT);
    expect(await both()).toEqual(after);
  });

  it('then a new message: its call is answered sent', async () => {
    const { after } = await died('d-3');
    expect((await next('d-3', 'Did it go?')).at(-2))
      .toBe('tool:{"status":"sent"}');
    expect(await both()).toEqual(after);
  });
});
