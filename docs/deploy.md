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
   address. Anyone else's sign-up gets 500 and rolls back.
3. The E2E's receiver (step 6) is made with the admin script (D123).

## 2. dynv6 zone (D7, `exports/126`)

1. Claim the zone `rk-ledger.dynv6.net` (done 2026-11-25).
2. Steps 4 and 5 add `api` and `app` as `CNAME` records; remove any `AAAA`
   record on those names (`exports/126`).
3. `dynv6.net` is on the Public Suffix List (checked 2026-11-25), so
   `rk-ledger.dynv6.net` is a site of its own: `app.` and `api.` are
   same-site (the `Lax` cookies work), and certificate rate limits count
   this zone only, not every dynv6 user.

## 3. Atlas (D114)

1. Database Access: a new user (for example `webbank-prod`), a generated
   password, and the role `readWrite` on the database `webbanking-prod`
   only: expand "Specific Privileges" and pick it there (Atlas docs, "Add
   Database Users"), not a "Built-in Role", which covers every database.
2. Network Access: add `0.0.0.0/0` (Render's free tier has no fixed IP).
3. The connection string, with `/webbanking-prod` before the `?`, is
   `MONGODB_URI` in step 4.

## 4. Render: the API (D115, D116, D118, D121)

PR #124 merged 2026-11-25: CI and gitleaks now run on every push to `main`.

1. New Web Service from the GitHub repo; language Docker; Root Directory
   empty (the repo root); Dockerfile Path `./Dockerfile`; instance Free.
2. Environment (`openssl rand -base64 32` for each key, two different):

   | Name | Value |
   |---|---|
   | `PASSCODE_KEY`, `JWT_SECRET` | two different random keys |
   | `MONGODB_URI` | step 3's string |
   | `APP_ORIGIN` | `https://app.rk-ledger.dynv6.net` |
   | `COOKIE_SECURE` | `true` |
   | `RESEND_API_KEY` | the key file from step 1 |
   | `MAIL_FROM` | `Web Banking <onboarding@resend.dev>` |

   `NODE_ENV=production` is set in the image; Render sets `PORT`;
   `TRUST_PROXY_HOPS` stays unset (1 in production, D119).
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
4. Custom domain `api.rk-ledger.dynv6.net`: a `CNAME` at `api` to the
   `<service>.onrender.com` name. Once it is verified, turn the
   `onrender.com` subdomain off.

## 5. Vercel: the pages (D7, D117)

1. Import the repo; Root Directory `client`; framework Vite.
2. Environment: `VITE_API_BASE_URL` = `https://api.rk-ledger.dynv6.net`
   (no `/api`: the client adds it). A change needs a new deployment.
3. Domain `app.rk-ledger.dynv6.net`: a `CNAME` at `app` to the value the
   Domains page shows; a `TXT` at `_vercel` only if it asks.
4. Previews are off in `client/vercel.json` (#125): `"**": false` stops
   every branch and `"main": true` wins for `main`, since a branch that
   matches a `true` rule deploys (Vercel docs, `git.deploymentEnabled`,
   minimatch syntax). `**`, unlike `*`, matches `feat/x` (minimatch 10.2.6,
   2026-11-25). Live check: push any branch once; no preview appears.
5. Optional: Build and Deployment, Root Directory, the "Skip deployment"
   switch: a commit that changes only `server/` then builds nothing here.
   A `docs/` change still builds, since `docs/` is outside the npm
   workspaces (Vercel docs, "Skipping unaffected projects").

## 6. Checks (the done-when)

1. In a browser: sign up with your address, the passcode arrives,
   dashboard, transfer.
2. The receiver: from `server/`, after `npm run build`, with step 3's
   string in a git-ignored `server/prod.env` (`MONGODB_URI=...`):
   `node --env-file=prod.env dist/src/admin/add-receiver-cli.js <email>`
   (prints `created`; a rerun prints `exists`). Fill
   `client/e2e/deployed.env` from its `.example` (you as the sender); from
   `client/`, twice: `E2E_DEPLOYED=1 npx playwright test`.
3. Proxy check (D119): after 20 wrong logins from your Wi-Fi, a login from
   your phone's mobile data must still get an answer, not 429.
4. Before the repo turns public (D23): a gitleaks scan of every ref,
   `+refs/*:refs/mirror/*` fetched first; rotate any key it ever flags.
