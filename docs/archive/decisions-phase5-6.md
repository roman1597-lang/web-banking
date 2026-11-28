# Decisions made at the phase 5 and 6 kickoffs

Moved from `PROGRESS.md` on 2026-11-28 at the phase 7 kickoff, to keep it
under 100 lines (D99). Text unchanged; all are built (phase 6 closed
2026-11-28).

**Phase 5 kickoff (2026-11-22; D8, D64, D104-D111 archived):** D7 on Render;
`cors` for `APP_ORIGIN` only; a foreign `Origin` on a POST gets 403. D126: one
origin, `https://web-banking-app.onrender.com`, its `/api/*` rewrite reaches
the API (dynv6 gets blocked). D127 Render Free, pinger later.

**2026-11-25, phase 6 kickoff (`exports/159`; his picks):** D112 Resend; it
refused the dynv6 domain, so (his Q1 c) its test sender `onboarding@resend.dev`
mails only his Resend address: one deployed account signs up. D124 no domain
bought (his answer, `exports/160`): visitors use D126's address. D123 the
receiver is made verified by `admin/add-receiver-cli.ts` (an exception
to D98). D113 the deployed E2E logs in as him, password in a git-ignored
file. D114 Atlas: a prod-only database and user, open only to his home IP and
Render's Frankfurt ranges. D115 Render deploys "After CI Checks Pass"; CI also
on push to `main`. Auto-picked (no viable alternative): D116 Dockerfile at the
repo root; D119 trust Render's proxy ranges (WB-112, #147); D120 production
refuses `COOKIE_SECURE` other than true (WB-43). Auto-picked (low): D117
previews off; D118 cold start accepted; D121 the health route, spec first; D122
`node:26-slim`, multi-stage, `node`; D54 MIT.
