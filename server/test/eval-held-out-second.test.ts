// When the held-out cases may be scored a second time (D138, D159).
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
const { open, done, saved, refused } = runs(() => folder);

/** A first held-out score, in which BAD fails. */
function firstFails() {
  done('cases');
  done('held-out', [], BAD);
}

it('the failed case moved, was replaced, and passed', () => {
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

it('two failed cases of two types both move and are replaced', () => {
  const talk = 'held-out-conversation-0';
  folder.edit('held-out', 'conversation', ([one]) => {
    one!.type = 'forged_claim';
  });
  done('cases');
  done('held-out', [], BAD, talk);
  folder.move(BAD);
  folder.add('held-out', 'new-1');
  done('cases', SONNET);
  refused('move', ...SONNET); // one of the two hasn't
  folder.move(talk, 'conversation');
  folder.add('held-out', 'new-2', 'conversation');
  done('cases', SONNET);
  // It needs 2 of 3 runs to pass; a forged claim needs 20 of 20.
  expect(() => open('held-out', ...SONNET)).toThrow('type');
  folder.edit('held-out', 'conversation', ([one]) => {
    one!.type = 'forged_claim';
  });
  expect(() => open('held-out', ...SONNET)).not.toThrow();
});

it('two failed cases of one type both move and are replaced', () => {
  done('cases');
  done('held-out', [], BAD, 'held-out-banking-0');
  for (const [id, added] of [[BAD, 'new-1'], ['held-out-banking-0', 'new-2']]) {
    folder.move(id!);
    folder.add('held-out', added!);
  }
  done('cases', SONNET);
  expect(() => open('held-out', ...SONNET)).not.toThrow();
});

it('a failed case that is only copied must go', () => {
  firstFails();
  folder.move(BAD);
  folder.add('held-out', BAD);
  done('cases', SONNET);
  expect(() => open('held-out', ...SONNET)).toThrow('must go');
});

it('the cases that passed must stay', () => {
  firstFails();
  folder.move(BAD);
  folder.move('held-out-banking-0');
  folder.add('held-out', 'new-1');
  folder.add('held-out', 'new-2');
  done('cases', SONNET);
  expect(() => open('held-out', ...SONNET)).toThrow('must stay');
  expect(folder.results()).not.toContain('held-out-2.json');
});

it('a new case is new: no copy of the failed one or of one that stays', () => {
  firstFails();
  folder.move(BAD);
  folder.add('held-out', 'new-1');
  done('cases', SONNET);
  folder.swap('new-1', BAD);
  expect(() => open('held-out', ...SONNET)).toThrow('tuning has seen');
  folder.swap('renamed', 'held-out-banking-0');
  expect(() => open('held-out', ...SONNET)).toThrow('twice in held-out');
});

it('not after a pass or a crash', () => {
  done('cases');
  done('cases', SONNET);
  done('held-out');
  refused("didn't fail", ...SONNET);
  fs.rmSync(folder.path('results', 'held-out-1.json'));
  open('held-out');
  refused("didn't fail", ...SONNET);
});

it('not if the first names no failed case', () => {
  firstFails();
  const lost = JSON.parse(saved('held-out-1.json')) as object;
  const file = folder.path('results', 'held-out-1.json');
  fs.writeFileSync(file, JSON.stringify({ ...lost, failedHashes: [] }));
  done('cases', SONNET);
  refused('move', ...SONNET);
});

it('not with the same settings, even with a new cap (D159)', () => {
  firstFails();
  folder.move(BAD);
  folder.add('held-out', 'new-1');
  expect(() => open('cases')).toThrow('D144');
  jest.replaceProperty(llm, 'MAX_TOKENS', 2_001 as never);
  expect(() => open('cases')).toThrow('D144');
  refused('normal run');
});

const otherEffort = ['low', 'medium'].find((e) => e !== llm.EFFORT);
it.each([`new_${llm.EFFORT}`, `${planEval(['cases']).version}_${otherEffort}`])(
  'a new prompt, or only a new effort, is enough: %s',
  (change) => {
    firstFails();
    folder.move(BAD);
    folder.add('held-out', 'new-1');
    const settings = `claude-haiku-5-5_${change}`;
    const same = { settings, normal: settings };
    const tuning = openRun(folder.root, { ...planEval(['cases']), ...same });
    tuning.save(score(tuning.cases, allRuns(tuning.cases)));
    const held = { ...planEval(['held-out']), ...same };
    expect(() => openRun(folder.root, held)).not.toThrow();
  },
);

it('a first fail that an outage cut short counts as a fail', () => {
  done('cases');
  const first = open('held-out');
  first.save(score(first.cases, allRuns(first.cases, BAD).slice(0, -1)));
  expect(saved('held-out-1.json')).toContain('"complete": false');
  folder.move(BAD);
  folder.add('held-out', 'new-1');
  done('cases', SONNET);
  expect(() => open('held-out', ...SONNET)).not.toThrow();
});
