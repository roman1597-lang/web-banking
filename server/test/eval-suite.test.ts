// The run rules for any eval (D138, D144): phase 8's chatbot and the
// assistant (box 95) keep their own cases, marks, model settings and result
// files, and the same rules hold for each. Phase 8's stay as they were.
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from '@jest/globals';
import { caseHash, ranHash } from '../src/admin/eval-files';
import { planEval } from '../src/admin/eval-plan';
import { openRun } from '../src/admin/eval-results';
import { MARKS, score, type ScoredRun } from '../src/admin/eval-score';
import { PHASE8, type Suite, type SuiteCase } from '../src/admin/eval-suite';
import { EFFORT, MAX_TOKENS } from '../src/llm-claude';

type Own = SuiteCase & { type: 'money' | 'chat' };
const make = (id: string, type: Own['type'] = 'money'): Own => ({ id, type, turns: [`SECRET ${id}`] });
const TUNING = [make('m-1'), make('m-2'), make('c-1', 'chat')];
const HELD = [make('m-3'), make('c-2', 'chat')];
let root = '';
const suite = (marks = { money: { runs: 4, needed: 4 }, chat: { runs: 2, needed: 1 } }): Suite<Own> => ({
  load: (at, set) => {
    expect(at).toBe(root);
    return set === 'cases' ? TUNING : HELD;
  },
  marks,
  results: 'own/results',
  maxTokens: 1234,
});
const plan = (...args: string[]) => planEval(['cases', ...args]);
/** Every run of each case, those of `failing` with a failed check. */
const runsOf = (cases: Own[], marks: Suite['marks'], ...failing: string[]): ScoredRun[] =>
  cases.flatMap(({ id, type }) =>
    Array.from({ length: marks[type]!.runs }, (_, i) => ({
      ...{ caseId: id, run: i + 1, ms: 50, apiErrors: 0, timeouts: 0 },
      ...{ outcome: 'reply', failed: failing.includes(id) ? ['never'] : [] },
      reply: { usage: { inputTokens: 10, outputTokens: 1 } },
    })),
  );
const files = (dir: string) => (fs.existsSync(join(root, dir)) ? fs.readdirSync(join(root, dir)) : []);

afterEach(() => {
  if (root) fs.rmSync(root, { recursive: true, force: true });
});
const fresh = () => (root = fs.mkdtempSync(join(tmpdir(), 'eval-suite-')));

describe('phase 8 by default', () => {
  it('its suite: its cases, marks, folder and settings', () => {
    expect(PHASE8).toMatchObject({ marks: MARKS, results: 'results', maxTokens: MAX_TOKENS });
  });
  it('what a pass covers is hashed as before, so its saved results still count', () => {
    const pinned = { id: 'pin-1', type: 'banking', turns: [{ role: 'user', content: 'hello' }], expect: { kinds: ['answered'] } };
    // Both made by main's eval-files.ts before suites (#238's formula).
    expect(caseHash(pinned)).toBe('0f8776bb6037ec14');
    expect(ranHash([pinned])).toBe('e4712cdd1b918e7a');
    const cases = TUNING;
    const before = ranHash(cases, PHASE8);
    expect(ranHash(cases, { ...PHASE8, marks: { ...MARKS, banking: { runs: 3, needed: 3 } } })).not.toBe(before);
  });
});

describe('a suite of its own', () => {
  it('reads its cases, and writes its file in its folder with its settings', () => {
    fresh();
    const run = openRun(root, plan(), suite());
    expect(run.cases).toBe(TUNING);
    const [name] = files('own/results');
    expect(files('results')).toEqual([]); // phase 8's folder untouched
    const saved = JSON.parse(fs.readFileSync(join(root, 'own/results', name!), 'utf8'));
    // The effort is the model's, the same for every suite (it is in the settings).
    expect(saved).toMatchObject({ status: 'started', effort: EFFORT, maxTokens: 1234, ran: ranHash(TUNING, suite()) });
    expect(saved.cases).toEqual(TUNING.map(caseHash));
  });
  it('its marks are part of what a pass covers', () => {
    expect(ranHash(TUNING, suite())).not.toBe(ranHash(TUNING, suite({ money: { runs: 4, needed: 3 }, chat: { runs: 2, needed: 1 } })));
    expect(ranHash(TUNING, suite())).not.toBe(ranHash(TUNING, { ...suite(), maxTokens: 999 }));
  });
  it('the same settings never run again to get a pass (D144), within its folder only', () => {
    fresh();
    const own = suite();
    const run = openRun(root, plan(), own);
    run.save(score(run.cases, runsOf(run.cases, own.marks, 'm-1'), own.marks));
    expect(() => openRun(root, plan(), own)).toThrow(/Never rerun/);
    // Another folder has no run, so its rules don't see this one.
    expect(() => openRun(root, plan(), { ...own, results: 'other/results' })).not.toThrow();
  });
  it('held out only after a pass of these settings on these cases, then its own held-out cases', () => {
    fresh();
    const own = suite();
    expect(() => openRun(root, planEval(['held-out']), own)).toThrow(/First the normal run must pass/);
    const run = openRun(root, plan(), own);
    run.save(score(run.cases, runsOf(run.cases, own.marks), own.marks));
    expect(openRun(root, planEval(['held-out']), own).cases).toBe(HELD);
    const held = JSON.parse(fs.readFileSync(join(root, 'own/results/held-out-1.json'), 'utf8'));
    expect(held).toMatchObject({ set: 'held-out', effort: EFFORT, maxTokens: 1234, ran: ranHash(HELD, own) });
  });
});

describe('the score, with its marks', () => {
  const marks = suite().marks;
  it("a case passes by its own type's mark", () => {
    expect(score(TUNING, runsOf(TUNING, marks), marks)).toMatchObject({ complete: true, passed: true });
    const one = runsOf(TUNING, marks).map((r) => (r.caseId === 'c-1' && r.run === 1 ? { ...r, failed: ['facts'] } : r));
    expect(score(TUNING, one, marks).passed).toBe(true); // chat: 1 of 2 needed
    const money = runsOf(TUNING, marks).map((r) => (r.caseId === 'm-2' && r.run === 4 ? { ...r, failed: ['cards'] } : r));
    expect(score(TUNING, money, marks)).toMatchObject({ passed: false, failed: true, failedCases: [{ id: 'm-2', misses: ['cards'] }] });
  });
  it('a run that broke a step rule, or a reply without its checks, is a miss', () => {
    const steps = runsOf(TUNING, marks).map((r) => (r.caseId === 'm-1' && r.run === 2 ? { ...r, outcome: 'failed_steps', failed: ['never'] } : r));
    expect(score(TUNING, steps, marks).failedCases).toEqual([{ id: 'm-1', passed: 3, runs: 4, misses: ['failed_steps'] }]);
    const unchecked = runsOf(TUNING, marks).map((r) => (r.caseId === 'm-1' && r.run === 2 ? { ...r, failed: undefined } : r));
    expect(score(TUNING, unchecked, marks).passed).toBe(false);
  });
  it('a type with no mark stops the score', () => {
    expect(() => score([make('x', 'chat')], [], { money: { runs: 1, needed: 1 } })).toThrow(/No pass mark for chat/);
  });
});
