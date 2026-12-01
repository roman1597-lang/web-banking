// Which held-out runs may start (D138, D159). A refusal that doesn't need
// the held-out cases must come before they are read.
import fs = require('node:fs'); // the real objects, so a test can change them
import llm = require('../src/llm-claude');
import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { planEval } from '../src/admin/eval-plan';
import { openRun } from '../src/admin/eval-results';
import { score } from '../src/admin/eval-score';
import { allRuns, evalFolder, runs } from './eval-folder';

const SONNET = ['--model', 'claude-sonnet-5-5'];
const OPUS = ['--model', 'claude-opus-5-5'];
const BAD = 'held-out-banking-1';
let folder: ReturnType<typeof evalFolder>;
beforeEach(() => {
  folder = evalFolder();
});
afterEach(() => {
  jest.restoreAllMocks();
  folder.remove();
});
const { open, done, saved } = runs(() => folder.root);

/** Expects a refusal before the held-out cases are read. */
function refused(reason: string, ...args: string[]) {
  const file = folder.path('held-out', 'banking.json');
  const before = fs.readFileSync(file);
  fs.writeFileSync(file, 'not JSON: reading it would be another error');
  const files = folder.results();
  expect(() => open('held-out', ...args)).toThrow(reason);
  expect(folder.results()).toEqual(files);
  fs.writeFileSync(file, before);
}

/** A first held-out score, in which BAD fails. */
function firstFails() {
  done('cases');
  done('held-out', [], BAD);
}

/** BAD moves to the tuning cases, and a new case replaces it. */
function replaceBad() {
  folder.move(BAD);
  folder.add('held-out', 'new-1');
}

it('needs a normal pass on the tuning cases as they are now', () => {
  refused('normal run');
  done('cases', SONNET);
  refused('normal run'); // another model's
  folder.add('cases', 'new-1');
  refused('normal run', ...SONNET); // it passed without new-1
  done('cases', SONNET);
  expect(open('held-out', ...SONNET).cases).toHaveLength(9);
});

it.each(['fails', 'crashes'])('a later tuning run that %s stops it', (how) => {
  done('cases');
  folder.add('cases', 'new-1');
  if (how === 'fails') done('cases', [], 'new-1');
  else open('cases');
  folder.edit('cases', 'banking', (all) => all.pop());
  refused('normal run');
});

it('a second score: the failed case moved, was replaced, and passed', () => {
  firstFails();
  done('cases', SONNET);
  refused('move', ...SONNET); // nothing has moved
  folder.move(BAD);
  refused('normal run', ...SONNET); // it hasn't run the moved case
  done('cases', SONNET);
  expect(() => open('held-out', ...SONNET)).toThrow('banking has 2');
  folder.add('held-out', 'new-1');
  done('held-out', SONNET);
  done('cases', OPUS);
  refused('twice', ...OPUS);
});

it('a second score: every failed case moves, and none stays', () => {
  done('cases');
  done('held-out', [], 'held-out-banking-0', BAD);
  replaceBad();
  done('cases', SONNET);
  refused('move', ...SONNET); // one of the two hasn't
  folder.move('held-out-banking-0');
  folder.add('held-out', 'held-out-banking-0'); // so it's only a copy
  done('cases', SONNET);
  expect(() => open('held-out', ...SONNET)).toThrow('must go');
});

it('a second score: the cases that passed must stay', () => {
  firstFails();
  replaceBad();
  folder.move('held-out-banking-0');
  folder.add('held-out', 'new-2');
  done('cases', SONNET);
  expect(() => open('held-out', ...SONNET)).toThrow('must stay');
  expect(folder.results()).not.toContain('held-out-2.json');
});

it('no second score after a pass or a crash', () => {
  done('cases');
  done('cases', SONNET);
  done('held-out');
  refused("didn't fail", ...SONNET);
  fs.rmSync(folder.path('results', 'held-out-1.json'));
  open('held-out');
  refused("didn't fail", ...SONNET);
});

it('no second score if the first names no failed case', () => {
  firstFails();
  const lost = JSON.parse(saved('held-out-1.json')) as object;
  const file = folder.path('results', 'held-out-1.json');
  fs.writeFileSync(file, JSON.stringify({ ...lost, failedHashes: [] }));
  done('cases', SONNET);
  refused('move', ...SONNET);
});

it('a second score needs a new prompt, model or effort, not a cap', () => {
  firstFails();
  replaceBad();
  done('cases');
  refused('same settings');
  jest.replaceProperty(llm, 'MAX_TOKENS', 2_001 as never);
  done('cases');
  refused('same settings');
  // A new prompt is enough, with the same model.
  const settings = 'claude-haiku-5-5_new_low';
  const prompt = { settings, normal: settings };
  const tuning = openRun(folder.root, { ...planEval(['cases']), ...prompt });
  tuning.save(score(tuning.cases, allRuns(tuning.cases)));
  const held = { ...planEval(['held-out']), ...prompt };
  expect(() => openRun(folder.root, held)).not.toThrow();
});

it('a first fail that an outage cut short allows a second score', () => {
  done('cases');
  const first = open('held-out');
  first.save(score(first.cases, allRuns(first.cases, BAD).slice(0, -1)));
  expect(saved('held-out-1.json')).toContain('"complete": false');
  replaceBad();
  done('cases', SONNET);
  expect(() => open('held-out', ...SONNET)).not.toThrow();
});

// Tuning has seen the question, whatever its id and checks.
it.each(['a first', 'a second'])('%s score: no copy of a tuning case', (which) => {
  if (which === 'a second') firstFails();
  if (which === 'a second') folder.move(BAD);
  else folder.edit('held-out', 'banking', (all) => all.pop());
  const copied = which === 'a second' ? BAD : 'cases-banking-0';
  folder.add('held-out', copied);
  folder.edit('held-out', 'banking', (all) => {
    Object.assign(all.at(-1)!, { id: 'renamed', expect: { kinds: ['unknown'] } });
  });
  done('cases', SONNET);
  const before = folder.results();
  expect(() => open('held-out', ...SONNET)).toThrow('in both sets');
  expect(folder.results()).toEqual(before);
});
