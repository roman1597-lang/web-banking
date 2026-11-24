# Web Banking Application - progress

Infinity Labs exercise, built with AI on purpose; spec `banks.docx.pdf`.
The AI writes and explains each PR; you decide and run each phase-end
check (D99). Tick a box when its check passes. D1-D98, phases 3-13 and the
worksheet questions: `docs/archive/progress-2026-11-17.md`; D15-D17,
D100-D103: `docs/archive/decisions-phase3-4.md`.

## Status

| # | Phase | Done | Mkt |
|---|---|---|---|
| 1 | REST API spec + sequence diagrams | 2026-11-14 | core |
| 2 | Backend in memory (Express, JWT) | 2026-11-18 | core |
| 3 | MongoDB schema + Mongoose | 2026-11-21 | core |
| 4 | Figma: 5 pages | 2026-11-22 | low |
| 5 | Frontend (React, TS, MUI) | 2026-11-24 | core |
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
PR, <=300 added code lines; this file <=100 lines; a 10-line card per PR (`docs/interview.md`; none owed for PRs merged before 2026-11-22, his pick);
a phase quiz in `exports/`, sized to the phase (his ask 2026-11-19: phase 3 has 6). Replaces D38/D46 and D58.

**2026-11-22, phase 5 kickoff (his picks):** D7 (reopened, `exports/123`):
client on Vercel at `app.<domain>`, API on Render at `api.<domain>`: one
site, so the Lax cookies stay; `cors` for `APP_ORIGIN` only; a POST with
another `Origin` gets 403 `FOREIGN_ORIGIN`; domain `rk-ledger.dynv6.net`
(dynv6, `exports/126`; set up in phase 6). D104 Vite SPA, React Router. D105 the client maps field + rule to its own text (WB-56).
D106 types from the spec (openapi-typescript). D64 built now: optional
`Idempotency-Key` on `POST /transfers`; reuse with another body 422
`IDEMPOTENCY_KEY_REUSED`; kept 24 h; Transfer 500 gets Retry with the same
key. D107 a lost sign-up password: the passcode step asks for it. D8
Playwright; D108 E2E logs in as seed users (D98), sign-up stops at the
passcode step; D110 on an in-memory MongoDB. D109 client tests: Vitest
unit tests for logic, in CI; page tests run once per page, not in CI. D111 (2026-11-23, his ask, for fun): an opt-in Y2K parody theme; classic stays the default (`docs/design.md`, section 6).

Open, each decided when its phase starts (★ = recommended):

| # | Decision | Before |
|---|---|---|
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

## Requirements (API: Postman passes; Test: a test covers it; UI: the E2E checks it in Chrome, or only the parts named)

| Req | What | Endpoint | API | Test | UI |
|---|---|---|---|---|---|
| 1a-c | Sign up; same email 409; formats 400 | `POST /auth/signup` | [x] | [x] | 1a |
| 2a | 6-digit passcode by email | signup, `POST /auth/passcode/resend` | [ ] | [x] | [ ] |
| 2b-c | Right passcode logs in; wrong 401, 429 | `POST /auth/verify` | [x] | [x] | [ ] |
| 3a | Dashboard only when logged in | `GET /account` 401 | [x] | [x] | [x] |
| 3b-c | Random balance; last 10 transactions | `GET /account` 200 | [ ] | [x] | 3b, newest row |
| 3d | Sign out clears both cookies | `POST /auth/logout` 204 | [ ] | [x] | [x] |
| 4a-b | Log in; wrong 401, unverified 403, 429 | `POST /auth/login` | [x] | [x] | 4a |
| 5a-c | Send by email; 422 rules; signed amounts | `POST /transfers` 201 | [x] | [x] | 5a, 5c |
| 6a | Renew the login | `POST /auth/refresh` 204 | [ ] | [x] | [ ] |
| 6b | Resend, not within 60 s | `POST /auth/passcode/resend` | [ ] | [x] | [ ] |

## Phase 5 - Frontend, phase 13 last (phase 4's list: `git show b27c13f:PROGRESS.md`)

- [x] Learning file `exports/116` (Part 0 first; also D7, and phase 4's E1-E3)
- [x] Kickoff: D7, D8, D64, D104-D108 (2026-11-22)
- [x] D64 in spec + server (tests first, #68); design.md, transfer.svg get the Retry (#69)
- [x] React + TS + MUI app for the 5 pages (`docs/design/`, #76-#83); Cursor trial moves out (WB-75)
- [x] Protected routes (`RequireLogin.test.tsx`); sign out clears the session (E2E, #84)
- [ ] MCP `playwright` (D43), `mongodb` (D102, read-only): in `~/GitProject/.mcp.json` (2026-11-24); waits for your approval in `claude` and `MONGODB_URI` (WB-74)
- [x] Last (phase 13, D77): D8's E2E path, sign up (to the passcode, D108) -> login -> transfer -> sign out (`client/e2e`, headless x2)

**Done when:** each requirement row works in the browser (UI column; any part it lacks, you check by hand); `tsc --noEmit` is clean; logged out, the
dashboard URL lands on login; E2E passes headless twice. **Watch AI for:** client-only validation;
old MUI or React APIs; a client secret; fixed waits; styling-class selectors; CORS `*` or any origin but `APP_ORIGIN`; a refresh shared only inside one tab (D95: the token is single-use, so two tabs refreshing at once log one out). **Break:**
explain-back = 3 on the diff (D42) + phase 4's E1-E3 (E3 updated for D64) + 1 on D7; the quiz covers `exports/116`.

## Session log

One row per session in `docs/session-log.md`; older rows: the archive.
