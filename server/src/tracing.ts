// Traces in Langfuse (D146): what each call to the model was sent, what it
// answered, its tokens and its time. Only server.ts (D81), the eval and the
// tests start them. Not started = every call below still works, untraced.

import {
  configureGlobalLogger,
  LangfuseOtelSpanAttributes,
  LogLevel,
} from '@langfuse/core';
import { isLangfuseSpan, LangfuseSpanProcessor } from '@langfuse/otel';
import { setLangfuseTracerProvider, startObservation } from '@langfuse/tracing';
import { setGlobalErrorHandler } from '@opentelemetry/core';
import {
  AlwaysOnSampler,
  BasicTracerProvider,
  type SpanExporter,
} from '@opentelemetry/sdk-trace-base';
import type { TracingSettings } from './config-chat';
import { type Llm, LlmCutOffError, LlmUnavailableError } from './llm';
import { maskJson } from './mask';

/** Switches tracing on. The returned processor's `forceFlush()` waits for
 * the sends under way, failed ones included, so it doesn't prove that all
 * arrived. `exporter` = where the tests keep the spans instead. */
export function startTracing(
  settings: TracingSettings & { environment?: string },
  exporter?: SpanExporter,
): LangfuseSpanProcessor {
  // LANGFUSE_DEBUG=true would log each whole span, the chat's text included.
  configureGlobalLogger({ level: LogLevel.WARN });
  // A failed send must not break a chat. OpenTelemetry would hide it, so log
  // it by name only: its message could repeat Langfuse's answer.
  setGlobalErrorHandler((err) => {
    const name = err instanceof Error ? err.name : 'unknown error';
    console.error(`Tracing: a trace was not sent: ${name}`);
  });
  const processor = new LangfuseSpanProcessor({
    ...settings,
    ...(exporter ? { exporter } : {}),
    // Keeps real chats apart from local tries. Set here, so
    // LANGFUSE_TRACING_ENVIRONMENT can't change it.
    environment: settings.environment ?? 'development',
    // Seconds. Set here: a LANGFUSE_TIMEOUT that is not a number would make
    // the exporter throw, and stop the server's start (D143).
    timeout: 5,
    mask: ({ data }: { data: unknown }) => maskJson(data),
    shouldExportSpan: ({ otelSpan }) => isLangfuseSpan(otelSpan),
    // On by default: it would upload a file typed as a `data:` address, and
    // the mask cannot see inside one.
    mediaUploadEnabled: false,
    // Each trace is sent as its call ends, with no batch waiting in memory;
    // a restart loses only the sends under way.
    exportMode: 'immediate',
  });
  // Langfuse's own provider, never the global one, so no library's spans
  // (the Anthropic SDK's, for example) can reach it.
  setLangfuseTracerProvider(
    new BasicTracerProvider({
      // Set here, so OTEL_TRACES_SAMPLER cannot switch traces off.
      sampler: new AlwaysOnSampler(),
      spanProcessors: [processor],
    }),
  );
  return processor;
}

// Langfuse's filters and dashboards use this name: keep it.
const NAME = 'answer-question';

/** What failed, in words safe to send: only the port's own two errors have
 * a message that never holds chat text. */
function safeReason(err: unknown): string {
  if (err instanceof LlmCutOffError || err instanceof LlmUnavailableError) {
    return `${err.name}: ${err.message}`;
  }
  return err instanceof Error ? err.name : 'unknown error';
}

/** `llm` with each call traced as one generation. `model` = its model's id,
 * which Langfuse needs to work out the cost. */
export function traceLlm(llm: Llm, model: string): Llm {
  return {
    async answer(request, threadId) {
      const generation = startObservation(
        NAME,
        {
          model,
          // Arrays and objects, never plain text: maskJson hides all of a
          // value that is not JSON.
          input: [
            { role: 'system', content: request.system },
            ...request.turns,
          ],
        },
        { asType: 'generation' },
      );
      // A chat's traces are one Langfuse session (D153). Not the documented
      // propagateAttributes: it needs OpenTelemetry's global context
      // manager, which we don't set up, and loses the id without an error.
      // Set before the call, so a failed call's trace has it too.
      const { TRACE_NAME, TRACE_SESSION_ID } = LangfuseOtelSpanAttributes;
      generation.otelSpan.setAttribute(TRACE_NAME, NAME);
      if (threadId) {
        generation.otelSpan.setAttribute(TRACE_SESSION_ID, threadId);
      }
      try {
        // Without the thread id: only the trace needs it.
        const reply = await llm.answer(request);
        const { kind, answer, usage, refused } = reply;
        generation.update({
          // A refusal is a success to the API: only this shows it (D147).
          output: { kind, answer, ...(refused ? { refused } : {}) },
          usageDetails: {
            input: usage.inputTokens,
            output: usage.outputTokens,
          },
        });
        // Not recording = tracing is off, and the id is all zeros. Recording
        // = the trace will be sent, not that Langfuse stored it.
        return generation.otelSpan.isRecording()
          ? { ...reply, traceId: generation.traceId }
          : reply;
      } catch (err) {
        generation.update({ level: 'ERROR', statusMessage: safeReason(err) });
        throw err;
      } finally {
        // Runs after either `return` or `throw`; ending the span sends it.
        generation.end();
      }
    },
  };
}
