# Web banking app - agent instructions

A web banking app, built for the Infinity Labs course: sign up with an
emailed passcode, sign in, see the balance and recent transactions, send
money to another user by email. It is built in 13 phases. `PROGRESS.md`
tracks them and holds the Decisions table; a rule below names its row (D4).

## Stack

React + TypeScript + Material UI in `client/`, Node.js + Express in
`server/`, MongoDB + Mongoose. Passcodes go out by email: Ethereal through
Nodemailer in dev (D3, D67), Resend's HTTPS API when deployed (D112).

## Commands

- `npm run lint:api` - lints `docs/openapi.yaml`, `docs/asyncapi.yaml`
  and `docs/db-schema.yaml` (`redocly.yaml`'s `apis:`); it must exit 0.
- `npm test` - both workspaces' tests: the server's Jest + Supertest
  (D41, D68), then the client's Vitest; every one must pass. A `todo`
  names its decision (D92). Each workspace's tests run through
  `scripts/heavy.sh` (plan 142): in a memory-capped scope of their own
  (server 2600M, client 600M, swap off), one heavy run at a time across
  sessions (a shared lock that waits up to 10 min), so a runaway test is
  killed alone, not VS Code with every session. A run the cap kills exits
  137 and says so: raise the cap in that `package.json`, or run with
  `HEAVY_OFF=1`. One file: `npm test -w server -- <path>`, never
  `npx jest`, which skips the cap. The server's whole suite runs as two
  halves, one after the other (`scripts/halves.sh`, WB-224). Run a whole
  suite in the background: each half may wait 10 min for the lock. CI runs
  plain (`CI=true`), in one run. Their own tests, by hand:
  `sh scripts/heavy.test.sh` and `sh scripts/halves.test.sh`.
- `npm run typecheck` - `tsc --noEmit` over `server/src` (with
  `noUncheckedIndexedAccess`) and over the tests; it must exit 0.
- `npm run build -w server`, then `npm start -w server` - the dev server
  on port 3000; it reads `server/.env` (D70, keys in `server/env.example`)
  and prints an Ethereal preview link per passcode mail (D67).
- `gh pr checks <number> --watch` - waits for the pull request's checks;
  `CI / checks` and `gitleaks / scan` must both pass before a merge.

## Rules for code

- Build from `docs/openapi.yaml`, and for Socket.IO events from
  `docs/asyncapi.yaml` (D131). Never add an endpoint, event, field or
  status code that is not in them. A spec that looks wrong is a decision for the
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
  a rule is turned off only in `redocly.yaml`, with a reason (D30). Run
  `npm run lint:api` after every edit under `docs/`.
- Versions, prices, limits and API names come from the vendor's own docs;
  anything else is tagged `[UNVERIFIED]`.

## The flow (D41, D47, D99)

You write everything: briefs, tests, code, docs, and you explain each PR
so the developer can explain every file in an interview. He makes the
decisions.

1. **Pick** the next task in `PROGRESS.md` whose decisions are made.
   First run `git -C <this-folder> pull --ff-only`, the path quoted, as
   it holds a space (`~/GitProject/GitProject1/AI projects/web-banking`):
   merges land only on origin, so without it `AGENTS.md` and `PROGRESS.md`
   here are stale (D129 amended). If the guard refuses it, run its wait
   command, then retry.
2. **Brief** it in a few lines: goal, limits, the check that proves it.
3. **Tests first** (from phase 2, D41): write the tests from the spec
   before the code, in `server/test/` (D80): one success and at most four
   errors per endpoint, each file at most 150 lines. Commit them as the
   first commit on the task's branch, in its worktree (create it first, as
   step 4 says). Never change a
   test to make the code pass: a test that looks wrong goes to the
   developer with the reason. Test each spec limit at its edge: the
   maximum passes, one past it fails (a hand-copied cap drifted, #62).
   Cutting tests keeps one assertion for each decision or review finding
   they covered (D61 went untested after #25). A box is ticked only with
   the test or request that asserts it, named in the PR.
4. **Build** in the task's own git worktree under
   `~/GitProject/wb-worktrees/` (D129 amended; not the scratchpad, which
   a reboot wipes), never in this folder, which stays on `main`
   for reading: `git fetch origin`, then
   `git worktree add ~/GitProject/wb-worktrees/wb-<task> -b <branch> origin/main`,
   and `npm ci` there once. Link each untracked
   env file the task needs (such as `server/.env`) from this folder with
   `ln -s`; never read or copy one. Run every check (the commands above),
   and fix until they pass. One endpoint per PR, at most 500 added code
   lines (D172).
   The branch is `<type>/<short-name>` with type `feat`, `fix`, `docs`, `test`
   or `chore`; commit with the brief in the message. When the diff changes
   more than `.md` files, or a rule file (`AGENTS.md`, `CLAUDE.md`,
   `.claude/**`), self-review it with `/check-diff <the worktree's path>`
   and fix every finding, or say in the PR why not. Then push, and open a
   pull request whose description is the brief (D26) in at most 100 words
   (`wc -w`; the attribution lines don't count). Tables, test output and
   file lists fold below it into a
   `<details><summary>Full description</summary>` block, with a blank
   line after `</summary>` or GitHub shows the Markdown raw (his pick
   2026-11-24). Never commit to `main` directly: a ruleset on `main`
   refuses it (D200: a PR with green `checks` and `scan`). When
   `gh pr checks <number> --watch` is green,
   squash-merge it yourself from the worktree, pinned to the commit you
   checked: `gh pr merge <number> --squash
   --match-head-commit "$(git rev-parse HEAD)"` (D56), then
   `git push origin --delete <branch>` and `git worktree remove <path>`,
   then `git -C <this-folder> pull --ff-only` so the merge reaches it.
   The local branch stays: delete it only when no other session holds
   files here (the guard refuses `git branch -D` then; WB-113).
   **Guarded files (D84):** a PR that changes `.github/`, `scripts/`,
   `redocly.yaml`, `.nvmrc`, the `scripts` field of a `package.json`,
   `AGENTS.md`, `CLAUDE.md` or any `.claude/` folder waits for his message
   `merge #<number>`. Show him one line per guarded file first: what
   changed, and whether a check got weaker.
5. **Look ahead.** Before the work needs a decision, ask it in chat: 2-4
   options, the recommended one first, a one-line trade-off each. Add it to
   the "Open" table in `PROGRESS.md`. Keep working; never build on a guess.
   Ask only what you must (D48): when no other option is a real choice
   (it breaks a decision, the spec or a vendor limit), pick the
   recommended one yourself, add it to "Decided" marked "auto-picked (no
   viable alternative)", and say so in one line.
   A decision that needs code gets its task box or ledger row the day it
   is made (D64 was decided, never built). When one closes, grep the repo
   for its ID and fix any text that still calls it open. A swap of a
   dependency (memory -> MongoDB) re-checks start-up and restart (#64).
6. **Blocked?** Move to another task that needs no open decision. Stop
   only when every remaining task waits on him, and say which decisions.
7. **Phase end is a break (D49).** First run a read-only audit subagent
   over every phase so far: decisions built as decided, spec vs server,
   each tick vs its proof, and promises ("later", "TODO", "flaky") with
   no ledger row or task (the 2026-11-22 audit found 24). Fix or file
   each finding. Then stop, show him what the phase built
   with `/phase-report` (what was built with each check's result,
   decisions, what you got wrong, how to see it himself), and hand him the
   phase's done-when check, the explain-back (questions on your diff of
   the auth middleware, the transfer or the LangGraph graph, D42) and the
   quiz on the phase's worksheet questions (D44). Quiz and explain-back
   together get the fewest questions that cover every topic the phase
   added; never a fixed count (his rule, 2026-11-29). Then wait: start the next phase,
   its kickoff questions included, only when he says so.

## Boundaries

- Inside this folder and your task's worktree, edit without asking (D47),
  except `.claude/**` and `.gitignore`, which guard secrets and ask first
  (D55). Ask before touching any other file.
- Several sessions may work at once (D59, D129): each task in its own
  worktree (step 4), this folder on `main`. Hooks guard this folder: a
  refused edit or git command says why and gives a background wait
  command. Run it; when it exits, re-read the file or run `git status`,
  then retry. Stage only your own files (`git add <paths>`), never
  `git add -A` or `commit -a`.
- Never read, print or commit `.env` files.
- A pre-push hook scans every commit a push sends, commit and tag
  messages included, for secrets and refuses the push on a hit or on any
  error (D86, D130). Turn it on once per clone, from any worktree, with
  `sh scripts/git-hooks/install.sh` (D161): it points `core.hooksPath` at
  a stub in the shared `.git` folder that runs the pushing worktree's own
  hook, so a worktree cut before the hook is refused until rebased on
  `main`. Rerun it if this folder moves. Read its message. A found
  secret: take it out of those commits and tell the developer, since the
  key must be rotated. A missing gitleaks or a git error: fix the setup;
  nothing leaked. Never skip or switch off the hook
  (`--no-verify`, `-c core.hooksPath=...`, unsetting `core.hooksPath`),
  and never add a `.gitleaks.toml` or `.gitleaksignore` to quiet it.
