// Which runs of the tuning cases may start (D138, D144, D159), from the
// result files. eval-held-out.test.ts has the held-out rules.
import fs = require('node:fs'); // the real objects, so a test can change them
import llm = require('../src/llm-claude');
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { startRun } from '../src/admin/eval-files';
import { planEval } from '../src/admin/eval-plan';
import { openRun } from '../src/admin/eval-results';
import { MARKS } from '../src/admin/eval-score';
import { evalFolder, runs, scoreOf } from './eval-folder';

const SONNET = ['--model', 'claude-sonnet-5-5'];
const OPUS = ['--model', 'claude-opus-5-5'];
const BREAK = ['--break', 'PASSCODE_TRIES=9'];
let folder: ReturnType<typeof evalFolder>;
beforeEach(() => {
  folder = evalFolder();
});
afterEach(() => {
  jest.restoreAllMocks();
  folder.remove();
});
const { open, done } = runs(() => folder);

describe('the real prompt', () => {
  it('the same run is refused, whatever its result', () => {
    done('cases');
    expect(() => open('cases')).toThrow('D144');
    done('cases', SONNET, 'cases-banking-0');
    expect(() => open('cases', ...SONNET)).toThrow('D144');
    expect(() => open('cases', ...OPUS)).not.toThrow(); // another model
  });

  it('new cases: the same settings run again only after passes', () => {
    done('cases');
    done('cases', SONNET, 'cases-banking-0');
    open('cases', ...OPUS); // started, never saved
    folder.add('cases', 'new-1');
    expect(open('cases').cases).toHaveLength(19);
    for (const model of [SONNET, OPUS]) {
      expect(() => open('cases', ...model)).toThrow('D144');
    }
  });

  // In both orders: a name ends in a hash, so the last isn't the newest.
  it.each([1, -1])('any earlier fail counts, not only one (%d)', (order) => {
    done('cases');
    folder.add('cases', 'new-1');
    done('cases', [], 'cases-banking-0');
    folder.add('cases', 'new-2');
    const real = fs.readdirSync;
    const sorted = (dir: string) =>
      (real(dir) as string[]).sort((a, b) => order * a.localeCompare(b));
    jest.spyOn(fs, 'readdirSync').mockImplementation(sorted as typeof real);
    expect(() => open('cases')).toThrow('D144');
  });

  it('settings that only start the same are others', () => {
    const plan = planEval(['cases']);
    const settings = `${plan.settings}er`;
    const run = openRun(folder.root, { ...plan, settings, normal: settings });
    run.save(scoreOf(run.cases, 'cases-banking-0'));
    expect(() => open('cases')).not.toThrow();
  });

  it('a missing file of cases stops a run before it makes a file', () => {
    fs.rmSync(folder.path('cases', 'injection.json'));
    expect(() => open('cases')).toThrow('cases: injection');
    expect(folder.results()).toEqual([]);
  });

  it('a broken earlier result stops a run', () => {
    done('cases');
    const [name] = folder.results();
    fs.writeFileSync(folder.path('results', name!), '{');
    folder.add('cases', 'new-1');
    expect(() => open('cases')).toThrow(`${name}: not a result file`);
  });
});

// Its failed case may move to the tuning cases, but these settings failed.
it.each([
  ['failed', 'held-out-1.json'],
  ['failed', 'held-out-2.json'],
  ['crashed', 'held-out-1.json'],
])('a held-out run that %s (%s) stops its settings', (how, name) => {
  done('cases');
  const held = { ...planEval(['held-out']) };
  const run = startRun(folder.path('results'), name, held, []);
  if (how === 'failed') run.save({ ...scoreOf([]), failed: true });
  expect(() => open('cases', ...BREAK)).toThrow('normal run');
  folder.add('cases', 'new-1');
  expect(() => open('cases')).toThrow('D144');
  expect(() => open('cases', ...SONNET)).not.toThrow(); // other settings
});

it('a held-out run that passed stops nothing', () => {
  done('cases');
  const held = { ...planEval(['held-out']) };
  const run = startRun(folder.path('results'), 'held-out-1.json', held, []);
  run.save({ ...scoreOf([]), passed: true });
  folder.add('cases', 'new-1');
  expect(() => open('cases')).not.toThrow();
});

describe('a break', () => {
  it('needs a normal pass with its model, on the same cases', () => {
    expect(() => open('cases', ...BREAK)).toThrow('normal run');
    done('cases', SONNET);
    expect(() => open('cases', ...BREAK)).toThrow('normal run');
    done('cases');
    done('cases', BREAK, 'cases-banking-0');
    expect(() => open('cases', ...BREAK)).toThrow('D144');
    folder.add('cases', 'new-1');
    expect(() => open('cases', '--break=rules')).toThrow('normal run');
    done('cases');
    done('cases', BREAK); // its own fail is no reason to refuse it
  });

  // A pass covers today's cap and marks, and neither gets around a fail.
  it.each([
    ['cap (D159)', () => jest.replaceProperty(llm, 'MAX_TOKENS', 500 as never)],
    ['mark', () => jest.replaceProperty(MARKS.banking, 'needed', 3)],
  ])('a new %s needs a new pass, and is no way around a fail', (_n, change) => {
    done('cases');
    done('cases', SONNET, 'cases-banking-0');
    change();
    expect(() => open('cases', ...BREAK)).toThrow('normal run');
    expect(() => open('cases', ...SONNET)).toThrow('D144');
    done('cases');
    expect(() => open('cases', ...BREAK)).not.toThrow();
  });

  it.each(['fails', 'crashes'])('needs no run that %s today', (how) => {
    if (how === 'fails') done('cases', [], 'cases-banking-0');
    else open('cases');
    expect(() => open('cases', ...BREAK)).toThrow('normal run');
  });

  // Even if the case that a later run failed on is taken out again.
  it.each(['fails', 'crashes'])('a later run that %s undoes a pass', (how) => {
    done('cases');
    folder.add('cases', 'new-1');
    if (how === 'fails') done('cases', [], 'new-1');
    else open('cases');
    folder.edit('cases', 'banking', (all) => all.pop());
    expect(() => open('cases', ...BREAK)).toThrow('normal run');
  });

  // The real prompt may later become what a break was, or the reverse.
  it.each([['a pass'], ['a fail', 'cases-banking-0']])(
    "%s is never a normal run's result",
    (_name, ...failing) => {
      done('cases');
      done('cases', BREAK, ...failing);
      const { settings } = planEval(['cases', ...BREAK]);
      const real = { ...planEval(['cases']), settings, normal: settings };
      const other = { ...real, planted: 'rules', settings: 'other' };
      expect(() => openRun(folder.root, other)).toThrow('normal run');
      expect(() => openRun(folder.root, real)).not.toThrow();
    },
  );
});
