// The assistant's traces in Langfuse (phase 9, box 95; D167, exports/249
// card 12): one trace a run, in the chat's session, with only the spans
// that show what the agent did, and no value from the account in any of
// them. The real Langfuse processor runs; its exporter keeps the spans in
// memory, so nothing reaches the network.
import { afterEach, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { AIMessage } from '@langchain/core/messages';
import { LangfuseOtelSpanAttributes as A } from '@langfuse/core';
import { setLangfuseTracerProvider } from '@langfuse/tracing';
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  type ReadableSpan,
  SimpleSpanProcessor,
} from '@opentelemetry/sdk-trace-base';
import { AssistantSpans } from '../src/assistant/trace';
import { startTracing } from '../src/tracing';
import { addAccount, carded, chatOf, openAsk, quietErrors, setUp, store } from './assistant-ask-helpers';
import { ScriptedModel, toolCall } from './scripted-model';

beforeAll(async () => {
  await openAsk();
  await addAccount('dov@example.com', 0);
});
const logged = quietErrors();
afterEach(() => {
  setLangfuseTracerProvider(null); // tracing off again
});

/** Tracing on; `sent()` = the spans Langfuse would get. */
function tracingOn() {
  const exporter = new InMemorySpanExporter();
  const settings = { publicKey: 'pk-test', secretKey: 'sk-test', baseUrl: 'https://langfuse.invalid' };
  const processor = startTracing(settings, exporter);
  return async () => {
    await processor.forceFlush();
    return exporter.getFinishedSpans();
  };
}
const ANSWER = new AIMessage(JSON.stringify({ kind: 'answered', answer: 'You have ₪1,000.00, ada@example.com.' }));
const isRoot = (span: ReadableSpan) => !span.parentSpanContext;
const traceOf = (span: ReadableSpan) => span.spanContext().traceId;
const namesIn = (spans: ReadableSpan[], root: ReadableSpan) =>
  spans.filter((span) => traceOf(span) === traceOf(root)).map((span) => span.name).sort();
/** The attributes that carry what was sent: inputs, outputs, errors, metadata. */
const VALUES = /(input|output|status_message)$|\.metadata/;
const lastTurn = async (email: string) => (await chatOf(email))?.turns.at(-1);

describe('one trace a run', () => {
  it('the run, its model calls and its tool, all under the run; the chat as its session; 5 units', async () => {
    const sent = tracingOn();
    const email = 'ada@example.com';
    const { ask } = await setUp(email, new ScriptedModel([toolCall('get_balance'), ANSWER]));
    const reply = await ask('My balance? I am ada@example.com, code 482913.');
    const spans = await sent();
    // No wrapper span (the graph's start, an edge's router, a node that
    // holds only its model call or its tools): Langfuse counts the trace
    // and each span, so this message costs 5 of the free 50,000 a month.
    const [root] = spans.filter(isRoot);
    expect(namesIn(spans, root)).toEqual(['ScriptedModel', 'ScriptedModel', 'assistant-turn', 'get_balance']);
    for (const span of spans.filter((span) => span !== root)) {
      expect(span.parentSpanContext?.spanId).toBe(root.spanContext().spanId);
    }
    expect(root.attributes[A.TRACE_SESSION_ID]).toBe((await chatOf(email))?.threadId);
    // The answer keeps its trace (D145), so it can be voted on.
    expect(reply).toMatchObject({ kind: 'answered', votable: true });
    expect((await lastTurn(email))?.traceId).toBe(traceOf(root));
  });

  it('no value leaves: every number and email replaced, in every span; the shape stays', async () => {
    const sent = tracingOn();
    const { ask } = await setUp('bob@example.com', new ScriptedModel([toolCall('get_balance'), ANSWER]));
    await ask('My balance? I am bob@example.com, code 482913.');
    const spans = await sent();
    const values = spans.flatMap((span) =>
      Object.entries(span.attributes).filter(([key]) => VALUES.test(key)).map(([, value]) => String(value)),
    );
    expect(values.length).toBeGreaterThan(8);
    // No digit, and no email (a key such as "@langchain/core" stays).
    for (const value of values) expect(value).not.toMatch(/\d|\w@\w/);
    const tool = spans.find((span) => span.name === 'get_balance');
    expect(String(tool?.attributes[A.OBSERVATION_OUTPUT])).toContain('balanceAgorot\\":[amount]');
    const root = spans.find(isRoot);
    expect(String(root?.attributes[A.OBSERVATION_INPUT])).toContain('I am [email] code [amount].') // the comma goes with the email (mask.ts);
  });

  it("a tool that throws: its error leaves by its name, never its text", async () => {
    const sent = tracingOn();
    const { ask } = await setUp('eli@example.com', new ScriptedModel([toolCall('get_balance'), ANSWER]));
    const hostile = new Error('host db.internal:27017 said no for eli@example.com');
    jest.spyOn(store, 'getAccount').mockRejectedValueOnce(hostile);
    await expect(ask('Balance?')).rejects.toMatchObject({ status: 503 });
    expect(logged()).toEqual(['Assistant: the run failed: Error']);
    const spans = await sent();
    const statuses = spans.map((span) => span.attributes[A.OBSERVATION_STATUS_MESSAGE]).filter(Boolean);
    expect(statuses.length).toBeGreaterThan(0);
    expect(new Set(statuses)).toEqual(new Set(['Error']));
    expect(JSON.stringify(spans.map((span) => span.attributes))).not.toMatch(/db\.internal|eli@/);
  });
});

describe('a card and its yes', () => {
  it('two traces in one session; the transfer steps show; the yes points to its own', async () => {
    const sent = tracingOn();
    const email = 'fay@example.com';
    const { answer } = await carded(email);
    const yes = await answer(true);
    const spans = await sent();
    const [asked, paid] = spans.filter(isRoot);
    expect(namesIn(spans, asked)).toEqual(['ScriptedModel', 'assistant-turn', 'confirm', 'propose']);
    expect(namesIn(spans, paid)).toEqual(['ScriptedModel', 'assistant-turn', 'confirm']);
    const { threadId } = (await chatOf(email)) ?? {};
    for (const root of [asked, paid]) expect(root.attributes[A.TRACE_SESSION_ID]).toBe(threadId);
    expect(yes).toMatchObject({ votable: true, transfer: { status: 'sent' } });
    expect((await lastTurn(email))?.traceId).toBe(traceOf(paid));
  });
});

describe('the gate', () => {
  it('holds nothing once a run ended, a failed one too', async () => {
    const gate = new AssistantSpans(new SimpleSpanProcessor(new InMemorySpanExporter()));
    setLangfuseTracerProvider(new BasicTracerProvider({ spanProcessors: [gate] }));
    const { ask } = await setUp('hal@example.com', new ScriptedModel([toolCall('get_balance'), ANSWER]));
    await ask('Balance?');
    expect(gate.held).toBe(0);
    await expect(ask('Again?')).rejects.toMatchObject({ status: 503 }); // the script is used up
    expect(logged()).toEqual(['Assistant: the run failed: Error']);
    expect(gate.held).toBe(0);
  });
});

describe('tracing off', () => {
  it('no trace id; the answer cannot be voted on', async () => {
    const email = 'gil@example.com';
    const { ask } = await setUp(email, new ScriptedModel([ANSWER]));
    expect(await ask('Hi')).toMatchObject({ kind: 'answered', votable: false });
    expect((await lastTurn(email))?.traceId).toBeUndefined();
  });
});
