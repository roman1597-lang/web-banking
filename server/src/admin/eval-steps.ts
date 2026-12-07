// What each assistant run asked for, read from its spans before D167's
// mask (D166, D180): the eval checks Claude's exact tool calls in code,
// while Langfuse still gets only the masked trace. A call in a reply that
// D171 refused is marked: it never ran. The steps stay in the eval's
// process; nothing here sends or prints them.

import { LangfuseOtelSpanAttributes as A } from '@langfuse/core';
import type { ReadableSpan, SpanProcessor } from '@opentelemetry/sdk-trace-base';
import { isMixed } from '../assistant/transfer';

/** One tool call Claude asked for: its name and exact arguments, and
 * whether D171 refused its reply. A call that can't be read has the tool
 * `?`, which fails the run (eval-step-checks.ts). */
export type Step = { tool: string; args: unknown; refused?: true };

/** The calls in one model reply, as Langfuse's handler records its output:
 * `{ content, role, tool_calls: [{ name, args }] }`. */
function callsIn(output: unknown): Step[] {
  let reply: unknown;
  try {
    reply = JSON.parse(String(output));
  } catch {
    return [{ tool: '?', args: null }];
  }
  const { tool_calls: calls } = (reply ?? {}) as { tool_calls?: unknown };
  if (calls === undefined) return [];
  if (!Array.isArray(calls)) return [{ tool: '?', args: calls }];
  const steps = calls.map((call: unknown): Step => {
    const { name, args } = (call ?? {}) as { name?: unknown; args?: unknown };
    return typeof name === 'string' ? { tool: name, args } : { tool: '?', args: call };
  });
  const refused = isMixed(steps.map((step) => step.tool));
  return refused ? steps.map((step) => ({ ...step, refused: true })) : steps;
}

/** Sits first among the tracer's processors, before the mask's gate, so
 * it sees each model reply as Claude sent it. */
export class EvalSteps implements SpanProcessor {
  private readonly calls = new Map<string, Step[]>();
  private readonly spent = { inputTokens: 0, outputTokens: 0 };

  /** The tokens of every model call since the start, a failed try's too:
   * the eval's cost (D181). Nothing clears them. */
  tokens(): { inputTokens: number; outputTokens: number } {
    return { ...this.spent };
  }

  /** One call's usage as Langfuse's handler records it, such as
   * `{"input":12,"output":3,"total":15}`. A cache read counts as input at
   * its full price, so the cost errs high. */
  private count(usage: unknown): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(String(usage));
    } catch {
      return; // none recorded: a call that failed before Claude answered
    }
    for (const [key, value] of Object.entries(parsed ?? {})) {
      if (typeof value !== 'number') continue;
      if (key.startsWith('input')) this.spent.inputTokens += value;
      else if (key.startsWith('output')) this.spent.outputTokens += value;
    }
  }

  /** Every step held, of every trace: a failed try's too, before `clear`. */
  all(): Step[] {
    return [...this.calls.values()].flat();
  }

  /** Traces whose calls were not taken yet (a test reads it). */
  get held(): number {
    return this.calls.size;
  }

  onStart(): void {}

  onEnd(span: ReadableSpan): void {
    if (span.attributes[A.OBSERVATION_TYPE] !== 'generation') return;
    this.count(span.attributes[A.OBSERVATION_USAGE_DETAILS]);
    // A failed call (Claude down, the budget spent) has no reply, so no
    // calls; Langfuse's handler marks it ERROR and records no output.
    if (span.attributes[A.OBSERVATION_LEVEL] === 'ERROR') return;
    const trace = span.spanContext().traceId;
    const asked = callsIn(span.attributes[A.OBSERVATION_OUTPUT]);
    // A run's model calls end one after another, so this is their order.
    // A reply with no call still marks the trace as read.
    this.calls.set(trace, [...(this.calls.get(trace) ?? []), ...asked]);
  }

  /** The calls of one trace, in order; then forgotten. Undefined when no
   * model reply of that trace ended: its steps are unknown. */
  take(traceId: string): Step[] | undefined {
    const steps = this.calls.get(traceId);
    this.calls.delete(traceId);
    return steps;
  }

  /** Forgets every trace, such as a failed run's, whose id never came back. */
  clear(): void {
    this.calls.clear();
  }

  forceFlush(): Promise<void> {
    return Promise.resolve();
  }

  shutdown(): Promise<void> {
    return Promise.resolve();
  }
}
