// Which eval runs may start (D138, D144, D159), from the result files in
// the suite's folder. A result that isn't merged here yet can't be seen.

import * as fs from 'node:fs';
import { join } from 'node:path';
import type { EvalCase } from './eval-cases';
import {
  fileName,
  type OpenRun,
  ranHash,
  readResult,
  startRun,
} from './eval-files';
import { openHeldOut } from './eval-held-out';
import type { EvalSet, Plan } from './eval-plan';
import { PHASE8, type Suite, type SuiteCase } from './eval-suite';

/** Starts a run of `suite` in `root` (server/eval/), or throws. It makes
 * the run's file, so call it just before the first call to Claude. */
export function openRun(root: string, plan: Plan): OpenRun<EvalCase>;
export function openRun<C extends SuiteCase>(root: string, plan: Plan, suite: Suite<C>): OpenRun<C>;
export function openRun(root: string, plan: Plan, suite: Suite = PHASE8): OpenRun {
  const dir = join(root, suite.results);
  fs.mkdirSync(dir, { recursive: true });
  const names = fs.readdirSync(dir);
  const load = (set: EvalSet) => suite.load(root, set);

  const tuning = load('cases');
  const ran = ranHash(tuning, suite);
  // Every run of the real prompt with these settings, on any cases, the
  // held-out ones too. One that failed, crashed or still runs counts for
  // good: changed cases, or a changed cap or mark, must not hide it.
  const allPassed = names
    .filter((name) => /^(cases_|held-out-)/.test(name))
    .map((name) => readResult(dir, name))
    .filter((result) => result.settings === plan.normal)
    .every((result) => result.passed === true);
  if (plan.set === 'held-out' || plan.planted !== undefined) {
    // The last pass must be on what would run now (see ranHash).
    const now = fileName({ settings: plan.normal }, ran);
    if (!allPassed || !names.includes(now)) {
      throw new Error(
        'First the normal run must pass on these cases, and every ' +
          'earlier one with its settings must have passed',
      );
    }
  }
  if (plan.set === 'held-out') {
    const read = (name: string) =>
      names.includes(name) ? readResult(dir, name) : undefined;
    // Every saved tuning run, of any settings, whether it passed, failed or
    // crashed (an undecided one isn't saved), since cases/ may no longer
    // have its questions. A break only runs what a normal run has run.
    const tuningRuns = names.filter((name) => name.startsWith('cases_'));
    const seen = new Set(
      tuningRuns.flatMap((name) => readResult(dir, name).questions),
    );
    const heldOut = () => load('held-out');
    const { name, cases } = openHeldOut(tuning, seen, read, heldOut);
    return startRun(dir, name, plan, cases, suite);
  }
  const name = fileName(plan, ran);
  // New cases allow another run, but never after the real prompt failed:
  // that would be a rerun to get a pass. A break's own fails don't count.
  if (names.includes(name) || !allPassed) {
    throw new Error('Never rerun the same settings to get a pass (D144)');
  }
  return startRun(dir, name, plan, tuning, suite);
}
