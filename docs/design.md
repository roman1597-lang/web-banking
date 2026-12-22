# UI design: pages, errors and states (phase 4)

The spec for the frames in `docs/design/` (D17). It maps each page to its
requirement rows, every response the page can get, and where the answer
shows. Phase 5 builds the React pages from this file, the SVGs and
`docs/openapi.yaml`.

- **Codes and messages** are copied from `docs/openapi.yaml`. A per-field
  `VALIDATION_FAILED` message is the client's own text, by field
  (`client/src/api/errors.ts`, D105): the server's `details[].message`
  is for developers and never shown.
- **The client switches on `code`**, never on `message` (spec, `Error`).
- **Every message in section 1 is drawn on its page's board**; section 4
  lists every text node per SVG, and the check in section 5 diffs the two.

## 1. Error map

Page -> requirement rows -> endpoint -> status, code, message -> place.
One board per response: two codes never share a board.

| Page | Req | Endpoint | Status | Code | Message | Source | Place |
|---|---|---|---|---|---|---|---|
| Registration | 1c | `POST /auth/signup` | 400 | VALIDATION_FAILED | Some fields are invalid. | spec | error banner above the form |
| Registration | 1c | `POST /auth/signup` | 400 | VALIDATION_FAILED | Enter a valid email address. | client | under Email |
| Registration | 1c | `POST /auth/signup` | 400 | VALIDATION_FAILED | Use 15 to 64 characters. | client | under Password |
| Registration | 1c | `POST /auth/signup` | 400 | VALIDATION_FAILED | Use the international format, such as +972501234567. | client | under Phone |
| Registration | 1b | `POST /auth/signup` | 409 | EMAIL_TAKEN | This email is already registered. | spec | under Email, with "Log in instead" |
| Registration | 1a | `POST /auth/signup` | 422 | EMAIL_UNDELIVERABLE | We can't send email to this address. Use another one. | client | under Email, no banner (D128) |
| Registration | 2a | `POST /auth/signup` | 429 | RESEND_TOO_SOON | Wait a minute before asking for a new passcode. | spec | warning banner; `Retry-After` gives the seconds |
| Registration | 1a | `POST /auth/signup` | 500 | INTERNAL_ERROR | Something went wrong on our side. | spec | error banner above the form |
| Registration | 2b | `POST /auth/verify` | 400 | VALIDATION_FAILED | Some fields are invalid. | spec | error banner above the form |
| Registration | 2b | `POST /auth/verify` | 400 | VALIDATION_FAILED | Use the 6-digit passcode from the email. | client | under Passcode |
| Registration | 2c | `POST /auth/verify` | 401 | INVALID_PASSCODE | The passcode is wrong. | spec | under Passcode |
| Registration | 2c | `POST /auth/verify` | 401 | PASSCODE_EXPIRED | The passcode has expired. Ask for a new one. | spec | under Passcode; "Send a new passcode" stays live |
| Registration | 2c | `POST /auth/verify` | 429 | TOO_MANY_TRIES | Too many wrong tries. Ask for a new passcode. | spec | error banner; Verify disabled |
| Registration | 2b | `POST /auth/verify` | 500 | INTERNAL_ERROR | Something went wrong on our side. | spec | error banner above the form |
| Registration | 6b | `POST /auth/passcode/resend` | 429 | RESEND_TOO_SOON | Wait a minute before asking for a new passcode. | spec | under the resend button, which counts down |
| Registration | 6b | `POST /auth/passcode/resend` | 500 | INTERNAL_ERROR | Something went wrong on our side. | spec | error banner above the form (shown once on the passcode step's 500 board) |
| Login | 4a | `POST /auth/login` | 400 | VALIDATION_FAILED | Some fields are invalid. | spec | error banner above the form |
| Login | 4a | `POST /auth/login` | 400 | VALIDATION_FAILED | Enter a valid email address. | client | under Email |
| Login | 4a | `POST /auth/login` | 400 | VALIDATION_FAILED | Use 15 to 64 characters. | client | under Password |
| Login | 4b | `POST /auth/login` | 401 | INVALID_CREDENTIALS | The email or password is wrong. | spec | error banner, never under one field |
| Login | 4b | `POST /auth/login` | 403 | EMAIL_NOT_VERIFIED | Verify your email first. | spec | warning banner with "Sign up again" (it resends the code) |
| Login | 4b | `POST /auth/login` | 429 | TOO_MANY_ATTEMPTS | Too many failed logins. Try again later. | spec | error banner; `Retry-After` gives the wait |
| Login | 4a | `POST /auth/login` | 500 | INTERNAL_ERROR | Something went wrong on our side. | spec | error banner above the form |
| Login | D125 | `POST /auth/demo` | 429 | TOO_MANY_DEMOS | Too many demo logins from this network. Try again later. | spec | error banner; `Retry-After` gives the wait |
| Login | D125 | `POST /auth/demo` | 500 | INTERNAL_ERROR | Something went wrong on our side. | spec | error banner above the form |
| Login | 3d | `POST /auth/logout` | 401 | NOT_LOGGED_IN | You are not logged in. | spec | info banner, where "You are logged out." goes |
| Dashboard, Transfer | 3d | `POST /auth/logout` | 500 | INTERNAL_ERROR | Something went wrong on our side. | spec | error banner with Retry; the page stays, since the cookies may still be valid (audit 2026-11-22) |
| Login | 6a | `POST /auth/refresh` | 401 | INVALID_REFRESH | Log in again. | spec | warning banner: the session ended; a guarded page only: `/`, the front door, gives a signed-out visitor Login with no banner |
| Login | WB-126 | `POST /auth/refresh` | 401 | INVALID_REFRESH, the page held a demo (`Account.demo`) | Your demo ended. Try the demo again for a new one. | client | info banner instead of "Log in again.": a demo has no password; the "Try the demo" button below makes a new one |
| Dashboard | 3b | `GET /account` | 500 | INTERNAL_ERROR | Something went wrong on our side. | spec | error banner with Retry |
| Transfer | 5b | `POST /transfers` | 400 | VALIDATION_FAILED | Some fields are invalid. | spec | error banner above the form |
| Transfer | 5b | `POST /transfers` | 400 | VALIDATION_FAILED | Enter a valid email address. | client | under "To (email)" |
| Transfer | 5b | `POST /transfers` | 400 | VALIDATION_FAILED | Enter an amount of at least ₪0.01. | client | under "Amount (₪)" |
| Transfer | 5b | `POST /transfers` | 422 | INSUFFICIENT_FUNDS | The amount is more than your balance. | spec | under "Amount (₪)" |
| Transfer | 5b | `POST /transfers` | 422 | RECEIVER_NOT_FOUND | No verified account has that email. | spec | under "To (email)" |
| Transfer | 5b | `POST /transfers` | 422 | SELF_TRANSFER | You cannot send money to yourself. | spec | under "To (email)" |
| Transfer | D125 | `POST /transfers` | 422 | DEMO_RECEIVER_ONLY | A demo account can send only to a demo account, such as demo-receiver@example.com. | spec | under "To (email)"; a demo session opens with that email filled in |
| Transfer | 5a | `POST /transfers` | 500 | INTERNAL_ERROR | Something went wrong on our side. | spec | error banner with Retry: resends the same `Idempotency-Key` (D64) |
| Chat panel | D141 | `POST /chat`, `POST /chat/visitor` | 429 | TOO_MANY_MESSAGES | Too many messages were sent. Try again later. | client | banner above the box, with the wait in minutes; the message goes back in the box |
| Chat panel | D143 | `POST /chat`, `POST /chat/visitor` | 503 | CHAT_UNAVAILABLE | Chat is unavailable right now. The rest of the bank still works. | spec | banner above the box; the message goes back in the box |
| Chat panel | D142 | `POST /chat`, `POST /chat/visitor` | 500, or no answer | INTERNAL_ERROR | Something went wrong on our side. | spec | banner above the box; the message goes back in the box (the server may have saved it) |
| Chat panel | D142 | `GET /chat`, `GET /chat/visitor` | 500 | INTERNAL_ERROR | Something went wrong on our side. | spec | banner with Retry |
| Chat panel | D145 | `POST /chat/votes` | 404 | ANSWER_NOT_FOUND | This answer takes no vote. | client | banner above the box; the old thumb stays |
| Chat panel | D145 | `POST /chat/votes` | 429 | TOO_MANY_VOTES | Too many votes. Try again later. | client | banner above the box; the old thumb stays |
| Chat panel | D145 | `POST /chat/votes` | 500, or no answer | INTERNAL_ERROR | Something went wrong on our side. | spec | banner above the box; the old thumb stays |
| Chat panel | D174 | `POST /chat`, `POST /chat/confirmations` | 409 | THREAD_BUSY | Your last message is still being answered. Try again in a moment. | spec | banner above the box; the message goes back in the box, a card stays |
| Chat panel | D177 | `POST /chat/confirmations` | 404 | CONFIRMATION_NOT_FOUND | This transfer is no longer waiting for an answer. | spec | banner above the box; the card goes (a reload shows how it ended) |
| Chat panel | D177 | `POST /chat/confirmations` | 429, 503, 500 or no answer | TOO_MANY_MESSAGES, CHAT_UNAVAILABLE, INTERNAL_ERROR | as for `POST /chat` | spec | banner above the box; the card stays, to answer again (a yes replays, D64) |
| Talk to support | D201 | `POST /calls` | 429 | TOO_MANY_CALLS | Too many video calls. Try again later. | client | banner above the form; `Retry-After` gives the wait, in days for the monthly cap, in hours for the day's call mails (D212) |
| Talk to support | D203 | `POST /calls` | 503 | CALLS_UNAVAILABLE | Video calls are unavailable right now. The rest of the bank still works. | spec | banner above the form |
| Talk to support | D210 | `POST /calls` | 503 | SUPPORT_UNREACHABLE | Support can't be reached right now. Try again later. | spec | banner above the form; the topic stays picked |
| Talk to support | D207 | `POST /calls` | 400, 500, or no answer | VALIDATION_FAILED, INTERNAL_ERROR | as on the other pages | spec | banner above the form; the 400 needs a request made without the page |
| Join a support call | D205 | `POST /calls/invited` | 404 | INVITE_NOT_FOUND | This link was already used or has ended. | spec | banner above Join, with "Close the call for both" under it: the hang-up outlives the 60 minutes for rejoining |
| Join a support call | D203 | `POST /calls/invited` | 503, 400, 500, or no answer | CALLS_UNAVAILABLE, VALIDATION_FAILED, INTERNAL_ERROR | as on the other pages | spec | banner above Join |
| Join a support call | D209 | `POST /calls/invited/end` | 500, or no answer | INTERNAL_ERROR | The customer was not told that you hung up, and the call is still open. | client | banner with Retry; a 404 shows the call as closed, or, when this page had not joined it, "This browser has no open call to close." |
| none | 3a | `GET /account` | 401 | NOT_LOGGED_IN | You are not logged in. | spec | no board: the client calls refresh, then retries once |
| none | 5a | `POST /transfers` | 401 | NOT_LOGGED_IN | You are not logged in. | spec | no board: refresh, retry once; a failed refresh shows Login's INVALID_REFRESH board |
| none | 5a | `POST /transfers` | 422 | IDEMPOTENCY_KEY_REUSED | This Idempotency-Key was already used for another transfer. | spec | no board: the client makes a new key per transfer and reuses it only on Retry of the same body, so only a client bug gets it (D64) |
| none | - | any unknown route | 404 | NOT_FOUND | (no spec example) | spec | no board: only an unknown API route answers it |
| none | - | any POST | 403 | FOREIGN_ORIGIN | This request came from another origin. | spec | no board: only a page on another origin gets it; the app runs on `APP_ORIGIN` (D7) |

Success answers that change a page, from the spec's response
descriptions:

| Page | Endpoint | Status | What the page does |
|---|---|---|---|
| Registration | `POST /auth/signup` | 201, 200 | goes to step 2, the passcode |
| Registration | `POST /auth/verify` | 200 | goes to the Dashboard |
| Registration | `POST /auth/passcode/resend` | 204 | success banner "A new passcode was sent, if the account needs one." |
| Login | `POST /auth/login` | 200 | goes to the Dashboard |
| Login | `POST /auth/logout` | 204 | Login with "You are logged out." (Logout has no page of its own) |
| Dashboard | `GET /account` | 200 | the balance and up to 10 rows, newest first; "Talk to support" (D207) beside "Send money" |
| Transfer | `POST /transfers` | 201 | "Transfer done" with the new row (the sender's view: negative) |
| Talk to support | `POST /calls` | 201 | the call screen, with "We told support. They join if they're free." until somebody joins |
| Join a support call | `POST /calls/invited` | 201 | the call screen, with "Close the call for both" under it |
| Join a support call | `POST /calls/invited/end` | 204 | "You closed the call. The customer sees that the session is closed." |

**Talk to support, the ways a call leaves the screen (D209, D210).** Each
returns to the form with one line above it: support closed it ("This
session is closed. ..."); nobody joined in time, plus a minute for support on their way
in ("Nobody could answer this time. ..."); that time passed after the
customer had left ("Your call may be over by now. ..."); the customer left ("You left
the call. ...", with Go back); 8x8's script failed or took 20 seconds
("The call screen did not load.", with Retry). After the last two the call
is still open with its first topic, so the list is hidden. The focus moves
to the line. "Leave the call" first lets Jitsi hang up (3 seconds at most,
the button disabled), and then the screen goes: a screen that is just
removed leaves the customer's old tile in the call for about a minute, so
one who goes back is there twice (WB-233).

**Phase 5 (D105, WB-69, 2026-11-22):** the field texts above are the
client's. They replaced Zod's defaults ("Invalid email address", "Too
small: expected number to be >=1") and the server's, which were written
for developers.

## 2. States per page (D103)

Loading, empty and error. Empty only where data can be empty: the
Dashboard's list and the chat.

| Page | Boards | Loading | Empty | Error boards |
|---|---|---|---|---|
| Registration | 15 | button disabled, spinner, fields disabled | none: a form | 10, section 1 |
| Login | 10 | button disabled, spinner | none: a form | 5, plus 3 signed-out banners |
| Dashboard | 4 | skeleton bars for the balance and the rows | "No transactions yet" | 1: 500 with Retry |
| Transfer | 8 | Send disabled, spinner | none: a form | 6, plus success |
| Talk to support (phase 11) | none (low) | the button disabled, spinner; off too until a topic is picked | none: a form | none: banners, section 1 |
| Join a support call (phase 11) | none (low) | Join disabled, spinner | "This link is incomplete." with no code in the address | none: banners, section 1 |
| Chat panel (phase 8) | none (low) | a spinner; "The bot is answering…" after a message; a voted answer's thumbs wait while its vote is out | "No messages yet. Ask how the bank works." | none: banners, section 1 |

Why the Transfer 500 has Retry (D64, 2026-11-22): the client sends a new
`Idempotency-Key` with each transfer, and Retry resends the same key. If
the first request committed before the failure, the server returns that
transfer instead of moving the money twice. Before D64 was built, this
board had no Retry and told the user to check the list first.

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
Since WB-102 the classic look has its own colours and type (section 7);
the table below is the boards' palette.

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
Enter a valid email address.
••••••••
Use 15 to 64 characters.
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
Enter a valid email address.
••••••••••••••••••••••••••••••••••••••••••••••••
Use 15 to 64 characters.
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
Enter a valid email address.
0
Enter an amount of at least ₪0.01.
6000.00
The amount is more than your balance.
nobody@example.com
No verified account has that email.
You cannot send money to yourself.
Something went wrong on our side.
Retry
Transfer done
21 Nov 2026, 09:30
-₪10.50
Send another
```

## 5. Check results

A Python script (run from the session scratchpad, not committed) checks
the 4 SVGs against this file. The first one was lost with its scratchpad;
it was rebuilt on 2026-11-22 (WB-69) from this list, and on `7b6413c` it
gave run 3's counts and result. It fails when:

- a section 1 message is not found in its source (`docs/openapi.yaml`,
  `client/src/api/errors.ts` (D105), `server/src/validation.ts`, or Zod's
  output, run live), or a spec error code has no row;
- with `--pages`: a message a page shows is not in the client's code
  (`client/src/`, tests and generated types left out);
- a `<text>` or `<tspan>` string is in an SVG and not in section 4, or the
  other way round;
- a section 1 message has no place on its page's boards, or a board
  label's code has no section 1 row on that page;
- an SVG is not valid XML, a board is not 1440 x 1024, or boards and
  labels differ in number;
- a box is off the 8 px grid (a text baseline off the 4 px half-step), a
  colour is outside section 3, a text node is not Roboto, money is not in
  `₪0.00` form, or any text holds "lorem".

**It can fail:** planted faults each failed it: a changed message, a
lorem string, `₪5230.5`, a 161 px width, an off-palette colour, an extra
text node, a broken tag, a message missing from its source, and an extra
board labelled `NOT_FOUND` added to both the SVG and section 4. The
rebuilt script failed on a changed client field text, an SVG that kept a
Zod text, a banner text missing from `client/src`, `-₪10.5` and a 1441 px
width.

| Run | When | Files | Result |
|---|---|---|---|
| 1 | 2026-11-21 23:09 | working tree at `50fa04a` | XML ok x4; text nodes 179 + 97 + 65 + 102, 0 `<tspan>`; missing 0, not in the spec 0, failures 0; exit 0 |
| 2 | 2026-11-21 23:10 | a fresh `git worktree` of `50fa04a` | the same counts; missing 0, not in the spec 0, failures 0; exit 0 |
| 3 | 2026-11-22 13:10 | working tree after D64: Transfer 500 gets Retry, map row `IDEMPOTENCY_KEY_REUSED` | map 36 rows, 17 spec codes; text nodes 179 + 97 + 65 + 102; missing 0, not in the spec 0, failures 0 |
| 4 | 2026-11-22 13:11 | a fresh `git worktree` of that commit | the same; failures 0 |
| 5 | 2026-11-22 16:40 | `main` at `1149270` (after #74 added `FOREIGN_ORIGIN`) | map 36 rows, 18 spec codes; failures 1: `FOREIGN_ORIGIN` had no row |
| 6 | 2026-11-22 16:41 | working tree for WB-69: client field texts (D105), `FOREIGN_ORIGIN` row, `--pages` | map 37 rows, 18 spec codes; text nodes 179 + 97 + 65 + 102; failures 0 |

Per SVG (runs 1-6): `registration.svg` 15 boards, 56 distinct strings;
`login.svg` 10, 32; `dashboard.svg` 4, 45; `transfer.svg` 8, 36. Map: 35
rows, 16 spec codes, every message found in its source.

## 6. The Y2K theme (D111, 2026-11-23, for fun)

A second look for the same pages: a parody of the 2000s web. Classic,
the look in sections 1-5, stays the default; this file's boards and the
check in section 5 cover classic only.

- **Switch, a secret since 2026-11-26 (his ask):** classic shows no
  button. The word "speed" in the brand headline on Log in and Sign up is
  a button that looks like the rest of the headline (`SecretWord` in
  `ThemeMode.tsx`). Y2K opens with a "SECRET FOUND!!!" banner holding a
  big "Take me back to 2026" button, and keeps "Back to 2026" in the
  header. The pick is saved in `localStorage` (`wb-theme`); `?theme=y2k`
  or `?theme=classic` in the URL wins, so a link can show either look.
- **Look** (`client/src/theme/themes.ts`): navy `#000080`, Windows 98
  grey `#c0c0c0` cards with ridge borders, raised button bevels, square
  corners, a CSS starfield, Comic Sans text and Times headings.
- **Texts and behaviour** are the same as classic: every message in
  section 1 shows unchanged.
- **Parody frame, exaggerated on his ask** (`client/src/theme/Y2kChrome.tsx`
  places the parts in `Y2kParts.tsx`; all copy in `slogans.ts`), around
  the card or the 960 px column. Above: a rainbow WordArt welcome in
  plain words ("Welcome to the Future of Money"), a cliche ticker, and
  the page's slogan with "NEW!", "HOT!" and fine print. Below (no
  under-construction stripe since 2026-11-24, his ask, WB-83): a
  buzzword mission statement, ten 88x31
  badges, a hit counter, "Best viewed in Netscape Navigator 4.0", frames
  links, a webring, "WE SURVIVED" Y2K, and a last line saying it is a
  parody. Card headings are rainbow italics.
- **Parody ads that keep coming back** (`Y2kAds.tsx`, parts in
  `AdParts.tsx`, timing in `useRecurringAd.ts`, copy in `ads.ts`),
  linking nowhere. **Only the banner jokes about the bank** (his pick
  2026-11-25, WB-91): 16 dry, specific ads in sentence case about fees,
  fine print, consent, loyalty schemes and hype, as WB-79 asked ("Free
  checking\*: looking at your balance is ₪3 a look"). The 8 skyscraper
  ads and the ads inside the pages are loud parody of 1999 web junk: a title in capitals ending in !!! or ?!?, a made-up
  product ("FREE CURSORS!!!", "THE WHOLE INTERNET ON CD-ROM!!!", "IS
  YOUR TOASTER Y2K READY?!?"), no bank word and no web address
  (`parody.test.ts`). The pop-up sells like an ad of today (below).
  - **Slots:** a 468x60 banner per page; two 120x600 skyscrapers at
    the page's edges from 1280 px, below the tickers; a Windows 98
    pop-up with ads of today, bottom right, and the scam pop-up, bottom
    left, each 220 px wide (a real corner ad is 300 px: at that
    width the pop-up would reach the Transfer form under ~1,140 px). On Transfer neither covers the Amount field or Send at 1280,
    1366, 1440 or 1920 px, in any of the pop-up's 3 spots: the form is
    410 px wide (WB-84, Playwright, 2026-11-24). Each is an `<aside>` with its own name
    ("Banner ad"), not a dialog: it blocks nothing.
  - **[X] on every ad.** A closed ad comes back after 6 s with the next
    one (`AD_SECONDS`); a closed banner keeps its space ("This ad was
    closed. It misses you already."), so the form never jumps. Banners
    and skyscrapers also rotate every 12 s. The pop-up counts the page's
    closes and mocks you ("You closed 2 ads. Our ad team is worried.").
  - **The pop-up's order is random (his ask, 2026-11-26):** shuffled
    rounds (`popOrder` in `popups.ts`), each showing all 6 ads once, and
    never the same ad twice in a row. Banners and skyscrapers keep their
    fixed order.
  - **No ad shows twice at once:** banners and skyscrapers have pools of
    their own, and the skyscrapers walk theirs left on even places,
    right on odd ones.
- **The pop-up: ads of today (his picks 2026-11-25, WB-94;** copy in
  `popups.ts`, drawn by `PopUpLooks.tsx`). Six ads of the 2010s-2020s in a
  Windows 98 window like the scam pop-up (his change the same day, WB-95:
  the ads stay, the modern white card went), the ad's label in the title
  bar and grey push buttons. Since WB-101 (his pick the same day: "don't
  show 3 items in a boring way") each ad has a layout of its own and the
  trick real clickbait uses: a spotlight story with a "SHOCKING" sticker,
  a red circle and arrow and "1 of 37"; a 2x2 photo grid ("#3 WILL SHOCK
  YOU"); a fake video (a play button, "0:47", "WATCH BEFORE IT'S
  DELETED"); a before/after split with its asterisk ("*After: 5 filters
  and better light."); and two shop listings, one with a "SOLD OUT SOON"
  stamp and a starburst "-93%", one with a "FLASH SALE" bar (a struck-out
  price, "Only 3 left in stock!", "Offer ends in 09:59 (every day since
  2019)"). The tilts are fixed: nothing new moves. Topics: miracle cures,
  beauty and clickbait. Each labels itself ("Sponsored", "Ad",
  "Paid partnership"), as real ads must. Nothing in it is a button or a
  link but its [X]; emoji stand in for photos, and they and every drawn
  mark (circle, arrow, play button) are `aria-hidden`;
  prices are whole agorot shown unsigned. Tests: `popups.test.ts` (CI);
  `Y2kAds.test.tsx` checks every text shows and the [X] is the only button.
- **Ads that act out their joke (his ask, 2026-11-23, WB-79; the toolbar
  on his pick 2026-11-25, WB-91; none in the bottom-right pop-up since
  WB-94, his pick 2026-11-25: only its [X] works, and it closes at once;** rules in
  `gags.ts`, drawn by `AdGags.tsx`). Every control is a real button with
  its own name; only a press changes anything (no timer, nothing new
  moves), and a banner or skyscraper you press stops rotating until its
  [X]. Tests:
  `gags.test.ts` (CI), `Y2kAds.test.tsx` (by hand).

| Ad (where it opens) | Behaviour |
|---|---|
| Punch the piggy (Login banner) | the piggy is a button; the 3rd punch wins "an expired PDA voucher", and the fee counts every punch (₪2.50 x n) |
| Your call is important to us (Dashboard banner) | "Press 1 for a human" moves you 2 places back in the queue, with a new hold line each time |
| Instant transfers (Send money banner) | a progress bar in business days: each "Make it instant" buys a tenth of a day for one more fee; 50 fees and it arrives |
| FREE TOOLBAR!!! (left skyscraper, first) | each "INSTALL!!!" stacks one more toolbar over a small browser window; each takes a fifth of the website, and at five it is gone |

- **Scam pop-ups (his pick, 2026-11-24, WB-83;** copy in `scams.ts`,
  drawn by `ScamAd.tsx`), in place of the cookie notice: four satire
  scams, one per comeback: a prize you pay shipping for, "verify your
  account", a miracle exchange rate, a prince who needs a fee first. The
  bait button ("Claim my prize", "Verify now") swaps the pitch for the
  catch, which names the red flag ("A real bank never asks you to verify
  from a pop-up."); the [X] closes it. Limits: obvious parody, no field,
  no link, no real bank, brand or domain name, and nothing new moves
  (`scams.test.ts` in CI, `Y2kSponsored.test.tsx` by hand).

- **Ads inside the pages** (`Y2kSponsored.tsx`, copy in `sponsors.ts`):
  a "presented by SYNERGEX(TM)!!!" line under the brand; a
  classified-style "SPONSORED" note in each card (Login: "FORGOT YOUR
  PASSWORD?!? So did we!!!"; Dashboard, under the table: "CUSTOMERS WHO
  VIEWED THIS PAGE ALSO BOUGHT!!!: a mouse pad, a second mouse pad...");
  a calculator-watch sponsor in small print under the balance; a "CLIP &
  SAVE!!!" floppy-disk coupon in the footer. All of it web junk, none of
  it bank (WB-91). **No ad enters the balance or the
  transaction table, and no ad text is a signed ₪ amount**, so no ad can
  pass for money (`sponsors.test.ts`, `Y2kSponsored.test.tsx`).
- **Toned down (his ask, 2026-11-23):** the system mouse cursor (no
  star), one ticker (the e-stock ticker is gone), and only three things
  move: the ticker, the "NEW!" blink and the ad piggy (now a button
  that dodges; it stands still under reduced motion). The WordArt and
  the ad buttons stand still (`themes.test.ts`).
- **Calmer top (his ask, 2026-11-23, WB-79):** the "1,000,000th
  visitor" prize bar and the progress bar stuck at "Loading the
  e-Revolution... 99%" are gone, and the WordArt drops its `~*~` and
  aLtErNaTiNg case. The page's own slogan is now the first line under
  the ticker (`Y2kChrome.test.tsx`, `slogans.test.ts`).
- **Motion limits** (`motion.ts`): nothing flashes more than 3 times a
  second (WCAG 2.3.1, seizure risk; `motion.test.ts`), and under
  `prefers-reduced-motion` nothing moves.

## 7. The classic look, polished (WB-102, his picks 2026-11-25)

Sections 1-5 still set the pages, texts and errors; this section sets the
look (`client/src/theme/classic.ts`). The boards in `docs/design/` keep
the layout and the texts, not the colours.

- **Glass over an aurora (his pick: light):** cards are frosted white
  glass (72% white, 20 px blur, 20 px corners, a soft shadow) over three
  pastel lights (indigo, sky, violet) on `#f6f7fb`; the app bar is glass
  too.
- **Type:** the device's own UI font (SF Pro, Segoe UI, Roboto), tight
  headings, buttons in sentence case; the balance in an ink-to-indigo
  gradient.
- **Colours:** text `#0f172a`, muted `#475569`, primary indigo `#4f46e5`
  to `#4338ca`, success `#166534`, error `#b91c1c`, field border
  `#7c8799`.
- **Contrast:** every ink keeps 4.5:1 and field borders 3:1 on the
  darkest spot the glass can make; MUI's own green, red and field grey
  fall to about 4:1, 3.9:1 and 1.7:1 there (`classic.test.ts` computes it).
- **Motion (his pick: CSS, no library):** cards rise in (0.6 s), table
  rows follow 40 ms apart, buttons lift on hover and press in on a click,
  fields glow on focus, the aurora drifts (24 s, there and back). All of
  it sits inside `prefers-reduced-motion: no-preference`, so under
  `reduce` nothing moves (`classic.test.ts`; checked in Chrome).
- **Brand panel (his pick: restyle + brand panel;** copy in
  `client/src/theme/brand.ts`, drawn by `BrandPanel.tsx`): Log in and Sign
  up show "Money that moves at your speed.", a lead and 3 features on
  glass tiles (transfers by email, whole agorot, the 6-digit sign-up)
  beside the card from 900 px, under it on a phone. The card comes first
  in the page, so it is read first; classic only. It slides in once 15% of
  it is in view (`useReveal.ts`, IntersectionObserver), each part 90 ms
  after the last. The copy claims only what the app does: no insurance,
  interest, rates or security claims (`brand.test.ts`). Its headline and
  lead sit on the bare aurora, so they use inks checked there (3:1 for
  the 48 px headline, 4.5:1 for the lead).
- **Phones:** no sideways scroll on any page at 375, 768, 1366 or 1920
  px; on a phone the app bar hides the email, the balance card wraps, and
  a signed amount never breaks.
- auto-picked (low): the system font stack, not a web font: no new
  dependency and no font download.

## Auto-picked (low)

- auto-picked (low): one board per response, never two codes on a board.
- auto-picked (low): a 400 board shows the spec's "Some fields are
  invalid." as a banner and each `details` message under its field.
- auto-picked (low): field errors showed the server's text until D105; now the client's.
- auto-picked (low): the Transfer page shows no balance, so it makes no
  second request; the Dashboard shows it.
- auto-picked (low): the "Try the demo" button with its line, and the demo
  Transfer page's helper line (D125, #150), are not on the phase-4 boards,
  so section 4 leaves them out; `Demo.test.tsx` checks their text.
- auto-picked (low): MUI's default palette and type sizes.
- auto-picked (low): D99's 300-line cap counts code; an SVG is drawing
  data, one element per line, so `registration.svg` has 301 lines.
- auto-picked (low): the check script stays out of the repo, as the task
  set; committing it to `scripts/` would be a guarded change (D84).
