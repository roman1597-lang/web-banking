// What makes one eval (D138, D144): its cases, its pass marks, its result
// files and the model settings a pass covers. The run rules in
// eval-results.ts, eval-files.ts and eval-score.ts hold for each suite
// alike; phase 8's chatbot is the default, and the assistant (box 95) has
// its own.

import { join } from 'node:path';
import { EFFORT, MAX_TOKENS } from '../llm-claude';
import { type EvalCase, loadCases } from './eval-cases';
import { checkSizes, type EvalSet } from './eval-plan';
import { type Mark, MARKS } from './eval-score';

/** What the run rules read of a case: the hashes its whole text and its
 * turns, the marks its type. */
export type SuiteCase = { id: string; type: string; turns: unknown };

export interface Suite<C extends SuiteCase = SuiteCase> {
  /** `set`'s cases from `root` (server/eval/), every size checked: it
   * throws before any call if it can't give them all. */
  load: (root: string, set: EvalSet) => C[];
  /** How often each type's cases run, and how many runs must pass. */
  marks: Readonly<Record<string, Mark>>;
  /** Its result files' folder, from `root`. */
  results: string;
  /** The model's effort and token cap, saved with each run. */
  effort: string;
  maxTokens: number;
}

/** Phase 8's chatbot. */
export const PHASE8: Suite<EvalCase> = {
  load: (root, set) => {
    const cases = loadCases(join(root, set));
    checkSizes(set, cases);
    return cases;
  },
  marks: MARKS,
  results: 'results',
  // Read when used, as before this file: a test may change them.
  get effort() {
    return EFFORT;
  },
  get maxTokens() {
    return MAX_TOKENS;
  },
};
