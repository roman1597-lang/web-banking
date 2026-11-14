# Sequence diagrams

The API's three flows in time order (D24, D25): sign up with the passcode,
log in with refresh and log out, and the transfer. They follow
`docs/openapi.yaml`. `npm run check:diagrams` proves it: every call and
status here is in the spec, and every status and error code in the spec
shows up here.

- A solid arrow (`->>`) is a request; a dashed one (`-->>`) a response.
- An `alt` block holds one branch per outcome, checked top to bottom.
- Any step can also fail with 500 `INTERNAL_ERROR`, the spec's `default`
  response; the diagrams leave it out.
- Limits come from the D10 table in `PROGRESS.md`. Open decisions are
  named where they apply: D32 (token lifetimes, cancel at log-out) and D15
  (how transactions are stored).

## 1. Sign up and verify the passcode

Rows 1a-1c, 2a-2c, 3b, 6b.

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant A as API
    participant D as Database
    participant E as Email service

    B->>A: POST /auth/signup (email, password, phone)
    alt a field breaks the schema (1c)
        A-->>B: 400 VALIDATION_FAILED, details per field
    else valid body
        A->>D: find the user by email
        alt a verified account has this email (1b)
            A-->>B: 409 EMAIL_TAKEN
        else unverified, last passcode sent under 60 s ago
            A-->>B: 429 RESEND_TOO_SOON, Retry-After
        else unverified account (D10)
            A->>D: replace the passcode, tied to this sign-up's password and phone (D61)
            A->>E: email the new 6-digit passcode
            A-->>B: 200 (body: email)
        else new email (1a)
            A->>D: create an unverified user, random balance 1,000-10,000 ILS (3b)
            A->>D: store the passcode (hashed, 5 minutes, 5 tries), tied to this sign-up's password (D61)
            A->>E: email the 6-digit passcode (2a)
            A-->>B: 201 (body: email)
        end
    end

    Note over B,E: The user reads the email and types the passcode.

    opt no email arrived (6b)
        B->>A: POST /auth/passcode/resend (email)
        alt a field breaks the schema
            A-->>B: 400 VALIDATION_FAILED
        else valid body
            A->>D: find an unverified user by email
            alt last passcode sent under 60 s ago
                A-->>B: 429 RESEND_TOO_SOON, Retry-After
            else unverified account
                A->>D: replace the passcode, tied to the same sign-up's password
                A->>E: email the new passcode
                A-->>B: 204
            else any other email
                A-->>B: 204, nothing sent: the same answer reveals nothing
            end
        end
    end

    B->>A: POST /auth/verify (email, passcode, password from the sign-up form)
    alt a field breaks the schema
        A-->>B: 400 VALIDATION_FAILED
    else valid body
        A->>D: find the user and the waiting passcode
        alt 5 wrong tries already used (D10)
            A-->>B: 429 TOO_MANY_TRIES, ask for a new passcode
        else passcode older than 5 minutes
            A-->>B: 401 PASSCODE_EXPIRED
        else unknown email, no passcode, wrong passcode, or not this code's sign-up password (2c, D61)
            A->>D: count a wrong try, if a passcode waits
            A-->>B: 401 INVALID_PASSCODE
        else right passcode with its sign-up's password (2b)
            A->>D: mark the user verified, turn on that sign-up's password and phone, delete the passcode
            A-->>B: 200 (body: email), Set-Cookie access_token and refresh_token
            Note over B: To the dashboard (diagram 3 shows GET /account)
        end
    end
```

## 2. Log in, refresh, log out

Rows 4a, 4b, 3a, 6a, 3d.

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant A as API
    participant D as Database

    B->>A: POST /auth/login (email, password)
    alt a field breaks the schema
        A-->>B: 400 VALIDATION_FAILED
    else valid body
        A->>D: count failed logins for this email in the last 15 minutes
        alt 5 failures already (D10)
            A-->>B: 429 TOO_MANY_ATTEMPTS, Retry-After
        else fewer than 5 failures
            A->>D: find the user, compare the password hash
            alt unknown email or wrong password (4b)
                A->>D: record a failed login
                A-->>B: 401 INVALID_CREDENTIALS, the same answer for both
            else right password, email not verified
                A-->>B: 403 EMAIL_NOT_VERIFIED
            else right password, verified (4a)
                A-->>B: 200 (body: email), Set-Cookie access_token and refresh_token
            end
        end
    end

    Note over B,D: Later the access token expires (lifetimes: D32).

    B->>A: GET /account, access_token cookie
    A-->>B: 401 NOT_LOGGED_IN (3a)
    B->>A: POST /auth/refresh, refresh_token cookie (6a)
    Note right of A: Looks the token up in the Database only if D32 stores it
    alt refresh cookie missing, expired or cancelled
        A-->>B: 401 INVALID_REFRESH
        Note over B: To the login page
    else valid refresh cookie
        A-->>B: 204, Set-Cookie new access_token (and refresh_token if D32 rotates it)
        B->>A: GET /account again, new access_token cookie
        A-->>B: 200 Account
    end

    B->>A: POST /auth/logout, refresh_token cookie (3d)
    alt no refresh cookie
        A-->>B: 401 NOT_LOGGED_IN
    else refresh cookie sent
        Note right of A: Cancels the refresh token on the server only if D32 picks that
        A-->>B: 204, Set-Cookie clears both cookies (Max-Age=0)
        Note over B: To the login page
    end
```

## 3. Transfer

Rows 5a-5c, 3c. Two people: the sender and the receiver.

```mermaid
sequenceDiagram
    autonumber
    participant S as Sender's browser
    participant A as API
    participant D as Database
    participant R as Receiver's browser

    S->>A: POST /transfers (toEmail, amountAgorot), access_token cookie
    alt no valid access cookie
        A-->>S: 401 NOT_LOGGED_IN, then refresh as in diagram 2
    else a field breaks the schema: amount not a whole number of 1 or more, bad email
        A-->>S: 400 VALIDATION_FAILED, details per field
    else valid body
        A->>D: load the sender (from the access token) and the verified receiver by toEmail
        alt toEmail is the sender's own (D10)
            A-->>S: 422 SELF_TRANSFER
        else no verified account has toEmail
            A-->>S: 422 RECEIVER_NOT_FOUND
        else receiver found
            Note over A,D: One unit: every write below happens, or none does
            A->>D: subtract amountAgorot from the sender only if the balance covers it, in one step
            alt balance too low (5b)
                A->>D: cancel the unit, nothing changed
                A-->>S: 422 INSUFFICIENT_FUNDS
            else balance covers it (5a)
                A->>D: add amountAgorot to the receiver
                A->>D: store the transaction (storage: D15)
                A-->>S: 201 Transaction, amountAgorot -1050 (the sender's view)
            end
        end
    end

    R->>A: GET /account, the receiver's access_token cookie
    A->>D: balance and last 10 transactions, newest first
    A-->>R: 200 Account, the same transaction with amountAgorot +1050 (5c)
```

**Why the balance check and the subtraction are one step:** if the API
reads the balance first and subtracts later, two transfers sent at once can
both pass the check, and the balance goes below zero.
