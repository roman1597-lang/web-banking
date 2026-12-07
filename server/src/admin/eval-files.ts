// The eval's result files (D138, D144, D159), in its suite's folder. A file
// is made before a run's first call, and later gets its score. It holds a
// hash of each case, never its text. eval-results.ts decides which runs may
// start.

import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { EFFORT } from '../llm-claude';
import type { Plan } from './eval-plan';
import { costPer1000, type Score } from './eval-score';
import { PHASE8, type Suite, type SuiteCase } from './eval-suite';

/** The fields that decide if another run may start; a file has more. */
const Result = z.looseObject({
  status: z.enum(['started', 'done']),
  set: z.enum(['cases', 'held-out']),
  planted: z.string().optional(),
  settings: z.string(),
  /** What ran: see ranHash. */
  ran: z.string(),
  /** The hash of each case that ran, and of each that failed. */
  cases: z.array(z.string()),
  failedHashes: z.array(z.string()).optional(),
  /** The hash of each question that ran: see questionHash. */
  questions: z.array(z.string()),
  passed: z.boolean().optional(),
  failed: z.boolean().optional(),
});
export type Result = z.infer<typeof Result>;

/** A short hash: it changes with the text, and can't be read back. */
const hash = (text: string) =>
  createHash('sha256').update(text).digest('hex').slice(0, 16);

/** A case's hash: its id, type, turns and checks, not the file's layout. */
export const caseHash = (c: SuiteCase) => hash(JSON.stringify(c));

/** A hash of what the model is asked: every turn, whatever the case's id,
 * type and checks. It finds exact copies, not the same thing in other
 * words. */
export const questionHash = (c: SuiteCase) => hash(JSON.stringify(c.turns));

/** What a pass covers, besides its settings: the cases in any order, the
 * token cap and the pass marks. Phase 8's hash is as it always was, so its
 * saved results still count. */
export const ranHash = (cases: SuiteCase[], suite: Suite = PHASE8) =>
  hash(JSON.stringify([cases.map(caseHash).sort(), suite.maxTokens, suite.marks]));

/** The name of a run of the tuning cases. A break has its own kind, so it
 * never counts as a run of the real prompt. */
export const fileName = (
  { planted, settings }: Pick<Plan, 'planted' | 'settings'>,
  ran: string,
) => `${planted === undefined ? 'cases' : 'break'}_${settings}_${ran}.json`;

/** Reads a result, or throws if it is broken, or is another run's file
 * under this name. */
export function readResult(dir: string, name: string): Result {
  let result: Result | undefined;
  try {
    const text = fs.readFileSync(join(dir, name), 'utf8');
    result = Result.parse(JSON.parse(text));
  } catch {
    // Refused below, by its name.
  }
  const right =
    result?.set === 'held-out'
      ? name.startsWith('held-out-')
      : result && name === fileName(result, result.ran);
  if (!result || !right) throw new Error(`${name}: not a result file`);
  return result;
}

/** A run that has started. */
export interface OpenRun<C extends SuiteCase = SuiteCase> {
  cases: C[];
  /** Writes the score over the started file, in one step. */
  save: (total: Score) => void;
  /** For an undecided run, which may run again: removes the file. */
  drop: () => void;
}

/** Makes the run's file, or throws if it exists. */
export function startRun<C extends SuiteCase>(
  dir: string,
  name: string,
  plan: Plan,
  cases: C[],
  suite: Suite = PHASE8,
): OpenRun<C> {
  const file = join(dir, name);
  const { set, model, version, planted, settings } = plan;
  const about = {
    ...{ set, model, version, planted, settings },
    ...{ effort: EFFORT, maxTokens: suite.maxTokens, ran: ranHash(cases, suite) },
    date: new Date().toISOString().slice(0, 10),
    cases: cases.map(caseHash),
    questions: cases.map(questionHash),
  };
  const write = (path: string, data: object, flag: 'w' | 'wx') =>
    fs.writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`, { flag });
  try {
    // `wx` = fail if it exists: of two runs at once, only one starts.
    write(file, { status: 'started', ...about }, 'wx');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    throw new Error(`${name}: another run has already started`);
  }
  return {
    cases,
    save: (total) => {
      const { failedCases, ...numbers } = total;
      const ids = new Set(failedCases.map((c) => c.id));
      const result = {
        ...{ status: 'done', ...about, ...numbers },
        costPer1000: costPer1000(model, total),
        failedHashes: cases.filter((c) => ids.has(c.id)).map(caseHash),
        // These files are committed: never a held-out case's id.
        failedCases: set === 'cases' ? failedCases : failedCases.length,
      };
      // A rename is one step, so a crash can't leave half a file. If only
      // the rename fails, the temporary file has the score. No check reads
      // it.
      const temporary = join(dir, `temporary-${process.pid}`);
      write(temporary, result, 'w');
      fs.renameSync(temporary, file);
    },
    drop: () => fs.rmSync(file),
  };
}
