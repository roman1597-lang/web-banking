// The assistant asks the bank whether the receiver can take the money
// before it shows a card (his pick, 2026-12-07, D175). Before, a transfer
// to an address with no account paused for a yes and was refused only
// after it (his try-command run). The check is `sendMoney`'s own: a demo
// sender's rule first (D125: any non-demo address, real or unknown, gets
// the same refusal, so a visitor learns nothing about who has an account;
// #292's review), then the store's receiver filter, verified and not an
// ended demo (WB-164). The bank still checks again when it pays: an
// account can end between the card and the yes. Watch AI: "a tool that
// moves money without `sendMoney`'s checks".
import { beforeAll, describe, expect, it } from '@jest/globals';
import { MemorySaver } from '@langchain/langgraph';
import { buildAssistantGraph } from '../src/assistant/graph';
import {
  addAccount,
  ANSWER,
  ask,
  balance,
  bank,
  build,
  clock,
  confirm,
  DAN,
  NOA,
  on,
  pause,
  propose,
  results,
  sendCall,
  setUp,
} from './assistant-transfer-helpers';
import { ScriptedModel } from './scripted-model';

beforeAll(setUp);
const refused = (code: string) => `{"status":"refused","code":"${code}"}`;
const NOT_FOUND = refused('RECEIVER_NOT_FOUND');
const DEMO_ONLY = refused('DEMO_RECEIVER_ONLY');
const MINUTE = 60_000;

/** `user` asks for ₪10.50 to `toEmail` on `thread`; the run must end
 * with the refusal `outcome` and no pause. */
async function refusedBeforeCard(
  thread: string,
  toEmail: string,
  outcome = NOT_FOUND,
  user = NOA,
) {
  const tries = bank.keys.length;
  const asked = sendCall({ toEmail, amountAgorot: 1050 });
  const { model, graph } = build(asked, ANSWER);
  const run = await graph.invoke(ask('Send it.'), on(thread, user));
  expect(pause(run)).toBeUndefined(); // no card, no yes asked
  expect(results(run.messages)).toEqual([outcome]);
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
    // Its last moment counts as over, as in `hasEnded`.
    const now = { demo: true, expiresAt: clock.now() };
    await addAccount('demo-now@example.com', 0, now);
    await refusedBeforeCard('v-2b', 'demo-now@example.com');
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

  it("the user's own address: refused, with no card", async () => {
    // `sendMoney` checks this first, before the sender and the receiver.
    await refusedBeforeCard('v-4', NOA, refused('SELF_TRANSFER'));
    const shouted = NOA.toUpperCase(); // the route's schema lowercases it
    await refusedBeforeCard('v-4b', shouted, refused('SELF_TRANSFER'));
  });

  it('a bank that cannot answer fails the run, with no card', async () => {
    const down = () => Promise.reject(new Error('the database is down'));
    const asked = sendCall({ toEmail: DAN, amountAgorot: 1050 });
    const graph = buildAssistantGraph({
      model: new ScriptedModel([asked]),
      checkpointer: new MemorySaver(),
      tools: [],
      system: 'Rules.',
      transfer: {
        pay: down,
        paid: down,
        receiver: down,
        now: () => clock.now(),
      },
    });
    const run = graph.invoke(ask('Send it.'), on('v-10'));
    await expect(run).rejects.toThrow('down'); // D169: the run fails
    const { values } = await graph.getState(on('v-10'));
    expect(values.confirming ?? null).toBeNull();
    // The next message answers its call "failed": assistant-repair.test.ts.
  });

  it('a demo sender: one refusal, real address or unknown', async () => {
    const demo = 'demo-me@example.com';
    const ends = new Date(clock.now().getTime() + 60 * MINUTE);
    await addAccount(demo, 5_000, { demo: true, expiresAt: ends });
    await refusedBeforeCard('v-5', DAN, DEMO_ONLY, demo); // a real account
    await refusedBeforeCard('v-6', 'nobody@example.org', DEMO_ONLY, demo);
    await refusedBeforeCard('v-6b', demo, refused('SELF_TRANSFER'), demo);
    const gone = { demo: true, expiresAt: new Date(clock.now().getTime() - 1) };
    await addAccount('demo-gone@example.com', 0, gone);
    await refusedBeforeCard('v-8', 'demo-gone@example.com', DEMO_ONLY, demo);
    // Another demo account can take it: the card shows.
    const live = { demo: true, expiresAt: ends };
    await addAccount('demo-you@example.com', 0, live);
    const to = { toEmail: 'demo-you@example.com', amountAgorot: 1050 };
    expect((await propose('v-7', to, demo)).toEmail).toBe(to.toEmail);
  });

  it('a sender no longer logged in fails the run', async () => {
    // A deleted demo's access cookie lives up to 15 minutes; were it read
    // as a real sender, a card would again tell which accounts exist.
    const past = new Date(clock.now().getTime() - 1);
    const ended = { demo: true, expiresAt: past };
    await addAccount('demo-ended@example.com', 5_000, ended);
    const users = ['demo-deleted@example.com', 'demo-ended@example.com'];
    for (const user of users) {
      const to = { toEmail: DAN, amountAgorot: 1050 };
      const run = propose(`v-9-${user}`, to, user);
      await expect(run).rejects.toMatchObject({ status: 401 });
    }
  });
});
