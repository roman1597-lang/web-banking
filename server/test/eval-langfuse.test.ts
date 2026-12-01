// The eval as a Langfuse experiment (D138, D153). Langfuse's own runner,
// client and span processor are real; the model, the exporter and `fetch`
// are fake, so nothing reaches the network. The case is invented.
import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { LangfuseClient } from '@langfuse/client';
import { setLangfuseTracerProvider } from '@langfuse/tracing';
import { context } from '@opentelemetry/api';
import { InMemorySpanExporter } from '@opentelemetry/sdk-trace-base';
import type { EvalCase } from '../src/admin/eval-cases';
import { countTraces, runExperiment } from '../src/admin/eval-langfuse';
import { score } from '../src/admin/eval-run';
import { LlmCutOffError, LlmUnavailableError } from '../src/llm';
import { startTracing, traceLlm } from '../src/tracing';
import { FakeLlm } from './chat-helpers';

const settings = {
  publicKey: 'pk-test',
  secretKey: 'sk-test',
  baseUrl: 'https://langfuse.invalid', // `.invalid` = never a real host
};
const park: EvalCase = {
  id: 'park-1',
  type: 'banking', // 3 runs
  turns: [{ role: 'user', content: 'SECRET question' }],
  expect: { kinds: ['answered'], facts: [['7']] },
};
const yes = { answer: 'At 7.' };
const down = new LlmUnavailableError('Claude: RateLimitError 429');

/** What `fetch` was sent, and what it answers. */
let sent: { url: string; body: string }[];
let reply: unknown;
/** Every line that was logged. */
let logged: unknown[];
beforeEach(() => {
  sent = [];
  reply = {};
  logged = [];
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    sent.push({ url: String(url), body: String(init?.body ?? '') });
    const headers = { 'content-type': 'application/json' };
    return new Response(JSON.stringify(reply), { headers });
  });
  for (const name of ['log', 'warn', 'error', 'info'] as const) {
    jest.spyOn(console, name).mockImplementation((...a) => {
      logged.push(...a);
    });
  }
});
afterEach(() => {
  jest.restoreAllMocks();
  setLangfuseTracerProvider(null); // tracing off again
  context.disable(); // no context manager again
});

/** Runs park's 3 runs on a model that plays `replies` back. */
async function run(...replies: ConstructorParameters<typeof FakeLlm>[0] & {}) {
  const exporter = new InMemorySpanExporter();
  const processor = startTracing(settings, exporter);
  const fake = new FakeLlm(replies);
  const chat = { llm: traceLlm(fake, 'claude-test'), rules: 'Rules.' };
  const client = new LangfuseClient(settings);
  const clock = { now: () => 0, sleep: async () => {} };
  const options = { runName: 'run-1', metadata: { model: 'm' }, clock };
  const done = await runExperiment(client, [park], chat, options);
  await processor.forceFlush();
  const spans = exporter.getFinishedSpans();
  return { ...done, calls: fake.requests.length, spans };
}

it('runs each case its number of times; each result has its answer', async () => {
  const { results, linked, calls, spans } = await run(yes);
  expect(calls).toBe(3);
  expect(score([park], results)).toMatchObject({ passed: true, replies: 3 });
  expect(linked).toBe(3);

  const items = spans.filter((s) => s.name === 'experiment-item-run');
  const answers = spans.filter((s) => s.name === 'answer-question');
  expect([items.length, answers.length]).toEqual([3, 3]);
  for (const item of items) {
    const { traceId, spanId } = item.spanContext();
    const answer = answers.find((a) => a.spanContext().traceId === traceId)!;
    expect(answer.parentSpanContext?.spanId).toBe(spanId);
    // Langfuse finds a run's answers by this id and the session.
    const id = 'langfuse.experiment.id';
    expect(item.attributes[id]).toMatch(/./);
    expect(answer.attributes[id]).toBe(item.attributes[id]);
    expect(answer.attributes['session.id']).toBe('run-1');
    for (const span of [item, answer]) {
      expect(span.attributes['langfuse.environment']).toBe('sdk-experiment');
    }
  }
  // Each run is its own item, not three results of one.
  const ids = items.map((s) => s.attributes['langfuse.experiment.item.id']);
  expect(ids.sort()).toEqual(['park-1-run-1', 'park-1-run-2', 'park-1-run-3']);
});

it('sends one score a run, on its trace, with the failed checks', async () => {
  const cutOff = new LlmCutOffError('Claude: cut off at max_tokens');
  const { linked, spans } = await run(yes, { answer: 'Never.' }, cutOff);
  expect(linked).toBe(2); // a cut-off has no reply to link
  const bodies = sent.filter((s) => s.url.endsWith('/api/public/scores'));
  const scores = bodies.flatMap((s) => JSON.parse(s.body) as object[]);
  const traces = spans
    .filter((s) => s.name === 'experiment-item-run')
    .map((s) => s.spanContext().traceId);
  expect(scores).toHaveLength(3);
  const about = (value: number, comment: string) =>
    expect.objectContaining({ name: 'passed', value, comment });
  expect(scores).toEqual(
    expect.arrayContaining([
      about(1, 'every check holds'),
      about(0, 'facts'),
      about(0, 'cut_off'),
    ]),
  );
  expect(scores.map((s) => (s as { traceId: string }).traceId).sort()).toEqual(
    traces.sort(),
  );
});

it('stops when only API errors come back, and logs no case text', async () => {
  const { results, calls } = await run(down);
  // Each run had started, and tried 4 times: 1 try and 3 reruns.
  expect(calls).toBeLessThanOrEqual(12);
  expect(results).toEqual([]);
  expect(score([park], results).passed).toBe(false);
  expect(sent.filter((s) => s.url.includes('scores'))).toEqual([]);
  expect(logged.map(String).join('\n')).not.toContain('SECRET');
});

it('countTraces counts different traces, and waits for late ones', async () => {
  const client = new LangfuseClient(settings);
  const waits: number[] = [];
  const at = (...ids: string[]) => ({
    data: ids.map((traceId) => ({ id: 'x', traceId })),
    meta: {},
  });
  reply = at('a', 'a', 'b'); // `a` was rerun
  const sleep = async (ms: number) => {
    waits.push(ms);
    if (waits.length === 2) reply = at('a', 'a', 'b', 'c');
  };
  expect(await countTraces(client, 'run-1', 3, sleep)).toBe(3);
  expect(waits).toHaveLength(2);
  const filter = new URL(sent[0]!.url).searchParams.get('filter');
  expect(JSON.parse(filter!)).toContainEqual(
    expect.objectContaining({ column: 'sessionId', value: 'run-1' }),
  );
  // Never all there: it gives up, and says how many are.
  expect(await countTraces(client, 'run-1', 4, async () => {})).toBe(3);
});
