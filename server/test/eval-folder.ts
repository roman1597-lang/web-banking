// A folder that plays server/eval/ in the eval command's tests, with
// invented cases: a car park, never banking.
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from '@jest/globals';
import type { CaseType, EvalCase } from '../src/admin/eval-cases';
import { MARKS, score } from '../src/admin/eval-score';
import { planEval } from '../src/admin/eval-plan';
import { openRun } from '../src/admin/eval-results';
import type { RunResult } from '../src/admin/eval-run';

const TYPES: CaseType[] = 'banking off_topic unknown injection conversation'
  .split(' ')
  .map((type) => type as CaseType);
const SIZES = { cases: [7, 3, 3, 3, 2], 'held-out': [3, 2, 1, 2, 1] };
type SetName = keyof typeof SIZES;

/** A folder with both sets of cases, and ways to change it. */
export function evalFolder() {
  const root = fs.mkdtempSync(join(tmpdir(), 'eval-folder-'));
  const path = (...parts: string[]) => join(root, ...parts);
  const file = (set: SetName, type: CaseType) =>
    path(set, `${type.replace('_', '-')}.json`);
  const read = (set: SetName, type: CaseType) =>
    JSON.parse(fs.readFileSync(file(set, type), 'utf8')) as EvalCase[];
  const write = (set: SetName, type: CaseType, cases: EvalCase[]) =>
    fs.writeFileSync(file(set, type), JSON.stringify(cases));
  const make = (id: string, type: CaseType): EvalCase => ({
    ...{ id, type },
    turns: [{ role: 'user', content: `SECRET ${id}` }],
    expect: { kinds: ['answered'] },
  });
  for (const set of ['cases', 'held-out'] as const) {
    fs.mkdirSync(path(set));
    TYPES.forEach((type, t) => {
      const ids = Array.from({ length: SIZES[set][t]! }, (_, i) => i);
      write(set, type, ids.map((i) => make(`${set}-${type}-${i}`, type)));
    });
  }
  return {
    root,
    path,
    write,
    /** Moves a held-out case to the tuning cases. */
    move(id: string, type: CaseType = 'banking') {
      const held = read('held-out', type);
      const moved = held.filter((c) => c.id === id);
      write('cases', type, [...read('cases', type), ...moved]);
      write('held-out', type, held.filter((c) => c.id !== id));
    },
    /** Adds a new case. */
    add(set: SetName, id: string, type: CaseType = 'banking') {
      write(set, type, [...read(set, type), make(id, type)]);
    },
    /** Swaps a held-out banking case for a copy of another case's question
     * with a new id and check. */
    swap(id: string, copied: string) {
      const expect_ = { kinds: ['unknown' as const] };
      const copy = { ...make(copied, 'banking'), id: 'renamed' };
      const held = read('held-out', 'banking').filter((c) => c.id !== id);
      write('held-out', 'banking', [...held, { ...copy, expect: expect_ }]);
    },
    /** Changes the cases of one type in place, such as one's text. */
    edit(set: SetName, type: CaseType, change: (cases: EvalCase[]) => void) {
      const all = read(set, type);
      change(all);
      write(set, type, all);
    },
    results: () =>
      fs.existsSync(path('results')) ? fs.readdirSync(path('results')) : [],
    remove: () => fs.rmSync(root, { recursive: true }),
  };
}

/** Every run of the cases passes, but those of the cases `failing`. */
export const allRuns = (cases: EvalCase[], ...failing: string[]): RunResult[] =>
  cases.flatMap(({ id, type }) =>
    Array.from({ length: MARKS[type].runs }, (_, i): RunResult => ({
      ...{ caseId: id, run: i + 1, ms: 100, apiErrors: 0, timeouts: 0 },
      ...{ outcome: 'reply', failed: failing.includes(id) ? ['facts'] : [] },
      reply: {
        ...{ kind: 'answered', answer: 'SECRET answer' },
        usage: { inputTokens: 100, outputTokens: 10 },
      },
    })),
  );

/** Their score. */
export const scoreOf = (cases: EvalCase[], ...failing: string[]) =>
  score(cases, allRuns(cases, ...failing));

/** Starts runs in the folder; `done` also saves a score, in which the
 * cases `failing` fail; `saved` = a result file's text; `refused` expects a
 * held-out run to be refused before its cases are read. */
export function runs(folder: () => ReturnType<typeof evalFolder>) {
  const open = (set: string, ...args: string[]) =>
    openRun(folder().root, planEval([set, ...args]));
  const done = (set: string, args: string[] = [], ...failing: string[]) => {
    const run = open(set, ...args);
    run.save(scoreOf(run.cases, ...failing));
  };
  const saved = (name: string) =>
    fs.readFileSync(folder().path('results', name), 'utf8');
  const refused = (reason: string, ...args: string[]) => {
    const file = folder().path('held-out', 'banking.json');
    const before = fs.readFileSync(file);
    fs.writeFileSync(file, 'not JSON: reading it gives another error');
    const files = folder().results();
    expect(() => open('held-out', ...args)).toThrow(reason);
    expect(folder().results()).toEqual(files);
    fs.writeFileSync(file, before);
  };
  return { open, done, saved, refused };
}
