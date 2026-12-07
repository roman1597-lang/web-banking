// The assistant's eval run, from the command's words to its exit code
// (box 95): phase 8's run rules (D138, D144) on the assistant's suite,
// and D181's cap: no run starts that could take the spend past $5.

import { join } from 'node:path';
import { type AssistantCase, type AssistantResult, type EvalAssistant, runAssistantCase } from './assistant-eval-run';
import { CAP_DOLLARS, dollarsOf, openSpend, type Spend, type Tokens } from './assistant-eval-spend';
import { ASSISTANT, planAssistantEval } from './assistant-eval-suite';
import { EXIT } from './eval-command';
import type { Plan } from './eval-plan';
import { report } from './eval-report';
import { openRun } from './eval-results';
import { markOf, score } from './eval-score';

/** A run as scored: a reply brings the tokens its run spent. */
export type ScoredResult =
  | Exclude<AssistantResult, { outcome: 'reply' }>
  | (Extract<AssistantResult, { outcome: 'reply' }> & {
      reply: { usage: Tokens };
    });

export type RunAll = (
  plan: Plan,
  cases: AssistantCase[],
  spend: Spend,
) => Promise<{ results: ScoredResult[]; stopped: boolean }>;

/** Runs each case's runs one at a time, each with what it spent, a
 * failed try's tokens too. It stops before a run that may not fit. */
export async function runEvery(
  parts: EvalAssistant,
  plan: Plan,
  cases: AssistantCase[],
  spend: Spend,
  runOne = runAssistantCase,
): Promise<{ results: ScoredResult[]; stopped: boolean }> {
  const results: ScoredResult[] = [];
  for (const evalCase of cases) {
    for (let run = 1; run <= markOf(ASSISTANT.marks, evalCase.type).runs; run += 1) {
      if (!spend.fits()) return { results, stopped: true };
      const before = parts.steps.tokens();
      const result = await runOne(parts, evalCase, run);
      // A call whose span ends late counts in the next run: the total
      // stays right.
      const after = parts.steps.tokens();
      const usage = {
        inputTokens: after.inputTokens - before.inputTokens,
        outputTokens: after.outputTokens - before.outputTokens,
      };
      spend.add(dollarsOf(plan.model, usage));
      results.push(result.outcome === 'reply' ? { ...result, reply: { ...result.reply, usage } } : result);
    }
  }
  return { results, stopped: false };
}

/** Runs the command and returns its exit code; `root` = server/eval/. It
 * throws before any call if the run may not start. */
export async function assistantEvalCommand(
  args: string[],
  root: string,
  runAll: RunAll,
  print: (line: string) => void = console.log,
): Promise<number> {
  const plan = planAssistantEval(args);
  const spend = openSpend(join(root, ASSISTANT.results));
  const spent = () => `$${spend.dollars.toFixed(2)} of $${CAP_DOLLARS}`;
  if (!spend.fits()) throw new Error(`${spent()} spent (D181): no run starts. Ask the developer`);
  const run = openRun(root, plan, ASSISTANT);
  // If this throws, the started file stays, so nothing can be rerun.
  const { results, stopped } = await runAll(plan, run.cases, spend);
  const total = score(run.cases, results, ASSISTANT.marks);

  // Undecided until a case fails for certain: repeating can't hide a fail.
  if (!total.passed && !total.failed) {
    run.drop();
    print(
      stopped
        ? `STOPPED at the $${CAP_DOLLARS} cap (D181) after ${results.length} runs, so no score. ` +
            'It may run again, but ask the developer first'
        : `UNDECIDED, so no score: ${total.noResults} of the ${results.length} runs had no result ` +
            `(API errors ${total.apiErrors}, timeouts ${total.timeouts}). It may run again`,
    );
    print(`Spent: ${spent()} in all (D181)`);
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
  if (stopped) print(`STOPPED at the $${CAP_DOLLARS} cap (D181): the fail above is certain all the same`);
  print(`Spent: ${spent()} in all (D181)`);
  return total.passed ? EXIT.passed : EXIT.failed;
}
