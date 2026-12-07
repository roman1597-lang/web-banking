// The time budget of one assistant run (phase 9, box 94; exports/249,
// card 11). A run may call Claude up to 5 times and may pay in between.
// One AbortSignal, started with the run, bounds all of its model calls:
// past it no call starts, a call under way ends, and the run stops waiting
// for a retry (LangChain honours a 429's retry-after up to 60 s). That
// wait's timer runs on in LangChain, holding the request until it ends;
// its retry is then refused by the SDK, since its signal is aborted, so
// no second request goes out (#302's review).
// It never reaches `sendMoney`: on its own `signal` LangGraph would end the
// whole run at once, so a payment could still be running after the user
// read "unavailable", and after D174's mark was freed. So the budget rides
// in the run's settings, and only the model node reads it.

import type { RunnableConfig } from '@langchain/core/runnables';

/** How long a run may last before no model call starts or continues.
 * Tools and the bank spend it too, but are never cut by it. Phase 8 gave
 * one call 20 s (12 s a try); a run that pays makes two or three calls. */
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
