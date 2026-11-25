# Deploy runbook (phase 6)

The steps that need the developer's accounts, in order. Setting names come
from each vendor's docs (sources: `exports/159`, "How verified"); a name
the docs did not confirm is marked [UNVERIFIED]. Secrets go only into the
hosts' environment settings: never into a file in this repo.

## 1. Resend (D112)

1. Sign up at resend.com; add the domain `rk-ledger.dynv6.net`.
2. Copy the records its Records tab shows. Older domains get a DKIM `TXT`
   at `resend._domainkey`, plus a `TXT` and an `MX` at `send`. A domain
   made after August 2026 may get `CNAME` records instead: copy what is shown.
3. Create an API key (starts with `re_`). It goes to Render (step 4).

If Resend refuses the dynv6 domain, stop: the fallback is Brevo (D112).

## 2. dynv6 zone (D7, `exports/126`)

1. Claim the zone `rk-ledger.dynv6.net` (email + password, no review).
2. Add step 1's records now. Steps 4 and 5 add `api` and `app` as `CNAME`
   records; remove any `AAAA` record on those names (`exports/126`).

## 3. Atlas (D114)

1. Database Access: a new user (for example `webbank-prod`), a generated
   password, and the role `readWrite` on the database `webbanking-prod`
   only (Atlas's "Specific Privileges" [UNVERIFIED name]).
2. Network Access: add `0.0.0.0/0` (Render's free tier has no fixed IP).
3. The connection string, with `/webbanking-prod` before the `?`, is
   `MONGODB_URI` in step 4.

## 4. Render: the API (D115, D116, D118, D121)

Needs PR #124 merged first (CI on `main`).

1. New Web Service from the GitHub repo; language Docker; Root Directory
   empty (the repo root); Dockerfile Path `./Dockerfile`; instance Free.
2. Environment (`openssl rand -base64 32` for each key, two different):

   | Name | Value |
   |---|---|
   | `PASSCODE_KEY`, `JWT_SECRET` | two different random keys |
   | `MONGODB_URI` | step 3's string |
   | `APP_ORIGIN` | `https://app.rk-ledger.dynv6.net` |
   | `COOKIE_SECURE` | `true` |
   | `RESEND_API_KEY` | step 1's key |
   | `MAIL_FROM` | `RK Ledger <passcode@rk-ledger.dynv6.net>` |

   `NODE_ENV=production` is set in the image; Render sets `PORT`;
   `TRUST_PROXY_HOPS` stays unset (1 in production, D119).
3. Health Check Path `/api/health`. Auto-Deploy: "After CI Checks Pass".
4. Custom domain `api.rk-ledger.dynv6.net`: a `CNAME` at `api` to the
   `<service>.onrender.com` name. Once it is verified, turn the
   `onrender.com` subdomain off.

## 5. Vercel: the pages (D7, D117)

1. Import the repo; Root Directory `client`; framework Vite.
2. Environment: `VITE_API_BASE_URL` = `https://api.rk-ledger.dynv6.net`
   (no `/api`: the client adds it). A change needs a new deployment.
3. Domain `app.rk-ledger.dynv6.net`: a `CNAME` at `app` to the value the
   Domains page shows; a `TXT` at `_vercel` only if it asks.
4. Previews are off in `client/vercel.json` (#125). Push any branch once:
   no preview should appear; if one does, `**` did not match [UNVERIFIED].

## 6. Checks (the done-when)

1. In a browser: sign up with your address, the passcode arrives,
   dashboard, transfer.
2. Two verified accounts you own (plus-addresses work: `you+s@`,
   `you+r@`); fill `client/e2e/deployed.env` from its
   `.example`; from `client/`, twice: `E2E_DEPLOYED=1 npx playwright test`.
3. Proxy check (D119): after 20 wrong logins from your Wi-Fi, a login from
   your phone's mobile data must still get an answer, not 429.
4. Before the repo turns public (D23): a gitleaks scan of every ref,
   `+refs/*:refs/mirror/*` fetched first; rotate any key it ever flags.
