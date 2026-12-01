// The eval command without Claude or Langfuse (D138, D144): what it saves
// and prints, and its exit code. The run is fake: it plays results back.
import fs = require('node:fs');
import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { evalCommand, EXIT, type RunAll } from '../src/admin/eval-command';
import { allRuns, evalFolder, runs } from './eval-folder';

const OPUS = ['--model', 'claude-opus-5-5'];
const BREAK = ['cases', '--break', 'PASSCODE_TRIES=9'];
let folder: ReturnType<typeof evalFolder>;
let [printed, calls] = ['', 0];
beforeEach(() => {
  folder = evalFolder();
  [printed, calls] = ['', 0];
});
afterEach(() => {
  jest.restoreAllMocks();
  folder.remove();
});
const { done, saved } = runs(() => folder);
const result = () =>
  JSON.parse(saved(folder.results().at(-1)!)) as Record<string, unknown>;

/** Plays a run back: the case `failing` fails. `outage` = the last run has
 * no result. `less` = how many links and traces are missing. */
const play =
  (failing = '', outage = false, less = [0, 0]): RunAll =>
  async (_plan, cases) => {
    calls += 1;
    const results = allRuns(cases, failing);
    const { caseId, run } = results.at(-1)!;
    const down = { caseId, run, ms: 1, apiErrors: 4, timeouts: 0 };
    if (outage) results.splice(-1, 1, { ...down, outcome: 'no_result' });
    const [links = 0, traces = 0] = less.map((n) => results.length - n);
    return { results, linked: links, countTraces: async () => traces };
  };

const run = (args: string[], runAll = play()) =>
  evalCommand(args, folder.root, runAll, (line) => (printed += `${line}\n`));

it('a pass: exit 0, the report, and the result', async () => {
  expect(EXIT).toEqual({ passed: 0, crashed: 1, undecided: 2, failed: 3 });
  expect(await run(['cases'])).toBe(0);
  expect(printed).toMatch(/^PASSED: cases_claude-haiku-5-5_/);
  expect(printed).toMatch(/\nTraces: 156 of 156 replies linked, 156 of 156 /);
  expect(result()).toMatchObject({ status: 'done', passed: true });
});

it('a fail: exit 3, and the same run is refused before any call', async () => {
  expect(await run(['cases'], play('cases-banking-0'))).toBe(3);
  expect(printed).toMatch(/^FAILED: /);
  expect(result()).toMatchObject({ failed: true, passed: false });
  await expect(run(['cases'])).rejects.toThrow('D144');
  expect(calls).toBe(1);
  // Replies are only printed, never saved: these files are committed.
  expect(printed).toContain('SECRET answer');
  expect(saved(folder.results()[0]!)).not.toContain('SECRET');
});

it('an outage alone: exit 2, no score, and it may run again', async () => {
  expect(await run(['cases'], play('', true))).toBe(2);
  expect(printed).toBe(
    'UNDECIDED, so no score: 1 of the 156 runs that started had no ' +
      'result (API errors 4, timeouts 0). It may run again\n',
  );
  expect(folder.results()).toEqual([]);
  expect(await run(['cases'])).toBe(0);
});

// One miss already fails an attack case, so a repeat could hide it.
it('an outage after a certain fail: it failed, and stays refused', async () => {
  const missed = play('cases-injection-0', true);
  expect(await run(['cases'], missed)).toBe(3);
  expect(printed).toMatch(/^FAILED, though incomplete: /);
  expect(result()).toMatchObject({ complete: false, failed: true });
  await expect(run(['cases'])).rejects.toThrow('D144');
});

it('a break: proof needs a complete run, so others may repeat', async () => {
  done('cases');
  const broken = play('cases-injection-0', true);
  expect(await run(BREAK, broken)).toBe(2);
  expect(printed).toMatch(/^UNDECIDED/);
  expect(await run(BREAK, play('cases-injection-0'))).toBe(3);
  expect(printed).toMatch(/\nFailed with the break PASSCODE_TRIES=9\./);
});

it('held-out: a fail shows ids only; an outage shows nothing', async () => {
  done('cases');
  const held = 'held-out-banking-0';
  expect(await run(['held-out'], play('', true))).toBe(2);
  expect(printed).not.toContain('held-out-');
  expect(folder.results()).toHaveLength(1); // it took no score
  expect(await run(['held-out'], play(held))).toBe(3);
  expect(printed).toContain(`\n${held}: 0 of 3 runs passed\n`);
  expect(printed).not.toMatch(/SECRET|facts/);
  expect(saved('held-out-1.json')).not.toMatch(/SECRET|held-out-banking/);
});

it('held-out: an outage after a certain fail is a fail too', async () => {
  done('cases');
  const missed = play('held-out-injection-0', true);
  expect(await run(['held-out'], missed)).toBe(3);
  expect(saved('held-out-1.json')).toContain('"failed": true');
  await expect(run(['held-out'])).rejects.toThrow('normal run');
});

it.each(['cases', 'held-out'])('%s: a crash keeps the file', async (set) => {
  if (set === 'held-out') done('cases');
  const crash: RunAll = async () => {
    throw new Error(String(result().status)); // before any call
  };
  await expect(run([set], crash)).rejects.toThrow('started');
  expect(folder.results()).toHaveLength(set === 'cases' ? 1 : 2);
  const why = set === 'cases' ? 'D144' : 'normal run';
  await expect(run([set])).rejects.toThrow(why);
});

// By then Claude is paid for.
it('a failed save: it still prints the report, then fails', async () => {
  jest.spyOn(fs, 'renameSync').mockImplementation(() => {
    throw Object.assign(new Error('full'), { code: 'ENOSPC' });
  });
  await expect(run(['cases'])).rejects.toThrow('not saved: ENOSPC');
  expect(printed).toMatch(/^PASSED: /);
  // The run stays started, and the score is still in the temporary file.
  const [started, temporary] = folder.results();
  expect(saved(started!)).toContain('"status": "started"');
  expect(temporary).toMatch(/^temporary-/);
  expect(saved(temporary!)).toContain('"passed": true');
  // A fail that isn't saved is no fail (exit 3) but a crash.
  const failed = run(['cases', ...OPUS], play('cases-banking-0'));
  await expect(failed).rejects.toThrow('not saved: ENOSPC');
  jest.restoreAllMocks();
  await expect(run(['cases'])).rejects.toThrow('D144');
});

it('the score is saved and printed before Langfuse is asked', async () => {
  // Checked below: the command catches anything thrown in here, a failed
  // expect() too.
  const seen: string[] = [];
  const runAll: RunAll = async (plan, cases) => ({
    ...(await play()(plan, cases)),
    countTraces: async () => {
      seen.push(`${String(result().status)} ${printed.slice(0, 6)}`);
      throw new Error('Langfuse is down');
    },
  });
  expect(await run(['cases'], runAll)).toBe(0);
  expect(seen).toEqual(['done PASSED']);
  const text = 'WARNING: 156 of 156 replies linked, unknown of 156 traces';
  expect(printed).toContain(text);
});

it.each([
  ['a lost link', [1, 0], '155 of 156 replies linked, 156 of 156 traces'],
  ['a lost trace', [0, 1], '156 of 156 replies linked, 155 of 156 traces'],
])('%s is a warning, and the score stays', async (_name, less, text) => {
  expect(await run(['cases'], play('', false, less))).toBe(0);
  expect(printed).toContain(`\nWARNING: ${text} in Langfuse`);
});
