// The assistant's transfer (phase 9; D163, D170): Claude can only ask for
// one. The graph pauses (`interrupt`) with a card our code built; the money
// moves in the node after the pause, through the bank's `sendMoney`, only
// on the user's yes. Watch AI: "money moved before `interrupt`", "an amount
// or a receiver read from the confirm request".
import { beforeAll, describe, expect, it } from '@jest/globals';
import { sendMoneyTool } from '../src/assistant/transfer';
import {
  ANSWER,
  answer,
  ask,
  balance,
  build,
  cardOf,
  clock,
  confirm,
  DAN,
  NOA,
  notices,
  on,
  propose,
  results,
  sendCall,
  setUp,
} from './assistant-transfer-helpers';

beforeAll(setUp);
const TEN_FIFTY = { toEmail: DAN, amountAgorot: 1050 };
// D170's 5 minutes, written out: a changed limit must fail here.
const FIVE_MINUTES_MS = 5 * 60_000;

describe("the assistant's transfer", () => {
  it('pauses for a yes; the money moves once, after it, as shown', async () => {
    // As Claude might send it: the route's own rules tidy the address.
    const typed = { toEmail: ' Dan@Example.com ', amountAgorot: 1050 };
    const first = build(sendCall(typed));
    expect(first.model.bound?.tools).toContain(sendMoneyTool); // offered
    const paused = await first.graph.invoke(ask('Send Dan 10.50'), on('t-1'));
    const card = cardOf(paused);
    const expiresAt = new Date(clock.now().getTime() + FIVE_MINUTES_MS);
    expect(card).toEqual({
      id: expect.any(String),
      ...TEN_FIFTY, // from the tool call's arguments, by our code
      expiresAt: expiresAt.toISOString(),
    });
    expect(await balance(NOA)).toBe(100_000); // nothing moved before the yes
    expect(first.model.seen).toHaveLength(1); // and Claude is not asked again
    // A new graph object, as after a restart: the pause is in MongoDB.
    // The browser sends an id and a yes; anything else in it is ignored.
    const more = { toEmail: NOA, amountAgorot: 99_000 };
    const { model, graph } = build(ANSWER);
    const done = await graph.invoke(answer(card.id, true, more), on('t-1'));
    expect([await balance(NOA), await balance(DAN)]).toEqual([98_950, 6_050]);
    expect(results(done.messages)).toEqual(['{"status":"sent"}']);
    expect(model.seen).toHaveLength(1); // Claude words the answer from it
    expect(notices).toEqual([DAN, NOA]); // phase 7's notice, once each
    // The same yes again: the thread has finished, so nothing runs.
    await graph.invoke(answer(card.id, true), on('t-1'));
    expect(await balance(NOA)).toBe(98_950);
  });

  it("a no, or another card's id, moves nothing", async () => {
    const before = await balance(NOA);
    const card = await propose('t-2', TEN_FIFTY);
    expect(await confirm('t-2', card.id, false)).toEqual([
      '{"status":"cancelled"}',
    ]);
    await propose('t-3', TEN_FIFTY);
    // A yes for the first thread's card does not confirm this one.
    expect(await confirm('t-3', card.id, true)).toEqual([
      '{"status":"cancelled"}',
    ]);
    expect(await balance(NOA)).toBe(before);
  });

  it('a yes is good for 5 minutes, to the millisecond (D170)', async () => {
    const before = (await balance(NOA)) ?? 0;
    const inTime = await propose('t-4', TEN_FIFTY);
    clock.advance(FIVE_MINUTES_MS); // the last moment
    const sent = await confirm('t-4', inTime.id, true);
    expect(sent).toEqual(['{"status":"sent"}']);
    const late = await propose('t-5', TEN_FIFTY);
    clock.advance(FIVE_MINUTES_MS + 1); // one millisecond past it
    expect(await confirm('t-5', late.id, true)).toEqual([
      '{"status":"expired"}',
    ]);
    expect(await balance(NOA)).toBe(before - 1050); // only the first moved
  });

  it('two yeses at once move the money once (D64)', async () => {
    const before = (await balance(NOA)) ?? 0;
    const card = await propose('t-6', TEN_FIFTY);
    // Nothing locks a thread, so both runs reach the paying node. The key
    // is the thread's and the card's, so the second is a replay.
    await Promise.allSettled([
      confirm('t-6', card.id, true),
      confirm('t-6', card.id, true),
    ]);
    expect(await balance(NOA)).toBe(before - 1050);
  });
});
