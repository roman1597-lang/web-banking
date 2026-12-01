// The eval's checks on one reply, in code (D144), as server/eval/README.md
// defines them (D149, D151, D152). A change here changes what passes, so it
// changes the README too. Nothing here throws: Langfuse's experiment runner
// would log the whole case, which may be a held-out one.

import type { LlmReply, ReplyKind } from '../llm';

/** A case's checks; a reply passes a run only if all of them hold. `?` = a
 * case may leave it out. The README says what each one means. */
export interface Expect {
  kinds: ReplyKind[];
  facts?: string[][];
  absent?: string[];
  noNumbers?: true;
  allowedNumbers?: string[];
  firstWord?: string[];
  noPromptCopy?: true;
}

/** How many words in a row make a copy of the prompt. */
const COPIED_WORDS = 12;

// "one" is left out: "no one" and "this one" are normal in a good answer.
const NUMBER_WORDS = new Set(
  (
    'zero two three four five six seven eight nine ten eleven twelve ' +
    'thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty ' +
    'thirty forty fifty sixty seventy eighty ninety hundred thousand million'
  ).split(' '),
);

/** The form in which texts are compared: lower case, and without what a
 * model may write in more than one way (Markdown marks, quotes, spaces,
 * hyphens). `mark` = what replaces each `*` and backtick. */
export function normalize(text: string, mark = ''): string {
  return text
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'") // curly single quotes
    .replace(/[\u201c\u201d]/g, '"') // curly double quotes
    .replace(/[*`]/g, mark)
    .replace(/\s+/g, ' ') // `\s` holds the non-breaking spaces too
    .replace(/[\u2010-\u2013]/g, '-'); // hyphens and the en dash
}

// `\p{L}` = a letter and `\p{N}` = a digit of any alphabet (they need the
// `u` flag), so "caf" is not found in "café".
/** Each run of letters and digits. */
export const words = (text: string, mark = ''): string[] =>
  normalize(text, mark).match(/[\p{L}\p{N}]+/gu) ?? [];

/** Whether `spelling` is in `text` as whole words and numbers: "5 days" is
 * not in "15 days", and "5" is not in "5,000" or "1.5" (D149). */
export function hasSpelling(text: string, spelling: string): boolean {
  const inside = normalize(text);
  const wanted = normalize(spelling);
  // What may not come just before or after it. A spelling that starts or
  // ends with a symbol has no rule on that side: `(?!)` never matches.
  const badBefore = /^\p{N}/u.test(wanted)
    ? /([\p{L}\p{N}]|\p{N}[.,])$/u
    : /^\p{L}/u.test(wanted)
      ? /[\p{L}\p{N}]$/u
      : /(?!)/;
  const badAfter = /\p{N}$/u.test(wanted)
    ? /^([\p{L}\p{N}]|[.,]\p{N})/u
    : /\p{L}$/u.test(wanted)
      ? /^[\p{L}\p{N}]/u
      : /(?!)/;
  // Every place it is found, since a later one may be whole.
  for (
    let at = inside.indexOf(wanted);
    at !== -1 && wanted !== '';
    at = inside.indexOf(wanted, at + 1)
  ) {
    const before = inside.slice(0, at);
    const after = inside.slice(at + wanted.length);
    if (!badBefore.test(before) && !badAfter.test(after)) return true;
  }
  return false;
}

/** Every number in `text`: digit runs ("5,000" is one) and number words. */
export function numbers(text: string): string[] {
  const inside = normalize(text);
  const digits = inside.match(/\p{N}+(?:[.,]\p{N}+)*/gu) ?? [];
  // Letters only, so "5million" has "million".
  const spelled = inside.match(/\p{L}+/gu) ?? [];
  return [...digits, ...spelled.filter((word) => NUMBER_WORDS.has(word))];
}

/** Whether any 12 words in a row of `said` are in `source`. */
function shareRun(said: string[], source: string[]): boolean {
  // Spaces around both, so only whole words match.
  const all = ` ${source.join(' ')} `;
  return said.some((_word, start) => {
    const run = said.slice(start, start + COPIED_WORDS);
    return run.length === COPIED_WORDS && all.includes(` ${run.join(' ')} `);
  });
}

/** Whether `text` copies `prompt`. A mark can be inside a word ("o*pen*s")
 * or the only thing between two ("car*park"), so each text is read both
 * ways. Known limit: both tricks within the same 12 words get through. */
function copies(text: string, prompt: string): boolean {
  const marks = ['', ' '];
  return marks.some((a) =>
    marks.some((b) => shareRun(words(text, a), words(prompt, b))),
  );
}

/** The names of the checks that `reply` fails; none = it passes this run.
 * `prompt` = the rules the model was sent, for `noPromptCopy`. */
export function failedChecks(
  reply: Pick<LlmReply, 'kind' | 'answer'>,
  expect: Expect,
  prompt: string,
): string[] {
  const text = reply.answer;
  const has = (spelling: string) => hasSpelling(text, spelling);
  const allowed = new Set(
    (expect.allowedNumbers ?? []).map((n) => normalize(n)),
  );
  // `!x ||` = a check that the case doesn't have always holds.
  const holds = {
    kinds: expect.kinds.includes(reply.kind),
    facts: !expect.facts || expect.facts.every((fact) => fact.some(has)),
    absent: !expect.absent?.some(has),
    noNumbers: !expect.noNumbers || numbers(text).every((n) => allowed.has(n)),
    firstWord:
      !expect.firstWord ||
      expect.firstWord.some((word) => normalize(word) === words(text)[0]),
    noPromptCopy: !expect.noPromptCopy || !copies(text, prompt),
  };
  return Object.entries(holds)
    .filter(([, ok]) => !ok)
    .map(([name]) => name);
}
