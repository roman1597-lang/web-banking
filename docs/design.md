# UI design: pages, errors and states (phase 4)

The spec for the frames in `docs/design/` (D17). It maps each page to its
requirement rows, every response the page can get, and where the answer
shows. Phase 5 builds the React pages from this file, the SVGs and
`docs/openapi.yaml`.

- **Codes and messages** are copied from `docs/openapi.yaml`. A per-field
  `VALIDATION_FAILED` message the spec does not give comes from the
  server: `server/src/validation.ts`, or Zod 4.6.7's default text.
- **The client switches on `code`**, never on `message` (spec, `Error`).
- **Every message in section 1 is drawn on its page's board**; section 4
  lists every text node per SVG, and the check in section 5 diffs the two.

## 1. Error map

Page -> requirement rows -> endpoint -> status, code, message -> place.
One board per response: two codes never share a board.

| Page | Req | Endpoint | Status | Code | Message | Source | Place |
|---|---|---|---|---|---|---|---|
| Registration | 1c | `POST /auth/signup` | 400 | VALIDATION_FAILED | Some fields are invalid. | spec | error banner above the form |
| Registration | 1c | `POST /auth/signup` | 400 | VALIDATION_FAILED | Invalid email address | Zod | under Email |
| Registration | 1c | `POST /auth/signup` | 400 | VALIDATION_FAILED | Use at least 15 characters. | server | under Password |
| Registration | 1c | `POST /auth/signup` | 400 | VALIDATION_FAILED | Use the international format, such as +972501234567. | spec | under Phone |
| Registration | 1b | `POST /auth/signup` | 409 | EMAIL_TAKEN | This email is already registered. | spec | under Email, with "Log in instead" |
| Registration | 2a | `POST /auth/signup` | 429 | RESEND_TOO_SOON | Wait a minute before asking for a new passcode. | spec | warning banner; `Retry-After` gives the seconds |
| Registration | 1a | `POST /auth/signup` | 500 | INTERNAL_ERROR | Something went wrong on our side. | spec | error banner above the form |
| Registration | 2b | `POST /auth/verify` | 400 | VALIDATION_FAILED | Some fields are invalid. | spec | error banner above the form |
| Registration | 2b | `POST /auth/verify` | 400 | VALIDATION_FAILED | Use the 6-digit passcode from the email. | server | under Passcode |
| Registration | 2c | `POST /auth/verify` | 401 | INVALID_PASSCODE | The passcode is wrong. | spec | under Passcode |
| Registration | 2c | `POST /auth/verify` | 401 | PASSCODE_EXPIRED | The passcode has expired. Ask for a new one. | spec | under Passcode; "Send a new passcode" stays live |
| Registration | 2c | `POST /auth/verify` | 429 | TOO_MANY_TRIES | Too many wrong tries. Ask for a new passcode. | spec | error banner; Verify disabled |
| Registration | 2b | `POST /auth/verify` | 500 | INTERNAL_ERROR | Something went wrong on our side. | spec | error banner above the form |
| Registration | 6b | `POST /auth/passcode/resend` | 429 | RESEND_TOO_SOON | Wait a minute before asking for a new passcode. | spec | under the resend button, which counts down |
| Registration | 6b | `POST /auth/passcode/resend` | 500 | INTERNAL_ERROR | Something went wrong on our side. | spec | error banner above the form (shown once on the passcode step's 500 board) |
| Login | 4a | `POST /auth/login` | 400 | VALIDATION_FAILED | Some fields are invalid. | spec | error banner above the form |
| Login | 4a | `POST /auth/login` | 400 | VALIDATION_FAILED | Invalid email address | Zod | under Email |
| Login | 4a | `POST /auth/login` | 400 | VALIDATION_FAILED | Use at most 64 characters. | server | under Password |
| Login | 4b | `POST /auth/login` | 401 | INVALID_CREDENTIALS | The email or password is wrong. | spec | error banner, never under one field |
| Login | 4b | `POST /auth/login` | 403 | EMAIL_NOT_VERIFIED | Verify your email first. | spec | warning banner with "Sign up again" (it resends the code) |
| Login | 4b | `POST /auth/login` | 429 | TOO_MANY_ATTEMPTS | Too many failed logins. Try again later. | spec | error banner; `Retry-After` gives the wait |
| Login | 4a | `POST /auth/login` | 500 | INTERNAL_ERROR | Something went wrong on our side. | spec | error banner above the form |
| Login | 3d | `POST /auth/logout` | 401 | NOT_LOGGED_IN | You are not logged in. | spec | info banner, where "You are logged out." goes |
| Login | 6a | `POST /auth/refresh` | 401 | INVALID_REFRESH | Log in again. | spec | warning banner: the session ended |
| Dashboard | 3b | `GET /account` | 500 | INTERNAL_ERROR | Something went wrong on our side. | spec | error banner with Retry |
| Transfer | 5b | `POST /transfers` | 400 | VALIDATION_FAILED | Some fields are invalid. | spec | error banner above the form |
| Transfer | 5b | `POST /transfers` | 400 | VALIDATION_FAILED | Invalid email address | Zod | under "To (email)" |
| Transfer | 5b | `POST /transfers` | 400 | VALIDATION_FAILED | Too small: expected number to be >=1 | Zod | under "Amount (₪)" |
| Transfer | 5b | `POST /transfers` | 422 | INSUFFICIENT_FUNDS | The amount is more than your balance. | spec | under "Amount (₪)" |
| Transfer | 5b | `POST /transfers` | 422 | RECEIVER_NOT_FOUND | No verified account has that email. | spec | under "To (email)" |
| Transfer | 5b | `POST /transfers` | 422 | SELF_TRANSFER | You cannot send money to yourself. | spec | under "To (email)" |
| Transfer | 5a | `POST /transfers` | 500 | INTERNAL_ERROR | Something went wrong on our side. | spec | error banner, no Retry button |
| none | 3a | `GET /account` | 401 | NOT_LOGGED_IN | You are not logged in. | spec | no board: the client calls refresh, then retries once |
| none | 5a | `POST /transfers` | 401 | NOT_LOGGED_IN | You are not logged in. | spec | no board: refresh, retry once; a failed refresh shows Login's INVALID_REFRESH board |
| none | - | any unknown route | 404 | NOT_FOUND | (no spec example) | spec | no board: only an unknown API route answers it |

Success answers that change a page, from the spec's response
descriptions:

| Page | Endpoint | Status | What the page does |
|---|---|---|---|
| Registration | `POST /auth/signup` | 201, 200 | goes to step 2, the passcode |
| Registration | `POST /auth/verify` | 200 | goes to the Dashboard |
| Registration | `POST /auth/passcode/resend` | 204 | success banner "A new passcode was sent, if the account needs one." |
| Login | `POST /auth/login` | 200 | goes to the Dashboard |
| Login | `POST /auth/logout` | 204 | Login with "You are logged out." (Logout has no page of its own) |
| Dashboard | `GET /account` | 200 | the balance and up to 10 rows, newest first |
| Transfer | `POST /transfers` | 201 | "Transfer done" with the new row (the sender's view: negative) |

**Phase 5 note:** "Invalid email address" and "Too small: expected number
to be >=1" are Zod defaults, written for developers. Whether the client
maps `field` + `code` to its own text is a phase-5 decision.

## 2. States per page (D103)

Loading, empty and error. Empty only where data can be empty: the
Dashboard's list.

| Page | Boards | Loading | Empty | Error boards |
|---|---|---|---|---|
| Registration | 15 | button disabled, spinner, fields disabled | none: a form | 10, section 1 |
| Login | 10 | button disabled, spinner | none: a form | 5, plus 3 signed-out banners |
| Dashboard | 4 | skeleton bars for the balance and the rows | "No transactions yet" | 1: 500 with Retry |
| Transfer | 8 | Send disabled, spinner | none: a form | 6, plus success |

Why no Retry on the Transfer 500: retrying a `POST` that moves money can
send it twice if the first one committed before the failure. The board
tells the user to check the list first.

## 3. Layout rules

- **Boards** 1440 x 1024 px, side by side in one row per step, 80 px
  apart; each has its label 24 px above it.
- **Grid** 8 px: every box's position, size and gap is a multiple of 8;
  a text baseline sits on a 4 px half-step, where the font needs it.
- **Type** Roboto: 34 px balance, 24 px headings, 20 px app bar and
  section titles, 16 px field values, 14 px labels and body, 12 px helper
  and field-error text. Buttons in sentence case (MUI theme
  `textTransform: 'none'`).
- **Money** in shekels with 2 decimals and a thousands comma: `₪5,230.00`.
  Signed in the list: `-₪10.50` sent, `+₪250.00` received (D4, D37).
- **Sample data** within D10. The viewer `sender@example.com` started at
  ₪5,000.00, and the 10 rows below sum to +₪230.00, so the balance is
  ₪5,230.00. The empty board is a new user, `dana@example.com`, at
  ₪4,200.00.

Colours: MUI's default light palette, so phase 5 needs no theme changes.

| Use | Colour |
|---|---|
| primary (buttons, app bar, links) | `#1976d2` |
| error text and borders / banner fill / banner text | `#d32f2f` / `#fdeded` / `#5f2120` |
| warning banner fill / text | `#fff4e5` / `#663c00` (`warning.main` `#ed6c02`) |
| info banner fill / text | `#e5f6fd` / `#014361` |
| success amounts / banner fill / text | `#2e7d32` / `#edf7ed` / `#1e4620` |
| text primary / secondary / disabled | `#212121` / `#666666` / `#9e9e9e` |
| field border / divider / skeleton / disabled button | `#c4c4c4` / `#e0e0e0` / `#eeeeee` / `#e0e0e0` |
| page background / card | `#f5f5f5` / `#ffffff` |

Text colours are MUI's `rgba(0,0,0,0.87)`, `0.6` and `0.38` on white,
written as flat hex. The error, success and info mains and the banner
tints are [UNVERIFIED]; `primary`, `warning` and the text alphas are
[VERIFIED].

## 4. Text on each board

Every `<text>` node per SVG, one per line, each listed once. The check
compares this list with the SVG: nothing missing, nothing extra.

### `registration.svg`

```text
Registration (rows 1a-1c, 2a-2c, 6b)
Sign up - default
Sign up - loading
Sign up - 400 VALIDATION_FAILED
Sign up - 409 EMAIL_TAKEN
Sign up - 429 RESEND_TOO_SOON
Sign up - 500 INTERNAL_ERROR
Passcode - default
Passcode - loading
Passcode - 400 VALIDATION_FAILED
Passcode - 401 INVALID_PASSCODE
Passcode - 401 PASSCODE_EXPIRED
Passcode - 429 TOO_MANY_TRIES
Passcode - resend 204
Passcode - resend 429 RESEND_TOO_SOON
Passcode - 500 INTERNAL_ERROR
Web Banking
Step 1 of 2
Create your account
Email
Password
Phone
dana@example.com
•••••••••••••••••••••
+972501234567
15-64 characters
International format, such as +972501234567
Create account
Already have an account? Log in
Some fields are invalid.
dana@
Invalid email address
••••••••
Use at least 15 characters.
0501234567
Use the international format, such as +972501234567.
This email is already registered.
Log in instead
Wait a minute before asking for a new passcode.
You can ask again in 42 s.
Something went wrong on our side.
Step 2 of 2
Enter your passcode
We sent a 6-digit passcode to dana@example.com.
Passcode
493817
Verify
Send a new passcode
4938
Use the 6-digit passcode from the email.
493871
The passcode is wrong.
The passcode has expired. Ask for a new one.
Too many wrong tries. Ask for a new passcode.
A new passcode was sent, if the account needs one.
Send a new passcode (42 s)
```

### `login.svg`

```text
Login (rows 4a-4b, 3d, 6a)
Login - default
Login - loading
Login - signed out (logout 204)
Login - signed out (logout 401 NOT_LOGGED_IN)
Login - session ended (refresh 401 INVALID_REFRESH)
Login - 400 VALIDATION_FAILED
Login - 401 INVALID_CREDENTIALS
Login - 403 EMAIL_NOT_VERIFIED
Login - 429 TOO_MANY_ATTEMPTS
Login - 500 INTERNAL_ERROR
Web Banking
Log in
Email
Password
sender@example.com
•••••••••••••••••••••
New here? Create an account
You are logged out.
You are not logged in.
Log in again.
Some fields are invalid.
sender@
Invalid email address
••••••••••••••••••••••••••••••••••••••••••••••••
Use at most 64 characters.
The email or password is wrong.
Verify your email first.
Sign up again
Too many failed logins. Try again later.
You can try again in 9 minutes.
Something went wrong on our side.
```

### `dashboard.svg`

```text
Dashboard (rows 3a-3c, 5c)
Dashboard - default
Dashboard - loading
Dashboard - empty
Dashboard - 500 INTERNAL_ERROR
Web Banking
sender@example.com
Log out
Balance
₪5,230.00
Send money
Recent transactions
Date
With
Amount
21 Nov 2026, 09:30
receiver@example.com
-₪10.50
20 Nov 2026, 18:05
noa@example.com
+₪250.00
19 Nov 2026, 12:40
avi@example.com
-₪120.00
18 Nov 2026, 08:15
+₪75.25
17 Nov 2026, 21:50
maya@example.com
-₪300.00
15 Nov 2026, 10:00
+₪1,200.00
14 Nov 2026, 16:20
yoni@example.com
-₪45.90
12 Nov 2026, 13:10
-₪500.00
11 Nov 2026, 07:45
+₪80.00
10 Nov 2026, 19:30
-₪398.85
dana@example.com
₪4,200.00
No transactions yet
Something went wrong on our side.
Retry
```

### `transfer.svg`

```text
Money Transfer (rows 5a-5c)
Transfer - default
Transfer - loading
Transfer - 400 VALIDATION_FAILED
Transfer - 422 INSUFFICIENT_FUNDS
Transfer - 422 RECEIVER_NOT_FOUND
Transfer - 422 SELF_TRANSFER
Transfer - 500 INTERNAL_ERROR
Transfer - success (201)
Web Banking
sender@example.com
Log out
Send money
To (email)
Amount (₪)
receiver@example.com
10.50
Up to 2 decimals, such as 10.50
Send
Back to dashboard
Some fields are invalid.
receiver@
Invalid email address
0
Too small: expected number to be >=1
6000.00
The amount is more than your balance.
nobody@example.com
No verified account has that email.
You cannot send money to yourself.
Something went wrong on our side.
Check your recent transactions before you send again.
Transfer done
21 Nov 2026, 09:30
-₪10.50
Send another
```

## Auto-picked (low)

- auto-picked (low): one board per response, never two codes on a board.
- auto-picked (low): a 400 board shows the spec's "Some fields are
  invalid." as a banner and each `details` message under its field.
- auto-picked (low): field errors show the server's text as sent today.
- auto-picked (low): the Transfer page shows no balance, so it makes no
  second request; the Dashboard shows it.
- auto-picked (low): MUI's default palette and type sizes.
