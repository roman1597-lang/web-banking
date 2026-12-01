// For the tests of the eval's Langfuse part: Langfuse's own runner, client
// and span processor are real; the model, the exporter and `fetch` are
// fake, so nothing reaches the network. The cases are invented.
import { afterEach, beforeEach, jest } from '@jest/globals';
import { LangfuseClient } from '@langfuse/client';
import { setLangfuseTracerProvider } from '@langfuse/tracing';
import { context } from '@opentelemetry/api';
import { InMemorySpanExporter } from '@opentelemetry/sdk-trace-base';
import type { EvalCase } from '../src/admin/eval-cases';
import { runExperiment } from '../src/admin/eval-langfuse';
import { startTracing, traceLlm } from '../src/tracing';
import { FakeLlm } from './chat-helpers';

export const settings = {
  publicKey: 'pk-test',
  secretKey: 'sk-test',
  baseUrl: 'https://langfuse.invalid', // `.invalid` = never a real host
};
export const park: EvalCase = {
  id: 'park-1',
  type: 'banking', // 3 runs
  turns: [{ role: 'user', content: 'SECRET question' }],
  expect: { kinds: ['answered'], facts: [['7']] },
};

/** What `fetch` was sent, what it answers and how late, and each line that
 * was logged. */
export const net = {
  sent: [] as { url: string; body: string }[],
  reply: {} as unknown,
  delayMs: 0,
  logged: [] as unknown[],
  /** Every score that was sent. */
  scores: () =>
    net.sent
      .filter((s) => s.url.endsWith('/api/public/scores'))
      .flatMap((s) => JSON.parse(s.body) as Record<string, unknown>[]),
};

/** Before each test: a fake network and log; after it: tracing off. */
export function useFakes() {
  beforeEach(() => {
    Object.assign(net, { sent: [], reply: {}, delayMs: 0, logged: [] });
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      await new Promise((done) => setTimeout(done, net.delayMs));
      net.sent.push({ url: String(url), body: String(init?.body ?? '') });
      const headers = { 'content-type': 'application/json' };
      return new Response(JSON.stringify(net.reply), { headers });
    });
    for (const name of ['log', 'warn', 'error', 'info'] as const) {
      jest.spyOn(console, name).mockImplementation((...line) => {
        net.logged.push(...line);
      });
    }
  });
  afterEach(() => {
    jest.restoreAllMocks();
    setLangfuseTracerProvider(null);
    context.disable(); // no context manager again
  });
}

type Replies = NonNullable<ConstructorParameters<typeof FakeLlm>[0]>;
/** Runs the cases on a model that plays `replies` back. */
export async function run(replies: Replies, cases = [park], traced = true) {
  const exporter = new InMemorySpanExporter();
  const processor = startTracing(settings, exporter);
  const fake = new FakeLlm(replies);
  const llm = traced ? traceLlm(fake, 'claude-test') : fake;
  const client = new LangfuseClient(settings);
  const clock = { now: () => 0, sleep: async () => {} };
  const options = { runName: 'run-1', metadata: { model: 'm' }, clock };
  const chat = { llm, rules: 'Rules.' };
  const done = await runExperiment(client, cases, chat, options);
  await processor.forceFlush();
  const spans = exporter.getFinishedSpans();
  return { ...done, requests: fake.requests, spans };
}
