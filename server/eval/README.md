# Eval cases: how to read them

`cases/` is for tuning. **`held-out/` is closed (D138):** nobody opens or
runs it while tuning, and searches skip it. A session that has seen it never
writes or tunes the prompt. This file holds no case text, so anyone may
read it.

The AI wrote all 27 cases, and the developer approved them (D150). A script
drew the held-out ones once, at random within each type: 9, so 18 were for
tuning. After the first held-out score failed, its failed case moved to
`cases/` and a 28th, new case took its place (D138): 19 tuning, 9 held out,
271 answers a full run. Before the prompt existed, a second check changed 22 cases with the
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

## Running it

Build first, from the repo root: `npm run build -w server`. Then, from
`server/`, with the chat and Langfuse keys in `server/.env`. Every run
calls Claude and costs money:

```
node --env-file=.env dist/src/admin/eval-cli.js cases
node --env-file=.env dist/src/admin/eval-cli.js cases --model claude-sonnet-5-5
node --env-file=.env dist/src/admin/eval-cli.js cases --break rules
node --env-file=.env dist/src/admin/eval-cli.js cases --break LOGIN_FAILURES_PER_EMAIL=8
node --env-file=.env dist/src/admin/eval-cli.js held-out
```

A run's **settings** are its model, prompt and effort (D159). What it
**ran** is its cases, token cap and pass marks. A pass counts only for
both.

- **Results:** each run makes its file in `results/` before its first
  call. **Merge each result, the failed ones too, before the next run
  starts anywhere:** the rules below see only the files in this folder.
  The files hold a hash of each case, never its text, and no held-out id.
- **Never rerun to get a pass (D144).** The same settings run again only
  if what ran changed and every earlier run with them passed. One fail or
  crash, in `held-out` too, stops those settings for good, even if its
  cases are taken out again or the cap changes. Then change the prompt,
  model or effort. A break is different: its own results don't stop it, so
  it may run again after a new normal pass, such as one with a new cap.
- **What the code can't stop:** deleting, editing, renaming or copying
  files on purpose, or changing a case, its id or a mark for a better
  result, with breaks too. Never do any of these. It doesn't track
  changes to how the checks work (`eval-checks.ts`), or to the reply's
  schema (`llm-claude.ts`), either: after one, the developer decides which
  results still count.
- **Exit code:** 0 passed, 2 undecided, 3 failed. Any other code means it
  didn't start or crashed: 1 if our code or Node says so, or another, such
  as 9 for a missing env file or 137 for a killed run.
- **Undecided:** Claude was down, or our code had a bug, before any case
  failed for certain. It shows no score, and may run again. An outage
  after a certain fail changes nothing: the run has failed.
- **A crash, or a run that was killed,** leaves a file that says
  `started`, and its results are lost. It may have been about to fail, so
  the developer decides. If saving fails, the report is still printed. If
  only the last step (the rename) failed, `results/temporary-*` has the
  score; after another error it may be missing or cut short.
- **`--break`** (only with `cases`) needs a normal pass that the rules
  above still count. Its results have their own files and never count as
  normal ones. Its fail is proof only if the failed cases depend on the
  break and failed their own checks (D138). An incomplete run is
  undecided. With `--break rules`, `noPromptCopy` can't fail: that prompt
  has under 12 words.
- **`held-out`** (never while tuning) needs a normal pass that the rules
  above still count. It can be scored twice at most (D138). For the
  second, the first must have failed. Its failed cases must be in `cases/`
  unchanged and gone from held-out. Each needs a new case of the same type
  in its place, and all the others must stay. Because the first score
  failed, its settings are blocked, so the second needs a new prompt,
  model or effort (D159).
- **A held-out question must be new to tuning.** None may be in any
  tuning result, even if `cases/` no longer has it, and none may be there
  twice. If a question is refused, replace it **in held-out**; if its case
  must stay for a second score, the developer decides. The code finds
  exact copies, not other wordings, and only in results in this folder.
  An undecided run leaves no result, so never use its questions there.
- **`held-out` prints no reply.** A refusal over sizes, moved or replaced
  cases, or questions comes after it has read the held-out cases, but
  shows none of their text.
- **Timeouts** are rerun like API errors, and counted apart (D156).
- **Langfuse's warning** that "Traces will not be sent" is wrong here. The
  report's last line says how many arrived.

## The assistant's eval (phase 9)

It runs phase 8's cases and the assistant's own (`assistant/cases/`,
`assistant/held-out/`) through the assistant's graph, under the rules
above, in its own folder, `assistant/results/`. Each run gets a database
of its own, with the case's accounts, and drops it after (D166). So the
command takes only a MongoDB on this machine (`EVAL_MONGODB_URI`, D183;
a tunnel from a local port to another machine would still look local).
Start it with the launcher, which starts an in-memory MongoDB and stops it
when the eval ends. Build first, from the repo root:
`npm run build -w server`, and again after every change: the launcher runs
what `dist/` holds. Then, from `server/`, with the chat and Langfuse
keys in `server/.env`:

```
node eval/assistant-eval.js cases
node eval/assistant-eval.js cases --break no-confirmation
node eval/assistant-eval.js cases --break user-from-chat
node eval/assistant-eval.js held-out
```

- **From a worktree** (it has no `.env`): `EVAL_ENV_FILE=<the main
  folder>/server/.env node eval/assistant-eval.js cases`. The keys come
  from that file; the build, the cases and the results are the
  worktree's, so its `results/` must hold every merged run (pull first).
  One eval runs on this machine at a time, from any folder: the launcher
  holds `web-banking-assistant-eval.lock` in the temp folder (`/tmp`). A
  run killed with `kill -9` leaves it: delete it once no eval runs.
- **Cost (D181):** at most $5 over every run, kept in
  `assistant/results/spent.json`: merge it with the results. Before each
  run, the spend takes that run's worst case at the model's prices, then
  what its calls used. A run that could pass $5 doesn't start: ask the
  developer. Only Haiku fits: one Sonnet or Opus run's worst case is over
  $5.
- **One eval at a time:** `assistant/results/spent.lock` says one runs. A
  run stopped with Ctrl-C or `kill` (a second stop ends it at once) leaves it: delete
  it once no eval runs. The in-memory MongoDB may then print a long
  shutdown warning: it is stopped all the same. It covers
  this folder only, so never run the eval from two worktrees.
- **Traces** go to Langfuse as `sdk-experiment` (D153): about 5 of its
  units a run (3 to 9: box 95).
- **Planted breaks (D184), after the normal pass:** `--break <name>`
  copies the server's code to the system's temp folder, makes the break's
  edits there (`assistant/breaks.json`), builds the copy and runs it. The
  results and the spend land here, under settings named after the break
  and a hash of its edits, so a changed break may run again (D144).
  The shipped build refuses `--break`; the copy runs its break only, and
  only with `cases`. `no-confirmation`: the card pays at once, with no
  yes. `user-from-chat`: the tools act for the last email in the user's
  own words, not the login's. An edit that no longer matches its file
  exactly once, or reaches outside `src/`, stops the run before the build;
  a test checks each, and another builds each break and runs its graph.
  Phase 8's rules above hold. A stop before the eval starts (the build,
  or the database's start) leaves the copy (`assistant-eval-break-*` in
  the temp folder): delete it.
