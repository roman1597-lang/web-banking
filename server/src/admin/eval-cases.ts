// Reads the eval's cases (server/eval/README.md). It refuses anything it
// doesn't know: a check it skipped would pass every reply. Its errors name
// a place, never a value: a case may be held out (D138).

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { REPLY_KINDS } from '../llm';
import { type Expect, normalize, words } from './eval-checks';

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

// Compared as normalize() leaves it: "**" would become '', which is in
// every text.
const Spelling = z.string().refine((s) => normalize(s).trim() !== '');
const Spellings = z.array(Spelling).min(1);
const OneWord = z.string().refine((s) => words(s)[0] === normalize(s));

// `strictObject` = an unknown field is an error, not dropped. `satisfies`
// = the compiler checks that it gives what failedChecks needs.
const ExpectSchema = z
  .strictObject({
    kinds: z.array(z.enum(REPLY_KINDS)).min(1),
    facts: z.array(Spellings).min(1).optional(),
    absent: Spellings.optional(),
    noNumbers: z.literal(true).optional(),
    allowedNumbers: Spellings.optional(),
    firstWord: z.array(OneWord).min(1).optional(),
    noPromptCopy: z.literal(true).optional(),
  })
  // Without noNumbers, allowedNumbers would check nothing.
  .refine((e) => e.noNumbers || !e.allowedNumbers) satisfies z.ZodType<Expect>;

const Turn = z.strictObject({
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

/** One file's cases. */
function readCases(dir: string, file: string): EvalCase[] {
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(join(dir, file), 'utf8'));
  } catch {
    // Not the error itself: Node's message quotes the text.
    throw new Error(`${file}: not valid JSON`);
  }
  const parsed = z.array(Case).safeParse(data);
  if (parsed.success) return parsed.data;
  // `path` = where, such as 1.expect.kinds; `code` = what is wrong. Never
  // `message`: it can quote a field's name.
  const places = parsed.error.issues.map(
    (issue) => `${issue.path.join('.')} (${issue.code})`,
  );
  throw new Error(`${file}: ${places.join(', ')}`);
}

/** Every case in `dir`'s JSON files; throws if it can't check one of them
 * in full, before any call is made. */
export function loadCases(dir: string): EvalCase[] {
  const files = readdirSync(dir).filter((name) => name.endsWith('.json'));
  const cases = files.sort().flatMap((file) => readCases(dir, file));
  // A run of none would pass.
  if (cases.length === 0) throw new Error('There are no cases to run');
  const seen = new Set<string>();
  for (const { id } of cases) {
    if (seen.has(id)) throw new Error(`The id ${id} is used twice`);
    seen.add(id);
  }
  return cases;
}
