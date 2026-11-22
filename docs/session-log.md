# Session log

One row per session (from WB-45 PR 2, 2026-11-17; older rows:
`archive/progress-2026-11-17.md`). "AI got wrong" and "Caught by" are the
interview evidence: fill them even when the answer is "nothing".

| Date | Task | AI got wrong | Caught by |
|---|---|---|---|
| 2026-11-17 | WB-45 PR 2 (#26): only CI and gitleaks kept | nothing found | CI, two hook runs |
| 2026-11-17 | WB-45 PR 3 (#27): this file, D99, D1-D98 archived | my card said `git mv` keeps history as a rename; git saw add + modify | `git diff -C -C` |
| 2026-11-17 | Login (`feat/login`) | nothing found; 2 limits noted: `trust proxy` (phase 6), counter cleanup (phase 3) | self-review |
| 2026-11-17 | Refresh (`feat/refresh`) | nothing found | self-review |
| 2026-11-17 | Logout (`feat/logout`) | nothing found | self-review |
| 2026-11-17 | Seed users (`feat/seed-users`, D98) | an earlier session's low-balance Postman request sent 999999999999 agorot, above the spec's maximum: 400, not 422 | reading the request while wiring the seed |
| 2026-11-17 | Account (#32) and transfers (`feat/transfers`) | a type error in my first middleware draft | `tsc`; the race test was checked by a planted `await` |
| 2026-11-17 | Postman done-when run | an earlier session's cookie clear used the unresolved `{{baseUrl}}` URL, so "Missing token" got 200 | the first Postman CLI run |
| 2026-11-18 | Phase-2 quiz (`exports/102`) and learning file rebuild (`exports/97`) | the race test stays green with a one-tick `await` (red only at 50 ms); the suite is flaky: 1 of 6 clean runs had 2 tests over Jest's 5 s limit | planted mutations, 6 repeat runs |
| 2026-11-18 | Light Argon2 cost in tests (`fix/test-password-cost`, WB-46) | Prettier without a repo config switched files to double quotes and rewrapped untouched lines | `git diff --stat` (137/105 lines for a 3-line fix); reformatted with `--single-quote`, untouched hunks restored |
| 2026-11-18 | Phase 3 kickoff (`docs/phase3-kickoff`): D15, D100, D101 | a 60 s TTL sweep figure stated before reading MongoDB's docs | marked [UNVERIFIED] in chat; checked in the learning-file task |
| 2026-11-18 | Learning file `exports/105`, DB schema (`docs/db-schema.yaml`) | the Argon2 decision cited as D2 (it is D13); merged #43 while gitleaks was still pending (`--watch` returned on the first push's run) | grep of the archive's Decisions; `gh pr checks` re-run after the merge |
| 2026-11-19 | Mongoose + test replica set (`feat/mongoose-store`, D100) | called a `testDatabase.reconnect` helper that did not exist; wrote globalSetup with named exports (Jest needs a default one) | `npm run typecheck`; the hook timeout led to the driver's dynamic `import('os')`, which Jest cannot run: `runtimeAdapters` in tests only |
| 2026-11-19 | Transfers on MongoDB, app and tests on Mongo, `memory.ts` gone, connect at start (`feat/mongo-transfers`, D15) | a ring of transfers as the 50-parallel test: it still passed with the balance guard removed; `MONGODB_URI` missing from the seed test's env; 5 s test timeout too short on a shared mongod | removed the `$gte` guard on purpose: only the refusal test went red, so the test now drains two senders; full runs x5 |
| 2026-11-19 | Login counters + TTL in Mongo, verify in one transaction (`feat/mongo-login-limits`, D101) | first plan deleted give-backs by `{key, at}` (the fake clock never moves, so every attempt shares one `at`); test clock in the real past, so TTL could delete test data | advisor review before coding: delete by `_id`, clock moved to 2100; 1 unexplained transfer-test failure in 9 full runs |
| 2026-11-21 | Phase-3 explain-back and report (`docs/phase3-done`) | explain-back Q1 asked for a race the code does not have: inside the transaction a write conflict reruns the second debit | a scratch run of both versions before he answered; rewritten as E1, cut to E1 + E2 (his pick) |
| 2026-11-21 | Phase 4 prep: pending work (#51), kickoff D17, D102, D103 and spec examples (#52), SVG route (#53) | the kickoff built D17 on the Figma Education plan before checking it was open to you; it was not | your Figma account check; #53 moved D17 to free Starter with SVGs in `docs/design/` |
| 2026-11-21 | Phase 4 frames: `docs/design.md` (#54), Registration, Login, Dashboard, Transfer SVGs (#55-#58) | a doubled "Web Banking" on Transfer (app bar and card); a check rule that put text baselines on the 8 px grid, where banner text cannot sit centred; a planted fault that was itself broken XML, so it tested the parser, not the colour rule | a headless-Chrome render of each board; laying out the banners (rule moved to a 4 px half-step, #55); reading the check's output, then a valid re-plant |
| 2026-11-22 | Phase 4 closed (#60); phase 5 list, D7 moved in (#61); learning file `exports/116`; audit fixes (#62-#64); audit rules (#65) | earlier phases left: a server amount cap below the spec's (#62), D64 decided but never built, a seed that broke every restart on Atlas (#64), D61 untested since #25, ticks with no assertion behind them (3b-c, Postman), spec text calling decided D32/D15/D69 open; this session: a Figma step ("click a board label") too vague for a first-time user | the learning-file subagent comparing spec and server; a read-only Opus audit of phases 1-4 (24 findings); your question on the Figma step. Phase-1 quiz Q1-Q6 dropped (his pick) |
