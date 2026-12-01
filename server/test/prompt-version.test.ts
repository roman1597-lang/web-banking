// The prompt's version in each trace (WB-138): which rules Claude was sent,
// so the eval and a trace can name the same prompt. The real Langfuse
// processor runs, with its mask and no network.
import { afterEach, expect, it } from '@jest/globals';
import { setLangfuseTracerProvider } from '@langfuse/tracing';
import { InMemorySpanExporter } from '@opentelemetry/sdk-trace-base';
import { LlmUnavailableError } from '../src/llm';
import { promptVersion, startTracing, traceLlm } from '../src/tracing';
import { FakeLlm } from './chat-helpers';

const settings = {
  publicKey: 'pk-test',
  secretKey: 'sk-test',
  baseUrl: 'https://langfuse.invalid', // `.invalid` = never a real host
};

afterEach(() => {
  setLangfuseTracerProvider(null); // tracing off again
});

it('is 12 hex digits, made from the whole text', () => {
  expect(promptVersion('a')).toBe('ca978112ca1b'); // sha256sum of "a"
  const long = 'x'.repeat(9_000);
  expect(promptVersion(`${long}.`)).not.toBe(promptVersion(long));
});

// Never `[hidden]`: as the observation's metadata, the mask would hide it.
it('is in each trace, from the rules sent, a failed call too', async () => {
  const exporter = new InMemorySpanExporter();
  const processor = startTracing(settings, exporter);
  const error = new LlmUnavailableError('Claude: RateLimitError 429');
  const llm = traceLlm(new FakeLlm([{}, error]), 'claude-test');
  const turns = [{ role: 'user' as const, content: 'Hi' }];
  await llm.answer({ system: 'One.', turns });
  await expect(llm.answer({ system: 'Two.', turns })).rejects.toBe(error);
  await processor.forceFlush();
  const spans = exporter.getFinishedSpans();
  expect(
    spans.map((s) => s.attributes['langfuse.trace.metadata.promptVersion']),
  ).toEqual([promptVersion('One.'), promptVersion('Two.')]);
});
