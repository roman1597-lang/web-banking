// The assistant asks the bank whether the receiver has an account before
// it shows a card (his pick, 2026-12-07, D175). Before, a transfer to an
// address with no account paused for a yes and was refused only after it
// (his try-command run). The check is the store's own receiver filter:
// verified, and not a demo whose 24 hours are over (WB-164). The bank
// still checks again when it pays: an account can end between the card
// and the yes. Watch AI: "a tool that moves money without `sendMoney`'s
// checks".
import { beforeAll, describe, expect, it } from '@jest/globals';
import {
  addAccount,
  ANSWER,
  ask,
  balance,
  bank,
  build,
  clock,
  confirm,
  NOA,
  on,
  pause,
  propose,
  results,
  sendCall,
  setUp,
} from './assistant-transfer-helpers';

beforeAll(setUp);
const NOT_FOUND = '{"status":"refused","code":"RECEIVER_NOT_FOUND"}';
const MINUTE = 60_000;

/** Asks for ₪10.50 to `toEmail` on `thread`; the run must not pause. */
async function refusedBeforeCard(thread: string, toEmail: string) {
  const tries = bank.keys.length;
  const asked = sendCall({ toEmail, amountAgorot: 1050 });
  const { model, graph } = build(asked, ANSWER);
  const run = await graph.invoke(ask('Send it.'), on(thread));
  expect(pause(run)).toBeUndefined(); // no card, no yes asked
  expect(results(run.messages)).toEqual([NOT_FOUND]);
  expect(bank.keys).toHaveLength(tries); // the bank was never asked to pay
  expect(model.seen).toHaveLength(2); // Claude words the refusal
}

describe("the assistant's card needs a receiver with an account", () => {
  it('an address with no account: refused, with no card', async () => {
    await refusedBeforeCard('v-0', 'nobody@example.org');
    expect(await balance(NOA)).toBe(100_000);
  });

  it('an account that is not verified: refused, with no card', async () => {
    await addAccount('una@example.com', 0, { verified: false });
    await refusedBeforeCard('v-1', 'una@example.com');
  });

  it('a demo whose 24 hours are over: refused, with no card', async () => {
    const ended = new Date(clock.now().getTime() - MINUTE);
    const old = { demo: true, expiresAt: ended };
    await addAccount('demo-old@example.com', 0, old);
    await refusedBeforeCard('v-2', 'demo-old@example.com');
  });

  it('an account that ends after the card: the yes is refused', async () => {
    const ends = new Date(clock.now().getTime() + 2 * MINUTE);
    const email = 'demo-soon@example.com';
    await addAccount(email, 0, { demo: true, expiresAt: ends });
    const card = await propose('v-3', { toEmail: email, amountAgorot: 1050 });
    clock.advance(3 * MINUTE); // the card lives 5 minutes; the account 2
    expect(await confirm('v-3', card.id, true)).toEqual([NOT_FOUND]);
    expect([await balance(NOA), await balance(email)]).toEqual([100_000, 0]);
  });
});
