// One run per thread at a time (phase 9; D174, D168). A run takes its
// thread's busy mark in this server process and frees it when it ends,
// by an error too. A second message or answer meanwhile is refused, and
// the route will answer 409. Without it, a new message that lands while a yes
// is paying is told "cancelled" and the money moves anyway (#289's
// reviews). Watch AI: "two runs on one thread at once".
import { beforeAll, describe, expect, it } from '@jest/globals';
import { bankPaid, bankPay, bankReceiver } from '../src/assistant/bank';
import type { Pay } from '../src/assistant/bank';
import { alone, processLocks, ThreadBusyError } from '../src/assistant/busy';
import { buildAssistantGraph } from '../src/assistant/graph';
import { runInput } from '../src/assistant/thread';
import { accountTools, bankAccount, userConfig } from '../src/assistant/tools';
import { openCheckpointers } from '../src/store/mongo/checkpointers';
import {
  ANSWER,
  balance,
  build,
  clock,
  DAN,
  NOA,
  on,
  paid,
  propose,
  results,
  resume,
  setUp,
} from './assistant-transfer-helpers';
import { fileStore } from './mongo';
import { ScriptedModel } from './scripted-model';

beforeAll(setUp);
const BUSY = ThreadBusyError;
/** A promise and the function that settles it: a run held open. */
function gate() {
  let open = () => {};
  const shut = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { shut, open };
}

describe('one run per thread', () => {
  it('a second run is refused at once, never queued; then free', async () => {
    const locks = processLocks();
    const held = gate();
    const first = alone(locks, 't-1', () => held.shut);
    // Started in the same tick as the first: the mark is already taken.
    await expect(alone(locks, 't-1', async () => 1)).rejects.toThrow(BUSY);
    await expect(alone(locks, 't-2', async () => 2)).resolves.toBe(2);
    held.open();
    await first;
    await expect(alone(locks, 't-1', async () => 3)).resolves.toBe(3);
    const fails = alone(locks, 't-1', async () => {
      throw new Error('down');
    });
    await expect(fails).rejects.toThrow('down');
    const throws = () => {
      throw new Error('at once'); // before any promise exists
    };
    await expect(alone(locks, 't-1', throws)).rejects.toThrow('at once');
    await expect(alone(locks, 't-1', async () => 4)).resolves.toBe(4);
  });

  it('a message while a yes pays: refused; the yes says sent', async () => {
    const card = await propose('r-1', { toEmail: DAN, amountAgorot: 1050 });
    const before = [await balance(NOA), await balance(DAN)];
    const { connection, store } = await fileStore();
    const savers = await openCheckpointers(connection);
    if (!savers) throw new Error('no savers');
    const deps = { store, clock, notifier: { transferReceived: () => {} } };
    const held = gate();
    const entered = gate(); // opens when the payment has started
    const pay: Pay = async (from, input, key) => {
      entered.open();
      await held.shut; // the payment is in flight
      return bankPay(deps)(from, input, key);
    };
    const graph = buildAssistantGraph({
      model: new ScriptedModel([ANSWER]),
      checkpointer: savers.account,
      tools: accountTools(bankAccount(deps)),
      system: 'Rules.',
      transfer: {
        pay,
        paid: bankPaid(deps),
        receiver: bankReceiver(deps),
        now: () => clock.now(),
      },
    });
    const locks = processLocks();
    const yes = { id: card.id, confirm: true };
    const settings = userConfig('r-1', NOA, yes);
    const resumed = () => graph.invoke(resume(yes), settings);
    const paying = alone(locks, 'r-1', resumed);
    const ask = async () => {
      const next = build(ANSWER).graph;
      const input = await runInput(next, 'r-1', [], 'Never mind.', paid, NOA);
      return next.invoke(input, on('r-1'));
    };
    await entered.shut; // the yes is inside the payment now
    await expect(alone(locks, 'r-1', ask)).rejects.toThrow(BUSY);
    held.open();
    expect(results((await paying).messages).at(-1)).toBe('{"status":"sent"}');
    const after = [before[0]! - 1050, before[1]! + 1050];
    expect([await balance(NOA), await balance(DAN)]).toEqual(after);
    // Free again: the message now runs, after the paid turn.
    const run = await alone(locks, 'r-1', ask);
    expect(results(run.messages)).toEqual(['{"status":"sent"}']);
  });
});
