# Phases 7-13: the live plans

Copied 2026-11-26 from `archive/progress-2026-11-17.md`, which stays
frozen (D99). Each phase keeps its `Kickoff nudge` (D78), task boxes,
done-when check and "Watch AI for" list; edit them here. The phase in
progress keeps its block in `../PROGRESS.md`; at its kickoff the block
moves there, and this file keeps a pointer (phase 9: its facts too).
Run order (D77, D198, D199): 7, 8, 9, 11, 12 + 13's leftovers (10 ran
inside 6); the repo went public 2026-12-17 (D200).

## Phase 7 - Socket.IO notifications

Done 2026-11-29 (his "looks good"); its quiz and explain-back were
taken 2026-11-29, 10 of 15; its re-test and the quiz file's fixes wait
(WB-136). Its block: `git show 43d2ca5:PROGRESS.md`; decisions
D131-D134: `archive/decisions-phase7.md`. The plan with its reasons:
`git show 50fc3da:docs/phases.md`.

## Phase 8 - Customer-service chatbot

Done 2026-12-04 (his "looks good"); its quiz and explain-back are graded
(`exports/225`). Its block: `git show 2116a37:PROGRESS.md` (kickoff
2026-11-30, decisions D139-D160 and D162, still in `../PROGRESS.md`;
D135-D138 came before it). The plan with every option:
`git show 43d2ca5:docs/phases.md`.

## Phase 9 - AI banking assistant (LangGraph)

Kickoff 2026-12-05 (WB-176): his picks K1-K5 are D163-D167 and the
auto-picks D168, in `../PROGRESS.md`, where the task boxes, the
done-when check and the "Watch AI for" list moved. The facts stay
here: the tasks build on them. The kickoff nudge (D78) was offered:
the read-only tools as an MCP server, not in this phase (D164); the
transfer confirmation through `interrupt`, a task. The plan with every
option: `git show 2116a37:docs/phases.md`.

**Facts (npm and vendor docs, re-checked 2026-12-05; "probe" = run that
day on the packages below, an in-memory replica set and a fake model, no
real API):**
- **Packages:** `@langchain/langgraph` 1.7.7, `@langchain/core` 1.5.2 (a
  peer of all of them), `@langchain/anthropic` 1.6.7 (it takes our
  `@anthropic-ai/sdk` 1.14.0 and `zod` 4.6.7, so one copy of each),
  `@langchain/langgraph-checkpoint-mongodb` 1.5.2, `@langfuse/langchain`
  6.2.0. The last needs `@langfuse/core` and `@langfuse/tracing` ^6.2.0
  and Node 22+; the app pins `@langfuse/*` 6.1.1, so its four packages
  move to 6.2.0 first, or two copies of the tracer load. Claude only
  (D139; the sheet says OpenAI, and the course accepts Claude), on phase
  8's credits.
- **`interrupt()`** (LangGraph's docs) pauses a node; `new Command({
  resume })` with the same `thread_id` resumes it, and the value becomes
  `interrupt()`'s result. It needs a checkpointer. On resume the whole
  node runs again from its start, so a side effect before `interrupt`
  repeats; a bare try/catch around it swallows the pause. Probe: the
  pause, its id included, survives new saver and graph objects (a
  restart); a second resume of a finished thread does nothing; a plain
  message on a paused thread starts a new run and drops the pause; two
  resumes at once both run the node after it, since nothing locks a
  thread.
- **`MongoDBSaver`** takes `{ client, dbName, ttl }`; `setup()` makes its
  indexes, with `ttl` a TTL one on `upserted_at` (seconds after a
  document's last write); `deleteThread(id)` removes a thread. Probe: it
  works on Mongoose 9.12.2's own client (driver 7.8.0), though the
  package installs driver 6.22.0 for itself, so no second pool (the
  types differ: one cast). A 3-node run wrote 5-7 checkpoints and about
  15 write documents; each checkpoint holds the whole state.
- **`ChatAnthropic`** (read in the installed package): with no values
  passed it reads `ANTHROPIC_API_KEY`, `ANTHROPIC_API_URL` and
  `ANTHROPIC_BASE_URL`; LangChain retries a failed call 6 times and sets
  the SDK's own retries to 0; it has no timeout of its own, so the SDK's
  10 minutes apply; `clientOptions` and `createClient` take our client's
  settings; `bindTools(tools, { strict: true })` makes Claude's tool
  arguments match the schema. `withStructuredOutput` forces a tool by
  default when thinking is off, and with thinking on it only warns and
  throws if no tool was called; `outputConfig.format` is Claude's own
  JSON output.
- **Claude** (Anthropic's docs): Sonnet 5.5 and Opus 5.5, D139's next
  models, answer 400 to a forced `tool_choice` (`any` or `tool`); Haiku
  5.5 is not on that list. A thinking block that is sent back stays
  valid only while the system prompt, the tools and every earlier message
  are unchanged; removing whole thinking blocks, oldest first, is
  allowed.
- **Langfuse:** probe: `@langfuse/langchain`'s `CallbackHandler` traces a
  LangGraph JS run (was [UNVERIFIED]): one trace per `invoke`, so a
  resume is a second trace; each node is a span whose input and output
  are the whole state; the model call is a generation. Without
  OpenTelemetry's global context manager (the server sets none, D153) the
  handler's `sessionId`, tags and trace metadata are lost with no error.
  Each trace, observation and score is one of the 50k free units a month;
  data older than 30 days is hidden, not deleted, and the free plan
  can't set a retention (langfuse.com/pricing).
- **Untrusted text** (Anthropic's "Mitigate jailbreaks and prompt
  injections"): only inside tool results, JSON-encoded, with the tool's
  description saying what it is; the system prompt says tool results are
  data; none of our own instructions in a tool result. OWASP's Top 10
  for Agentic Applications 2026 names goal hijack (ASI01), tool misuse
  (ASI02), identity abuse (ASI03), memory poisoning (ASI06) and trust in
  the agent's words (ASI09: "plain-language risk summary (not
  model-generated rationales)", "Separate preview from effect").

## Public repo, on his word (D137, D198, D200)

Its own step, moved from phase 11 (his pick, 2026-11-30). Planned right
after phase 9; on 2026-12-16 he said not yet (D198); on 2026-12-17 he
said go (D200): public as is.

- [x] WB-107's open choice: public as is (D200, his menu pick 2026-12-17)
- [x] First the two known scan gaps (WB-131): closed by #270 (2026-12-03);
  the 2026-12-17 scan below also greps every file version, the
  allowlisted paths included
- [x] Right before the flip, a new gitleaks scan of every ref: a
  `git clone --mirror` of GitHub (347 refs, 344 of them PR refs, 1,124
  commits), `gitleaks git --log-opts=--all`: no leaks. A pattern grep of
  all 2,717 file versions for Anthropic, Langfuse, Resend, MongoDB, AWS
  and GitHub keys: only two fake test URLs. PR texts and the 15 newest CI
  logs: no leaks (35 log hits were commit hashes). No key to rotate
- [x] The eval cases and `docs/evals.md`: every email is `@example.com`,
  and neither of his names appears (git grep, 2026-12-17)
- [x] Your name and LinkedIn link in the README (WB-130);
  `.gitignore`'s comment is fixed (#347)

**After the flip:** a pushed secret is public at once, and CI scans only
after the push, so the pre-push hook (D130) is the gate. Phase 11's JaaS
key comes after it.

## Phase 10 - Docker

**Built inside phase 6 (D77), 2026-11-25:** the image (D116, D122, #123)
runs as `node` with no `.env` inside, and Postman passed 13/13 against
it. Its check stays in phase 6's done-when; nothing is left here.

## Phase 11 - Jitsi video call

**Closed 2026-12-23 (ran before phases 12 and 13, D199). Its scope
changed on 2026-12-21 (D207):** a customer talks with him, as customer service, and
never with another customer. The plan he approved that day:
`exports/310` in GitProject. **Kickoff nudge (D78):** a JaaS room joined
with a JWT, so no one can guess their way in.

**Decided** (options not taken: `PROGRESS.md`): JaaS, 8x8's hosted Jitsi,
free up to 25 monthly users (D21, D203); calls off = 503 when its
settings are missing (K5, D203); Supertest with the JWT checked by the
public key, plus a join by hand (K6, D203); the caps (K2, D201); a
10-minute token (K4, D204); a one-time mailed link (D205); no email in
the token (K7, D206); who calls, and about what (D207); how a call
starts, who answers and who moderates (K1, K8, D208); how it closes
(D209); one open call per customer (D210); 30 call mails a day for the
site (D212).

- [x] D21, K1, K2, K4-K8 decided (2026-12-21, D201-D210)
- [x] K3 decided (2026-12-21, D211): a new random name per call
- [x] (2026-12-21, #355) The spec for D207-D210: `openapi.yaml`,
  `asyncapi.yaml`
- [x] (2026-12-21) The customer's screens: the topics, the call, "session
  closed" (`Support.test.tsx`, `SupportEnd.test.tsx`)
- [x] (2026-12-21) The Join page behind the mailed link, with the hang-up
  (`JoinCall.test.tsx`, `JoinTwice.test.tsx`); its route is outside
  `ChatDock`: the chat's button would cover the call on a phone
- [x] (2026-12-21) The call's record, one open call per customer
  (`call-record.test.ts`), its link and hang-up (`call-link.test.ts`); the
  token's labels (`call-token.test.ts`); no `CALL_MAIL_TO` = calls off
  (`config-calls.test.ts`). `transferById`, `callinvites` and `callmails`
  are gone from the code. No route ever wrote to the last two, so any
  left in the live database are empty and harmless: nothing to do
- [x] (2026-12-21) `POST /calls`: the customer starts or returns
  (`calls-start.test.ts`, `calls-callers.test.ts`)
- [x] (2026-12-21) `POST /calls/invited` and its `end`: he joins, he
  hangs up, the customer is told (`calls-join.test.ts`,
  `calls-end.test.ts`)
- [x] (2026-12-22) At most 30 call mails in 24 hours (D212;
  `calls-mails.test.ts`)
- [x] (2026-12-22) JaaS: an account, an API key and Render's four
  settings; the private key only in Render's
  environment and a mode-600 file in `~/.config/web-banking/`, never in
  the repo or the client (the JWT is signed on the server). The repo is
  public (D200), so a key pushed by mistake must be rotated at once
- [x] (2026-12-22, #362) Live: the settings in Render, then the button on
  the site, last (`App.test.tsx`). Before the merge, a real call on the
  live API got 201 and its mail was accepted
- [x] (2026-12-21, two real calls in Chrome) JaaS did not end a running
  call at the token's `exp` (45 s tokens, still talking 20-30 s past it;
  D204), and the customer did not wait for the moderator (D208)
- [x] (2026-12-21) JaaS's "Allow meeting participants to join
  unauthenticated", on by default, is off (his Q1 a). Before, a browser
  with no token joined a real call by its room name; now it gets "This
  call requires authentication", and a customer still does not wait for
  the moderator

**Done when:** a customer picks a topic and presses the button, he opens
the mailed link on his phone, and the two talk; a second customer gets no
JWT for that room; the same link in another browser is refused; after he
hangs up, the customer sees that the session is closed, and the link no
longer works.

**Watch AI for:** the JaaS private key in the client or a `VITE_`
variable; a JWT for every room (`room: "*"`) or one that lasts days; a
topic checked only by the disabled button; a customer taken from the
body, not the login; a second mail when a customer returns to an open
call; a room or token in a push or a log.

## Phase 12 - Backend tests

**Runs next (D77, D198).** **Kickoff nudge (D78):** a StrykerJS
mutation run, which breaks the code on purpose many times and checks that
a test fails each time. `@stryker-mutator/core` and `jest-runner` 10.1.1
(npm, 2026-11-26; the runner is built against Jest 30.4.2; core needs
Node 22+). Each mutant reruns Jest with its in-memory MongoDB, so it runs
by hand through `scripts/heavy.sh`, under the memory cap (`AGENTS.md`:
never a bare `npx jest`); a `scripts` entry for it in
`server/package.json` is a guarded change (D84).

The suite started in phase 2 (D41) covers every endpoint, and
phases 8, 9 and 11 bring their own, tests first. What is left is the
2026-11-22 audit's list (WB-65), each at its edge (`AGENTS.md` step 3);
where an endpoint is at its test cap (D99; `POST /chat` 6, D136;
`POST /chat/visitor` 5, D140), the assertion joins one of its tests:

- [ ] (3) `GET /account` returns only the last 10, newest first: row
  3b-c is ticked without a test of it (D10)
- [ ] (4) a second sign-up of an unverified email answers 200 and resends
  the code (D10)
- [ ] The mutation run covers phase 8's caps, adapter and mask, phase
  9's confirmation and the transfer code (D216): each cap check removed must fail a route test (D136)
- [ ] (21) the passcode is stored hashed (D89); both cookies are set
  `Secure` when `COOKIE_SECURE` is on (D32, D120), the refresh cookie
  with `Path=/api/auth` (only logout's clear checks it now)

From phase 9 (his picks, 2026-12-10), each with its test first:

- [ ] (D194, WB-210) A paid card whose run died, answered by a message
  more than 24 hours later, is told "cancelled", though the money moved:
  the payment key lives 24 hours (D64), the card's checkpoint 7 days.
  The reply must say sent (`assistant/transfer.ts`, box 89). The fix
  (D214): the key is saved on the transfer itself.
- [ ] (D195, WB-211) `POST /chat/confirmations`: a yes retried after the
  thread and the bank's lookup both failed gets a 404, though the bank
  paid, and the user is never told sent (#297's card). The fix (D215): a
  repeated answer to the last settled card returns its saved outcome;
  the spec's 404 text changes with it.
- [ ] (D196, WB-209) An eval round for the hidden-receiver refusal (D138):
  the case moves to tuning, fresh held-out cases of its type, a tuned
  prompt, one new score.

From phase 8's audit (WB-162, auto-picked (low): its server half here,
its page half in phase 13):

- [ ] A visitor test with a traced answer, so that removing the owner
  check in `votable` (`services/chat.ts`) fails a test; a vote while chat
  is off; a traced answer with tracing off; two votes at once in the
  store
- [ ] `server/test/helpers.ts` back under 150 code lines (D99)

From the 2026-12-01 npm audit (WB-150):

- [ ] (WB-150) `npm audit`: update `cross-spawn` after re-checking its
  release and advisory; never `npm audit fix --force` (its jest "fix" is
  a downgrade); check jest's moderate findings again

Item (14), the one unexplained transfer-test failure, moved to phase 7.

**Done when:** `npm test` passes, and breaking one route on purpose makes
a test fail.

**Watch AI for:** tests that only check the status code; tests written to
match the code's current (buggy) output; a test that calls the real
Anthropic, Langfuse or JaaS (CI has no key, and each run costs); `npx jest`
or `npx stryker` outside `heavy.sh`, which skips the memory cap.

## Phase 13 - Frontend tests

**Its first plan ran in phase 5 (D77):** D8 picked Playwright on
2026-11-22, not the sheet's Cypress (Cypress stays a worksheet question
for the quiz); `client/e2e/flow.spec.ts` runs sign up (to the passcode,
D108) -> login -> transfer -> sign out on an in-memory MongoDB (D110),
headless twice in phase 5, and twice against the deployed site (D113) on
2026-11-26. The two-user E2E (two browser contexts) moved to phase 7.
What is left runs beside phase 12, the other test phase (auto-picked
(low): ordering; D77's order is otherwise unchanged). **Kickoff nudge
(D78):** the same path in CI against the deployed site.

**Decisions at kickoff** (★ = recommended; K1 is open, K2 is decided:
★, D217):
- **K1 the E2E in CI** (no job runs it today: `ci.yml` runs the lint,
  types, build and `npm test`): ★ the local E2E as a job on each PR:
  nothing secret, each run slower; a `.github/` change, so guarded (D84)
  / also the deployed run after each deploy: your password becomes a
  GitHub secret (D113 keeps it in a git-ignored file), and a cold start
  (D118) adds about a minute. The repo is public (D200), so
  only on a push to `main`, never on `pull_request_target`; re-read
  GitHub's rules on secrets and forks at the kickoff / neither: by hand, as now.
  2026-12-25: the deployed run is out (`PROGRESS.md`); the page tests join
  the question (155 tests, 40 s on the laptop; D109 kept them out of CI).
- **K2 how the E2E's API gets fakes** (the passcode, so rows 2a, 2b-c, 6a
  and 6b leave your hand check, WB-87; phase 8's fake LLM; `start-api.mjs`
  now runs `server.ts`, so mail goes to Ethereal): ★ `start-api.mjs`
  builds the app with `createApp` and fakes (D81), as Jest does, so
  `server.ts`'s wiring is copied once / a test switch in `server.ts`: one
  wiring, but a fake that production could switch on / no fakes: those
  rows stay by hand.

- [ ] K1 decided (K2: D217)
- [ ] The chat panel after a lost connection (its review's L8, D162):
  the server may have saved the question, so sending it again repeats
  it. The fix (D218): reload the chat and show it before the retry; clear
  the box only on an exact match, since the saved copy is masked. The
  server saves a question only with its answer, so a reload during the
  answer shows neither; a logged-in resend then gets a 409
- [ ] (D219) The error page when the API is down: Log in and Sign up
  links beside Retry
- [ ] The phase-5 audit's leftovers (WB-84): a page test that `?theme=`
  wins and is not saved (4a); page tests time out at Vitest's 5 s under
  load, and `vitest.pages.config.ts` sets no `testTimeout` (6); reduced
  motion stops CSS only, while banners and ads still move (7); Y2K
  contrast under WCAG AA on money text (8); the scam ad's bait button
  unmounts while focused, dropping keyboard focus to `body` (9); "nothing
  new moves" checked only through `motion.ts`'s constants (10)
- [ ] Phase 8's chat page gaps (WB-162): every answer's thumbs have the
  same screen-reader names; their layout was never checked in Chrome
  (both themes); after 11+ exchanges with no reload the panel keeps
  answers the server dropped (20 turns), whose vote gets 404
- [ ] `errors.ts` keys `BANNER_TEXT` by the spec's error-code union, so
  a new spec code is a compile error (WB-77)
- [ ] E2E for what phases 7-11 add to the pages, on fakes only (K2),
  never the real Anthropic, Langfuse or JaaS. The fake LLM returns each
  `kind` and a 503, so the panel's states are covered (D138), logged in
  and logged out; a reload shows the chat again (D142), and a vote's failure leaves the answer on screen.
  Phase 9's confirmation, on a scripted fake model: yes moves the money
  once, no moves none, and a new message cancels a waiting one

**Done when:** the local suite passes headless (in CI too, if K1 says
so); one local run is enough, since each starts on a fresh database. A
test that fails once is a flake to fix, even if a later run passes.

**Watch AI for:** fixed waits (`page.waitForTimeout(5000)`, or the old
plan's `cy.wait(5000)`); selectors tied to styling classes (MUI's
`.Mui*`); an E2E that reaches the real Anthropic, Langfuse
or JaaS; a deployed-run secret that a fork's PR can read.

