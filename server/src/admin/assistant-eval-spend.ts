// What the assistant eval has spent (D181): at most $5 over every run of
// it, kept in a file beside its results, so a run that stopped or crashed
// counts too. The file is committed with the results.

import * as fs from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { type EvalModel, PRICES } from './eval-score';

/** The developer's cap, in dollars, over every run (D181). */
export const CAP_DOLLARS = 5;
/** What a run is taken to cost at least, before one has run. */
const FIRST_GUESS = 0.05;

const Saved = z.strictObject({
  dollars: z.number().nonnegative(),
  costliest: z.number().nonnegative().optional(),
});

export type Tokens = { inputTokens: number; outputTokens: number };

/** The tokens' cost at the model's prices, per million (eval-score.ts). */
export function dollarsOf(model: EvalModel, used: Tokens): number {
  const [input, output] = PRICES[model];
  return (used.inputTokens * input + used.outputTokens * output) / 1_000_000;
}

export interface Spend {
  /** Spent so far, in all runs. */
  readonly dollars: number;
  /** True if one more run, as costly as the costliest so far, stays
   * within the cap. */
  fits: () => boolean;
  /** Adds one run's cost and saves at once. */
  add: (dollars: number) => void;
}

/** The spend kept in `dir`; throws if its file is not one this wrote. */
export function openSpend(dir: string, cap = CAP_DOLLARS): Spend {
  const file = join(dir, 'spent.json');
  let saved = { dollars: 0, costliest: 0 };
  if (fs.existsSync(file)) {
    let read: unknown;
    try {
      read = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      read = undefined;
    }
    const parsed = Saved.safeParse(read);
    // Never guess a spend: a person checks the file first.
    if (!parsed.success) throw new Error(`${file} is not a spend: no run starts`);
    saved = { costliest: 0, ...parsed.data };
  }
  return {
    get dollars() {
      return saved.dollars;
    },
    fits: () => saved.dollars + Math.max(saved.costliest, FIRST_GUESS) <= cap,
    add: (dollars) => {
      saved = { dollars: saved.dollars + dollars, costliest: Math.max(saved.costliest, dollars) };
      fs.mkdirSync(dir, { recursive: true });
      // A rename is one step: a crash can't leave half a file.
      fs.writeFileSync(`${file}.tmp`, `${JSON.stringify(saved)}\n`);
      fs.renameSync(`${file}.tmp`, file);
    },
  };
}
