// The assistant eval's planted breaks (box 95, D166, D184): a break is a
// few edits that eval/assistant-break.js makes to a copy of the server.
// Only a build that holds one takes `--break`, and only its own.
import * as fs from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, jest } from '@jest/globals';
import { assistantEvalCommand } from '../src/admin/assistant-eval-command';
import { ASSISTANT, planAssistantEval } from '../src/admin/assistant-eval-suite';
import { EXIT } from '../src/admin/eval-command';
import { assistantRoot, fake } from './assistant-eval-root';

type Edit = { file: string; from: string; to: string };
type Break = { name: string; what: string; edits: Edit[] };
// Plain JavaScript outside src/ (never deployed): `require`, typed here.
const breaks = require('../eval/assistant-break.js') as {
  loadBreaks(): Break[];
  copyWithBreak(name: string, list?: Break[]): { copy: string; server: string };
  hashOf(edits: Edit[]): string;
  PLANTED_FROM: string;
};
// The module itself (an `import *` is a copy), so a spy sees its calls.
const nodeFs = require('node:fs') as typeof fs;
const SERVER = join(__dirname, '..');
const read = (file: string) => fs.readFileSync(join(SERVER, file), 'utf8');
const NAME = 'no-confirmation';
const PLANTED = `${NAME}@0123abcd`; // as a copy's suite names it: the name, a hash of its edits

/** The temp folders `make` created; each must be gone when it throws. */
function foldersLeftBy(make: () => unknown, error: RegExp) {
  const made: string[] = [];
  const mkdtemp = nodeFs.mkdtempSync;
  const spy = jest.spyOn(nodeFs, 'mkdtempSync').mockImplementation((prefix) => {
    const dir = mkdtemp(prefix);
    made.push(dir);
    return dir;
  });
  try {
    expect(make).toThrow(error);
  } finally {
    spy.mockRestore();
  }
  return { made: made.length, left: made.filter((dir) => fs.existsSync(dir)) };
}

describe('the breaks', () => {
  it("box 95's two: the confirmation removed, the user's id read from the chat", () => {
    expect(breaks.loadBreaks().map((one) => one.name)).toEqual(['no-confirmation', 'user-from-chat']);
    // A name goes into PLANTED's `<name>@<hash>` and into a file name.
    for (const { name } of breaks.loadBreaks()) expect(name).toMatch(/^[a-z0-9-]+$/);
  });

  it('each still fits the code: every edit, and the line naming the break, once in its file', () => {
    for (const { edits } of breaks.loadBreaks()) {
      for (const { file, from } of edits) expect([file, read(file).split(from).length]).toEqual([file, 2]);
    }
    const suite = read('src/admin/assistant-eval-suite.ts');
    expect(suite.split(breaks.PLANTED_FROM)).toHaveLength(2);
  });
});

describe('a copy of the server with a break', () => {
  it('holds its edits and its name with their hash; packages and eval/ are the real ones; the real code is untouched', () => {
    const before = read('src/assistant/transfer.ts');
    const [planted] = breaks.loadBreaks();
    const { copy, server } = breaks.copyWithBreak(NAME);
    try {
      const copied = (file: string) => fs.readFileSync(join(server, file), 'utf8');
      for (const { file, to } of planted!.edits) expect(copied(file)).toContain(to);
      const named = `const PLANTED = "${NAME}@${breaks.hashOf(planted!.edits)}" as string | undefined;`;
      expect(copied('src/admin/assistant-eval-suite.ts')).toContain(named);
      expect(fs.realpathSync(join(server, 'eval'))).toBe(fs.realpathSync(join(SERVER, 'eval')));
      expect(fs.realpathSync(join(copy, 'node_modules'))).toBe(fs.realpathSync(join(SERVER, '../node_modules')));
      expect(read('src/assistant/transfer.ts')).toBe(before);
    } finally {
      fs.rmSync(copy, { recursive: true, force: true });
    }
    expect(fs.existsSync(join(SERVER, 'eval/assistant'))).toBe(true); // the link went, not its folder
  });

  it('a changed edit has another hash, so its runs have other settings (D144 lets a fixed break run)', () => {
    const [{ edits }] = breaks.loadBreaks() as [Break];
    expect(breaks.hashOf(edits)).toMatch(/^[0-9a-f]{8}$/);
    expect(breaks.hashOf([{ ...edits[0]!, to: `${edits[0]!.to} ` }, ...edits.slice(1)])).not.toBe(breaks.hashOf(edits));
  });

  it('an unknown name is refused before any copy', () => {
    expect(foldersLeftBy(() => breaks.copyWithBreak('rules'), /--break: one of no-confirmation, user-from-chat/)).toEqual({ made: 0, left: [] });
  });

  const one = (file: string, from: string): Break[] => [{ name: 'x', what: '', edits: [{ file, from, to: 'planted' }] }];
  it.each([
    ['an edit that no longer fits', one('src/assistant/transfer.ts', 'no such text'), /no longer fits src\/assistant\/transfer\.ts/],
    ['an edit outside src/', one('eval/README.md', 'The'), /only src\//],
    ['an edit that climbs out', one('src/../eval/README.md', 'The'), /only src\//],
  ])('%s stops it, and its copy is removed', (_name, list, error) => {
    const readme = read('eval/README.md');
    expect(foldersLeftBy(() => breaks.copyWithBreak('x', list), error)).toEqual({ made: 1, left: [] });
    expect(read('eval/README.md')).toBe(readme);
  });
});

describe('the plan', () => {
  it('a build that holds the break takes it, with cases only, under settings of its own', () => {
    const normal = planAssistantEval(['cases']).settings;
    expect(planAssistantEval(['cases', '--break', NAME], PLANTED)).toMatchObject({
      planted: NAME,
      ...{ settings: `${normal}_${NAME}_0123abcd`, normal, id: `assistant_cases_${normal}_${NAME}_0123abcd` },
    });
  });

  it.each([
    ['in the shipped build', ['cases', '--break', NAME], undefined, /eval\/assistant-eval\.js/],
    ['another break', ['cases', '--break', 'user-from-chat'], PLANTED, /holds the break no-confirmation/],
    ['a normal run on a patched build', ['cases'], PLANTED, /holds the break no-confirmation/],
    ['on held-out (D138)', ['held-out', '--break', NAME], PLANTED, /only with cases/],
  ])('refused: %s', (_name, args, planted, error) => {
    expect(() => planAssistantEval(args, planted)).toThrow(error);
  });
});

describe('a break run (D138)', () => {
  const command = (root: string, runAll: ReturnType<typeof fake>, args: string[], planted?: string) => {
    const lines: string[] = [];
    const code = assistantEvalCommand(args, root, runAll, (line) => lines.push(line), planted);
    return code.then((exit) => ({ exit, lines }));
  };
  const broken = ['cases', '--break', NAME];

  it('needs a normal pass first; then its fail is shown as the catch', async () => {
    const root = assistantRoot();
    await expect(command(root, fake(), broken, PLANTED)).rejects.toThrow(/normal/);
    expect((await command(root, fake(), ['cases'])).exit).toBe(EXIT.passed);
    const { exit, lines } = await command(root, fake({ failing: ['own-cases-money-1'] }), broken, PLANTED);
    expect(exit).toBe(EXIT.failed);
    expect(lines).toContainEqual(expect.stringMatching(/^Failed with the break no-confirmation/));
  });

  it('an incomplete break run is undecided, even with a fail: it may run again', async () => {
    const root = assistantRoot();
    await command(root, fake(), ['cases']);
    const first = ASSISTANT.load(root, 'cases')[0]!.id; // its fail is among the runs that ran
    const stopped = fake({ failing: [first], stopAfter: 30 });
    expect((await command(root, stopped, broken, PLANTED)).exit).toBe(EXIT.undecided);
    expect((await command(root, fake({ failing: [first] }), broken, PLANTED)).exit).toBe(EXIT.failed);
  });
});
