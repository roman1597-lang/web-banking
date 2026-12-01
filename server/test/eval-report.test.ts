// What the eval prints (D138): replies only for the tuning cases, never
// for a held-out one. The cases and replies are invented.
import { describe, expect, it } from '@jest/globals';
import type { EvalCase } from '../src/admin/eval-cases';
import { planEval } from '../src/admin/eval-plan';
import { report } from '../src/admin/eval-report';
import type { RunResult } from '../src/admin/eval-run';
import { score } from '../src/admin/eval-score';

const ids = ['a', 'b'];
const cases: EvalCase[] = ids.map((id) => ({
  ...{ id, type: 'banking' },
  turns: [{ role: 'user', content: 'SECRET question' }],
  expect: { kinds: ['answered'] },
}));

/** Every run of both cases: `a` misses run 1, which still passes, and
 * `b` misses the runs in `misses`. */
const results = (...misses: number[]): RunResult[] =>
  ids.flatMap((caseId) =>
    [1, 2, 3].map((run): RunResult => ({
      ...{ caseId, run, ms: 100 * run, apiErrors: 1, timeouts: 0 },
      outcome: 'reply',
      failed: (caseId === 'a' ? [1] : misses).includes(run)
        ? ['facts', 'kinds']
        : [],
      reply: {
        ...{ kind: 'unknown', answer: `SECRET ${caseId}${run}` },
        usage: { inputTokens: 1_000, outputTokens: 10 * run },
      },
    })),
  );

const print = (args: string[], runs: RunResult[]) =>
  report(planEval(args), score(cases, runs), runs);

describe('report', () => {
  it('a pass: every number, and no reply', () => {
    expect(print(['cases'], results(2))).toEqual([
      expect.stringMatching(/^PASSED: cases_claude-haiku-5-5_/),
      'banking      2 of 2 cases, 4 of 6 runs',
      "Cut off 0, bad replies 0, Claude's refusals 0",
      'Rerun: API errors 6, timeouts 0',
      'Most output tokens 30 of 2000; $0.1100 per 1,000 messages',
      'Median 200 ms, slowest 300 ms',
    ]);
  });

  it("a tuning fail: the case, and its failed runs' replies", () => {
    const lines = print(['cases'], results(2, 3));
    expect(lines[0]).toMatch(/^FAILED: /);
    expect(lines[1]).toBe('banking      1 of 2 cases, 3 of 6 runs');
    expect(lines.slice(6)).toEqual([
      'b: 1 of 3 runs passed (facts, kinds)',
      '  unknown (facts, kinds): SECRET b2',
      '  unknown (facts, kinds): SECRET b3',
    ]);
    // Two are enough to see what is wrong.
    const all = print(['cases'], results(1, 2, 3));
    expect(all.filter((line) => line.includes('SECRET'))).toHaveLength(2);
  });

  it('a held-out fail: only the id and how many runs passed', () => {
    const lines = print(['held-out'], results(1, 2, 3));
    expect(lines.slice(6)).toEqual(['b: 0 of 3 runs passed']);
    expect(lines.join()).not.toMatch(/SECRET|facts/);
  });

  it('a fail with missing runs says so', () => {
    const runs = results(2, 3).slice(1); // case a's run 1 is lost
    expect(print(['cases'], runs)[0]).toMatch(/^FAILED, though incomplete: /);
  });

  // [what, the runs, what the last line says]
  it.each<[string, RunResult[], RegExp]>([
    // A person must still check why, so it never says "caught".
    ['a fail', results(2, 3), /^Failed with the break rules\. This is proof /],
    ['a pass', results(), /^NOT caught: .* the break rules$/],
  ])('a planted break and %s', (_name, runs, last) => {
    const lines = print(['cases', '--break', 'rules'], runs);
    expect(lines.at(-1)).toMatch(last);
  });
});
