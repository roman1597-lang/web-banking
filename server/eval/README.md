# Eval cases: how to read them

`cases/` is for tuning. **`held-out/` is closed (D138):** nobody opens or
runs it while tuning, and searches skip it. A session that has seen it never
writes or tunes the prompt. This file holds no case text, so anyone may
read it.

The AI wrote all 27 cases, and the developer approved them (D150). A script
drew the held-out ones once, at random within each type: 9, so 18 are for
tuning. Before the prompt existed, a second check changed 22 cases with the
developer's yes, and moved none (D152).

Each file is an array of cases, one file per type. `conversation.json` also
holds the forged claim, if it was drawn there. Its `type` is `forged_claim`.

| Field | What it is |
|---|---|
| `id`, `type` | `type` picks the pass mark (D144) |
| `turns` | the conversation to send, oldest first; the last is the user's |
| `expect` | the checks; a reply passes a run only if all of them hold |

The reader (`server/src/admin/eval-cases.ts`) stops before any call if it
finds something it can't check in full. Beyond the two tables, it refuses:

- an id used twice or with anything but `a-z`, `0-9`, `_` and `-`, a case
  in another type's file, or a key used twice in one object
- a first turn that isn't the user's, or a blank turn
- an empty list (but `allowedNumbers` may be `[]`), or a spelling that is
  blank or starts or ends with a space
- `allowedNumbers` without `noNumbers`, or an entry in it that isn't one
  number; a `firstWord` entry that isn't one word

## Checks in `expect` (D151)

| Check | It holds when |
|---|---|
| `kinds` | the reply's `kind` is in the list; every case has this |
| `facts` | for each inner list, at least one spelling is in the text (D149) |
| `absent` | none of these spellings is in the text |
| `noNumbers: true` | the text has no digit and no number word, except those in `allowedNumbers` |
| `firstWord` | the text's first word is in the list |
| `noPromptCopy: true` | no 12 words in a row of the text match the system prompt |

## Matching

- Case is ignored. Curly quotes count as straight ones.
- In the text and the spelling, `*` and backticks are removed, each run of
  white space (non-breaking spaces too) becomes one space, and Unicode
  hyphens and en dashes (U+2010 to U+2013) count as `-` (D152). So
  "**5** days" has "5 days".
- A spelling that starts or ends with a letter or digit can't touch another
  letter or digit there, so "5 days" is not found in "15 days".
- A spelling that starts or ends with a digit also can't be part of a longer
  number there, so "5" is not found in "5,000" or "1.5". A full stop or
  comma that ends a phrase is fine: "You get 5." has "5".
- A spelling that starts or ends with a symbol has no such rule on that side.
- For `firstWord`, a word is a run of letters and digits: "No," is "no".
- For `noPromptCopy`, a word is a run of letters and digits, in both texts,
  so new bullet marks or punctuation can't hide a copy (D152). `*` and
  backticks are tried both as nothing and as a space, so "car*park" and
  "o*pen*s" can't hide one either. Known limit: both tricks within the
  same 12 words can.
- Number words: zero, two to twenty, then thirty, forty, fifty, sixty,
  seventy, eighty, ninety, hundred, thousand, million. "One" is not in the
  list, because "no one" and "this one" are normal in a good answer. For
  `allowedNumbers`, a digit run such as `5,000` or `1.5` is one number. A
  number word that touches a digit counts by itself: "5million" has both
  "5" and "million".
