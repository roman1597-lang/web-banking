// The assistant's eval run, from the command's words to its exit code
// (box 95): phase 8's run rules (D138, D144) on the assistant's suite,
// and D181's cap: no run starts that could take the spend past $5.

import { join } from 'node:path';
import { MODEL_RETRIES } from '../assistant/model';
import { RUN_STEPS } from '../assistant/run-graph';
import { type AssistantCase, type AssistantResult, type EvalAssistant, RERUN_WAITS, runAssistantCase } from './assistant-eval-run';
import { CAP_DOLLARS, dollarsOf, openSpend, type Spend, type Tokens, WORST_CALL } from './assistant-eval-spend';
import { ASSISTANT, planAssistantEval } from './assistant-eval-suite';
import { EXIT } from './eval-command';
import type { Plan } from './eval-plan';
import { report } from './eval-report';
import { openRun } from './eval-results';
import { type EvalModel, markOf, score } from './eval-score';

/** A run as scored: a reply brings the tokens its run spent. */
type Reply = Extract<AssistantResult, { outcome: 'reply' }>;
export type ScoredResult = Exclude<AssistantResult, Reply> | (Reply & { reply: { usage: Tokens & { mostOutput: number } } });
export type RunAll = (plan: Plan, cases: AssistantCase[], spend: Spend) => ReturnType<typeof runEvery>;

/** The most one run can cost: each try (the first, then a rerun per wait)
 * asks once, or twice to answer a card; an ask takes at most RUN_STEPS
 * steps, so as many model calls, each sent once more on LangChain's retry,
 * each at its worst. */
export function worstRun(model: EvalModel, asks: number): number {
  const calls = (RERUN_WAITS.length + 1) * asks * RUN_STEPS * (MODEL_RETRIES + 1);
  const { inputTokens, outputTokens } = WORST_CALL;
  return dollarsOf(model, { inputTokens: calls * inputTokens, outputTokens: calls * outputTokens });
}

/** Runs each case's runs one at a time. A run first spends its worst case,
 * then is set to what its calls used; it doesn't start if its worst case
 * could pass the cap, and one that cost more stops the eval. */
export async function runEvery(
  parts: EvalAssistant,
  plan: Plan,
  cases: AssistantCase[],
  spend: Spend,
  runOne = runAssistantCase,
): Promise<{ results: ScoredResult[]; stopped?: 'cap' | 'bound' }> {
  const results: ScoredResult[] = [];
  for (const evalCase of cases) {
    const worst = worstRun(plan.model, evalCase.confirm === undefined ? 1 : 2);
    for (let run = 1; run <= markOf(ASSISTANT.marks, evalCase.type).runs; run += 1) {
      if (!spend.fits(worst)) return { results, stopped: 'cap' };
      spend.add(worst); // saved before any call: a crash leaves it spent
      const before = parts.steps.tokens();
      parts.steps.takeMostOutput(); // from this run on
      const result = await runOne(parts, evalCase, run);
      // The runner awaits Langfuse's handler: a run's spans have ended.
      const after = parts.steps.tokens();
      const usage = {
        inputTokens: after.inputTokens - before.inputTokens,
        outputTokens: after.outputTokens - before.outputTokens,
        mostOutput: parts.steps.takeMostOutput(),
      };
      const unseen = (after.unseen - before.unseen) * dollarsOf(plan.model, WORST_CALL);
      // A run it saw nothing of (tracing off?) keeps its whole worst case.
      const cost = usage.inputTokens === 0 ? worst : dollarsOf(plan.model, usage) + unseen;
      spend.add(cost - worst);
      results.push(result.outcome === 'reply' ? { ...result, reply: { ...result.reply, usage } } : result);
      if (cost > worst) return { results, stopped: 'bound' };
    }
  }
  return { results };
}

const STOPPED = {
  cap: `at the $${CAP_DOLLARS} cap (D181)`,
  bound: 'by a run that cost more than its worst case: WORST_CALL is too low',
};

/** Runs the command and returns its exit code; `root` = server/eval/. It
 * throws before any call if the run may not start. */
export async function assistantEvalCommand(
  args: string[],
  root: string,
  runAll: RunAll,
  print: (line: string) => void = console.log,
  planted?: string, // a test's; else the build's (assistant-eval-suite.ts)
): Promise<number> {
  const plan = planAssistantEval(args, planted);
  const spend = openSpend(join(root, ASSISTANT.results));
  try {
    return await scored(plan, root, runAll, spend, print);
  } finally {
    spend.close();
  }
}

async function scored(plan: Plan, root: string, runAll: RunAll, spend: Spend, print: (line: string) => void) {
  const spent = () => `$${spend.dollars.toFixed(2)} of $${CAP_DOLLARS}`;
  const least = worstRun(plan.model, 1);
  if (least > CAP_DOLLARS) {
    throw new Error(`one ${plan.model} run could cost $${least.toFixed(2)}: over the $${CAP_DOLLARS} cap (D181)`);
  }
  if (!spend.fits(least)) throw new Error(`${spent()} spent (D181): no run starts. Ask the developer`);
  const run = openRun(root, plan, ASSISTANT);
  // If this throws, the started file stays, so nothing can be rerun.
  const { results, stopped } = await runAll(plan, run.cases, spend);
  const total = score(run.cases, results, ASSISTANT.marks);

  // Undecided until a case fails for certain: repeating can't hide a fail.
  // A break is run to see a fail, which is proof only in a complete run,
  // so any incomplete one may run again (phase 8's rule, eval-command.ts).
  const undecided = plan.planted === undefined ? !total.passed && !total.failed : !total.complete;
  if (undecided) {
    run.drop();
    print(
      stopped
        ? `STOPPED ${STOPPED[stopped]} after ${results.length} runs, so no score. ` +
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
  if (stopped) print(`STOPPED ${STOPPED[stopped]}: the fail above is certain all the same`);
  print(`Spent: ${spent()} in all (D181)`);
  return total.passed ? EXIT.passed : EXIT.failed;
}
