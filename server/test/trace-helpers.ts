// What the assistant's trace tests share: tracing on with the spans kept
// in memory, and ways to read them.
import { AIMessage } from '@langchain/core/messages';
import { InMemorySpanExporter, type ReadableSpan } from '@opentelemetry/sdk-trace-base';
import { startTracing } from '../src/tracing';

/** Tracing on; `sent()` = the spans Langfuse would get. */
export function tracingOn() {
  const exporter = new InMemorySpanExporter();
  const settings = { publicKey: 'pk-test', secretKey: 'sk-test', baseUrl: 'https://langfuse.invalid' };
  const processor = startTracing(settings, exporter);
  return async () => {
    await processor.forceFlush();
    return exporter.getFinishedSpans();
  };
}

/** Claude's answer, with an amount and an email to be masked. A new one
 * each time: LangGraph gives a message an id, and a second message with
 * that id replaces the first in the thread. */
export const reply = () =>
  new AIMessage(JSON.stringify({ kind: 'answered', answer: 'You have ₪1,000.00, ada@example.com.' }));
export const isRoot = (span: ReadableSpan) => !span.parentSpanContext;
export const traceOf = (span: ReadableSpan) => span.spanContext().traceId;
export const namesIn = (spans: ReadableSpan[], root: ReadableSpan) =>
  spans.filter((span) => traceOf(span) === traceOf(root)).map((span) => span.name).sort();

/** The attributes that carry what was sent: inputs, outputs, errors,
 * metadata. None may hold a digit or an email ("@langchain/core", a key,
 * may stay). */
export const LEAK = /\d|\w@\w/;
export const valuesIn = (spans: ReadableSpan[]) =>
  spans.flatMap((span) =>
    Object.entries(span.attributes)
      .filter(([key]) => /(input|output|status_message)$|\.metadata/.test(key))
      .map(([, value]) => String(value)),
  );
