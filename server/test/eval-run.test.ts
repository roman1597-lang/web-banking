// Running one eval case (D138, D144, D156). The model and the clock are
// fake; the case is invented (a car park, never banking).
import { describe, expect, it } from '@jest/globals';
import type { EvalCase } from '../src/admin/eval-cases';
import { runCase } from '../src/admin/eval-run';
import {
  type Llm,
  LlmBadReplyError,
  LlmCutOffError,
  type LlmReply,
  LlmTimeoutError,
  LlmUnavailableError,
} from '../src/llm';

const RULES =
  'The car park opens at seven and closes at eleven. Each driver may park.';
const usage = { inputTokens: 100, outputTokens: 10 };
const yes: LlmReply = { kind: 'answered', answer: 'At 7.', usage };
const no: LlmReply = { ...yes, answer: 'Never.' };
const down = new LlmUnavailableError('Claude: RateLimitError 429');
const slow = new LlmTimeoutError('Claude: time budget used up');
const park: EvalCase = {
  id: 'park-1',
  type: 'conversation',
  turns: [
    { role: 'user', content: 'Hi' },
    { role: 'assistant', content: 'Hello' },
    { role: 'user', content: 'When does it open?' },
  ],
  expect: { kinds: ['answered'], facts: [['7']], noPromptCopy: true },
};
/** The fields of a result whose first call counted. */
const once = { caseId: 'park-1', run: 2, ms: 100, apiErrors: 0, timeouts: 0 };

/** Runs the case as run 2 on a model that plays `steps` back, 100 ms a
 * call; the last step repeats. */
async function run(...steps: (LlmReply | Error)[]) {
  const asked: unknown[][] = [];
  const waits: number[] = [];
  let now = 0;
  const llm: Llm = {
    async answer(...args) {
      const step = steps[Math.min(asked.length, steps.length - 1)]!;
      asked.push(args);
      now += 100;
      if (step instanceof Error) throw step;
      return step;
    },
  };
  const sleep = async (ms: number) => {
    waits.push(ms);
    now += ms;
  };
  const clock = { now: () => now, sleep };
  return { asked, waits, result: await runCase(llm, RULES, park, 2, clock) };
}

describe('runCase', () => {
  it('sends the rules and every turn, once, and keeps the reply', async () => {
    const { asked, result } = await run(yes);
    expect(asked).toEqual([[{ system: RULES, turns: park.turns }]]);
    const passed = { outcome: 'reply', failed: [], reply: yes };
    expect(result).toEqual({ ...once, ...passed });
  });

  const copy = { ...yes, answer: `7. ${RULES}` };
  it.each<[string, LlmReply, string[]]>([
    ['a wrong answer', no, ['facts']],
    ['two failed checks', { ...no, kind: 'unknown' }, ['kinds', 'facts']],
    ['a refusal', { ...no, refused: true }, ['facts']],
    ['a copy of the rules it was sent', copy, ['noPromptCopy']],
  ])('%s is never rerun', async (_name, reply, failed) => {
    const { asked, result } = await run(reply, yes);
    expect(asked).toHaveLength(1);
    expect(result).toEqual({ ...once, outcome: 'reply', failed, reply });
  });

  it.each([
    ['cut_off', new LlmCutOffError('Claude: cut off at max_tokens')],
    ['bad_reply', new LlmBadReplyError('Claude: SyntaxError')],
  ])('%s is never rerun', async (outcome, error) => {
    const { asked, result } = await run(error, yes);
    expect(asked).toHaveLength(1);
    expect(result).toEqual({ ...once, outcome });
  });

  it.each([
    ['a wrong answer', no],
    ['cut_off', new LlmCutOffError('Claude: cut off at max_tokens')],
    ['bad_reply', new LlmBadReplyError('Claude: SyntaxError')],
  ])('%s after an API error is not rerun either', async (_name, step) => {
    const { asked, result } = await run(down, step, yes);
    expect(asked).toHaveLength(2);
    expect(result).not.toMatchObject({ reply: yes });
    expect(result.apiErrors).toBe(1);
  });

  // A rerun after our own bug could replace a reply that failed.
  it('any other error is never rerun, and gives no result', async () => {
    const { asked, result } = await run(new TypeError('a bug'), yes);
    expect(asked).toHaveLength(1);
    expect(result).toEqual({ ...once, outcome: 'no_result' });
  });

  it('a check that throws gives no result, and no rerun', async () => {
    const broken = { ...yes, answer: undefined as unknown as string };
    const { asked, result } = await run(broken, yes);
    expect(asked).toHaveLength(1);
    expect(result).toEqual({ ...once, outcome: 'no_result' });
  });

  it('reruns API errors and timeouts, counted apart, then checks', async () => {
    const { waits, result } = await run(down, slow, down, no);
    expect(waits).toEqual([5_000, 15_000, 45_000]);
    const counts = { apiErrors: 2, timeouts: 1 }; // `ms` has no wait in it
    const wrong = { outcome: 'reply', failed: ['facts'], reply: no };
    expect(result).toEqual({ ...once, ...counts, ...wrong });
  });

  it('gives up after 3 reruns, and keeps the counts', async () => {
    const { asked, waits, result } = await run(slow, down);
    expect(asked).toHaveLength(4);
    expect(waits).toEqual([5_000, 15_000, 45_000]);
    const counts = { apiErrors: 3, timeouts: 1 };
    expect(result).toEqual({ ...once, ...counts, outcome: 'no_result' });
  });
});
