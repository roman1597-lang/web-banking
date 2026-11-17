# Web banking app - agent instructions

A web banking app, built for the Infinity Labs course: sign up with an
emailed passcode, sign in, see the balance and recent transactions, send
money to another user by email. It is built in 13 phases. `PROGRESS.md`
tracks them and holds the Decisions table; a rule below names its row (D4).

## Stack

React + TypeScript + Material UI in `client/`, Node.js + Express in
`server/`, MongoDB + Mongoose. Passcodes go out by email (Nodemailer, D3).

## Commands

- `npm run lint:api` - lints `docs/openapi.yaml`; it must exit 0.
- `npm run check:map` - every requirement row in `PROGRESS.md` maps to
  the spec, and every operation to a row.
- `npm run check:diagrams` - `docs/sequence-diagrams.md` matches the
  spec: every call and status exists, and every status and error code is
  drawn.
- `npm run check:postman` - the collection in `postman/` has one request per
  spec operation and no header auth (D5, D33).
- `npm run test:postman` - runs the collection in `postman/` with the Postman
  CLI against the dev server on localhost:3000 (start it first, see the build
  entry below; the seed users need D98's env vars). It fails on a refused
  connection or a failed assertion. Only the "Error cases" folder has
  assertions yet, so an exit 0 does not prove the other routes; until
  every route exists, expect failures (D60, D98).
  Extra CLI options go after `--`, e.g. `-- --env-var key=value`.
- `npm test` - the server's Jest + Supertest tests (D41, D68); every one
  must pass. A `todo` names its decision (D92).
- `npm run typecheck` - `tsc --noEmit` over `server/src` (with
  `noUncheckedIndexedAccess`) and over the tests; it must exit 0.
- `npm run build -w server`, then `npm start -w server` - the dev server
  on port 3000; it reads `server/.env` (D70, keys in `server/env.example`)
  and prints an Ethereal preview link per passcode mail (D67).
- `bash scripts/test-pre-push.sh` - real pushes into throwaway remotes,
  in parallel (about 5 s), show the pre-push secret check refuses each
  known bypass; it must print `all <N> cases passed` (D86).
- `python3 -I scripts/mutate-pre-push.py` - breaks the pre-push hook one
  defence at a time and runs the tests on each copy; it must print
  `all <N> breaks caught` (about 3 minutes). Run it after any change to
  the hook or its tests, and add a break for each new defence (D86).
- The merge gate (D56, D79, D84), always main's copy, so a pull request
  cannot edit the gate it is judged by:
  `git fetch -q origin main && git show origin/main:scripts/merge-gate.py | python3 -I - <pr-number>`.
  It waits for the pull request's checks, then exits 0 only when the PR's
  head is your local `HEAD`, every check on it passed, and both
  `CI / checks` and `gitleaks / scan` are among them. Exit 3: the PR
  changes what CI runs or how it is judged (`.github/`, `scripts/`,
  `redocly.yaml`, `.nvmrc`, gitleaks settings, the `scripts` field of a
  `package.json`) or the AI's own rules at any depth (`AGENTS.md`,
  `CLAUDE.md`, `CLAUDE.local.md`, `.mcp.json`, any `.claude/` folder); a
  rename counts under both paths. The developer reviews it (step 4).

## Rules for code

- Build from `docs/openapi.yaml`. Never add an endpoint, field or status
  code that is not in it. A spec that looks wrong is a decision for the
  developer (see "The flow").
- Money is integer agorot everywhere (`amountAgorot: 1050` = ₪10.50),
  never a float (D4).
- Login uses httpOnly cookies: a short access token and a refresh token,
  with `SameSite=Lax` set explicitly. No state change on GET (D5).
- Every error is JSON `{ code, message, details? }` with the right HTTP
  status, sent from one Express error handler (D9, D29).
- Limits (passcode, login attempts, amounts, starting balance): the D10
  table in `PROGRESS.md`. Read it; never guess a limit.
- A lint error is fixed in the spec. Never run `--generate-ignore-file`;
  a rule is turned off only in `redocly.yaml`, with a reason (D30). A hook
  runs the lint after every edit under `docs/` and shows you the result.
- Versions, prices, limits and API names come from the vendor's own docs;
  anything else is tagged `[UNVERIFIED]`.

## The flow (D38, D41, D46, D47)

You write everything: briefs, tests, code, docs. The developer makes the
decisions. He thinks while you keep writing.

1. **Pick** the next task in `PROGRESS.md` whose decisions are made.
2. **Brief** it in a few lines: goal, limits, the check that proves it.
3. **Tests first** (from phase 2, D41): give the brief to the
   `test-writer` subagent (`GitProject/.claude/agents/`, D73). It writes
   the tests from the spec alone, in `server/test/` (D80); a hook keeps it
   out of the code, so the tests cannot copy a bug. Commit them as the
   first commit on the task's branch (step 4 names it). Never change a
   test to make the code pass: a test that looks wrong goes back to the
   test-writer with the reason, or to the developer when the spec is
   unclear.
4. **Build**, run every check (the commands above, the tests), and fix
   until they pass. Then commit the task on its own branch,
   `<type>/<short-name>` with type `feat`, `fix`, `docs`, `test` or
   `chore`, with the brief in the message. Before you push, give the
   branch to the `reviewer` subagent (D58); fix each finding in a new
   commit and run it again until it says `ready to merge`. Push it and open a pull request
   whose description is the brief (D26). Never commit to `main` directly:
   GitHub cannot block it on this private repo. When every check passes,
   CI included (the merge gate under Commands exits 0, D79), and
   `gh pr view` shows `mergeStateStatus` CLEAN (GitHub needs a moment
   after a push), squash-merge it yourself, pinned to the commit the gate
   checked: `gh pr merge <number> --squash --delete-branch
   --match-head-commit "$(git rev-parse HEAD)"` (D56). He reviews the
   merged PRs at the phase break.
   **Gate exit 3 (guarded files, D84):** run the `reviewer` again on a
   second model (`sonnet`), then show him one card per guarded file: what
   changed, each check stronger, weaker or the same, and the run that
   proves it, plus both verdicts. Merge only after his message
   `merge #<number>`: rerun the gate with `--developer-ok`, then merge as
   above. Never pass `--developer-ok` on your own.
5. **Look ahead.** Before the work needs a decision, ask it in chat: 2-4
   options, the recommended one first, a one-line trade-off each. Add it to
   the "Open" table in `PROGRESS.md`. Keep working; never build on a guess.
   Ask only what you must (D48): when no other option is a real choice
   (it breaks a decision, the spec or a vendor limit), pick the
   recommended one yourself, add it to "Decided" marked "auto: no viable
   alternative", and say so in one line.
6. **Blocked?** Move to another task that needs no open decision. Stop
   only when every remaining task waits on him, and say which decisions.
7. **Phase end is a break (D49).** Stop, show him what the phase built
   with `/phase-report` (what was built with each check's result,
   decisions, what you got wrong, how to see it himself), and hand him the
   phase's done-when check, the explain-back (3 questions on your diff of the auth
   middleware, the transfer or the LangGraph graph, D42) and the quiz on
   the phase's worksheet questions (D44). Then wait: start the next phase,
   its kickoff questions included, only when he says so.

## Boundaries

- Inside this folder, edit without asking (D47), except `.claude/**` and
  `.gitignore`, which guard secrets and ask first (D55). Ask before
  touching any file outside it.
- Several sessions may work in this folder at once (D59). Hooks guard
  it: a refused edit or git command says why and gives a background
  wait command. Run it; when it exits, re-read the file or run
  `git status`, then retry. Stage only your own files
  (`git add <paths>`), never `git add -A` or `commit -a`.
- Never read, print or commit `.env` files.
- A pre-push hook scans every commit a push sends for secrets and refuses
  the push on a hit or on any error (D86; on with
  `git config core.hooksPath scripts/git-hooks`). Read its message. A
  found secret: take it out of those commits and tell the developer,
  since the key must be rotated. A missing or wrong gitleaks, or a git
  error: fix the setup; nothing leaked. Never skip or switch off the hook
  (`--no-verify`, `-c core.hooksPath=...`, unsetting `core.hooksPath`),
  and never add a `.gitleaks.toml` or `.gitleaksignore` to quiet it.
