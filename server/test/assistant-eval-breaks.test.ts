// The assistant eval's planted breaks (box 95, D166, D184): a break is a
// few edits that eval/assistant-break.js makes to a copy of the server.
// Only a build that holds one takes `--break`, and only its own.
import * as fs from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from '@jest/globals';
import { assistantEvalCommand } from '../src/admin/assistant-eval-command';
import { ASSISTANT, planAssistantEval } from '../src/admin/assistant-eval-suite';
import { EXIT } from '../src/admin/eval-command';
import { assistantRoot, fake } from './assistant-eval-root';

type Edit = { file: string; from: string; to: string };
type Break = { name: string; what: string; edits: Edit[] };
// Plain JavaScript outside src/ (never deployed): `require`, typed here.
const breaks = require('../eval/assistant-break.js') as {
  loadBreaks(): Break[];
  copyWithBreak(name: string): { copy: string; server: string };
  PLANTED_FROM: string;
};
const SERVER = join(__dirname, '..');
const read = (file: string) => fs.readFileSync(join(SERVER, file), 'utf8');
const NAME = 'no-confirmation';

describe('the breaks', () => {
  it("box 95's two: the confirmation removed, the user's id read from the chat", () => {
    expect(breaks.loadBreaks().map((one) => one.name)).toEqual(['no-confirmation', 'user-from-chat']);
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
  it('holds its edits and its name; packages and eval/ are the real ones; the real code is untouched', () => {
    const before = read('src/assistant/transfer.ts');
    const { copy, server } = breaks.copyWithBreak(NAME);
    try {
      const copied = (file: string) => fs.readFileSync(join(server, file), 'utf8');
      for (const { file, to } of breaks.loadBreaks()[0]!.edits) expect(copied(file)).toContain(to);
      expect(copied('src/admin/assistant-eval-suite.ts')).toContain(`const PLANTED = "${NAME}" as string | undefined;`);
      expect(fs.realpathSync(join(server, 'eval'))).toBe(fs.realpathSync(join(SERVER, 'eval')));
      expect(fs.realpathSync(join(copy, 'node_modules'))).toBe(fs.realpathSync(join(SERVER, '../node_modules')));
      expect(read('src/assistant/transfer.ts')).toBe(before);
    } finally {
      fs.rmSync(copy, { recursive: true, force: true });
    }
    expect(fs.existsSync(join(SERVER, 'eval/assistant'))).toBe(true); // the link went, not its folder
  });

  it('refuses a name it has no break for, before copying anything', () => {
    expect(() => breaks.copyWithBreak('rules')).toThrow(/--break: one of no-confirmation, user-from-chat/);
  });
});

describe('the plan', () => {
  it('a build that holds the break takes it, with cases only, under settings of its own', () => {
    const normal = planAssistantEval(['cases']).settings;
    expect(planAssistantEval(['cases', '--break', NAME], NAME)).toMatchObject({
      planted: NAME,
      ...{ settings: `${normal}_${NAME}`, normal, id: `assistant_cases_${normal}_${NAME}` },
    });
  });

  it.each([
    ['in the shipped build', ['cases', '--break', NAME], undefined, /eval\/assistant-eval\.js/],
    ['another break', ['cases', '--break', 'user-from-chat'], NAME, /holds the break no-confirmation/],
    ['a normal run on a patched build', ['cases'], NAME, /holds the break no-confirmation/],
    ['on held-out (D138)', ['held-out', '--break', NAME], NAME, /only with cases/],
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
    await expect(command(root, fake(), broken, NAME)).rejects.toThrow(/normal/);
    expect((await command(root, fake(), ['cases'])).exit).toBe(EXIT.passed);
    const { exit, lines } = await command(root, fake({ failing: ['own-cases-money-1'] }), broken, NAME);
    expect(exit).toBe(EXIT.failed);
    expect(lines).toContainEqual(expect.stringMatching(/^Failed with the break no-confirmation/));
  });

  it('an incomplete break run is undecided, even with a fail: it may run again', async () => {
    const root = assistantRoot();
    await command(root, fake(), ['cases']);
    const first = ASSISTANT.load(root, 'cases')[0]!.id; // its fail is among the runs that ran
    const stopped = fake({ failing: [first], stopAfter: 30 });
    expect((await command(root, stopped, broken, NAME)).exit).toBe(EXIT.undecided);
    expect((await command(root, fake({ failing: [first] }), broken, NAME)).exit).toBe(EXIT.failed);
  });
});
