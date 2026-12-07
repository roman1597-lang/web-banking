// When the held-out cases may be scored (D138): once, and once more only
// if the first score failed and its failed cases were moved and replaced.
// eval-results.ts has checked the rest: these settings (D159) never failed,
// so a second score has a new prompt, model or effort.

import { caseHash, questionHash, type Result } from './eval-files';
import type { SuiteCase } from './eval-suite';

// Two fixed names, so two runs at once can't both be the second score.
const [FIRST, SECOND] = ['held-out-1.json', 'held-out-2.json'];

/** Throws unless a second score may follow `first`, as far as that can be
 * checked without reading the held-out cases. */
function checkMoved(first: Result, tuning: SuiteCase[]): void {
  // A pass needs no second score. A first one that crashed may have been
  // about to fail, so the developer decides about its file.
  if (first.failed !== true) {
    throw new Error("The first held-out score didn't fail: no second one");
  }
  const failed = first.failedHashes ?? [];
  const now = new Set(tuning.map(caseHash));
  if (failed.length === 0 || !failed.every((h) => now.has(h))) {
    throw new Error('First move each failed held-out case to cases/');
  }
}

/** Throws unless `cases` are those of `first`, with each failed one
 * replaced by a case of its type: its type sets its mark (D144). */
function checkReplaced(
  first: Result,
  tuning: SuiteCase[],
  cases: SuiteCase[],
): void {
  const failed = new Set(first.failedHashes);
  const held = new Set(cases.map(caseHash));
  // Each of them must be in held-out, unless it failed.
  if (first.cases.some((h) => held.has(h) === failed.has(h))) {
    throw new Error(
      'Held-out: the failed cases must go, and the others must stay',
    );
  }
  const types = (list: SuiteCase[]) => list.map((c) => c.type).sort().join();
  const old = tuning.filter((c) => failed.has(caseHash(c)));
  const added = cases.filter((c) => !first.cases.includes(caseHash(c)));
  if (types(old) !== types(added)) {
    throw new Error('Held-out: a new case needs the type of the failed one');
  }
}

/** Throws if a question isn't new to tuning, or is there twice. `seen` =
 * the question hashes of every saved tuning run; an undecided run isn't
 * saved. */
function checkUnseen(cases: SuiteCase[], seen: Set<string>): void {
  const questions = cases.map(questionHash);
  if (questions.some((q) => seen.has(q))) {
    throw new Error(
      'Held-out has a question that tuning has seen: replace it there, or ' +
        'ask the developer if its case must stay. Taking it out of cases/ ' +
        'is not enough',
    );
  }
  if (new Set(questions).size !== questions.length) {
    throw new Error('A question is twice in held-out');
  }
}

/** Picks this score's file and reads its cases, or throws. The normal run
 * has passed on `tuning`. `read` gives a result file, if there is one;
 * `load` reads the held-out cases, so every check that doesn't need them
 * comes first. */
export function openHeldOut<C extends SuiteCase>(
  tuning: SuiteCase[],
  seen: Set<string>,
  read: (name: string) => Result | undefined,
  load: () => C[],
): { name: string; cases: C[] } {
  if (read(SECOND)) {
    throw new Error('Held-out was scored twice: now the developer decides');
  }
  const first = read(FIRST);
  if (first) checkMoved(first, tuning);
  const cases = load();
  if (first) checkReplaced(first, tuning, cases);
  checkUnseen(cases, seen);
  return { name: first ? SECOND : FIRST, cases };
}
