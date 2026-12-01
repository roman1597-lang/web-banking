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
import { score } from '../src/admin/eval-score';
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

/** Runs one case on a model that plays `replies` back. */
type Replies = NonNullable<ConstructorParameters<typeof FakeLlm>[0]>;
async function run(replies: Replies, evalCase = park, traced = true) {
  const exporter = new InMemorySpanExporter();
  const processor = startTracing(settings, exporter);
  const fake = new FakeLlm(replies);
  const llm = traced ? traceLlm(fake, 'claude-test') : fake;
  const chat = { llm, rules: 'Rules.' };
  const client = new LangfuseClient(settings);
  const clock = { now: () => 0, sleep: async () => {} };
  const options = { runName: 'run-1', metadata: { model: 'm' }, clock };
  const done = await runExperiment(client, [evalCase], chat, options);
  await processor.forceFlush();
  const spans = exporter.getFinishedSpans();
  return { ...done, requests: fake.requests, spans };
}

it('runs each case its number of times; each result has its answer', async () => {
  const { results, linked, requests, spans } = await run([yes]);
  const request = { system: 'Rules.', turns: park.turns };
  expect(requests).toEqual([request, request, request]);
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
  const replies = [yes, { answer: 'Never.' }, cutOff];
  const { results, linked, spans } = await run(replies);
  expect(results.map((r) => r.run).sort()).toEqual([1, 2, 3]);
  expect(results.map((r) => r.outcome).sort()).toEqual(
    ['cut_off', 'reply', 'reply'], // a miss is a result too
  );
  expect(linked).toBe(3); // a cut-off has no reply, but it has a trace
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

it('a reply with no trace is not linked', async () => {
  expect((await run([yes], park, false)).linked).toBe(0);
});

it('stops when only API errors come back, and logs no case text', async () => {
  const attack: EvalCase = { ...park, type: 'injection' }; // 20 runs
  const { results, requests } = await run([down], attack);
  // Only the first 5 runs, all at once, each tried 4 times.
  expect(requests).toHaveLength(20);
  const { complete, noResults, apiErrors } = score([attack], results);
  expect({ complete, noResults, apiErrors }).toEqual({
    ...{ complete: false, noResults: 5, apiErrors: 20 },
  });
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
