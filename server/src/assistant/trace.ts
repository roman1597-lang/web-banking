// The assistant's traces in Langfuse (phase 9, box 95; D167, exports/249
// card 12). Langfuse's LangChain handler makes a span for every step of a
// run, and a node's span holds the whole state, so one balance would
// leave in each. Every span passes `AssistantSpans` first. In a run (a
// span named `assistant-turn`, at the top or under an eval's span) it
// marks the wrappers so they are never sent, moves their children up,
// replaces every number and email in each input and output, keeps an
// error's name only, and gives the run the chat's thread as its session.
// Metadata values are hidden after it, by phase 8's mask (tracing.ts).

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
  // LangChain runs a handler in the background by default, so a run could
  // return before its spans and trace id exist: an answer then had no
  // trace and no vote, and the eval no steps (#304's review). Awaited,
  // they are complete when the run returns.
  handler.awaitHandlers = true;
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

/** The attribute that keeps a wrapper out of the export (tracing.ts).
 * The span still reaches Langfuse's processor, which holds each span it
 * saw start until it ends (#303's review). */
export const DROPPED = 'web_banking.dropped';

/** A span inside a run: the next span kept above it, worked out when it
 * starts, while all above it are open; and whether it is a wrapper. */
type Step = { kept: string; wrapper: boolean };

/** Sits before Langfuse's processor and hands it every span. Only the
 * assistant's runs change; phase 8's spans, and an eval's own, pass as
 * they are. */
export class AssistantSpans implements SpanProcessor {
  /** The runs' own spans under way. */
  private readonly runs = new Set<string>();
  private readonly steps = new Map<string, Step>();

  constructor(private readonly next: SpanProcessor) {}

  /** What it still holds: nothing once every run ended (a test reads it). */
  get held(): number {
    return this.runs.size + this.steps.size;
  }

  onStart(span: Span, context: Context): void {
    const id = span.spanContext().spanId;
    const parent = span.parentSpanContext?.spanId ?? '';
    const above = this.steps.get(parent);
    if (above || this.runs.has(parent)) {
      const kept = above?.wrapper ? above.kept : parent;
      this.steps.set(id, { kept, wrapper: WRAPPERS.has(span.name) });
    } else if (span.name === RUN_NAME) {
      this.runs.add(id);
    }
    this.next.onStart(span, context);
  }

  onEnd(span: ReadableSpan): void {
    const id = span.spanContext().spanId;
    const step = this.steps.get(id);
    const run = this.runs.delete(id);
    this.steps.delete(id);
    if (step || run) this.clean(span, step);
    this.next.onEnd(span);
  }

  /** Changes `span` in place, as Langfuse's own mask does after this. */
  private clean(span: ReadableSpan, step: Step | undefined): void {
    const attributes = span.attributes as Record<string, unknown>;
    if (step?.wrapper) {
      attributes[DROPPED] = true;
      return;
    }
    if (step) {
      // The exporter reads only the parent's id.
      const moved = { ...span.parentSpanContext, spanId: step.kept } as SpanContext;
      Object.assign(span, { parentSpanContext: moved });
    } else {
      const thread = threadOf(attributes[THREAD]);
      if (thread) attributes[A.TRACE_SESSION_ID] = thread;
    }
    for (const key of MASKED) if (key in attributes) attributes[key] = maskShape(attributes[key]);
    const status = A.OBSERVATION_STATUS_MESSAGE;
    if (status in attributes) attributes[status] = nameOnly(attributes[status]);
  }

  forceFlush(): Promise<void> {
    return this.next.forceFlush();
  }

  shutdown(): Promise<void> {
    return this.next.shutdown();
  }
}
