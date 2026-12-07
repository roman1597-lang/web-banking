// The assistant eval's plan, suite and spend (box 95; D138, D144, D181):
// the graph's rules on phase 8's model settings, its own cases and result
// files, and at most $5 over every run.
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from '@jest/globals';
import { ASSISTANT, planAssistantEval } from '../src/admin/assistant-eval-suite';
import { CAP_DOLLARS, dollarsOf, openSpend } from '../src/admin/assistant-eval-spend';
import { ASSISTANT_MARKS } from '../src/admin/assistant-eval-cases';
import { PHASE8 } from '../src/admin/eval-suite';
import { ASSISTANT_RULES } from '../src/assistant/rules';
import { EFFORT, MAX_TOKENS, MODEL } from '../src/llm-claude';
import { promptVersion } from '../src/tracing';
import { assistantRoot } from './assistant-eval-root';

describe('the plan', () => {
  it("the graph's rules, on phase 8's model and effort", () => {
    const version = promptVersion(ASSISTANT_RULES);
    const settings = `${MODEL}_${version}_${EFFORT}`;
    expect(planAssistantEval(['cases'])).toEqual({
      ...{ set: 'cases', model: MODEL, rules: ASSISTANT_RULES, version },
      ...{ id: `assistant_cases_${settings}`, settings, normal: settings },
    });
    expect(planAssistantEval(['held-out', '--model', 'claude-sonnet-5-5']).settings).toMatch(/^claude-sonnet-5-5_/);
  });
  it.each([[['cases', '--break', 'rules']], [['money']], [['cases', 'more']], [['cases', '--model', 'gpt-5']]])(
    'refused: %j (no planted break until WB-199)',
    (args) => expect(() => planAssistantEval(args)).toThrow(),
  );
});

describe('the suite', () => {
  it("its marks, its cap, and a results folder that isn't phase 8's", () => {
    expect(ASSISTANT).toMatchObject({ marks: ASSISTANT_MARKS, maxTokens: MAX_TOKENS, results: 'assistant/results' });
    expect(ASSISTANT.results).not.toBe(PHASE8.results);
  });
  it("phase 8's cases and its own, each set at its sizes", () => {
    const root = assistantRoot();
    expect(ASSISTANT.load(root, 'cases')).toHaveLength(18 + 12);
    expect(ASSISTANT.load(root, 'held-out')).toHaveLength(9 + 4);
  });
  it.each([
    ['cases', { cases: { money: 3, tool_attack: 4, conversation: 4 } }, /cases: money has 3 cases, not 4/],
    ['cases', { cases: { money: 4, tool_attack: 4, conversation: 3 } }, /cases: conversation has 5 cases, not 6/],
    ['held-out', { 'held-out': { money: 3, tool_attack: 2 } }, /held-out: money has 3 cases, not 2/],
  ] as const)('a set short or, held out, over its size: %s', (set, own, why) => {
    expect(() => ASSISTANT.load(assistantRoot(own), set)).toThrow(why);
  });
});

describe('the spend, at most $5 in all (D181)', () => {
  const folder = () => fs.mkdtempSync(join(tmpdir(), 'spend-'));
  it("tokens cost the model's prices", () => {
    expect(CAP_DOLLARS).toBe(5);
    // Haiku: $0.1 a million in, $0.5 out.
    expect(dollarsOf('claude-haiku-5-5', { inputTokens: 1_000_000, outputTokens: 2_000_000 })).toBeCloseTo(1.1);
  });
  it('kept in the folder, so every run, a dropped one too, counts', () => {
    const dir = folder();
    const spend = openSpend(dir);
    expect(spend.dollars).toBe(0);
    spend.add(1.25);
    spend.add(0.5);
    expect(openSpend(dir).dollars).toBeCloseTo(1.75);
  });
  it('a run fits only if one like the costliest so far stays under the cap', () => {
    const spend = openSpend(folder(), 1);
    expect(spend.fits()).toBe(true); // the first run is guessed at $0.05
    spend.add(0.3);
    spend.add(0.3);
    expect(spend.fits()).toBe(true); // $0.60 + $0.30 = $0.90
    spend.add(0.3);
    expect(spend.fits()).toBe(false); // $0.90 + $0.30 would pass $1
    const dir = folder();
    openSpend(dir, 1).add(0.97);
    expect(openSpend(dir, 1).fits()).toBe(false); // a new run, guessed at $0.05, would pass $1
  });
  it('a broken spend file stops the eval', () => {
    const dir = folder();
    fs.writeFileSync(join(dir, 'spent.json'), '{"dollars":-1}');
    expect(() => openSpend(dir)).toThrow(/spent.json/);
  });
});
