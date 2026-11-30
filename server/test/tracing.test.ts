// Traces (D146): one generation per call to the model, masked before it is
// sent. The real Langfuse processor runs; its exporter only keeps the spans
// in memory, so nothing reaches the network.
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { configureGlobalLogger, LogLevel } from '@langfuse/core';
import {
  getLangfuseTracerProvider,
  setLangfuseTracerProvider,
} from '@langfuse/tracing';
import { trace } from '@opentelemetry/api';
import { InMemorySpanExporter } from '@opentelemetry/sdk-trace-base';
import { type Llm, LlmCutOffError, LlmUnavailableError } from '../src/llm';
import { startTracing, traceLlm } from '../src/tracing';
import { chatApp, demoLogin, FakeLlm, postChat } from './chat-helpers';

const settings = {
  publicKey: 'pk-test',
  secretKey: 'sk-test',
  baseUrl: 'https://langfuse.invalid', // `.invalid` = never a real host
};
const PRIVATE = 'I am dana@example.com, code 482913';
const ask = (llm: Llm, content = PRIVATE) =>
  llm.answer({ system: 'Rules.', turns: [{ role: 'user', content }] });

/** Tracing on; `sent()` = the spans that would have gone to Langfuse. */
function tracingOn() {
  const exporter = new InMemorySpanExporter();
  const processor = startTracing(settings, exporter);
  const sent = async () => {
    await processor.forceFlush();
    return exporter.getFinishedSpans();
  };
  return { sent };
}

afterEach(() => {
  setLangfuseTracerProvider(null); // tracing off again
  delete process.env.OTEL_TRACES_SAMPLER;
  delete process.env.LANGFUSE_TIMEOUT;
  jest.restoreAllMocks();
});

describe('traceLlm', () => {
  it('one masked generation per call; the model gets the text as typed', async () => {
    const { sent } = tracingOn();
    const fake = new FakeLlm([
      { answer: `Hi ${PRIVATE}`, usage: { inputTokens: 12, outputTokens: 3 } },
    ]);
    const reply = await ask(traceLlm(fake, 'claude-test'));
    // Masked for Langfuse only: neither the model nor the user.
    expect(fake.requests[0]!.turns[0]!.content).toBe(PRIVATE);
    expect(reply.answer).toBe(`Hi ${PRIVATE}`);

    const spans = await sent();
    expect(spans).toHaveLength(1);
    const { attributes, parentSpanContext } = spans[0]!;
    // The id a vote will name (D145) is this span's own trace.
    expect(reply.traceId).toBe(spans[0]!.spanContext().traceId);
    expect(parentSpanContext).toBeUndefined(); // each call is its own trace
    const json = (name: string) =>
      JSON.parse(String(attributes[`langfuse.observation.${name}`])) as unknown;
    expect(attributes['langfuse.observation.type']).toBe('generation');
    expect(attributes['langfuse.observation.model.name']).toBe('claude-test');
    expect(json('usage_details')).toEqual({ input: 12, output: 3 });
    expect(json('input')).toEqual([
      { role: 'system', content: 'Rules.' },
      { role: 'user', content: 'I am [email] code [code]' },
    ]);
    expect(json('output')).toEqual({
      kind: 'answered',
      answer: 'Hi I am [email] code [code]',
    });
  });

  it('a failed call: one ERROR span, only safe words, the same error', async () => {
    const { sent } = tracingOn();
    const known = new LlmUnavailableError('Claude: RateLimitError 429');
    const cutOff = new LlmCutOffError('Claude: cut off at max_tokens');
    const bug = new TypeError(`bad ${PRIVATE}`); // its message is not safe
    for (const error of [known, cutOff, bug]) {
      const call = ask(traceLlm(new FakeLlm([error]), 'claude-test'));
      await expect(call).rejects.toBe(error);
    }
    const spans = await sent();
    const said = spans.map(({ attributes }) => [
      attributes['langfuse.observation.level'],
      attributes['langfuse.observation.status_message'],
    ]);
    expect(said).toEqual([
      ['ERROR', 'LlmUnavailableError: Claude: RateLimitError 429'],
      ['ERROR', 'LlmCutOffError: Claude: cut off at max_tokens'],
      ['ERROR', 'TypeError'],
    ]);
    expect(JSON.stringify(spans.map((s) => [s.attributes, s.events, s.status])))
      .not.toContain('dana');
  });

  it("marks a refusal's trace, not Claude's own off_topic (D147)", async () => {
    const { sent } = tracingOn();
    const off = { kind: 'off_topic' } as const; // Claude's own answer
    const llm = traceLlm(new FakeLlm([{ ...off, refused: true }, off]), 'm');
    const all = [await ask(llm), await ask(llm)]; // then what was traced
    for (const { attributes } of await sent())
      all.push(JSON.parse(String(attributes['langfuse.observation.output'])));
    expect(all.map((r) => r.refused)).toEqual([true, undefined, true, undefined]);
  });

  it('tracing off: the answer comes back with no trace id', async () => {
    const reply = await ask(traceLlm(new FakeLlm(), 'claude-test'));
    expect(reply.answer).toBeTruthy();
    expect(reply).not.toHaveProperty('traceId');
  });
});

describe('startTracing', () => {
  it("sends only our spans, and is never the global provider", async () => {
    const { sent } = tracingOn();
    // A GenAI span, which Langfuse's own default filter would send.
    const other = getLangfuseTracerProvider().getTracer('other');
    other.startSpan('x', { attributes: { 'gen_ai.system': 'x' } }).end();
    await ask(traceLlm(new FakeLlm(), 'claude-test'));
    const scopes = (await sent()).map((s) => s.instrumentationScope.name);
    expect(scopes).toEqual(['langfuse-sdk']);
    // The global one is what any library's spans would use. (The Anthropic
    // SDK's own switch is tested in llm-claude-env.test.ts.)
    const span = trace.getTracer('any-library').startSpan('x');
    expect(span.isRecording()).toBe(false);
  });

  it('a failed send never breaks the chat; the log names it only', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const exporter = new InMemorySpanExporter();
    jest.spyOn(exporter, 'export').mockImplementation((_spans, done) =>
      done({ code: 1, error: new RangeError(PRIVATE) }), // 1 = failed
    );
    const processor = startTracing(settings, exporter);
    const reply = await ask(traceLlm(new FakeLlm(), 'claude-test'));
    expect(reply.answer).toBeTruthy();
    await processor.forceFlush().catch(() => {}); // it may reject
    expect(log.mock.calls).toEqual([
      ['Tracing: a trace was not sent: RangeError'],
    ]);
  });

  it('a bad LANGFUSE_TIMEOUT cannot stop the start (D143)', () => {
    // The real exporter, which the other tests replace. Nothing is sent.
    process.env.LANGFUSE_TIMEOUT = '5s';
    expect(() => startTracing(settings)).not.toThrow();
  });

  it('not the sampler or debug variable, nor a typed file, gets past it', async () => {
    process.env.OTEL_TRACES_SAMPLER = 'always_off';
    // What LANGFUSE_DEBUG=true does: each whole span is logged. The package
    // reads it when imported, so setting it here would change nothing.
    configureGlobalLogger({ level: LogLevel.DEBUG });
    const log = jest.spyOn(console, 'debug').mockImplementation(() => {});
    const upload = jest.spyOn(globalThis, 'fetch').mockRejectedValue('off');
    const { sent } = tracingOn();
    const file = 'data:text/plain;base64,ZGFuYUBleGFtcGxlLmNvbQ==';
    await ask(traceLlm(new FakeLlm(), 'claude-test'), file);
    expect(await sent()).toHaveLength(1);
    expect(log).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
  });
});

it('the trace id is saved with the answer and never sent to the browser', async () => {
  const { app, store, clock } = await chatApp(new FakeLlm([{ traceId: 't1' }]));
  const { email, cookie } = await demoLogin(app);
  const res = await postChat(app, cookie, 'Hi');
  expect(res.status).toBe(200);
  expect(res.text).not.toContain('t1');
  const chat = await store.getChat(`account:${email}`, clock.now());
  expect(chat!.turns.map((t) => t.traceId)).toEqual([undefined, 't1']);
});
