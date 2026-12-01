// Runs the eval as a Langfuse experiment (D138): each run of a case is one
// item, with its answer's trace and a pass or fail score. Only the eval CLI
// imports this: @langfuse/client and the context manager are dev packages,
// so the server's image doesn't have them.

import { setTimeout as sleep } from 'node:timers/promises';
import type { LangfuseClient } from '@langfuse/client';
import { context, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import type { ChatModel } from '../app';
import type { Llm } from '../llm';
import type { EvalCase } from './eval-cases';
import { runCase, type RunResult } from './eval-run';
import { MARKS } from './eval-score';

// An answer sends 2 spans, and Langfuse drops any past 30 at once.
const AT_ONCE = 5;

/** What one item returns; Langfuse shows it, with its texts masked. */
interface Output {
  kind?: string;
  answer?: string;
  failed: string[];
  traceId?: string;
}

/** Runs every case its number of times (D144). `runName` is also the
 * traces' session id, which countTraces looks for. It returns our own
 * results, never Langfuse's list, which leaves out an item that failed.
 * `linked` = how many results have their answer in their own trace. */
export async function runExperiment(
  client: LangfuseClient,
  cases: EvalCase[],
  chat: ChatModel,
  options: {
    runName: string;
    metadata: Record<string, string>;
    clock?: Parameters<typeof runCase>[4];
  },
): Promise<{ results: RunResult[]; linked: number }> {
  const { runName, metadata, clock } = options;
  // Langfuse passes the experiment's id, and an answer's parent, through
  // OpenTelemetry's context. Without a manager, both are lost with no
  // error (D153). The server never turns one on.
  context.setGlobalContextManager(
    new AsyncLocalStorageContextManager().enable(),
  );
  const llm: Llm = { answer: (request) => chat.llm.answer(request, runName) };
  const results: RunResult[] = [];
  // Set by a run with no result: Claude is down, or our code has a bug.
  let stopped = false;
  const byId = new Map(cases.map((c) => [c.id, c]));
  const { itemResults } = await client.experiment.run({
    name: 'chat-eval',
    runName,
    metadata,
    maxConcurrency: AT_ONCE,
    data: cases.flatMap((c) =>
      Array.from({ length: MARKS[c.type].runs }, (_, i) => ({
        // Without an id, Langfuse makes one from the input, so all the runs
        // of a case would be one item.
        id: `${c.id}-run-${i + 1}`,
        input: c.turns,
        expectedOutput: c.expect,
        metadata: { caseId: c.id, type: c.type, run: i + 1 },
      })),
    ),
    // Neither function below may throw: Langfuse would log its error, and
    // the whole case for an evaluator's.
    task: async (item): Promise<Output | undefined> => {
      // Langfuse's type doesn't know our metadata, which `data` set above.
      const { caseId, run } = item.metadata as { caseId: string; run: number };
      const evalCase = byId.get(caseId);
      if (stopped || !evalCase) return undefined;
      const result = await runCase(llm, chat.rules, evalCase, run, clock);
      results.push(result);
      if (result.outcome === 'no_result') {
        stopped = true;
        return undefined; // no score: it's neither a pass nor a miss
      }
      if (result.outcome !== 'reply') {
        // With no reply to name its trace, this is the active one, where
        // traceLlm started the call's.
        const traceId = trace.getActiveSpan()?.spanContext().traceId;
        return { failed: [result.outcome], traceId };
      }
      const { kind, answer, traceId } = result.reply;
      return { kind, answer, failed: result.failed, traceId };
    },
    evaluators: [
      async ({ output }: { output?: Output }) => {
        if (!output) return []; // no result, so no score
        return {
          name: 'passed',
          value: output.failed.length === 0 ? 1 : 0,
          dataType: 'BOOLEAN' as const,
          comment: output.failed.join(', ') || 'every check holds',
        };
      },
    ],
  });
  const linked = itemResults.filter(
    (item) => item.traceId && item.output?.traceId === item.traceId,
  ).length;
  return { results, linked };
}

/** How many of the run's traces Langfuse has (a flush doesn't prove that
 * they arrived). It waits up to a minute for `expected` of them, since
 * Langfuse shows new ones late. Reruns share their answer's trace. */
export async function countTraces(
  client: LangfuseClient,
  runName: string,
  expected: number,
  wait: (ms: number) => Promise<unknown> = sleep,
): Promise<number> {
  const is = { type: 'string', operator: '=' };
  const filter = JSON.stringify([
    { ...is, column: 'sessionId', value: runName },
  ]);
  for (let tries = 1; ; tries++) {
    // 1,000 is the most one page can hold; a full run has 251 answers.
    const page = await client.api.observations.getMany({
      filter,
      fields: 'core',
      limit: 1_000,
    });
    const found = new Set(page.data.map((o) => o.traceId)).size;
    if (found >= expected || tries === 12) return found;
    await wait(5_000);
  }
}
