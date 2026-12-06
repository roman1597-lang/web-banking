// The assistant's transfer (phase 9; D163, D170): Claude can only ask for
// one. The graph pauses (`interrupt`) with a card our code built; the money
// moves in the node after the pause, through the bank's `sendMoney`, only
// on the user's yes. Watch AI: "money moved before `interrupt`", "an amount
// or a receiver read from the confirm request".
import { beforeAll, describe, expect, it } from '@jest/globals';
import { userConfig } from '../src/assistant/tools';
import { sendMoneyTool } from '../src/assistant/transfer';
import {
  ask,
  bank,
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
  resume,
  sendCall,
  setUp,
} from './assistant-transfer-helpers';

beforeAll(setUp);
const TEN_FIFTY = { toEmail: DAN, amountAgorot: 1050 };
// D170's 5 minutes, written out: a changed limit must fail here.
const FIVE_MINUTES_MS = 5 * 60_000;
const SENT = ['{"status":"sent"}'];
const CANCELLED = ['{"status":"cancelled"}'];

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
      fromEmail: NOA,
      ...TEN_FIFTY, // from the tool call's arguments, by our code
      expiresAt: expiresAt.toISOString(),
    });
    expect(await balance(NOA)).toBe(100_000); // nothing moved before the yes
    expect(first.model.seen).toHaveLength(1); // and Claude is not asked again
    // The browser sends an id and a yes; anything else in it is ignored.
    // `confirm` builds a new graph, as after a restart: the pause is in
    // MongoDB.
    const more = { toEmail: NOA, amountAgorot: 99_000, fromEmail: DAN };
    expect(await confirm('t-1', card.id, true, NOA, more)).toEqual(SENT);
    expect([await balance(NOA), await balance(DAN)]).toEqual([98_950, 6_050]);
    expect(notices).toEqual([DAN, NOA]); // phase 7's notice, once each
    // The same yes again: the thread has finished, so nothing runs.
    const again = { id: card.id, confirm: true };
    await build().graph.invoke(resume(again), userConfig('t-1', NOA, again));
    expect(await balance(NOA)).toBe(98_950);
  });

  it("a no, a yes that is not `true`, another card's id: nothing", async () => {
    const before = [await balance(NOA), await balance(DAN)];
    const card = await propose('t-2', TEN_FIFTY);
    expect(await confirm('t-2', card.id, false)).toEqual(CANCELLED);
    const other = await propose('t-3', TEN_FIFTY);
    // A yes for the first thread's card does not confirm this one.
    expect(await confirm('t-3', card.id, true)).toEqual(CANCELLED);
    const third = await propose('t-3', TEN_FIFTY);
    expect(third.id).not.toBe(other.id);
    expect(await confirm('t-3', third.id, 'yes')).toEqual(CANCELLED);
    const mine = await propose('t-4', TEN_FIFTY);
    // Dan's run on Noa's thread is our bug: it fails, and Dan pays nothing.
    const dans = confirm('t-4', mine.id, true, DAN);
    await expect(dans).rejects.toThrow('another user');
    expect([await balance(NOA), await balance(DAN)]).toEqual(before);
    expect(await confirm('t-4', mine.id, true)).toEqual(SENT); // Noa still can
  });

  it('a no after a yes that failed moves nothing', async () => {
    const before = await balance(NOA);
    const card = await propose('t-5', TEN_FIFTY);
    bank.down = true; // the yes reaches the bank, which throws (D169)
    await expect(confirm('t-5', card.id, true)).rejects.toThrow('down');
    bank.down = false;
    // LangGraph kept that yes with the failed try; this run's no wins.
    expect(await confirm('t-5', card.id, false)).toEqual(CANCELLED);
    expect(await balance(NOA)).toBe(before);
  });

  it('a yes is good for 5 minutes, to the millisecond (D170)', async () => {
    const before = (await balance(NOA)) ?? 0;
    const inTime = await propose('t-6', TEN_FIFTY);
    clock.advance(FIVE_MINUTES_MS); // the last moment
    expect(await confirm('t-6', inTime.id, true)).toEqual(SENT);
    const late = await propose('t-7', TEN_FIFTY);
    clock.advance(FIVE_MINUTES_MS + 1); // one millisecond past it
    expect(await confirm('t-7', late.id, true)).toEqual([
      '{"status":"expired"}',
    ]);
    expect(await balance(NOA)).toBe(before - 1050); // only the first moved
  });

  it('two yeses at once move the money once (D64)', async () => {
    const before = (await balance(NOA)) ?? 0;
    const card = await propose('t-8', TEN_FIFTY);
    const tries = bank.keys.length;
    // Nothing locks a thread, so both runs reach the bank. The key is the
    // thread's and the card's, so the second is a replay.
    const both = [confirm('t-8', card.id, true), confirm('t-8', card.id, true)];
    expect(await Promise.all(both)).toEqual([SENT, SENT]);
    const [one, two, ...rest] = bank.keys.slice(tries);
    expect([one, rest]).toEqual([two, []]);
    expect(await balance(NOA)).toBe(before - 1050);
    // The next transfer on the thread is a new card: a new key, and paid.
    const next = await propose('t-8', TEN_FIFTY);
    expect(await confirm('t-8', next.id, true)).toEqual(SENT);
    expect(bank.keys.at(-1)).not.toBe(one);
    expect(await balance(NOA)).toBe(before - 2100);
  });
});
