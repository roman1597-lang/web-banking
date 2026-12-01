// One eval run, from the command's words to its exit code (D138, D144).
// eval-results.ts decides if it may start; eval-cli.ts connects it to
// Claude and Langfuse.

import type { EvalCase } from './eval-cases';
import { type Plan, planEval } from './eval-plan';
import { report } from './eval-report';
import { openRun } from './eval-results';
import type { RunResult } from './eval-run';
import { score } from './eval-score';

/** Runs every case. `countTraces` asks Langfuse how many traces it has.
 * It can be slow or fail, so it's called once the score is safe. */
export type RunAll = (
  plan: Plan,
  cases: EvalCase[],
) => Promise<{
  results: RunResult[];
  linked: number;
  countTraces: () => Promise<number>;
}>;

/** The exit codes. 1 is also Node's own code for a crash, so a crash can
 * never look like a pass or a fail. */
export const EXIT = { passed: 0, crashed: 1, undecided: 2, failed: 3 };

/** Runs the command and returns its exit code; `root` = server/eval/. It
 * throws before any call if the run may not start. */
export async function evalCommand(
  args: string[],
  root: string,
  runAll: RunAll,
  print: (line: string) => void = console.log,
): Promise<number> {
  const plan = planEval(args);
  const run = openRun(root, plan);
  // If this throws, the started file stays, so nothing can be rerun.
  const { results, linked, countTraces } = await runAll(plan, run.cases);
  const total = score(run.cases, results);

  // A real prompt is undecided until a case fails for certain; repeating
  // it can't hide a fail. A break is run to see a fail, which is proof
  // only in a complete run, so any incomplete one may run again.
  const undecided =
    plan.planted === undefined
      ? !total.passed && !total.failed
      : !total.complete;
  if (undecided) {
    run.drop();
    print(
      `UNDECIDED, so no score: ${total.noResults} of the ` +
        `${results.length} runs that started had no result ` +
        `(API errors ${total.apiErrors}, timeouts ${total.timeouts}). ` +
        'It may run again',
    );
    return EXIT.undecided;
  }

  // Claude is paid for, so a failed save must not lose the report too.
  let problem: string | undefined;
  try {
    run.save(total);
  } catch (err) {
    problem = (err as NodeJS.ErrnoException).code ?? 'unknown error';
  }
  report(plan, total, results).forEach((line) => print(line));
  if (problem) throw new Error(`The result was not saved: ${problem}`);

  const traces = await countTraces().catch(() => undefined);
  const lost = linked < total.replies || traces !== results.length;
  print(
    `${lost ? 'WARNING' : 'Traces'}: ` +
      `${linked} of ${total.replies} replies linked, ` +
      `${traces ?? 'unknown'} of ${results.length} traces in Langfuse`,
  );
  return total.passed ? EXIT.passed : EXIT.failed;
}
