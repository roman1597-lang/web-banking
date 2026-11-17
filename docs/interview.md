# Interview cards

One card per pull request, at most 10 lines (WB-45): what it does, and the
questions an interviewer would ask about it, with the answer.

## `test/slim-down`: 320 tests cut to 16 (2026-11-17)

- **What:** per endpoint, one success and up to four errors, one per status in `docs/openapi.yaml`.
- **"How does a test run without a real mail server or waiting 60 s?"** `buildApp()` injects a fake mailer and a fake clock (D81); `clock.advance()` moves time.
- **"What does the sign-up 500 test prove?"** A failed mail rolls the account back, so a retry is a fresh 201, not a 429 (D93).
- **"Why test that an unknown email gets the same resend answer?"** Different answers would let anyone list which emails have accounts.
- **"Why is the 6th wrong code a 429 even when it is right?"** The lockout is checked before the code, or brute force would still work (D10).
- **Dropped on purpose:** parallel races, JWT internals, NFKC, field-by-field edges.
