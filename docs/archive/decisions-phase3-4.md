# Decisions made at the phase 3 and 4 kickoffs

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
