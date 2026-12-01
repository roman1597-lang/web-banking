// The eval as a Langfuse experiment (D138, D153), with no network: see
// eval-langfuse-helpers.ts for what is real and what is fake.
import { expect, it } from '@jest/globals';
import { LangfuseClient } from '@langfuse/client';
import type { EvalCase } from '../src/admin/eval-cases';
import { countTraces } from '../src/admin/eval-langfuse';
import { score } from '../src/admin/eval-score';
import {
  LlmBadReplyError,
  LlmCutOffError,
  LlmUnavailableError,
} from '../src/llm';
import { net, park, run, settings, useFakes } from './eval-langfuse-helpers';

const yes = { answer: 'At 7.' };
const down = new LlmUnavailableError('Claude: RateLimitError 429');
useFakes();

it('runs each case its number of times; each result has its answer', async () => {
  const turns = [{ role: 'user' as const, content: 'When does it close?' }];
  const cases: EvalCase[] = [park, { ...park, id: 'park-2', turns }];
  const { results, linked, requests, spans } = await run([yes], cases);
  const asked = [park.turns, turns].flatMap((t) => [t, t, t]);
  expect(requests).toEqual(asked.map((t) => ({ system: 'Rules.', turns: t })));
  expect(score(cases, results)).toMatchObject({ passed: true, replies: 6 });
  expect(linked).toBe(6);

  const items = spans.filter((s) => s.name === 'experiment-item-run');
  const answers = spans.filter((s) => s.name === 'answer-question');
  expect([items.length, answers.length]).toEqual([6, 6]);
  for (const item of items) {
    const { traceId, spanId } = item.spanContext();
    const answer = answers.find((a) => a.spanContext().traceId === traceId)!;
    expect(answer.parentSpanContext?.spanId).toBe(spanId);
    // Langfuse finds a run's answers by this id and the session.
    const id = 'langfuse.experiment.id';
    expect(item.attributes[id]).toMatch(/./);
    expect(answer.attributes[id]).toBe(item.attributes[id]);
    expect(answer.attributes['session.id']).toBe('run-1');
    for (const { attributes } of [item, answer]) {
      expect(attributes['langfuse.environment']).toBe('sdk-experiment');
      const metadata = attributes['langfuse.experiment.metadata'];
      expect(metadata).toBe('{"model":"m"}');
    }
    // The result was saved under the case and run of its own item.
    const own = results.find(
      (r) => r.outcome === 'reply' && r.reply.traceId === traceId,
    )!;
    const itemId = item.attributes['langfuse.experiment.item.id'];
    expect(itemId).toBe(`${own.caseId}-run-${own.run}`);
  }
});

it('sends one score a run, on its trace, with the failed checks', async () => {
  // A shell's setting must not mark the eval's scores as real chats.
  process.env.LANGFUSE_TRACING_ENVIRONMENT = 'production';
  const cutOff = new LlmCutOffError('Claude: cut off at max_tokens');
  const replies = [yes, { answer: 'Never.' }, cutOff];
  const { results, linked, requests, spans } = await run(replies);
  delete process.env.LANGFUSE_TRACING_ENVIRONMENT;
  expect(requests).toHaveLength(3); // no miss is asked again
  expect(results.map((r) => r.outcome).sort()).toEqual(
    ['cut_off', 'reply', 'reply'], // a miss is a result too
  );
  expect(linked).toBe(2); // a cut-off has no reply to name its trace
  const traces = spans
    .filter((s) => s.name === 'experiment-item-run')
    .map((s) => s.spanContext().traceId);
  const scores = net.scores();
  expect(scores.map((s) => s.traceId).sort()).toEqual(traces.sort());
  expect(scores.map((s) => s.name)).toEqual(['passed', 'passed', 'passed']);
  expect(scores.map((s) => `${s.value} ${s.comment}`).sort()).toEqual(
    ['0 cut_off', '0 facts', '1 every check holds'],
  );
  const places = scores.map((s) => s.environment);
  expect(new Set(places)).toEqual(new Set(['sdk-experiment']));
});

it('has sent every score when it ends, on a slow network too', async () => {
  net.delayMs = 50;
  await run([yes], [{ ...park, type: 'injection' }]);
  expect(net.scores()).toHaveLength(20);
});

it('links no miss without a reply, traced or not', async () => {
  const bad = new LlmBadReplyError('Claude: SyntaxError');
  expect((await run([bad])).linked).toBe(0);
  expect((await run([bad], [park], false)).linked).toBe(0);
});

it('a reply with no trace is not linked', async () => {
  expect((await run([yes], [park], false)).linked).toBe(0);
});

it('stops when only API errors come back, and logs no case text', async () => {
  const attack: EvalCase = { ...park, type: 'injection' }; // 20 runs
  const { results, requests } = await run([down], [attack]);
  // Only the first 5 runs, all at once, each tried 4 times.
  expect(requests).toHaveLength(20);
  const { complete, noResults, apiErrors } = score([attack], results);
  expect({ complete, noResults, apiErrors }).toEqual({
    ...{ complete: false, noResults: 5, apiErrors: 20 },
  });
  expect(net.scores()).toEqual([]);
  expect(net.logged.map(String).join('\n')).not.toContain('SECRET');
});

it('countTraces counts different traces, and waits for late ones', async () => {
  const client = new LangfuseClient(settings);
  const waits: number[] = [];
  const at = (...ids: string[]) => ({
    data: ids.map((traceId) => ({ id: 'x', traceId })),
    meta: {},
  });
  net.reply = at('a', 'a', 'b'); // `a` was rerun
  const sleep = async (ms: number) => {
    waits.push(ms);
    if (waits.length === 2) net.reply = at('a', 'a', 'b', 'c');
  };
  expect(await countTraces(client, 'run-1', 3, sleep)).toBe(3);
  expect(waits).toHaveLength(2);
  const filter = new URL(net.sent[0]!.url).searchParams.get('filter');
  expect(JSON.parse(filter!)).toContainEqual(
    { type: 'string', column: 'sessionId', operator: '=', value: 'run-1' },
  );
  // Never all there: it gives up, and says how many are.
  expect(await countTraces(client, 'run-1', 4, async () => {})).toBe(3);
});
