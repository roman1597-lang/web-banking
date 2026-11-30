# Web Banking Application - progress

Infinity Labs exercise, built with AI on purpose; spec `banks.docx.pdf`.
The AI writes and explains each PR; you decide and run each phase-end
check (D99). Tick a box when its check passes. Plans for phases 7-13:
`docs/phases.md`. D1-D98, the worksheet questions: `docs/archive/progress-2026-11-17.md`;
D15-D17, D100-D111: `docs/archive/decisions-phase3-4.md`.
D7, D112-D128 (phases 5-6 kickoffs): `docs/archive/decisions-phase5-6.md`. One row per session: `docs/session-log.md`.

## Status

| # | Phase | Done | Mkt |
|---|---|---|---|
| 1 | REST API spec + sequence diagrams | 2026-11-14 | core |
| 2 | Backend in memory (Express, JWT) | 2026-11-18 | core |
| 3 | MongoDB schema + Mongoose | 2026-11-21 | core |
| 4 | Figma: 5 pages | 2026-11-22 | low |
| 5 | Frontend (React, TS, MUI) | 2026-11-24 | core |
| 6 | Deploy BE/FE | 2026-11-28 | core |
| 7 | Transfer notifications (Socket.IO) | 2026-11-29 | core |
| 8 | Customer-service chatbot | | core |
| 9 | AI banking assistant (LangGraph) | | core |
| 10 | Backend in Docker | | core |
| 11 | Video call (Jitsi) | | low |
| 12 | Backend tests | | core |
| 13 | Frontend tests (Playwright, D8) | | core |

Run order (D77): 1, 2, 3 (4 beside it), 5 + 13, 10 + 6, 7, 8, 9, public repo (D137), 12 + 13's leftovers, 11.

## Decisions

**D99 (2026-11-17, WB-45):** files <=150 lines of code (comments not
counted, 2026-11-18); per endpoint 1 success + <=4 error tests (exception, his Q1 a 2026-11-26: `POST /transfers` + D125's 2 in `demo-transfers.test.ts`; `POST /chat` 6, D136); CI + gitleaks,
a 67-line pre-push hook (D130); no test-writer or reviewer agents; 1 endpoint per
PR, <=300 added code lines; this file <=100 lines; a 10-line card per PR (`docs/interview.md`; none owed for PRs merged before 2026-11-22, his pick);
a phase quiz in `exports/`, sized to the phase (his ask 2026-11-19: phase 3 has 6): the fewest questions, explain-back included, that cover the phase's new topics (his rule 2026-11-29). Replaces D38/D46 and D58.

**D129, D130 (2026-11-26, fix wave 9, `exports/164`): auto-picked (on his delegation, 2026-11-26).** D129 each task in its
own scratchpad worktree; this folder stays on `main`; merges drop `--delete-branch` (D59's shared tree only for reading). D130
pre-push and CI also scan commit and tag messages; the hook fails closed on gitleaks errors and stale `origin/*` refs.

**2026-11-28, phase 7 kickoff (`exports/168`; his picks):** D131 the event
contract is an AsyncAPI 3 file, `docs/asyncapi.yaml`, linted through
`redocly.yaml`'s `apis:`; its payload points at the spec's `Transaction`.
D132 `transfer:received` carries the new transaction, signed per viewer.
D133 the server closes a socket at its token's `exp`; the client refreshes
and reconnects. D134 no notice kept: each connect and reconnect reloads
`GET /account`. Auto-picks and reasons: `git show 50fc3da:docs/phases.md`.

**2026-11-30, before phase 8's kickoff (his picks, WB-139; tasks in `docs/phases.md`):** D135 phase 8 sends
OpenAI no account data; phase 9 starts it (narrows D19). D136 `POST /chat` may have 6 error tests (a D99
exception); the LLM adapter is tested on its own. D137 the repo goes public in its own step after phase 9
(was phase 11, D23). D138 the bot says what kind of answer it gave; the eval has repeats, held-out cases and
planted breaks; results are published; Anthropic only in the eval; no RAG, and no LLM judge in phase 8.

Open, each decided at its kickoff; options refreshed 2026-11-26 in `docs/phases.md` (★ = recommended):

| # | Decision | Before |
|---|---|---|
| D18 | One chat or two: ★ one, phase 9 replaces 8 / two | 8 |
| D19 | Traces (data: D135): ★ Langfuse Cloud / self-hosted | 8 |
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

## Phase 7 - Socket.IO notifications (plan, reasons: `git show 50fc3da:docs/phases.md`; phase 6's list: `git show 880af49:PROGRESS.md`)

- [x] Learning file `exports/168`; K1-K4 decided as D131-D134 (2026-11-28)
- [x] D131 contract `docs/asyncapi.yaml` (2026-11-28): `redocly.yaml` lists it, `AGENTS.md`'s spec rule names it; `npm run lint:api` exit 0, and 1 on a broken `$ref` or a bad `action`; D54's MIT in all three specs, `info-license` on (WB-128)
- [x] The unexplained transfer-test failure (1 in 9 runs, WB-65 item 14): 20 runs of the transfer tests before the emit lands. 2026-11-28 on `ef4f438`: 20/20 runs of the 5 transfer files (16 tests), 5/5 full server runs (89); not reproduced
- [x] Server: an `http.Server` in `server.ts` (D81), path `/api/socket.io` (D126), the access cookie checked with `requireLogin`'s `jwtVerify` options, `allowRequest` refuses a foreign `Origin`, one room per account, a `notifier` in `Deps`. Handshake tests: a cookie connects and a notice reaches its account; no cookie, a bad or expired token, a foreign `Origin` refused. `server/test/sockets.test.ts`, 4 tests; each fails on a planted break (`io.emit`, any Origin, no login check, the system clock)
- [x] Transport check on the deploy right after the server PR (a Node `socket.io-client` script after a demo login, the site's `Origin`), recorded in `docs/deploy.md` step 7 (2026-11-28): long-polling, about 1 s to connect; the rewrite answers WebSocket with 502
- [x] The emit in the transfer service after the commit, new transfers only (D64); D133's close at `exp` (the handshake's 4th error test). `transfer:received` tests: both parties get their signed view (D132); the marker test (D78); a replay and a rollback send nothing; a failed emit keeps the 201. `server/test/notices.test.ts` (5) + the close test in `sockets.test.ts`; each of 5 planted breaks fails a test (2026-11-29)
- [x] Client: one socket per tab from a provider above the routes, closed on Log out; a toast "₪X from <email>"; the account reloads on each event and reconnect (D134); the Vite proxy gets `ws: true`; Vitest with a fake socket (toast, reload, closed on Log out and unmount): `client/src/api/notices.test.ts` (6), 4 planted breaks caught; the touched pages' tests pass by hand (26, D109) (2026-11-29). Cursor trial (WB-75): postponed (his Q2 b, 2026-11-28)
- [x] Two-user E2E (Playwright, two browser contexts, A sends, B's page shows it with no reload): on dev, and on the deploy with two demo accounts (D125). `client/e2e/notices.spec.ts`: local 3/3 twice, deployed 1/1 twice on `8981f0c` (2026-11-29); its first run found the toast blanking the page (fixed in #175)
- [x] `docs/deploy.md` step 7: the transport, and Render Free's sleep (15 minutes with no HTTP request or WebSocket message); a deploy closes every socket, the client reconnects

**Done when:** on the deployed site, two users in two browsers: a transfer in one shows in the other within 5 s, with no reload; a third user's socket gets nothing; a handshake with no cookie or a foreign `Origin` is refused; after Log out the tab's socket is closed; the two-user E2E passes twice in a row. **Watch AI for:** sockets with no authentication; a room joined by a name the client sends; `io.emit` instead of `io.to(room)`; Socket.IO's `cors` option taken as security; an emit before the commit; `transports: ['websocket']` with no fallback; a `useEffect` with no cleanup (duplicate toasts, leaked sockets); a socket that outlives its token. **Break:** explain-back (D42) on the socket auth middleware and the emit, and the quiz.
