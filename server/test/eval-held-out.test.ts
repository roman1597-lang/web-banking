// Which held-out cases may be scored (D138), for a first score and for any
// score. eval-held-out-second.test.ts has the rules for a second one. A
// refusal that doesn't need the held-out cases comes before they are read.
import fs = require('node:fs'); // the real object, so a test can change it
import { afterEach, beforeEach, expect, it } from '@jest/globals';
import { evalFolder, runs } from './eval-folder';

const SONNET = ['--model', 'claude-sonnet-5-5'];
const OPUS = ['--model', 'claude-opus-5-5'];
let folder: ReturnType<typeof evalFolder>;
beforeEach(() => {
  folder = evalFolder();
});
afterEach(() => folder.remove());
const { open, done, refused } = runs(() => folder);

it('needs a normal pass on the tuning cases as they are now', () => {
  refused('normal run');
  done('cases', SONNET);
  refused('normal run'); // another model's
  folder.add('cases', 'new-1');
  refused('normal run', ...SONNET); // it passed without new-1
  done('cases', SONNET);
  expect(open('held-out', ...SONNET).cases).toHaveLength(9);
});

it.each(['fails', 'crashes'])('a tuning run that %s stops it', (how) => {
  if (how === 'fails') done('cases', [], 'cases-banking-0');
  else open('cases');
  refused('normal run');
});

it.each(['fails', 'crashes'])('a later tuning run that %s stops it', (how) => {
  done('cases');
  folder.add('cases', 'new-1');
  if (how === 'fails') done('cases', [], 'new-1');
  else open('cases');
  folder.edit('cases', 'banking', (all) => all.pop());
  refused('normal run');
});

it('a missing tuning file stops it', () => {
  done('cases');
  fs.rmSync(folder.path('cases', 'injection.json'));
  refused('cases: injection');
});

it.each(['held-out-1.json', 'held-out-2.json'])('a broken %s stops it', (name) => {
  done('cases');
  fs.writeFileSync(folder.path('results', name), '{');
  refused(`${name}: not a result file`);
});

// Tuning has seen these questions, even if cases/ no longer has them. Each
// comes back under another id and with another check.
it.each<[string, () => void]>([
  ['passed', () => done('cases', SONNET)],
  ['failed', () => done('cases', SONNET, 'seen')],
  ['crashed', () => void open('cases', ...SONNET)],
])('no question from any tuning run: one that %s', (_name, tune) => {
  folder.add('cases', 'seen');
  tune();
  folder.edit('cases', 'banking', (all) => all.pop());
  done('cases');
  folder.swap('held-out-banking-0', 'seen');
  const before = folder.results();
  expect(() => open('held-out')).toThrow('tuning has seen');
  expect(folder.results()).toEqual(before);
});

// Whichever file is first or last: each one counts.
it.each([SONNET, OPUS, []])('no question from one run of several: %j', (...model) => {
  done('cases', SONNET);
  done('cases', OPUS);
  done('cases');
  folder.add('cases', 'seen');
  done('cases', model);
  folder.edit('cases', 'banking', (all) => all.pop());
  folder.swap('held-out-banking-0', 'seen');
  expect(() => open('held-out')).toThrow('tuning has seen');
});

it('no question that cases/ has now, in a case of another type', () => {
  done('cases');
  folder.edit('held-out', 'unknown', ([one]) => {
    one!.turns[0]!.content = 'SECRET cases-banking-0';
  });
  expect(() => open('held-out')).toThrow('tuning has seen');
});

it('no question twice, in cases of any type', () => {
  done('cases');
  folder.edit('held-out', 'unknown', ([one]) => {
    one!.turns[0]!.content = 'SECRET held-out-banking-0';
  });
  expect(() => open('held-out')).toThrow('twice in held-out');
});
