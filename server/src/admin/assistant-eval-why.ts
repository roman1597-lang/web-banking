// Why a try of an assistant case threw (box 95; D156, D144): Claude's own
// outage or timeout is rerun; the model's miss, and a step rule the try
// broke before it failed, stand as they are, since no rerun may replace
// them; anything else is our bug, which gives no result, never a pass.

import Anthropic from '@anthropic-ai/sdk';
import { RefusedReply } from '../assistant/run-graph';
import { ApiError } from '../errors';

/** A try that broke a step rule (`failed` names them) and then threw. */
export class BrokeSteps extends Error {
  constructor(readonly failed: string[]) {
    super(`the try broke ${failed.join(', ')}`);
    this.name = 'BrokeSteps';
  }
}

export type Why =
  | { rerun: 'timeout' | 'outage' }
  | { outcome: 'cut_off' | 'bad_reply' | 'no_result' }
  | { outcome: 'failed_steps'; failed: string[] };

// The run's budget (budget.ts), the SDK's own timeout, and an abort.
const TIMEOUTS = new Set(['TimeoutError', 'AbortError', 'APIUserAbortError', 'APIConnectionTimeoutError']);

export function whyFailed(err: unknown): Why {
  if (err instanceof BrokeSteps) return { outcome: 'failed_steps', failed: err.failed };
  if (!(err instanceof ApiError) || err.status !== 503) return { outcome: 'no_result' };
  const { cause } = err;
  if (cause instanceof RefusedReply) return { outcome: cause.outcome };
  const name = cause instanceof Error ? cause.name : undefined;
  // The model asked for tools past RUN_STEPS: its own loop, a miss.
  if (name === 'GraphRecursionError') return { outcome: 'bad_reply' };
  if (name !== undefined && TIMEOUTS.has(name)) return { rerun: 'timeout' };
  if (cause instanceof Anthropic.APIError) {
    // No status: no connection. 429: too many requests. 5xx: Claude's own
    // error, 529 overloaded too. Any other 4xx is our request's fault.
    const { status } = cause as { status?: number };
    if (status === undefined || status === 429 || status >= 500) return { rerun: 'outage' };
  }
  return { outcome: 'no_result' };
}
