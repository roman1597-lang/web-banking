# Deploy runbook (phase 6)

The steps that need the developer's accounts, in order. Setting names come
from each vendor's docs (sources: `exports/159`, "How verified"); a name
the docs did not confirm is marked [UNVERIFIED]. Secrets go only into the
hosts' environment settings: never into a file in this repo.

## 1. Resend (D112, D123): done 2026-11-25

Resend refused the dynv6 domain ("We don't allow free public domains"),
so the app sends from its test sender `onboarding@resend.dev`, which
delivers only to the Resend account's own address (his pick).

1. The sending-only key is in `~/.config/web-banking/resend-sending.key`
   (mode 600): paste it into Render (step 4); never into a repo file.
2. You sign up on the deployed site once, with the Resend account's
   address. Anyone else's sign-up gets 422 `EMAIL_UNDELIVERABLE` and
   saves nothing (D128).
3. The E2E's receiver (step 6) is made with the admin script (D123).

## 2. dynv6 zone (D7, `exports/126`): retired 2026-11-25 (D126)

Some networks block `*.dynv6.net` (item 3), so since D126 the site is
one origin, `https://web-banking-app.onrender.com` (step 5). The zone
and the two custom domains still exist; nothing uses them.

1. In the zone `rk-ledger.dynv6.net`: Records, Add Record, type `CNAME`.

   | Name | Data |
   |---|---|
   | `api` | `web-banking-api-kfnw.onrender.com.` |
   | `app` | `web-banking-app.onrender.com.` |

   End each target with a dot. Without it, dynv6 reads the target as a
   name inside the zone and saves `...onrender.com.rk-ledger.dynv6.net.`,
   which Render cannot verify. No `AAAA` record on either name
   (`exports/126`): the zone has none.
2. `dynv6.net` is on the Public Suffix List (checked 2026-11-25), so
   `rk-ledger.dynv6.net` is a site of its own: `app.` and `api.` are
   same-site (the `Lax` cookies work), and certificate rate limits count
   this zone only, not every dynv6 user.
3. Some networks block it. A FortiGuard web filter answered 403 "Web
   Filter Violation", category Dynamic DNS, behind its own certificate
   (2026-11-25). Check the site from an open network, such as a phone on
   mobile data.

## 3. Atlas (D114): done 2026-11-25

1. Database Access: user `webbank-prod`, a generated password, and the
   role `readWrite` on the database `webbanking-prod` only: expand
   "Specific Privileges" and pick it there (Atlas docs, "Add Database
   Users"), not a "Built-in Role", which covers every database.
2. Network Access (his pick, not `0.0.0.0/0`): his home IP and Render's
   Frankfurt outbound ranges `74.220.51.0/24` and `74.220.59.0/24` (the
   API's page, Connect, "Outbound IP Addresses"). Another region, or new
   ranges from Render, means new entries here. Keep the list narrow: the
   dev database user is `atlasAdmin`.
3. The connection string, with `/webbanking-prod` before the `?`, is
   `MONGODB_URI` in step 4. Local copies, never committed:
   `~/.config/web-banking/prod-mongodb-uri` (mode 600) and
   `server/prod.env` (git-ignored, for step 6).

## 4. Render: the API (D115, D116, D118, D121): done 2026-11-25

1. Web Service `web-banking-api` (`srv-dc3fl8mq1p3s738o4hig`) from the
   GitHub repo: language Docker; Root Directory empty; Dockerfile Path
   `./Dockerfile`; instance Free; region Frankfurt.
2. Environment, set by hand in the dashboard. The Render plugin's
   `update_environment_variables` writes each value into the agent's
   transcript, so no secret goes through it. Check a value by its length,
   never by showing it.

   | Name | Value |
   |---|---|
   | `PASSCODE_KEY`, `JWT_SECRET` | two different random keys, 32+ characters |
   | `MONGODB_URI` | step 3's string |
   | `APP_ORIGIN` | `https://web-banking-app.onrender.com` (D126) |
   | `COOKIE_SECURE` | `true` |
   | `RESEND_API_KEY` | the key file from step 1 |
   | `MAIL_FROM` | `Web Banking <onboarding@resend.dev>` |
   | `JAAS_APP_ID`, `JAAS_KEY_ID` | the JaaS account's two ids (D203), from `~/.config/web-banking/render-calls.txt` |
   | `JAAS_PRIVATE_KEY` | the same file: one line, with `\n` for each line break |
   | `CALL_MAIL_TO` | who answers calls (D208); section 1's test sender reaches only the Resend account's own address |

   `NODE_ENV=production` is set in the image; Render sets `PORT`;
   `TRUST_PROXY_HOPS` stays unset: production then trusts Render's and
   Cloudflare's proxy ranges (WB-112). A missing or
   weak value stops the start, and the log names it: the first deploy
   stopped on `PASSCODE_KEY must be 32 or more characters`, a save with
   one mail key on `Set both RESEND_API_KEY and MAIL_FROM, or neither`.
   A missing call setting doesn't stop the start: calls are off (503), and
   the log says `Calls are off (503)` with the setting's name.
   The server connects to MongoDB before it listens (D16), so its
   `API on ...` line proves `MONGODB_URI` and step 3's list.
3. Health Check Path `/api/health`. Auto-Deploy: "After CI Checks Pass".
   Settings, Build, Build Filters: add these as Included Paths, the
   `.dockerignore` allowlist plus the two build files. Every other change
   (docs, tests, the client) then skips the build. The Hobby workspace
   gets 500 build minutes a month; without the filter, every merge
   rebuilds the image, and 10-28 PRs merged a day on 2026-11-23..25
   (Render docs, "Build Pipeline", "Monorepo Support").

   ```
   Dockerfile
   .dockerignore
   package.json
   package-lock.json
   client/package.json
   server/package.json
   server/tsconfig.json
   server/tsconfig.build.json
   server/src/**
   ```
4. Custom domain `api.rk-ledger.dynv6.net`, the `api` record of step 2.
   Verify; a first try can fail while resolvers still remember the name
   as missing (the zone's negative TTL is 180 s): Retry Verification.
   The certificate follows on the same page. Then Settings, Render
   Subdomain, Disable (Render asks for a typed phrase):
   `web-banking-api-kfnw.onrender.com` now answers 404, so the API has
   one public name. D126 turned it back on: step 5's `/api/*` rewrite
   forwards to it.

## 5. Render: the pages (D7, a static site since 2026-11-25)

Vercel's sign-up asks for a phone number, so the pages moved to a Render
static site (his pick). `client/vercel.json` is gone, and D117 is moot:
the static site's PR previews are off.

1. Static Site `web-banking-app` (`srv-dc3fo2jm8hqs73914f3g`): Root
   Directory empty; Build Command
   `npm ci -w client && npm run build -w client`; Publish Directory
   `client/dist`.
2. Environment: `VITE_API_BASE_URL` empty (D126), so the client calls
   `/api` on its own origin. Vite writes it into the bundle at build
   time, so a change needs a new deploy.
3. Redirects/Rewrites, in this order (the first match wins):

   | Source | Destination | Action |
   |---|---|---|
   | `/api/*` | `https://web-banking-api-kfnw.onrender.com/api/*` | Rewrite |
   | `/*` | `/index.html` | Rewrite |

   The first makes the API part of this origin (D126): one site, so the
   `Lax` cookies stay. Tested 2026-11-25: GET, POST bodies and `Origin`
   pass, and Render's CDN caches no answer (`cf-cache-status: BYPASS`).
   The second answers `index.html` for `/dashboard`, which is no file,
   and React Router reads the URL.
4. Auto-Deploy "After CI Checks Pass"; Build Filters, Included Paths:
   `client/**`, `package.json`, `package-lock.json`.
5. Its `onrender.com` name, `https://web-banking-app.onrender.com`, is the site
   (D126). The custom domain `app.rk-ledger.dynv6.net` no longer logs
   in: the API's CORS answers only `APP_ORIGIN`.

## 6. Checks (the done-when)

`https://web-banking-app.onrender.com` passes the course network's filter
(2026-11-25), unlike dynv6.

1. In a browser: sign up with your address, the passcode arrives,
   dashboard, transfer.
2. The receiver `e2e-receiver@example.com` exists (2026-11-25). To make
   another: from `server/`, after `npm run build`, with step 3's string
   in `server/prod.env` (`MONGODB_URI=...`):
   `node --env-file=prod.env dist/src/admin/add-receiver-cli.js <email>`
   (prints `created`; a rerun prints `exists`). Fill
   `client/e2e/deployed.env` from its `.example` (the sender: your account
   on the deployed site, from item 1, not a local seed user);
   from `client/`, twice: `E2E_DEPLOYED=1 npx playwright test`.
3. Proxy check (D119, WB-112): after 20 wrong logins from your Wi-Fi, a
   login from your phone's mobile data must still get an answer, not 429.
4. Demo (D125): in a fresh profile (a private window), "Try the demo" ->
   dashboard -> send to `demo-receiver@example.com` (filled in), twice.
   The first click on a new database makes the receiver.
5. Before the repo turns public (D23): a gitleaks scan of every ref,
   `+refs/*:refs/mirror/*` fetched first; rotate any key it ever flags.
   Done 2026-12-17 before the flip (D200): no leaks, no key to rotate.

## 7. Socket.IO transport (phase 7, D131): checked 2026-11-28

Checked on `ab49ab2` with a Node `socket.io-client` 4.8.4 script: a demo
login (`POST /api/auth/demo`), then sockets with its access cookie and
the site's `Origin`, all through `https://web-banking-app.onrender.com`.

| Try | Result |
|---|---|
| Default (long-polling, then the upgrade) | connects in about 1 s (7 of 8 tries; the first, right after the deploy, took 9.2 s); stays on polling |
| WebSocket only, through the site | `502` from the `/api/*` rewrite |
| WebSocket only, on the API's own name | reaches the server (`NOT_LOGGED_IN`: no cookie there) |
| Held for 70 s | still connected after two 25 s ping cycles |
| No cookie | `connect_error` `NOT_LOGGED_IN` |
| A foreign `Origin` | `403` on polling |

- **What it means:** the static site's rewrite forwards HTTP but not
  WebSocket, so the deployed site uses HTTP long-polling; dev (Vite's
  proxy with `ws: true`) gets WebSocket. A notice is the answer to the
  poll already waiting, so it still arrives at once: the two-user E2E
  on the deploy passed twice on `8981f0c` (2026-11-29), B's toast within
  5 s of A's "Transfer done".
- **Why not WebSocket on the API's own name:** the login cookies belong
  to the site's host only (`onrender.com` is a public suffix, so the API's
  name is another site), and a token readable by the page would break the
  httpOnly cookies (D5). So the client never names a transport: Socket.IO
  falls back by itself.
- **Free-tier sleep:** Render Free puts the API to sleep after 15
  minutes with no HTTP request or WebSocket message. Each poll is an HTTP
  request, so an open, logged-in tab keeps it awake; with every tab
  closed it sleeps, and the next page load waits about a minute (D118).
- **A deploy closes every socket:** the old server process stops, so each
  tab sees `disconnect` (`transport error` on polling, `transport close`
  on WebSocket); Socket.IO's own retry reconnects it once the new process
  answers, and each connect reloads `GET /account` (D134), so a transfer
  during the gap still shows. Watched live on #178's deploy (2026-11-29):
  a Node socket held through the site dropped at 05:33:37 UTC with
  `transport error` and reconnected on its own at 05:33:40.
- **The token's end:** the server closes each socket at its access
  token's `exp` (D133); the tab refreshes the login and reconnects.
- **Check it again:** from `client/`,
  `E2E_DEPLOYED=1 npx playwright test e2e/notices.spec.ts` (two demo
  accounts, D125; 2 of the 20 demo logins per IP per hour).

## 8. The chatbot's accounts and keys (phase 8, D139, D143): yours

Checked against the vendors' docs on 2026-11-30; Claude's credits,
workspace and key steps, and Render's, again on 2026-12-01. Without these keys the
server starts and only chat is off (503). Never paste a key into a chat
with an AI tool, a file in this repo or a `VITE_` variable.

| Steps | Needed before |
|---|---|
| 1-4: credits, workspace, limit, key | the first eval run (after the prompt exists) |
| 5: Langfuse | the same; it can wait until then |
| 6: `server/.env` | the same |
| 7: two questions to ask | done 2026-12-01: he reported a yes to both |
| 8: Render | the deployed chat check (the done-when); the Claude key only after the held-out eval passes |

The server's env names (all optional; without the Claude key only chat is
off, D143):

| Name | What it is |
|---|---|
| `CHAT_ANTHROPIC_API_KEY` | Claude's key for the chatbot, a secret |
| `LANGFUSE_PUBLIC_KEY` | Langfuse's public key; set both Langfuse keys or neither |
| `LANGFUSE_SECRET_KEY` | Langfuse's secret key, a secret |
| `LANGFUSE_BASE_URL` | unset = the EU region, `https://cloud.langfuse.com` |

1. **Credits** ($100 a month on Max, after 7 days on the plan, no
   rollover). On claude.ai: Settings > Billing > API credits, select the
   Console organization, accept the terms. Choose carefully: only support
   can change the link. In the Console they show under Promotional credits
   on `platform.claude.com/settings/billing`. Leave auto-reload off there:
   it looks only at purchased credits, so it can buy more while included
   ones remain. You need no payment method.
2. **Workspace:** `platform.claude.com/settings/workspaces`, Create
   workspace, for example `web-banking-chat`. Not the default workspace:
   its limit may not count all usage.
3. **Spend limit:** `platform.claude.com/settings/spend-limits`, under
   Workspace limits pick the workspace, then Set limit next to Monthly
   spend limit. Suggested: $10 while Haiku is tried, about $75 if the eval
   needs Sonnet (your choice). It resets on the 1st. At the limit Claude
   answers 400 and chat answers 503.
4. **Key:** `platform.claude.com/settings/keys`, Create key. If it first
   offers other ways to connect, pick Continue with an API key. Linked
   account: your own name (enough for a one-person project; Anthropic
   suggests a service account for servers). Scope: that workspace, never Organization (the
   app doesn't send the header such a key needs). Expires: a custom date
   you will remember; it can't be changed later, and an expired key makes
   chat answer 503. If it lasts at least 3 days, Anthropic emails you
   before it expires. The key is shown once: save it in `~/.config/web-banking/` (mode 600). Its
   name here is `CHAT_ANTHROPIC_API_KEY`. Never export
   `ANTHROPIC_API_KEY`: Claude Code would pick it up.
5. **Langfuse:** an account and a project on the EU region,
   `https://cloud.langfuse.com` (accounts are separate per region). Project
   Settings > API Keys > Create new API keys; keep Full access if it asks.
   The secret is shown once:
   save both keys as in item 4. Set both or neither.
6. **Your machine:** type the values into `server/.env` yourself; the
   names are in `server/env.example`. The server's start-up log checks the
   Claude key without showing it: no "Chat is off" line means it found one
   that starts with `sk-ant-` (not that it works), so this server's chat
   now calls Claude. "is not set" means it found none. A line that starts
   with "Tracing is off" says why.
7. **Asked:** he reported a yes to both on 2026-12-01: the subscriber API
   credits may serve an app with public visitors (Anthropic's page doesn't
   say; keep support's written answer), and Claude may replace the OpenAI
   that the course's spec names (D139).
8. **Render: the Claude key goes live last** (your pick 2026-12-01,
   WB-151). With `CHAT_ANTHROPIC_API_KEY` set there, the public chat is on.
   So keep it off Render until the held-out eval has passed (D155). Done
   2026-12-01, before the prompt's PR (#224) merged: you removed it, and
   said the log says "CHAT_ANTHROPIC_API_KEY is not set". Until the eval has
   passed, keep it only on your machine (items 4 and 6).
   To add a key: `web-banking-api` > Environment > Edit > Add variable. Add
   `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY`, and the Claude key once
   the eval has passed, by hand (never through the plugin), then Save and
   deploy. Leave `LANGFUSE_BASE_URL` out for the EU region. Never add them
   to the static site. The API's log shows item 6's lines.
   Never set `OTEL_EXPORTER_OTLP_HEADERS` or
   `OTEL_EXPORTER_OTLP_TRACES_HEADERS` on the API: the Langfuse exporter
   adds their headers to every trace it sends (#208's review, D162).
   The held-out eval passed on 2026-12-02 (`docs/evals.md`), so the
   Claude key can go back on Render now.
9. **After every deploy, send one real chat message** on the site, once
   the Claude key is on Render. A missing or wrong key stops no deploy
   (D143): the server starts, and only chat answers 503. So the log and
   one answer are the only proof that chat works. Since phase 9 a
   logged-in message reaches the LangGraph assistant: from a demo, ask
   "What's my balance?"; the answer must give the dashboard's balance
   (the FAQ bot can't). It went live with the same key, with no gate of
   its own (D155 was phase 8's); D193 keeps it live. Checked 2026-12-09.
