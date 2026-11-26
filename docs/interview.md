## `fix/secret-gates`: the secret scans read messages and fail closed; a worktree per task (D129, D130, 2026-11-26)

- **What:** `scripts/git-hooks/pre-push` scans the commits the remote lacks (`remote_sha..local_sha`, or `git ls-remote` for a new branch) and every commit and tag message, with gitleaks' built-in rules only; it refuses a stray `.gitleaks.toml` or `.gitleaksignore`, a gitleaks `ERR` line, or no "N commits scanned" line. CI's history scan adds the messages. `AGENTS.md`: each task in its own scratchpad worktree.
- **"Why not trust gitleaks' exit code?"** 8.30.1 exits 0 with "0 commits scanned" when its own `git log` fails: an empty ref under `refs/remotes`, or a push path with a space ("AI projects").
- **"Why not `--not --remotes`?"** Those refs are a local cache: a branch deleted on GitHub, or `origin` pointed at an empty repo, let commits the target lacks go out unscanned.
- **"Why scan messages apart?"** `gitleaks git` reads only the diffs' added lines; a token pasted into a commit or tag message passed both scans.
- **"Why not match the commit count with `git rev-list --count`?"** gitleaks skips commits with no added lines (empty, delete-only), so a normal push would be refused.
- **"Why a worktree per task?"** In the one shared checkout, the merge's branch deletion switched it to `main` under another session, and two sessions' commits landed on each other's branches.

## `docs/phase7-plan-fixes`: five gaps the phase-7 learning file found (WB-116, 2026-11-26)

- **What:** K2's trade-off corrected (both options reload the account); K4's recovery option names its limits; the service reaches the sockets through a `notifier` in `Deps`; a replayed `Idempotency-Key` never notifies twice; an emit error never turns a moved transfer into a 500; "Log out", the app's own word.
- **"Why did writing the lesson find plan bugs?"** Explaining each step forces the questions a plan skips: who calls whom, and what a retry or a failure does.

## `docs/phases-8-13`: the plans of phases 8-13 fitted to the built app and phase 7's plan (WB-7, WB-65, WB-84, 2026-11-26)

- **What:** each later phase now names the built parts it must reuse (`sendMoney`, D64's key, D81's `Deps`, the Origin check, `heavy.sh`), facts re-read in vendor docs, and the choices left to the developer as "Decisions at kickoff".
- **"Why must the assistant call `sendMoney`?"** It already holds D10, the demo rule and D64; a second path to the money would need all three again.
- **"Why MongoDB for LangGraph's memory?"** Render Free has no disk and may restart at any time, and the spec names MongoDB. Its saver wants the `mongodb` driver 6, Mongoose brings 7: a probe comes first.
- **"What was stale?"** Phase 13's Cypress path had run in phase 5 with Playwright (D8); `gpt-5-nano` shuts down 2026-12-11; OpenAI's Evals API turns read-only 2026-11-30.
- **"What stays open?"** D18-D21 and 14 kickoff questions (K1-K6 in phase 8, K1-K4 in 9, K1-K2 in 11 and 13).

## `docs/phase7-plan`: phase 7 fitted to the built app (WB-116, 2026-11-26)

- **What:** phase 7's plan in `docs/phases.md`, rewritten: 4 kickoff decisions, 10 auto-picks, 8 tasks, a checkable done-when, 8 "Watch AI for" items.
- **"Why `/api/socket.io`?"** The static site forwards only `/api/*` to the API (D126); a socket on the API's own name is another site, so the `Lax` cookie would not ride.
- **"CORS is set up; why another Origin check?"** Browsers apply CORS to `fetch`, not to WebSocket: any page can open a socket and the browser adds its cookies. `allowRequest` is the only guard (cross-site WebSocket hijacking).
- **"Why emit in the service, after the commit?"** A route-level emit would miss phase 9's assistant transfers; an emit before the commit could announce a transfer that rolls back.
- **"What if the socket outlives the login?"** The handshake checks a 15-minute token once (D32); K3 closes the socket at its expiry.

## `docs/phases-live`: live plans for phases 7-13; the repo goes public in phase 11 (D23, WB-116, 2026-11-26)

- **What:** `docs/phases.md` holds the plans of phases 7-13, copied from the frozen archive, so a phase can be fixed before its kickoff; phase 10 is marked built inside phase 6; D23's "repo public" box moves from phase 6 to phase 11.
- **"Why a new file, not PROGRESS.md?"** PROGRESS.md is capped at 100 lines (D99) and is at the cap; it keeps only the phase in progress.
- **"Why move the public repo to the end?"** His ask. The flip needs a fresh full-history scan anyway: a scan covers only the commits that exist when it runs.



## `docs/one-origin`: the site moves to one `onrender.com` origin (D126, D127, WB-109, 2026-11-25)

- **What:** the static site's first rule rewrites `/api/*` to the API's `onrender.com` name; `APP_ORIGIN` is the static site's origin and `VITE_API_BASE_URL` is empty, so the browser talks to one origin. The runbook, Playwright defaults and the spec's server follow.
- **"Why move off the dynv6 names?"** A FortiGuard filter files `*.dynv6.net` under Dynamic DNS and blocks it; `onrender.com` passed the same network.
- **"Why not the two `onrender.com` names, page and API?"** `onrender.com` is on the Public Suffix List, so they are two sites: the `Lax` login cookie would never reach the API.
- **"Is the rewrite safe for logged-in pages?"** Tested: POST bodies and `Origin` pass, and the CDN answers `cf-cache-status: BYPASS`, so no user's answer is cached for another.
- **"What did the move cost?"** One more proxy chain: the per-IP key had to be fixed for it (#147).

## `fix/mail-refused`: a refused mail address is 422, not 500 (D128, WB-117, 2026-11-26)

- **What:** `mailer-resend.ts` reads Resend's error `name`; a 403 or 422 `validation_error` throws `MailRefusedError`, and sign-up turns it into 422 `EMAIL_UNDELIVERABLE`, shown under Email. Other failures stay 500. Both roll back (D93).
- **"Why did sign-up fail?"** Resend's test sender `onboarding@resend.dev` mails only the account owner (403) and refuses reserved domains like `example.com` (422). The log showed `Resend answered 422` three times and `403` once.
- **"Why not map every 4xx?"** Resend answers a bad key with 401 `validation_error`: that is our bug, so it must stay 500.
- **"Why not the same in resend?"** Its 204 never says whether an account exists; a 422 there would.
- **"What does it not fix?"** Only a verified domain of our own lets the site mail anyone.
