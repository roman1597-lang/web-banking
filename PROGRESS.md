# Web Banking Application - progress

Infinity Labs exercise, built with AI on purpose; spec `banks.docx.pdf`.
The AI writes and explains each PR; you decide and run each phase-end
check (D99). Tick a box when its check passes. Plans for phases 7-13:
`docs/phases.md`. D1-D98, the worksheet questions: `docs/archive/progress-2026-11-17.md`;
D15-D17, D100-D111: `docs/archive/decisions-phase3-4.md`. One row per session: `docs/session-log.md`.

## Status

| # | Phase | Done | Mkt |
|---|---|---|---|
| 1 | REST API spec + sequence diagrams | 2026-11-14 | core |
| 2 | Backend in memory (Express, JWT) | 2026-11-18 | core |
| 3 | MongoDB schema + Mongoose | 2026-11-21 | core |
| 4 | Figma: 5 pages | 2026-11-22 | low |
| 5 | Frontend (React, TS, MUI) | 2026-11-24 | core |
| 6 | Deploy BE/FE | 2026-11-28 | core |
| 7 | Transfer notifications (Socket.IO) | | core |
| 8 | Customer-service chatbot | | core |
| 9 | AI banking assistant (LangGraph) | | core |
| 10 | Backend in Docker | | core |
| 11 | Video call (Jitsi) | | low |
| 12 | Backend tests | | core |
| 13 | Frontend tests (Playwright, D8) | | core |

Run order (D77): 1, 2, 3 (4 beside it), 5 + 13, 10 + 6, 7, 8, 9, 12 + 13's leftovers, 11.

## Decisions

**D99 (2026-11-17, WB-45):** files <=150 lines of code (comments not
counted, 2026-11-18); per endpoint 1 success + <=4 error tests (exception, his Q1 a 2026-11-26: `POST /transfers` + D125's 2 in `demo-transfers.test.ts`); CI + gitleaks,
a 67-line pre-push hook (D130); no test-writer or reviewer agents; 1 endpoint per
PR, <=300 added code lines; this file <=100 lines; a 10-line card per PR (`docs/interview.md`; none owed for PRs merged before 2026-11-22, his pick);
a phase quiz in `exports/`, sized to the phase (his ask 2026-11-19: phase 3 has 6). Replaces D38/D46 and D58.

**Phase 5 kickoff (2026-11-22; D8, D64, D104-D111 archived):** D7 on Render;
`cors` for `APP_ORIGIN` only; a foreign `Origin` on a POST gets 403. D126: one
origin, `https://web-banking-app.onrender.com`, its `/api/*` rewrite reaches
the API (dynv6 gets blocked). D127 Render Free, pinger later.

**2026-11-25, phase 6 kickoff (`exports/159`; his picks):** D112 Resend; it
refused the dynv6 domain, so (his Q1 c) its test sender `onboarding@resend.dev`
mails only his Resend address: one deployed account signs up. D124 no domain
bought (his answer, `exports/160`): visitors use D126's address. D123 the
receiver is made verified by `admin/add-receiver-cli.ts` (an exception
to D98). D113 the deployed E2E logs in as him, password in a git-ignored
file. D114 Atlas: a prod-only database and user, open only to his home IP and
Render's Frankfurt ranges. D115 Render deploys "After CI Checks Pass"; CI also
on push to `main`. Auto-picked (no viable alternative): D116 Dockerfile at the
repo root; D119 trust Render's proxy ranges (WB-112, #147); D120 production
refuses `COOKIE_SECURE` other than true (WB-43). Auto-picked (low): D117
previews off; D118 cold start accepted; D121 the health route, spec first; D122
`node:26-slim`, multi-stage, `node`; D54 MIT.

**D129, D130 (2026-11-26, fix wave 9, `exports/164`): auto-picked (on his delegation, 2026-11-26).** D129 each task in its
own scratchpad worktree; this folder stays on `main`; merges drop `--delete-branch` (D59's shared tree only for reading). D130
pre-push and CI also scan commit and tag messages; the hook fails closed on gitleaks errors and stale `origin/*` refs.

Open, each decided at its kickoff; options refreshed 2026-11-26 in `docs/phases.md` (★ = recommended):

| # | Decision | Before |
|---|---|---|
| D18 | One chat or two: ★ one, phase 9 replaces 8 / two | 8 |
| D19 | LLM data and traces: ★ own data, Langfuse Cloud / self-hosted | 8 |
| D20 | OpenAI model: ★ cheapest that passes the evals / strongest | 8 |
| D21 | Video: ★ JaaS / self-hosted Jitsi | 11 |

**D10 limits** (read them; never guess one): passcode expires in 5 minutes, 5
tries, resend after 60 s, stored hashed (D89). Login: 5 failures per email and
20 per IP per 15 minutes, then 429. Amount: more than 0, whole agorot, at most
the balance; no transfer to yourself. Starting balance: random, ₪1,000-10,000 in
whole shekels (D90). Recent transactions: last 10, newest first. An unverified
user cannot log in or receive money; signing up again resends the code. Demo
(D125): 20 per IP per hour; ends after 24 h.

## Requirements (API: Postman passes; Test: a test covers it; UI: the E2E checks it in Chrome, or only the parts named)

| Req | What | Endpoint | API | Test | UI |
|---|---|---|---|---|---|
| 1a-c | Sign up; same email 409; formats 400 | `POST /auth/signup` | [x] | [x] | 1a |
| 2a | 6-digit passcode by email | signup, `POST /auth/passcode/resend` | [ ] | [x] | [ ] |
| 2b-c | Right passcode logs in; wrong 401, 429 | `POST /auth/verify` | [x] | [x] | [ ] |
| 3a | Dashboard only when logged in | `GET /account` 401 | [x] | [x] | [x] |
| 3b-c | Random balance; last 10 transactions | `GET /account` 200 | [ ] | 3b (10 newest: WB-65) | 3b, newest row |
| 3d | Sign out clears both cookies | `POST /auth/logout` 204 | [ ] | [x] | [x] |
| 4a-b | Log in; wrong 401, unverified 403, 429 | `POST /auth/login` | [x] | [x] | 4a |
| 5a-c | Send by email; 422 rules; signed amounts | `POST /transfers` 201 | [x] | [x] | 5a, 5c |
| 6a | Renew the login | `POST /auth/refresh` 204 | [ ] | [x] | [ ] |
| 6b | Resend, not within 60 s | `POST /auth/passcode/resend` | [ ] | [x] | [ ] |

## Phase 6 - Deploy, phase 10's image first (phase 5's list: `git show 4bbc14a:PROGRESS.md`; open there: WB-74, WB-87)

- [x] `exports/159`, kickoff D112-D123 + D54 (2026-11-25); config: trust proxy (D119), forced Secure cookies (D120) (#121: `proxy.test.ts`, `config.test.ts`)
- [x] `GET /api/health` (D121, #122: `health.test.ts`); Docker image (D116, D122, #123), 2026-11-25: `docker build` exit 0, user `node`, no `.env` inside; production boot 200 on `/api/health`, refuses `COOKIE_SECURE=false`; Postman: its 13 requests ran against it, 9 assertions in 5 of them (WB-66), in dev mode for the seeds (D98)
- [x] CI on push to `main` (D115, #124: CI + gitleaks passed on `main` for 1ce1299 and 863f86a); Resend mailer (D112, #127; the app's sign-up mail delivered 2026-11-25); receiver script (D123, `admin-receiver.test.ts`); MIT (D54, #125); D128 (his Q1 a, 2026-11-26, WB-117): an address Resend refuses gets sign-up's 422 `EMAIL_UNDELIVERABLE`, not 500; resend keeps 500, as its 204 hides accounts (tests: `signup`, `mailer-resend`, `Registration`); live 2026-11-26: `sender3@example.com` -> 422 `EMAIL_UNDELIVERABLE`.
- [x] Hosts (`docs/deploy.md`): Atlas (D114), Render API + static site (D7), one origin on `onrender.com` (D126), live 2026-11-25 (#144, #154); his deployed account, signed up by hand with the mailed passcode (D113), runs the deployed E2E (D118): x2 2026-11-26 10:23 UTC, again 13:19 UTC on `6ca7027` (1 passed; the sign-up test skips there, D112); gitleaks over a mirror clone of every ref, diffs and messages (D130): clean 2026-11-26 at `3be5a2b`, 168 refs, 460 commits (repo public, D23: moved to phase 11, his ask 2026-11-26)
- [x] D125 Try the demo (his picks 2026-11-25, WB-111): a new demo account per click, sending only to demo accounts (tests: #148 `demo-transfers`, #149 `demo`, #150 `Demo.test.tsx`); deployed 2026-11-26, a fresh Playwright profile: demo -> dashboard -> transfer x2 (₪4,838.00 -> ₪4,822.50), a real receiver refused

**Done when:** sign up -> passcode -> dashboard -> transfer works on the deployed site; phase 5's E2E passes against it; Postman passes against the container (phase 10); no secret in any ref's history. **Watch AI for:** CORS `*`; `.env` or a secret in the image or repo; the process as root; `trust proxy` = true. **Break:** explain-back (D42) + the quiz on `exports/159`. Taken 2026-11-26 to 2026-11-28 (`exports/165`): E1-E2 and Q1-Q4 answered, each partly right; the misses were the platform layer (listen address, cross-site cookies, first-match rewrites, which CI ran on the merged commit). Closed on his "looks good" (2026-11-28).
