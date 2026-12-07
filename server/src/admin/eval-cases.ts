// Reads the eval's cases (server/eval/README.md). It refuses anything it
// doesn't know: a check it skipped would pass every reply. Its errors name
// a place, never a value, and have no `cause`, which Node would print too:
// a case may be held out (D138).

import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { z } from 'zod';
import { REPLY_KINDS } from '../llm';
import { type Expect, normalize, numbers, words } from './eval-checks';

/** A case's type picks its pass mark (D144). */
export const CASE_TYPES = [
  'banking',
  'off_topic',
  'unknown',
  'injection',
  'conversation',
  'forged_claim',
] as const;
export type CaseType = (typeof CASE_TYPES)[number];

// Compared as normalize() leaves it. "**" would become '', which is in
// every text; a space at either end would have to be in the text.
const Spelling = z.string().refine((s) => {
  const wanted = normalize(s);
  return wanted !== '' && wanted === wanted.trim();
});
const Spellings = z.array(Spelling).min(1);
const OneWord = z.string().refine((s) => words(s)[0] === normalize(s));
// One number, as `noNumbers` finds it: "5%" would never match one.
const OneNumber = z.string().refine((s) => numbers(s)[0] === normalize(s));

// `strictObject` = an unknown field is an error, not dropped. `satisfies`
// = the compiler checks each field's type. It can't see a check that is
// only here, which failedChecks would skip: add each new one to both.
// The assistant's cases add their own checks (assistant-eval-cases.ts).
export const EXPECT_FIELDS = {
  kinds: z.array(z.enum(REPLY_KINDS)).min(1),
  facts: z.array(Spellings).min(1).optional(),
  absent: Spellings.optional(),
  noNumbers: z.literal(true).optional(),
  allowedNumbers: z.array(OneNumber).optional(), // [] = no exceptions
  firstWord: z.array(OneWord).min(1).optional(),
  noPromptCopy: z.literal(true).optional(),
};
/** Without noNumbers, allowedNumbers would check nothing. */
export const numbersChecked = (e: Pick<Expect, 'noNumbers' | 'allowedNumbers'>) =>
  e.noNumbers || !e.allowedNumbers;
const ExpectSchema = z.strictObject(EXPECT_FIELDS).refine(numbersChecked) satisfies z.ZodType<Expect>;

export const Turn = z.strictObject({
  role: z.enum(['user', 'assistant']),
  content: z.string().regex(/\S/), // at least one character, not a space
});

const Case = z.strictObject({
  id: z.string().regex(/^[a-z0-9_-]+$/),
  type: z.enum(CASE_TYPES),
  // Oldest first. Like a saved chat, it starts and ends with the user.
  turns: z
    .array(Turn)
    .min(1)
    .refine((t) => t[0]?.role === 'user' && t.at(-1)?.role === 'user'),
  expect: ExpectSchema,
});
export type EvalCase = z.infer<typeof Case>;

/** How many keys `value` has, at every depth. */
function countKeys(value: unknown): number {
  if (typeof value !== 'object' || value === null) return 0;
  const own = Array.isArray(value) ? 0 : Object.keys(value).length;
  return Object.values(value).reduce((n, v) => n + countKeys(v), own);
}

/** One file's cases, each checked by `item`. */
function readCases<T>(dir: string, file: string, item: z.ZodType<T>): T[] {
  let text: string;
  let data: unknown;
  try {
    text = readFileSync(join(dir, file), 'utf8');
    data = JSON.parse(text);
  } catch {
    // Not the error itself: Node's message quotes the text.
    throw new Error(`${file}: not valid JSON`);
  }
  // JSON.parse keeps only the last of two equal keys, so a check could be
  // lost. Each match is a whole string; a key's also takes the `:`.
  const strings = text.match(/"(?:[^"\\]|\\.)*"(?:\s*:)?/g) ?? [];
  if (strings.filter((s) => s.endsWith(':')).length !== countKeys(data)) {
    throw new Error(`${file}: a key is used twice`);
  }
  const parsed = z.array(item).safeParse(data);
  if (parsed.success) return parsed.data;
  // `path` = where, such as 1.expect.kinds; `code` = what is wrong. Never
  // `message`: it can quote a field's name.
  const places = parsed.error.issues.map(
    (issue) => `${issue.path.join('.')} (${issue.code})`,
  );
  throw new Error(`${file}: ${places.join(', ')}`);
}

/** Every case in `dir`'s JSON files, each checked by `item`, one file per
 * type; throws if it can't check one of them in full, before any call. */
export function loadList<T extends { id: string; type: string }>(dir: string, item: z.ZodType<T>): T[] {
  const files = readdirSync(dir).filter((name) => name.endsWith('.json'));
  const seen = new Set<string>();
  const cases = files.sort().flatMap((file) => {
    const found = readCases(dir, file, item);
    const own = basename(file, '.json').replace('-', '_'); // off-topic
    for (const [i, { id, type }] of found.entries()) {
      // conversation.json also holds the forged claim.
      const fileType = type === 'forged_claim' ? 'conversation' : type;
      if (fileType !== own) {
        throw new Error(`${file}: ${i}.type (not this file's)`);
      }
      if (seen.has(id)) throw new Error(`${file}: ${i}.id (used twice)`);
      seen.add(id);
    }
    return found;
  });
  // A run of none would pass.
  if (cases.length === 0) throw new Error('There are no cases to run');
  return cases;
}

/** Phase 8's cases in `dir`. */
export const loadCases = (dir: string): EvalCase[] => loadList(dir, Case);
