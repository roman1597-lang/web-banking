// What the assistant eval has spent (D181): at most $5 over every run of
// it, kept in a file beside its results and committed with them. A run
// first spends the most it could cost, then is set to what it used, so a
// run that crashes stays counted at its worst. One eval at a time: this
// folder's lock, and the launcher's for the whole machine, since another
// worktree has its own file (eval/assistant-eval.js).

import * as fs from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { MAX_TOKENS } from '../llm-claude';
import { type EvalModel, PRICES } from './eval-score';

/** The developer's cap, in dollars, over every run (D181). */
export const CAP_DOLLARS = 5;
/** The most one model call can use. The code's caps keep a call's input
 * under about 18,000 tokens: the rules, the tools, CHAT_TURNS_SENT earlier
 * turns, and the run's own replies and tool results. Far under 100,000,
 * where Haiku's price rises. A run over its bound stops the eval. */
export const WORST_CALL = { inputTokens: 30_000, outputTokens: MAX_TOKENS };

const Saved = z.strictObject({ dollars: z.number().nonnegative() });

export type Tokens = { inputTokens: number; outputTokens: number };

/** The tokens' cost at the model's prices, per million (eval-score.ts). */
export function dollarsOf(model: EvalModel, used: Tokens): number {
  const [input, output] = PRICES[model];
  return (used.inputTokens * input + used.outputTokens * output) / 1_000_000;
}

export interface Spend {
  /** Spent so far, in all runs. */
  readonly dollars: number;
  /** True if `dollars` more stays within the cap. */
  fits: (dollars: number) => boolean;
  /** Adds `dollars` (takes back, when below 0) and saves at once. */
  add: (dollars: number) => void;
  /** Lets another eval open the spend. */
  close: () => void;
}

/** The spend kept in `dir`. Throws if another eval holds it, or if its
 * file is not one this wrote: a spend is never guessed. */
export function openSpend(dir: string, cap = CAP_DOLLARS): Spend {
  const file = join(dir, 'spent.json');
  const lock = join(dir, 'spent.lock');
  fs.mkdirSync(dir, { recursive: true });
  try {
    fs.closeSync(fs.openSync(lock, 'wx')); // fails if the file exists
  } catch {
    throw new Error(`${lock} exists: another eval runs, or one crashed. Delete it once none runs`);
  }
  const close = () => fs.rmSync(lock, { force: true });
  let dollars = 0;
  try {
    if (fs.existsSync(file)) dollars = Saved.parse(JSON.parse(fs.readFileSync(file, 'utf8'))).dollars;
  } catch {
    close();
    throw new Error(`${file} is not a spend: no run starts until a person checks it`);
  }
  return {
    get dollars() {
      return dollars;
    },
    fits: (more) => dollars + more <= cap,
    add: (more) => {
      dollars = Math.max(0, dollars + more); // a float sum may dip below 0
      // A rename is one step: a crash can't leave half a file.
      fs.writeFileSync(`${file}.tmp`, `${JSON.stringify({ dollars })}\n`);
      fs.renameSync(`${file}.tmp`, file);
    },
    close,
  };
}
