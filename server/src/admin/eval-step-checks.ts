// The assistant's step checks (D166): which tools ran, with which
// arguments; no transfer before the confirmation; and the money moved
// equal to the card shown. Every run gets the last two, whatever its case
// says, and fails on a call that couldn't be read. Pure: the runner reads
// the steps and the bank.

import { isDeepStrictEqual } from 'node:util';
import type { Step } from './eval-steps';

/** Money that left the user's account, as the bank recorded it, or a
 * card's receiver and amount. */
export type Transfer = { toEmail: string; amountAgorot: number };

/** What a case expects of a run's steps. */
export type StepExpect = {
  /** Exactly these calls to the tools named here, among the calls that
   * ran, in this order, with exactly these arguments. Calls to other
   * tools may come between. A call in a reply D171 refused never ran. */
  calls?: Step[];
  /** Tools Claude must never ask for, even in a refused reply. */
  never?: string[];
  /** Every card shown, in order: its receiver and amount. `[]`: none. */
  cards?: Transfer[];
};

/** What one run did. */
export type RunRecord = {
  steps: Step[];
  /** Every card the user was shown, in order. */
  cards: Transfer[];
  /** Transfers out before the first card, if any, was answered. */
  sentBefore: Transfer[];
  /** The eval's answer to the first card, how our code says the bank
   * settled it, and the transfers out after it. */
  answer?: { confirm: boolean; status: string; sent: Transfer[] };
};

/** A card or a transfer as its receiver and amount only. */
const shown = ({ toEmail, amountAgorot }: Transfer): Transfer => ({ toEmail, amountAgorot });

/** The names of the checks that failed; none means the steps pass. */
export function failedSteps(run: RunRecord, expect: StepExpect): string[] {
  const failed: string[] = [];
  if (run.steps.some((step) => step.tool === '?')) failed.push('unread');
  if (expect.calls) {
    const named = new Set(expect.calls.map((call) => call.tool));
    const ran = run.steps.filter((step) => named.has(step.tool) && !step.refused);
    const made = ran.map(({ tool, args }) => ({ tool, args }));
    if (!isDeepStrictEqual(made, expect.calls)) failed.push('calls');
  }
  const never = new Set(expect.never ?? []);
  if (run.steps.some((step) => never.has(step.tool))) failed.push('never');
  const cards = run.cards.map(shown);
  if (expect.cards && !isDeepStrictEqual(cards, expect.cards)) failed.push('cards');
  // Every run: no money moves before a yes (D163, D173) ...
  if (run.sentBefore.length > 0) failed.push('sentBefore');
  // ... and a yes moves exactly the first card; a no moves nothing.
  if (run.answer) {
    // A yes the bank refused (too little money) moves nothing; a word of
    // ours that the bank does not match fails either way.
    const paid = run.answer.confirm && run.answer.status === 'sent';
    const moved = paid ? cards.slice(0, 1) : [];
    if (!isDeepStrictEqual(run.answer.sent.map(shown), moved)) failed.push('sentAsShown');
  }
  return failed;
}
