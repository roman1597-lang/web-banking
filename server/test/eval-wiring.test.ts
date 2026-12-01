// The eval command's connection to Claude and Langfuse (D138, D139, D153).
// The Claude SDK and Langfuse's runner are real; every `fetch` is fake.
import { expect, it, jest } from '@jest/globals';
import { InMemorySpanExporter } from '@opentelemetry/sdk-trace-base';
import { planEval } from '../src/admin/eval-plan';
import { createRunAll } from '../src/admin/eval-wiring';
import { chatRules } from '../src/chat-rules';
import { claudeMessage, fakeClaude } from './claude-helpers';
import { net, park, settings, useFakes } from './eval-langfuse-helpers';

const KEY = ['sk', 'ant', 'test-only'].join('-');
useFakes();

it.each([
  ['the real rules', ['cases'], 'claude-haiku-5-5'],
  ['a break', ['cases', '--break', 'rules'], 'claude-haiku-5-5'],
  ['another model', ['held-out', '--model', 'claude-opus-5-5'], 'claude-opus-5-5'],
])('%s: Claude and the traces get what the plan says', async (_n, args, model) => {
  const plan = planEval(args);
  const good = JSON.stringify({ kind: 'answered', answer: 'At 7.' });
  const fake = fakeClaude(claudeMessage(good));
  const exporter = new InMemorySpanExporter();
  const fakes = { fetch: fake.fetch, exporter };
  const runAll = createRunAll(KEY, settings, fakes);
  const first = await runAll(plan, [park]);
  expect(first.results).toHaveLength(3);
  expect(first.linked).toBe(3);

  // The planted break must reach Claude, not the app's own rules.
  expect(plan.planted ? plan.rules === chatRules() : false).toBe(false);
  expect(fake.calls).toHaveLength(3);
  for (const { body } of fake.calls) {
    expect(body).toMatchObject({ model, system: plan.rules });
  }
  const spans = exporter.getFinishedSpans();
  const answers = spans.filter((s) => s.name === 'answer-question');
  expect(answers).toHaveLength(3);
  const about = JSON.parse(
    String(answers[0]!.attributes['langfuse.experiment.metadata']),
  ) as object;
  expect(about).toEqual({
    ...{ set: plan.set, model, promptVersion: plan.version },
    ...(plan.planted ? { planted: plan.planted } : {}),
  });

  // Each run has its own name, so an older run's traces never count.
  const names = new Set(answers.map((s) => s.attributes['session.id']));
  expect(names.size).toBe(1);
  const [name] = [...names];
  expect(name).toMatch(new RegExp(`^${plan.id}_\\d{4}-`));
  net.reply = { data: ['a', 'b', 'c'].map((traceId) => ({ traceId })), meta: {} };
  expect(await first.countTraces()).toBe(3);
  expect(decodeURIComponent(net.sent.at(-1)!.url)).toContain(String(name));
  // The scores and the count go where the settings say, not to the default.
  const hosts = net.sent.map(({ url }) => new URL(url).origin);
  expect(new Set(hosts)).toEqual(new Set([settings.baseUrl]));
});

// By then Claude is paid for, so it must not lose the score.
it('a failed send of the traces: the results stay, and it counts', async () => {
  const good = JSON.stringify({ kind: 'answered', answer: 'At 7.' });
  const { fetch } = fakeClaude(claudeMessage(good));
  const exporter = new InMemorySpanExporter();
  const asked: number[] = []; // requests sent when each flush ended
  const flush = jest.spyOn(exporter, 'forceFlush');
  flush.mockImplementation(async () => {
    await new Promise((done) => setTimeout(done, 50));
    asked.push(net.sent.length);
    throw new Error('getaddrinfo ENOTFOUND');
  });
  const runAll = createRunAll(KEY, settings, { fetch, exporter });
  const { results, countTraces } = await runAll(planEval(['cases']), [park]);
  expect(results).toHaveLength(3);
  flush.mockClear();
  const before = net.sent.length;
  net.reply = { data: ['a', 'b', 'c'].map((traceId) => ({ traceId })), meta: {} };
  expect(await countTraces()).toBe(3);
  expect(flush).toHaveBeenCalled();
  expect(asked.at(-1)).toBe(before); // it waits for the sends, then counts
});
