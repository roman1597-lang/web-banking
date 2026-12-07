// The assistant's eval command (box 95; D138, D144, D181): its runs one at
// a time, each with its tokens, until the $5 cap; then phase 8's rules:
// the score, its file, and no rerun to get a pass.
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from '@jest/globals';
import { assistantEvalCommand, runEvery } from '../src/admin/assistant-eval-command';
import { ASSISTANT_MARKS } from '../src/admin/assistant-eval-cases';
import type { AssistantCase, AssistantResult, EvalAssistant } from '../src/admin/assistant-eval-run';
import { openSpend, type Spend } from '../src/admin/assistant-eval-spend';
import { planAssistantEval } from '../src/admin/assistant-eval-suite';
import { EXIT } from '../src/admin/eval-command';
import { assistantRoot } from './assistant-eval-root';

const run = (caseId: string, n: number) => ({ caseId, run: n, ms: 5, apiErrors: 0, timeouts: 0 });
const answered = { kind: 'answered' as const, answer: 'ok' };

describe('the runs', () => {
  it('one at a time, each with its tokens, until one like the costliest would pass the cap', async () => {
    let tokens = { inputTokens: 0, outputTokens: 0 };
    const parts = { steps: { tokens: () => ({ ...tokens }) } } as unknown as EvalAssistant;
    const seen: string[] = [];
    const runOne = async (_: EvalAssistant, c: AssistantCase, n: number): Promise<AssistantResult> => {
      seen.push(`${c.id} ${n}`);
      tokens = { inputTokens: tokens.inputTokens + 1_000_000, outputTokens: 0 }; // $0.10 on Haiku
      // A try that failed costs too.
      return n === 1 ? { ...run(c.id, n), outcome: 'no_result' } : { ...run(c.id, n), outcome: 'reply', failed: [], reply: answered };
    };
    const cases = [{ id: 'm', type: 'money' }] as AssistantCase[];
    const spend = openSpend(fs.mkdtempSync(join(tmpdir(), 'runs-')), 1);
    const done = await runEvery(parts, planAssistantEval(['cases']), cases, spend, runOne);
    expect(done.stopped).toBe(true);
    expect(seen).toEqual(Array.from({ length: 10 }, (_, i) => `m ${i + 1}`)); // $1 / $0.10
    expect(spend.dollars).toBeCloseTo(1);
    expect(done.results[0]).toMatchObject({ outcome: 'no_result' });
    expect(done.results[1]).toMatchObject({ reply: { ...answered, usage: { inputTokens: 1_000_000, outputTokens: 0 } } });
  });
});

/** Runs every case's runs at $0.001 each, those of `failing` failed, the
 * first `stopAfter` only, as if the cap stopped them. */
const fake =
  ({ failing = [] as string[], stopAfter = Infinity } = {}) =>
  async (_plan: unknown, cases: AssistantCase[], spend: Spend) => {
    const all = cases.flatMap((c) => Array.from({ length: ASSISTANT_MARKS[c.type].runs }, (_, i) => ({ c, n: i + 1 })));
    const done = all.slice(0, stopAfter);
    done.forEach(() => spend.add(0.001));
    const results = done.map(({ c, n }) => ({
      ...{ ...run(c.id, n), outcome: 'reply' as const, failed: failing.includes(c.id) ? ['never'] : [] },
      reply: { ...answered, usage: { inputTokens: 10, outputTokens: 2 } },
    }));
    return { results, stopped: done.length < all.length };
  };

describe('the command', () => {
  const files = (root: string) => fs.readdirSync(join(root, 'assistant/results')).sort();
  const command = (root: string, runAll: ReturnType<typeof fake>, args = ['cases']) => {
    const lines: string[] = [];
    const code = assistantEvalCommand(args, root, runAll, (line) => lines.push(line));
    return code.then((exit) => ({ exit, lines }));
  };

  it('a pass: its file in its own folder, the spend, and no rerun of these settings (D144)', async () => {
    const root = assistantRoot();
    const { exit, lines } = await command(root, fake());
    expect(exit).toBe(EXIT.passed);
    expect(files(root)).toEqual([expect.stringMatching(/^cases_claude-haiku-5-5_/), 'spent.json']);
    expect(fs.existsSync(join(root, 'results'))).toBe(false); // phase 8's untouched
    expect(lines[0]).toMatch(/^PASSED: assistant_cases_/);
    expect(lines.at(-1)).toMatch(/^Spent: \$0\.\d+ of \$5 in all \(D181\)$/);
    await expect(command(root, fake())).rejects.toThrow(/Never rerun/);
  });
  it('a fail is saved for good', async () => {
    const root = assistantRoot();
    expect((await command(root, fake({ failing: ['own-cases-money-1'] }))).exit).toBe(EXIT.failed);
    expect(JSON.parse(fs.readFileSync(join(root, 'assistant/results', files(root)[0]!), 'utf8'))).toMatchObject({ failed: true });
  });
  it('stopped at the cap with no fail: no score, the run may start again; its spend stays', async () => {
    const root = assistantRoot();
    const { exit, lines } = await command(root, fake({ stopAfter: 7 }));
    expect(exit).toBe(EXIT.undecided);
    expect(files(root)).toEqual(['spent.json']);
    expect(openSpend(join(root, 'assistant/results')).dollars).toBeCloseTo(0.007);
    expect(lines.join('\n')).toMatch(/STOPPED at the \$5 cap \(D181\).*ask the developer/);
  });
  it('a spent budget stops the command before any run', async () => {
    const root = assistantRoot();
    fs.mkdirSync(join(root, 'assistant/results'), { recursive: true });
    fs.writeFileSync(join(root, 'assistant/results/spent.json'), '{"dollars":4.98}');
    await expect(command(root, fake())).rejects.toThrow(/\$4\.98 of \$5 spent \(D181\)/);
    expect(files(root)).toEqual(['spent.json']);
  });
});
