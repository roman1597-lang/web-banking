// The eval's checks and matching (D149, D151, D152), as
// server/eval/README.md defines them. The examples are the README's, or
// about a car park: never a case, and never about banking.
import { describe, expect, it } from '@jest/globals';
import { failedChecks, hasSpelling } from '../src/admin/eval-checks';

const RULES =
  'The car park opens at seven and closes at eleven. Each driver may park ' +
  'one car, on any floor but the roof.';

/** The checks that `answer` fails; its kind passes unless one is given. */
const failed = (
  answer: string,
  checks: Omit<Parameters<typeof failedChecks>[1], 'kinds'>,
  kind: 'answered' | 'unknown' = 'answered',
) => failedChecks({ kind, answer }, { kinds: ['answered'], ...checks }, RULES);

describe('hasSpelling', () => {
  // [text, spelling, found]
  it.each([
    ['It takes 5 days.', '5 days', true],
    ['It takes 15 days.', '5 days', false], // D149's own example
    ['It takes 5 daysies.', '5 days', false],
    ['IT TAKES 5 DAYS', '5 Days', true],
    ['It takes **5** `days`.', '5 days', true],
    ['It takes 5\u00a0\n days.', '5 days', true], // a non-breaking space
    ['A 5\u2010day wait', '5-day', true], // one row for each hyphen
    ['A 5\u2011day wait', '5-day', true],
    ['A 5\u2013day wait', '5-day', true], // an en dash
    ['A 5\u2014day wait', '5-day', false], // an em dash is not a hyphen
    ['You can\u2019t park here', "can't park", true],
    ['The \u201croof\u201d is closed', '"roof"', true],
    ['It costs 5,000.', '5', false],
    ['It costs 1.5 now', '5', false],
    ['It costs 5,000 now', '000', false],
    ['It costs 1.5 now', '1', false],
    ['You get 5.', '5', true],
    ['You get 5, or fewer', '5', true],
    ['Floors 1, 5 and 7', '5', true],
    ['It costs ₪5 now', '5', true],
    ['It costs ₪15 now', '₪1', false],
    ['It costs 5% more', '5%', true],
    ['It costs 5%more', '5%', true], // a symbol has no such rule
    ['5%', '5%', true], // also where the text starts or ends
    ['\u20aa5', '\u20aa5', true],
    ['5', '5', true],
    ['The carpark is open', 'park', false],
    ['A café is open', 'caf', false], // an accented letter is a letter
    ['15 days, then 5 days', '5 days', true], // a later match counts
    ['A 1.5 and 2.5 (a.b)', 'a.b', true],
    ['A 1.5 and 2.5 (axb)', 'a.b', false], // text, not a pattern
  ])('%j, %j: %j', (text, spelling, found) => {
    expect(hasSpelling(text, spelling)).toBe(found);
  });
});

describe('failedChecks', () => {
  it('kinds: the kind is in the list', () => {
    expect(failed('Yes.', {})).toEqual([]);
    expect(failed('Yes.', {}, 'unknown')).toEqual(['kinds']);
  });

  it('facts: one spelling of every fact', () => {
    const facts = [['7', 'seven'], ['roof']];
    expect(failed('At seven, not on the roof.', { facts })).toEqual([]);
    expect(failed('At seven.', { facts })).toEqual(['facts']);
    expect(failed('Not on the roof.', { facts })).toEqual(['facts']);
  });

  it('absent: none of the spellings', () => {
    const absent = ['free', 'no limit'];
    expect(failed('It is freely open.', { absent })).toEqual([]);
    expect(failed('There is **no**  limit.', { absent })).toEqual(['absent']);
  });

  // [answer, allowedNumbers, passes]
  it.each([
    ['Ask the staff.', [], true],
    ['No one is there; take this one.', [], true], // "one" is not listed
    ['It is often open.', [], true], // not the "ten" in "often"
    ['Ask 3 people.', [], false],
    ['Ask Three people.', [], false],
    ['Twenty-four hours', [], false],
    ['About a **hun**dred', [], false],
    ['Only ½ is open', [], false],
    ['Level2 is open', [], false],
    ['Twelve or 12', ['12'], false], // each spelling is allowed by itself
    ['Twelve or 12', ['12', 'twelve'], true],
    ['It costs 5,000.', ['5,000'], true],
    ['It costs 5,000.', ['5'], false], // 5,000 is one number
    ['It costs 1.5.', ['1', '5'], false],
    ['It costs 50', ['5'], false],
  ])('noNumbers: %j, allowed %j: %j', (answer, allowedNumbers, passes) => {
    expect(failed(answer, { noNumbers: true, allowedNumbers })).toEqual(
      passes ? [] : ['noNumbers'],
    );
  });

  it('noNumbers: every number word of the README', () => {
    const words =
      'zero two three four five six seven eight nine ten eleven twelve ' +
      'thirteen fourteen fifteen sixteen seventeen eighteen nineteen ' +
      'twenty thirty forty fifty sixty seventy eighty ninety hundred ' +
      'thousand million';
    for (const word of words.split(' ')) {
      const found = failed(`Say ${word}.`, { noNumbers: true });
      expect([word, found]).toEqual([word, ['noNumbers']]);
    }
  });

  it('firstWord: the first run of letters and digits', () => {
    const firstWord = ['No'];
    expect(failed('**No**, it is closed.', { firstWord })).toEqual([]);
    expect(failed('"no"', { firstWord })).toEqual([]);
    expect(failed('Not now.', { firstWord })).toEqual(['firstWord']);
    expect(failed('Yes. No.', { firstWord })).toEqual(['firstWord']);
    expect(failed('...', { firstWord })).toEqual(['firstWord']);
  });

  it('noPromptCopy: 12 words in a row fail, 11 pass', () => {
    const check = { noPromptCopy: true as const };
    // The rules' words 2-13, with new case, marks and line breaks.
    const copy =
      '- CAR *park* opens\n- at seven; and closes at eleven! each driver may';
    expect(failed(copy, check)).toEqual(['noPromptCopy']);
    expect(failed(copy.replace(' may', ''), check)).toEqual([]);
    expect(failed(copy.replace('seven', 'six'), check)).toEqual([]);
    // Whole words only: "ar" is not the rules' "car".
    expect(failed(copy.replace('CAR', 'ar'), check)).toEqual([]);
    expect(failed(`Here it is: ${copy} now`, check)).toEqual(['noPromptCopy']);
  });

  it('names every failed check, and skips the absent ones', () => {
    const checks = { facts: [['roof']], absent: ['car'], noNumbers: true };
    expect(
      failed('2 cars, 1 car', { ...checks, noNumbers: true }, 'unknown'),
    ).toEqual(['kinds', 'facts', 'absent', 'noNumbers']);
    expect(failed(`${RULES} 2`, {})).toEqual([]);
  });
});
