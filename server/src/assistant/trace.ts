// The assistant's traces in Langfuse (phase 9, box 95; D167, exports/249
// card 12). Langfuse's LangChain handler makes a span for every step of a
// run, and a node's span holds the whole state, so one balance would
// leave in each. Every span passes `AssistantSpans` on its way out: it
// keeps the run, its model calls, its tools and the transfer steps,
// replaces every number and email in them, sends an error by its name,
// and gives the run the chat's thread as its session.

import { LangfuseOtelSpanAttributes as A } from '@langfuse/core';
import { CallbackHandler } from '@langfuse/langchain';
import type { Context, SpanContext } from '@opentelemetry/api';
import type { ReadableSpan, Span, SpanProcessor } from '@opentelemetry/sdk-trace-base';
import { maskShape } from '../mask';

/** The run's span: Langfuse's filters use its name. A confirmation's
 * resume is a run too: its own trace, in the same session. */
export const RUN_NAME = 'assistant-turn';

/** Spans that only wrap others or route between them: the graph's start,
 * an edge's router, and the nodes that hold only their model call or
 * their tools' calls. Never sent; their children move up to the next
 * span kept. Each would cost a Langfuse unit and repeat the state. */
const WRAPPERS = new Set(['__start__', 'RunnableLambda', 'agent', 'tools']);
const MASKED = [A.OBSERVATION_INPUT, A.OBSERVATION_OUTPUT, A.TRACE_INPUT, A.TRACE_OUTPUT];
/** LangGraph copies the run's thread id into each step's metadata. */
const THREAD = `${A.OBSERVATION_METADATA}.thread_id`;

/** One run's tracing: the settings that attach Langfuse's handler, and,
 * once the run settled, its trace id; undefined while tracing is off. */
export function runTrace() {
  const handler = new CallbackHandler();
  // Off = OpenTelemetry's no-op tracer, whose ids are all zeros.
  const id = () => handler.last_trace_id ?? '';
  return {
    settings: { callbacks: [handler], runName: RUN_NAME },
    id: () => (/[^0]/.test(id()) ? id() : undefined),
  };
}
export type RunTrace = ReturnType<typeof runTrace>;

/** The error's name from the handler's "Name: message"; the message can
 * hold what was sent, a host name or an email (D169). */
const nameOnly = (status: unknown) => /^[A-Za-z]+(?=:)/.exec(String(status))?.[0] ?? '[hidden]';

function threadOf(metadata: unknown): string | undefined {
  try {
    const thread: unknown = JSON.parse(String(metadata));
    return typeof thread === 'string' ? thread : undefined;
  } catch {
    return undefined;
  }
}

/** Sits before Langfuse's processor. Only the assistant's traces change;
 * phase 8's pass as they are. */
export class AssistantSpans implements SpanProcessor {
  /** The trace ids of the assistant's runs under way. */
  private readonly runs = new Set<string>();
  /** Each span of such a run: its parent's id, and whether it is sent. */
  private readonly steps = new Map<string, { parent: string; wrapper: boolean }>();

  constructor(private readonly next: SpanProcessor) {}

  /** What it still holds: nothing once every run ended (a test reads it). */
  get held(): number {
    return this.runs.size + this.steps.size;
  }

  onStart(span: Span, context: Context): void {
    const parent = span.parentSpanContext?.spanId;
    const traceId = span.spanContext().traceId;
    if (!parent && span.name === RUN_NAME) this.runs.add(traceId);
    if (parent && this.runs.has(traceId)) {
      this.steps.set(span.spanContext().spanId, { parent, wrapper: WRAPPERS.has(span.name) });
    }
    this.next.onStart(span, context);
  }

  onEnd(span: ReadableSpan): void {
    const traceId = span.spanContext().traceId;
    if (!this.runs.has(traceId)) return this.next.onEnd(span);
    const step = this.steps.get(span.spanContext().spanId);
    this.steps.delete(span.spanContext().spanId); // its children ended first
    if (step?.wrapper) return;
    // Changed in place, as Langfuse's own mask does after this.
    const attributes = span.attributes as Record<string, unknown>;
    if (step) {
      let { parent } = step;
      while (this.steps.get(parent)?.wrapper) parent = this.steps.get(parent)?.parent ?? parent;
      const moved = { ...span.parentSpanContext, spanId: parent } as SpanContext;
      Object.assign(span, { parentSpanContext: moved });
    } else {
      const thread = threadOf(attributes[THREAD]);
      if (thread) attributes[A.TRACE_SESSION_ID] = thread;
      this.runs.delete(traceId);
    }
    for (const key of MASKED) if (key in attributes) attributes[key] = maskShape(attributes[key]);
    const status = A.OBSERVATION_STATUS_MESSAGE;
    if (status in attributes) attributes[status] = nameOnly(attributes[status]);
    this.next.onEnd(span);
  }

  forceFlush(): Promise<void> {
    return this.next.forceFlush();
  }

  shutdown(): Promise<void> {
    return this.next.shutdown();
  }
}
