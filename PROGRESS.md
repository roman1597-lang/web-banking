# Web Banking Application - progress

Infinity Labs exercise, built with AI on purpose; spec `banks.docx.pdf`.
The AI writes and explains each PR; you decide and run each phase-end
check (D99). Tick a box when its check passes. D1-D98, phases 3-13 and the
worksheet questions: `docs/archive/progress-2026-11-17.md`.

## Status

| # | Phase | Done | Mkt |
|---|---|---|---|
| 1 | REST API spec + sequence diagrams | 2026-11-14 | core |
| 2 | Backend in memory (Express, JWT) | 2026-11-18 | core |
| 3 | MongoDB schema + Mongoose | | core |
| 4 | Figma: 5 pages | | low |
| 5 | Frontend (React, TS, MUI) | | core |
| 6 | Deploy BE/FE | | core |
| 7 | Transfer notifications (Socket.IO) | | core |
| 8 | Customer-service chatbot | | core |
| 9 | AI banking assistant (LangGraph) | | core |
| 10 | Backend in Docker | | core |
| 11 | Video call (Jitsi) | | low |
| 12 | Backend tests | | core |
| 13 | Frontend tests (Cypress) | | core |

Run order (D77): 1, 2, 3 (4 beside it), 5 + 13, 10 + 6, 7, 8, 9, 12, 11.

## Decisions

**D99 (2026-11-17, WB-45):** files <=150 lines of code (comments not
counted, 2026-11-18); per endpoint 1 success + <=4 error tests; CI + gitleaks,
21-line pre-push hook; no test-writer or reviewer agents; 1 endpoint per
PR, <=300 added code lines; this file <=100 lines; a 10-line card per PR (`docs/interview.md`);
a 10-question phase quiz in `exports/`. Replaces D38/D46 and D58.

**D16 (2026-11-18):** dev DB = Atlas free cluster (string in `server/.env`);
tests = in-memory replica set, never Atlas (transactions need a replica set).

Open, each decided when its phase starts (★ = recommended):

| # | Decision | Before |
|---|---|---|
| D15 | Transactions: ★ own collection / array in each user | 3 |
| D17 | Figma plan for MCP: ★ Education / free Starter | 4 |
| D8 | E2E tool: ★ Cypress + one Playwright trial / Playwright | 5 |
| D7 | Hosting: ★ one Render service / Vercel + Render / paid | 6 |
| D54 | License: ★ MIT / none | 6 |
| D18 | One chat or two: ★ one, phase 9 replaces 8 / two | 8 |
| D19 | LLM data and traces: ★ own data, Langfuse Cloud / self-hosted | 8 |
| D20 | OpenAI model: ★ cheapest that passes the evals / strongest | 8 |
| D21 | Video: ★ JaaS / self-hosted Jitsi | 11 |

**D10 limits** (read them; never guess one): passcode expires in 5
minutes, 5 tries, resend after 60 s, stored hashed (D89). Login: 5
failures per email and 20 per IP per 15 minutes, then 429. Amount: more
than 0, whole agorot, at most the balance; no transfer to yourself.
Starting balance: random, ₪1,000-10,000 in whole shekels (D90). Recent
transactions: last 10, newest first. An unverified user cannot log in or
receive money; signing up again resends the code.

## Requirements (API: Postman passes; Test: a test covers it)

| Req | What | Endpoint | API | Test |
|---|---|---|---|---|
| 1a-c | Sign up; same email 409; formats 400 | `POST /auth/signup` | [x] | [x] |
| 2a | 6-digit passcode by email | signup, `POST /auth/passcode/resend` | [ ] | [x] |
| 2b-c | Right passcode logs in; wrong 401, 429 | `POST /auth/verify` | [x] | [x] |
| 3a | Dashboard only when logged in | `GET /account` 401 | [x] | [x] |
| 3b-c | Random balance; last 10 transactions | `GET /account` 200 | [ ] | [x] |
| 3d | Sign out clears both cookies | `POST /auth/logout` 204 | [ ] | [x] |
| 4a-b | Log in; wrong 401, unverified 403, 429 | `POST /auth/login` | [x] | [x] |
| 5a-c | Send by email; 422 rules; signed amounts | `POST /transfers` 201 | [x] | [x] |
| 6a | Renew the login | `POST /auth/refresh` 204 | [ ] | [x] |
| 6b | Resend, not within 60 s | `POST /auth/passcode/resend` | [ ] | [x] |

## Phase 2 - Backend in memory

- [x] CI and gitleaks (D79, slimmed by D99); Express app, data in memory (D66, D81)
- [x] Sign-up, verify, resend (16 tests after WB-45 PR 1)
- [x] Login with dev seed users (D98), refresh, logout, account, transfers: one PR each (#28-#33)
- [x] JWT checked on protected routes, algorithm pinned (D94), 2026-11-17
- [x] `/security-review` on #32 and #33 (no findings; one hardening fix); `security-guidance` on for them, then off (D72)
- [x] Postman runner, "Error cases" folder: 5/5 requests, 9/9 assertions, twice (2026-11-17)
- [x] Phase quiz `exports/102`, learning file `exports/97` rebuilt from it (WB-45 task 4, 2026-11-18)

**Done when:** the tests and the Postman runner pass, errors included
(duplicate email, wrong passcode, missing token, low balance).

**Watch AI for:** a token sent as a header, not a cookie (D5); plain-text
passwords or a logged secret; `Math.random` for a passcode; a negative,
zero or non-integer amount; an `await` between the balance check and the
debit; any CORS (one site, D5); `err.stack` in a 500; a JWT checked
without a pinned algorithm; a refresh token that works twice (D32); a
cookie without `httpOnly` and `SameSite=Lax`; a CI step skipped or a
secret check switched off; `Date.now()` instead of `clock` (D81).

## Session log

One row per session in `docs/session-log.md`; rows before WB-45 PR 2 are
in the archive.
