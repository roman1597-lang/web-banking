// The assistant's eval command (box 95; D138, D144, D181): its runs one at
// a time, each with its tokens, until the $5 cap; then phase 8's rules:
// the score, its file, and no rerun to get a pass.
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from '@jest/globals';
import { assistantEvalCommand, runEvery, worstRun } from '../src/admin/assistant-eval-command';
import { ASSISTANT_MARKS } from '../src/admin/assistant-eval-cases';
import type { AssistantCase, AssistantResult, EvalAssistant } from '../src/admin/assistant-eval-run';
import { CAP_DOLLARS, openSpend, type Spend } from '../src/admin/assistant-eval-spend';
import { planAssistantEval } from '../src/admin/assistant-eval-suite';
import { EXIT } from '../src/admin/eval-command';
import { assistantRoot } from './assistant-eval-root';

const run = (caseId: string, n: number) => ({ caseId, run: n, ms: 5, apiErrors: 0, timeouts: 0 });
const answered = { kind: 'answered' as const, answer: 'ok' };

describe('the runs', () => {
  const plan = planAssistantEval(['cases']);
  const worst = worstRun('claude-haiku-5-5', 1);
  const money = [{ id: 'm', type: 'money' }] as AssistantCase[];
  const spendOf = (cap: number) => openSpend(fs.mkdtempSync(join(tmpdir(), 'runs-')), cap);
  /** A step reader whose count grows by `input` tokens, and `unseen`
   * calls it couldn't see, when `use` runs; each run's largest call wrote 7. */
  function reader(input: number, unseen = 0) {
    let total = 0;
    let calls = 0;
    const tokens = () => ({ inputTokens: total, outputTokens: 0, unseen: calls });
    const parts = { steps: { tokens, takeMostOutput: () => 7 } } as unknown as EvalAssistant;
    return { parts, use: () => ((total += input), (calls += unseen)) };
  }
  const reply = (c: AssistantCase, n: number): AssistantResult => ({ ...run(c.id, n), outcome: 'reply', failed: [], reply: answered });

  it("a run's worst case: 4 tries x 9 steps x 2 sends, each 30,000 tokens in and 2,000 out", () => {
    expect(worst).toBeCloseTo(0.288); // on Haiku; twice that with a card's answer
    expect(worstRun('claude-haiku-5-5', 2)).toBeCloseTo(0.576);
    expect(worstRun('claude-sonnet-5-5', 1)).toBeGreaterThan(CAP_DOLLARS); // so only Haiku's eval can start
  });
  it('one at a time, each spending its worst case first, then what it used', async () => {
    const { parts, use } = reader(1_000_000); // $0.10 on Haiku
    const spend = spendOf(worst + 0.25);
    const seen: number[] = [];
    const runOne = async (_: EvalAssistant, c: AssistantCase, n: number): Promise<AssistantResult> => {
      seen.push(spend.dollars); // during the run
      use();
      return n === 1 ? { ...run(c.id, n), outcome: 'no_result' } : reply(c, n);
    };
    const done = await runEvery(parts, plan, money, spend, runOne);
    expect(done.stopped).toBe('cap'); // a 4th: $0.30 + its worst case would pass the cap
    expect(seen.map((d) => d - worst)).toEqual([0, 0.1, 0.2].map((d) => expect.closeTo(d)));
    expect(spend.dollars).toBeCloseTo(0.3);
    expect(done.results[0]).toMatchObject({ outcome: 'no_result' });
    expect(done.results[1]).toMatchObject({ reply: { ...answered, usage: { inputTokens: 1_000_000, outputTokens: 0 } } });
  });
  it('a case that answers a card spends the worst case of two asks', async () => {
    const spend = spendOf(5);
    let during = 0;
    const card = [{ id: 'c', type: 'conversation', confirm: true }] as AssistantCase[];
    const { parts, use } = reader(1_000);
    await runEvery(parts, plan, card, spend, async (_, c, n) => ((during = spend.dollars), use(), reply(c, n)));
    expect(during).toBeCloseTo(2 * worst);
  });
  it('a run whose calls it never saw stays spent at its worst, so the cap still binds', async () => {
    const spend = spendOf(5);
    const done = await runEvery(reader(0).parts, plan, money, spend, async (_, c, n) => reply(c, n));
    expect(done).toMatchObject({ stopped: 'cap', results: Array(Math.floor(5 / worst)).fill({}) });
  });
  it("calls it couldn't see cost their worst, but stay out of the run's usage", async () => {
    const { parts, use } = reader(1_000, 1); // and one unseen call a run: $0.004 on Haiku
    const spend = spendOf(5);
    const done = await runEvery(parts, plan, money, spend, async (_, c, n) => (use(), reply(c, n)));
    expect(spend.dollars).toBeCloseTo(20 * (0.0001 + 0.004));
    expect(done.results[0]).toMatchObject({ reply: { usage: { inputTokens: 1_000, outputTokens: 0, mostOutput: 7 } } });
  });
  it('a run that crashes stays spent at its worst', async () => {
    const spend = spendOf(5);
    const crash = () => Promise.reject(new Error('killed'));
    await expect(runEvery(reader(0).parts, plan, money, spend, crash)).rejects.toThrow('killed');
    expect(spend.dollars).toBeCloseTo(worst);
  });
  it('a run that cost more than its worst case stops the eval: the bound is wrong', async () => {
    const { parts, use } = reader(10_000_000); // $1
    const spend = spendOf(5);
    const done = await runEvery(parts, plan, money, spend, async (_, c, n) => (use(), reply(c, n)));
    expect(done).toMatchObject({ stopped: 'bound', results: [{ run: 1 }] });
    expect(spend.dollars).toBeCloseTo(1); // all of it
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
      reply: { ...answered, usage: { inputTokens: 10, outputTokens: 2, mostOutput: 1 } },
    }));
    return { results, stopped: done.length < all.length ? ('cap' as const) : undefined };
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
    expect(lines).toContainEqual(expect.stringMatching(/^Most output tokens 1 of /)); // one call's, not a run's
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
  it('one eval at a time', async () => {
    const root = assistantRoot();
    const other = openSpend(join(root, 'assistant/results'));
    await expect(command(root, fake())).rejects.toThrow(/spent\.lock/);
    other.close();
  });
  it("a model whose one run could pass the cap can't start", async () => {
    const sonnet = ['cases', '--model', 'claude-sonnet-5-5'];
    await expect(command(assistantRoot(), fake(), sonnet)).rejects.toThrow(/one claude-sonnet-5-5 run could cost \$5\.76: over the \$5 cap \(D181\)/);
  });
  it('a spent budget stops the command before any run', async () => {
    const root = assistantRoot();
    fs.mkdirSync(join(root, 'assistant/results'), { recursive: true });
    fs.writeFileSync(join(root, 'assistant/results/spent.json'), '{"dollars":4.98}');
    await expect(command(root, fake())).rejects.toThrow(/\$4\.98 of \$5 spent \(D181\)/);
    expect(files(root)).toEqual(['spent.json']);
  });
});
