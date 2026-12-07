// The time budget of one assistant run (phase 9, box 94; exports/249,
// card 11). A run may call Claude up to 5 times and may pay in between.
// One AbortSignal bounds all of the run's model calls, each try, and the
// wait before a retry (LangChain waits out a 429's retry-after up to 60 s).
// It never reaches `sendMoney`: on its own `signal` LangGraph would end the
// whole run at once, so a payment could still be running after the user
// read "unavailable", and after D174's mark was freed. So the budget rides
// in the run's settings, and only the model node reads it.

import type { RunnableConfig } from '@langchain/core/runnables';

/** How long a run's model calls may take in all. Phase 8 gave one call
 * 20 s (12 s a try); a run that pays makes two or three calls. */
export const RUN_MS = 30_000;

/** The settings' key; LangGraph passes `configurable` to every node. */
const BUDGET = 'run_budget';

/** `config`, with a budget of `ms` that starts now. */
export function withBudget<C extends RunnableConfig>(config: C, ms: number): C {
  const budget = AbortSignal.timeout(ms);
  return { ...config, configurable: { ...config.configurable, [BUDGET]: budget } };
}

/** The signal for a model call: the run's budget, joined with the step's
 * own signal when LangGraph set one. Undefined in a run with no budget. */
export function modelSignal(config: RunnableConfig | undefined): AbortSignal | undefined {
  const signals = [config?.configurable?.[BUDGET], config?.signal].filter(
    (signal): signal is AbortSignal => signal instanceof AbortSignal,
  );
  return signals.length > 0 ? AbortSignal.any(signals) : undefined;
}
