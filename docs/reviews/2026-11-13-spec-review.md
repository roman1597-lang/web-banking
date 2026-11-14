# Spec review, phase 1 (step 6)

**9 findings on `docs/openapi.yaml`: 1 high, 3 medium, 3 low, 2 info.**
Your verdict (2026-11-14): rows 1-7 accepted, "perform suggested"; rows 8
and 9 left as they are.

Checked against: requirements 1a-6b, D4, D5, D9, D10, D32, D37, and the
phase-1 "Watch AI for" list. These passed with no finding: money is an
integer everywhere (D4); login uses the cookie schemes and no Bearer header
(D5); one `Error` shape (D9, D29); OpenAPI 3.0.3 syntax only; every
requirement row maps to a response (`check:map`).

**Limit of this review:** the session that wrote the spec also wrote this
review, so it shares the spec's blind spots. D58's reviewer with a fresh
context would be more independent.

| # | Severity | Issue | Where | Requirement | Suggested fix | Your verdict |
|---|---|---|---|---|---|---|
| 1 | High | Signing up again with an unverified email does not say what happens to the password. If the account keeps the first password, an attacker who signs up first with your email keeps a password you never chose; you verify with the code from your inbox, and the attacker logs in. If the latest sign-up wins, the same works for an attacker who signs up right after you | `POST /auth/signup` description | 1a, 2b; D10 "Unverified user" | New decision D61: tie each passcode to the password and phone of the sign-up that created it, so verifying a code turns on that sign-up's password | accepted (you, 2026-11-14); the suggested fix fell short, see below; D61 re-asked |
| 2 | Medium | Emails are compared as typed. `Dana@Example.com` and `dana@example.com` would be two accounts (the 409 is bypassed), a transfer to your own email in other letters passes the self-transfer check, and a receiver typed in other letters is "not found" | `Email` schema | 1b, 5b; D10 "Transfer to yourself" | New decision D62: trim and lowercase every email at the API edge before storing or comparing | accepted; done: D62, `Email` description |
| 3 | Medium | The login limit counts per email only. Anyone can lock you out with 5 wrong passwords, and one password tried across many emails is never limited | `POST /auth/login` 429 | 4b; D10 "Login attempts" | Phase-2 kickoff: add a per-IP limit beside the per-email one | accepted; done: D10 and the login 429 name a per-IP limit; its number at the phase-2 kickoff |
| 4 | Medium | A transfer retried after a network timeout runs twice: the server cannot tell a retry from a second transfer | `POST /transfers` | 5a | Phase-2 kickoff: an `Idempotency-Key` request header, or accept the risk for a course app | accepted; D64 opened for the phase-2 kickoff |
| 5 | Low | The cookie header does not name `Path` or `Secure`. The refresh cookie could travel only to `/api/auth`, and both cookies need `Secure` once the site runs on HTTPS | `SetLoginCookies` header | D5, D32 | Add both to D32 when it is decided (phase 2) | accepted; added to both D32 options |
| 6 | Low | Refresh's 204 reused "sets both cookies", which assumes D32 rotates the refresh token | `POST /auth/refresh` 204 | 6a; D32 | Fixed in this PR: its own `SetAccessCookie` header, neutral on D32 | accepted; fixed in PR #6 |
| 7 | Low | `amountAgorot` has no maximum, and `int64` promises more than JavaScript holds exactly (2^53 - 1). A huge amount is rounded before the balance check | `TransferRequest.amountAgorot` | 5a, 5b; D4 | Phase-2 kickoff: `maximum: 9007199254740991`, or a business limit per transfer | accepted; done: `maximum` in the spec (D65, auto under D48) |
| 8 | Info | Hiding who has an account is uneven: login gives one 401 for both cases, but sign-up's 409 (required by 1b), resend's 429, verify's `PASSCODE_EXPIRED` and transfer's `RECEIVER_NOT_FOUND` each reveal it | Several operations | 1b, 4b | No change: 1b requires the 409, so the rest add little; keep in mind for interviews | left as is: you named rows 1-7 |
| 9 | Info | Passcode guessing: 5 tries per code and a new code every 60 seconds allow up to 7,200 guesses a day against 1,000,000 codes, about 0.7% a day | `POST /auth/verify`, `/auth/passcode/resend` | 2c, 6b; D10 "Passcode" | Optional: a daily cap on new codes per email (a D10 extension) | left as is: you named rows 1-7 |

## Row 1: why the suggested fix fell short

Tying each passcode to its own sign-up still lets the attacker win:

1. You sign up; code A goes to your inbox, tied to your password.
2. A minute later the attacker signs up with your email and their own
   password; code B goes to your inbox and replaces code A.
3. You type code B, the newest one in your inbox. It turns on the
   attacker's password, and the attacker logs in.

The fix has to tie the code to something only the person who signed up
has. D61 now asks which: the password itself (★), or a sign-up cookie in
that browser. Found while walking the attack step by step before writing
the spec change; the session log has the row.
