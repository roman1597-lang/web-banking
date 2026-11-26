## `docs/phase7-plan`: phase 7 fitted to the built app (WB-116, 2026-11-26)

- **What:** phase 7's plan in `docs/phases.md`, rewritten: 4 kickoff decisions, 10 auto-picks, 8 tasks, a checkable done-when, 8 "Watch AI for" items.
- **"Why `/api/socket.io`?"** The static site forwards only `/api/*` to the API (D126); a socket on the API's own name is another site, so the `Lax` cookie would not ride.
- **"CORS is set up; why another Origin check?"** Browsers apply CORS to `fetch`, not to WebSocket: any page can open a socket and the browser adds its cookies. `allowRequest` is the only guard (cross-site WebSocket hijacking).
- **"Why emit in the service, after the commit?"** A route-level emit would miss phase 9's assistant transfers; an emit before the commit could announce a transfer that rolls back.
- **"What if the socket outlives the login?"** The handshake checks a 15-minute token once (D32); K3 closes the socket at its expiry.

## `docs/phases-live`: live plans for phases 7-13; the repo goes public in phase 11 (D23, WB-116, 2026-11-26)

- **What:** `docs/phases.md` holds the plans of phases 7-13, copied from the frozen archive, so a phase can be fixed before its kickoff; phase 10 is marked built inside phase 6; D23's "repo public" box moves from phase 6 to phase 11.
- **"Why a new file, not PROGRESS.md?"** PROGRESS.md is capped at 100 lines (D99) and is at the cap; it keeps only the phase in progress.
- **"Why move the public repo to the end?"** His ask. The flip needs a fresh full-history scan anyway: a scan covers only the commits that exist when it runs.



## `docs/one-origin`: the site moves to one `onrender.com` origin (D126, D127, WB-109, 2026-11-25)

- **What:** the static site's first rule rewrites `/api/*` to the API's `onrender.com` name; `APP_ORIGIN` is the static site's origin and `VITE_API_BASE_URL` is empty, so the browser talks to one origin. The runbook, Playwright defaults and the spec's server follow.
- **"Why move off the dynv6 names?"** A FortiGuard filter files `*.dynv6.net` under Dynamic DNS and blocks it; `onrender.com` passed the same network.
- **"Why not the two `onrender.com` names, page and API?"** `onrender.com` is on the Public Suffix List, so they are two sites: the `Lax` login cookie would never reach the API.
- **"Is the rewrite safe for logged-in pages?"** Tested: POST bodies and `Origin` pass, and the CDN answers `cf-cache-status: BYPASS`, so no user's answer is cached for another.
- **"What did the move cost?"** One more proxy chain: the per-IP key had to be fixed for it (#147).

## `fix/mail-refused`: a refused mail address is 422, not 500 (D128, WB-117, 2026-11-26)

- **What:** `mailer-resend.ts` reads Resend's error `name`; a 403 or 422 `validation_error` throws `MailRefusedError`, and sign-up turns it into 422 `EMAIL_UNDELIVERABLE`, shown under Email. Other failures stay 500. Both roll back (D93).
- **"Why did sign-up fail?"** Resend's test sender `onboarding@resend.dev` mails only the account owner (403) and refuses reserved domains like `example.com` (422). The log showed `Resend answered 422` three times and `403` once.
- **"Why not map every 4xx?"** Resend answers a bad key with 401 `validation_error`: that is our bug, so it must stay 500.
- **"Why not the same in resend?"** Its 204 never says whether an account exists; a 422 there would.
- **"What does it not fix?"** Only a verified domain of our own lets the site mail anyone.
