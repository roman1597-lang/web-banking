// A payment the bank committed before its run died (phase 9; D64): a yes
// whose run failed after `sendMoney`. The card is still waiting, and the
// money moved. A later no, another card's id, a late yes or a new message
// must find the payment by its key and say "sent", never "cancelled" or
// "expired". Watch AI: "cancelled said for money that moved".
import { beforeAll, describe, expect, it } from '@jest/globals';
import { bankPay } from '../src/assistant/bank';
import { runInput } from '../src/assistant/thread';
import {
  addAccount,
  ANSWER,
  balance,
  bank,
  build,
  clock,
  confirm,
  DAN,
  NOA,
  on,
  paid,
  propose,
  setUp,
} from './assistant-transfer-helpers';
import { fileStore } from './mongo';

beforeAll(setUp);
const TEN_FIFTY = { toEmail: DAN, amountAgorot: 1050 };
const FIVE_MINUTES_MS = 5 * 60_000; // D170, written out
const SENT = ['{"status":"sent"}'];
const both = async () => [await balance(NOA), await balance(DAN)];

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
  const after = [noa! - 1050, dan! + 1050];
  expect(await both()).toEqual(after); // it moved
  return { card, after };
}

describe('a payment the bank committed before its run died', () => {
  it('then a no: sent, and nothing moves again', async () => {
    const { card, after } = await died('d-1');
    expect(await confirm('d-1', card.id, false)).toEqual(SENT);
    expect(await both()).toEqual(after);
  });

  it("then another card's id: sent", async () => {
    const { after } = await died('d-4');
    expect(await confirm('d-4', 'another-card', true)).toEqual(SENT);
    expect(await both()).toEqual(after);
  });

  it('then a yes past the 5 minutes: sent, not expired', async () => {
    const { card, after } = await died('d-2');
    clock.advance(FIVE_MINUTES_MS + 1); // later cards start from here
    expect(await confirm('d-2', card.id, true)).toEqual(SENT);
    expect(await both()).toEqual(after);
  });

  it('then a new message: its call is answered sent', async () => {
    const { after } = await died('d-3');
    const { model, graph } = build(ANSWER);
    const input = await runInput(graph, 'd-3', [], 'Did it go?', paid, NOA);
    await graph.invoke(input, on('d-3'));
    expect(model.seen[0]?.at(-2)?.text).toBe('{"status":"sent"}');
    expect(await both()).toEqual(after);
  });

  // `it.each` = the same test once per value; `%s` prints the value.
  const CAROL = 'carol@example.com';
  it.each([
    ['k-1', { toEmail: DAN, amountAgorot: 1 }], // another amount
    ['k-2', { toEmail: CAROL, amountAgorot: 1050 }], // another receiver
  ])("the card's key used for another transfer (%s)", async (t, other) => {
    const { store } = await fileStore(); // the database the graph uses
    const deps = { store, clock, notifier: { transferReceived: () => {} } };
    await addAccount(CAROL, 0);
    const card = await propose(t, TEN_FIFTY);
    // POST /transfers takes any key: another transfer under the card's.
    await bankPay(deps)(NOA, other, `assistant:${t}:${card.id}`);
    const cancelled = ['{"status":"cancelled"}'];
    expect(await confirm(t, card.id, false)).toEqual(cancelled);
  });
});
