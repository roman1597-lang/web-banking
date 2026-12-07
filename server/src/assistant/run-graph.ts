// One run of the assistant's graph (phase 9): its bounds, its trace and
// its failure, for a message (run.ts) and a confirmation (confirm.ts).

import type { RunnableConfig } from '@langchain/core/runnables';
import { unavailable } from '../services/chat';
import { withBudget } from './budget';
import type { AssistantGraph, Run } from './run';
import type { RunTrace } from './trace';

/** At most 9 graph steps a run: 5 model calls with tools between them,
 * or 3 tool rounds and then a card (`propose` and `confirm`, 2 steps).
 * Past it LangGraph throws, and the answer is a 503. */
export const RUN_STEPS = 9;

/** Any failure of the assistant's parts is a 503 (D169). The log gets
 * the error's name only: its message can hold what was sent. */
export function failed(err: unknown): never {
  console.error(`Assistant: the run failed: ${(err as Error)?.name}`);
  // The cause stays on the error for the eval, which reruns Claude's
  // outages (D156); the error handler sends only the code and message.
  throw Object.assign(unavailable(), { cause: err });
}

/** Runs the graph, at most `RUN_STEPS` steps, its model calls within
 * `runMs` in all (box 94), traced with `trace` (box 95); a failure is a
 * 503. */
export function runGraph(
  graph: AssistantGraph,
  input: Parameters<AssistantGraph['invoke']>[0],
  config: RunnableConfig,
  runMs: number,
  trace?: RunTrace,
): Promise<Run> {
  const settings = { ...withBudget(config, runMs), ...trace?.settings, recursionLimit: RUN_STEPS };
  return graph.invoke(input, settings).catch(failed);
}
