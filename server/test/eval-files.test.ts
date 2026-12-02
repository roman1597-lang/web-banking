// The eval's result files (D138, D144, D159): what they hold, and how they
// are made, saved and read. The cases are invented.
import fs = require('node:fs'); // the real objects, so a test can change them
import llm = require('../src/llm-claude');
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { type EvalCase, loadCases } from '../src/admin/eval-cases';
import { caseHash, fileName, questionHash, ranHash, readResult, startRun } from '../src/admin/eval-files';
import { planEval } from '../src/admin/eval-plan';
import { MARKS } from '../src/admin/eval-score';
import { evalFolder, scoreOf } from './eval-folder';

let folder: ReturnType<typeof evalFolder>;
let dir = '';
let cases: EvalCase[] = [];
beforeEach(() => {
  folder = evalFolder();
  dir = folder.path('results');
  fs.mkdirSync(dir);
  cases = loadCases(folder.path('cases'));
});
afterEach(() => {
  jest.restoreAllMocks();
  folder.remove();
});

const plan = planEval(['cases']);
const name = () => fileName(plan, ranHash(cases));
const start = () => startRun(dir, name(), plan, cases);
const read = () => readResult(dir, name()) as Record<string, unknown>;

describe('ranHash', () => {
  type Change = (all: EvalCase[]) => unknown;
  const talk = { role: 'user', content: 'Hi' } as const;
  const bot = { role: 'assistant', content: 'Hi' } as const;
  it.each<[string, Change]>([
    ['a text', (all) => (all.at(-1)!.turns[0]!.content += '!')],
    ['an earlier turn', (all) => all.at(-1)!.turns.unshift(talk)],
    ["a turn of the bot's", (all) => all.at(-1)!.turns.push(bot)],
    ['a check', (all) => (all.at(-1)!.expect.absent = ['x'])],
    ['a type', (all) => (all.at(-1)!.type = 'banking')],
    ['an id', (all) => (all.at(-1)!.id = 'x')],
    ['one case less', (all) => all.pop()],
    ['the cap', () => jest.replaceProperty(llm, 'MAX_TOKENS', 500 as never)],
    ['a mark', () => jest.replaceProperty(MARKS.unknown, 'needed', 18)],
    ['how often it runs', () => jest.replaceProperty(MARKS.banking, 'runs', 2)],
  ])('changes with %s', (_name, change) => {
    const before = ranHash(cases);
    change(cases);
    expect(ranHash(cases)).not.toBe(before);
  });

  it("doesn't change with the cases' order", () => {
    expect(ranHash([...cases].reverse())).toBe(ranHash(cases));
  });
});

it('questionHash is the same for any id, type and checks, not turns', () => {
  const [one, other] = cases as [EvalCase, EvalCase];
  const { id, type, expect: checks } = cases.at(-1)!;
  const copy = { ...one, id, type, expect: { ...checks, absent: ['x'] } };
  expect(questionHash(copy)).toBe(questionHash(one));
  expect(questionHash(other)).not.toBe(questionHash(one));
  const turns = (...said: string[]) =>
    said.map((content, i) => ({ role: i % 2 ? 'assistant' : 'user', content }));
  const hash = (...said: string[]) =>
    questionHash({ ...one, turns: turns(...said) } as EvalCase);
  expect(hash('a', 'b', 'c')).not.toBe(hash('x', 'b', 'c'));
  expect(hash('a', 'b', 'c')).not.toBe(hash('a', 'x', 'c'));
  expect(hash('a', 'b', 'c')).not.toBe(hash('a', 'b', 'x'));
});

describe('startRun', () => {
  it('makes the file first, so a second run of it never starts', () => {
    start();
    // A run that crashes has shown its questions too.
    const questions = cases.map(questionHash);
    const about = { ran: ranHash(cases), questions };
    expect(read()).toMatchObject({ status: 'started', ...about });
    expect(start).toThrow(`${name()}: another run has already started`);
  });

  it('shows another error as it is', () => {
    jest.spyOn(fs, 'writeFileSync').mockImplementation(() => {
      throw Object.assign(new Error('EACCES: denied'), { code: 'EACCES' });
    });
    expect(start).toThrow('EACCES');
  });

  it('drop removes the file', () => {
    start().drop();
    expect(folder.results()).toEqual([]);
  });

  it('save replaces it in one step, with everything about the run', () => {
    const broken = planEval(['cases', '--break', 'rules']);
    const own = fileName(broken, ranHash(cases));
    const [bad] = cases;
    const rename = jest.spyOn(fs, 'renameSync');
    startRun(dir, own, broken, cases).save(scoreOf(cases, bad!.id));
    expect(rename).toHaveBeenCalledTimes(1);
    expect(folder.results()).toEqual([own]); // no temporary file is left
    expect(own).toMatch(/^break_claude-haiku-5-5_/);
    expect(readResult(dir, own)).toMatchObject({
      ...{ status: 'done', set: 'cases', planted: 'rules', failed: true },
      ...{ model: 'claude-haiku-5-5', effort: llm.EFFORT, maxTokens: llm.MAX_TOKENS },
      date: expect.stringMatching(/^\d{4}-\d\d-\d\d$/),
      version: expect.stringMatching(/^[0-9a-f]{12}$/),
      costPer1000: expect.any(Number),
      cases: cases.map(caseHash),
      questions: cases.map(questionHash),
      failedCases: [expect.objectContaining({ id: bad!.id })],
      failedHashes: [caseHash(bad!)],
    });
  });

  it('a held-out file has hashes, and no id or text', () => {
    const held = loadCases(folder.path('held-out'));
    const run = startRun(dir, 'held-out-1.json', planEval(['held-out']), held);
    run.save(scoreOf(held, held[0]!.id));
    const text = fs.readFileSync(folder.path('results', 'held-out-1.json'));
    expect(String(text)).not.toMatch(/SECRET|held-out-/);
    const saved = readResult(dir, 'held-out-1.json');
    expect(saved).toMatchObject({ failedCases: 1 });
    expect(saved.failedHashes).toEqual([caseHash(held[0]!)]);
    // It's no tuning result either.
    fs.writeFileSync(folder.path('results', name()), text);
    expect(read).toThrow('not a result file');
  });
});

describe('readResult', () => {
  const most =
    '{"set":"cases","settings":"s","cases":[],"questions":[],"ran":"r"}';
  const noQuestions = most.replace('"questions":[]', '"status":"done"');
  it.each(['', '{', 'null', '[]', '{"passed":true}', most, noQuestions])(
    'refuses a broken file by its name: %j',
    (text) => {
      fs.writeFileSync(folder.path('results', 'cases_s_r.json'), text);
      const refused = () => readResult(dir, 'cases_s_r.json');
      expect(refused).toThrow('cases_s_r.json: not a result file');
    },
  );

  it.each(['cases_x_y.json', 'break_x_y.json', 'held-out-1.json'])(
    'refuses a file copied or renamed to %s',
    (other) => {
      start();
      const to = folder.path('results', other);
      fs.copyFileSync(folder.path('results', name()), to);
      expect(() => readResult(dir, other)).toThrow(`${other}: not a result`);
    },
  );
});
