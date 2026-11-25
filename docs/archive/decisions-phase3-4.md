# Decisions made at the phase 3, 4 and 5 kickoffs

Moved from `PROGRESS.md` on 2026-11-22 to keep it under 100 lines (D99).
All are built except D102 (the `mongodb` MCP), a phase-5 task in `PROGRESS.md`.

**D16 (2026-11-18):** dev DB = Atlas free cluster (string in `server/.env`);
tests = in-memory replica set, never Atlas (transactions need a replica set).

**2026-11-18:** D15 transfers = own collection, one transaction each. D100
tests on Mongo only, a database per Jest worker; `memory.ts` goes. D101
login counters + refresh tokens in Mongo, TTL for cleanup only. Auto-picked:
integer-checked `Number` (D4), `withTransaction`, no passcode TTL (it is
inside the account), code in `server/src/store/mongo/`.

**2026-11-21, phase 4:** D17 free Figma Starter: the agent draws SVGs in
`docs/design/`, you import them (no Education; write tools need a paid seat).
D102 `mongodb` MCP (D43) -> phase 5. D103 loading, empty, error states.

## Phase 5 kickoff (2026-11-22)

Moved from `PROGRESS.md` on 2026-11-25 (D99 cap). D102 and the hand check
stay open there (WB-74, WB-87).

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
