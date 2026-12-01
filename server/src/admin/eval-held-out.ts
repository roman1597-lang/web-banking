// When the held-out cases may be scored (D138): once, and once more only
// if the first score failed, its failed cases moved to the tuning cases,
// new ones replaced them, and the prompt, model or effort changed (D159).

import type { EvalCase } from './eval-cases';
import { caseHash, type Result } from './eval-files';
import type { Plan } from './eval-plan';

// Two fixed names, so two runs at once can't both be the second score.
const [FIRST, SECOND] = ['held-out-1.json', 'held-out-2.json'];

/** What the model is asked: the turns, whatever the id and the checks. */
const question = (c: EvalCase) => JSON.stringify(c.turns);

/** Throws if a question is in both sets: tuning has seen it. It finds
 * exact copies only, not a question in other words. */
function checkApart(tuning: EvalCase[], held: EvalCase[]): void {
  const seen = new Set(tuning.map(question));
  if (held.some((c) => seen.has(question(c)))) {
    throw new Error('A question is in both sets: replace the held-out one');
  }
}

/** Throws unless a second score may follow `first`, as far as that can be
 * checked without reading the held-out cases. */
function checkSecond(first: Result, plan: Plan, tuning: EvalCase[]): void {
  // A pass needs no second score. A first one that crashed may have been
  // about to fail, so the developer decides about its file.
  if (first.failed !== true) {
    throw new Error("The first held-out score didn't fail: no second one");
  }
  if (first.settings === plan.settings) {
    throw new Error('A second score with the same settings is a rerun');
  }
  const failed = first.failedHashes ?? [];
  const now = new Set(tuning.map(caseHash));
  if (failed.length === 0 || !failed.every((h) => now.has(h))) {
    throw new Error('First move each failed held-out case to cases/');
  }
}

/** Picks this score's file and reads its cases, or throws. The normal run
 * has passed on `tuning`. `read` gives a result file, if there is one;
 * `load` reads the held-out cases, so it comes after every other check. */
export function openHeldOut(
  plan: Plan,
  tuning: EvalCase[],
  read: (name: string) => Result | undefined,
  load: () => EvalCase[],
): { name: string; cases: EvalCase[] } {
  if (read(SECOND)) {
    throw new Error('Held-out was scored twice: now the developer decides');
  }
  const first = read(FIRST);
  if (first) checkSecond(first, plan, tuning);
  const cases = load();
  if (first) {
    const held = new Set(cases.map(caseHash));
    const failed = first.failedHashes ?? [];
    const others = first.cases.filter((h) => !failed.includes(h));
    // checkSizes (in `load`) makes sure that others replace them.
    if (failed.some((h) => held.has(h)) || !others.every((h) => held.has(h))) {
      throw new Error(
        'Held-out: the failed cases must go, and the others must stay',
      );
    }
  }
  checkApart(tuning, cases);
  return { name: first ? SECOND : FIRST, cases };
}
