

## `docs/one-origin`: the site moves to one `onrender.com` origin (D126, D127, WB-109, 2026-11-25)

- **What:** the static site's first rule rewrites `/api/*` to the API's `onrender.com` name; `APP_ORIGIN` is the static site's origin and `VITE_API_BASE_URL` is empty, so the browser talks to one origin. The runbook, Playwright defaults and the spec's server follow.
- **"Why move off the dynv6 names?"** A FortiGuard filter files `*.dynv6.net` under Dynamic DNS and blocks it; `onrender.com` passed the same network.
- **"Why not the two `onrender.com` names, page and API?"** `onrender.com` is on the Public Suffix List, so they are two sites: the `Lax` login cookie would never reach the API.
- **"Is the rewrite safe for logged-in pages?"** Tested: POST bodies and `Origin` pass, and the CDN answers `cf-cache-status: BYPASS`, so no user's answer is cached for another.
- **"What did the move cost?"** One more proxy chain: the per-IP key had to be fixed for it (#147).
