// What each assistant run asked for, read from its spans before D167's
// mask (D166, D180): the eval checks Claude's exact tool calls in code,
// while Langfuse still gets only the masked trace. The steps stay in the
// eval's process; nothing here sends or prints them.

import { LangfuseOtelSpanAttributes as A } from '@langfuse/core';
import type { ReadableSpan, SpanProcessor } from '@opentelemetry/sdk-trace-base';

/** One tool call Claude asked for: its name and exact arguments. A call
 * that can't be read has the tool `?`, which no case expects. */
export type Step = { tool: string; args: unknown };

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
  return calls.map((call: unknown) => {
    const { name, args } = (call ?? {}) as { name?: unknown; args?: unknown };
    return typeof name === 'string' ? { tool: name, args } : { tool: '?', args: call };
  });
}

/** Sits first among the tracer's processors, before the mask's gate, so
 * it sees each model reply as Claude sent it. */
export class EvalSteps implements SpanProcessor {
  private readonly calls = new Map<string, Step[]>();

  /** Traces whose calls were not taken yet (a test reads it). */
  get held(): number {
    return this.calls.size;
  }

  onStart(): void {}

  onEnd(span: ReadableSpan): void {
    if (span.attributes[A.OBSERVATION_TYPE] !== 'generation') return;
    const trace = span.spanContext().traceId;
    const asked = callsIn(span.attributes[A.OBSERVATION_OUTPUT]);
    // A run's model calls end one after another, so this is their order.
    if (asked.length > 0) this.calls.set(trace, [...(this.calls.get(trace) ?? []), ...asked]);
  }

  /** The calls of one trace, in order; then forgotten. */
  take(traceId: string): Step[] {
    const steps = this.calls.get(traceId) ?? [];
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
