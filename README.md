# Web Banking

A full-stack banking app: sign up with an emailed passcode, log in, see your
balance and recent transactions, and send money to another user by email.

**Live:** <https://web-banking-app.onrender.com>. Press **Try the demo**
for a throwaway account with a random balance: no sign-up, deleted after
24 hours. The free host sleeps when idle, so the first load can take up to a
minute.

[![CI](https://github.com/roman1597-lang/web-banking/actions/workflows/ci.yml/badge.svg)](https://github.com/roman1597-lang/web-banking/actions/workflows/ci.yml)
[![gitleaks](https://github.com/roman1597-lang/web-banking/actions/workflows/gitleaks.yml/badge.svg)](https://github.com/roman1597-lang/web-banking/actions/workflows/gitleaks.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Built by **Roman Pologrudov**:
[LinkedIn](https://www.linkedin.com/in/roman-pologrudov-58ab19219).

![Log-in page with the "Try the demo" button](docs/screenshots/login.png)
![Dashboard: balance and recent transactions](docs/screenshots/dashboard.png)

## How it was built: AI writes, I decide and verify

This project is built with an AI coding agent (Claude Code) on purpose.
Learning to direct and check AI-written code is half the goal. The split:

| The AI agent | Me |
|---|---|
| Writes the code, the tests and the docs | Decides the spec and every design trade-off |
| Opens one small pull request per task | Reviews each phase and runs its done-when checks |
| Explains each PR in an interview card | Answers a quiz and an explain-back per phase |

What that looks like in the repo:

- **Spec first.** [`docs/openapi.yaml`](docs/openapi.yaml) is the contract.
  The server adds no endpoint, field or status code outside it, and CI
  fails if the client's generated types drift from it.
- **Every decision is logged.** Nearly 200 numbered decisions, each with its
  options and trade-offs: [`PROGRESS.md`](PROGRESS.md) and
  [`docs/archive/`](docs/archive/).
- **Rules the agent must follow:** [`AGENTS.md`](AGENTS.md), including the
  "Watch AI for" list each phase is reviewed against.
- **PRs explained.** [`docs/interview.md`](docs/interview.md) holds 250+
  cards, one per PR: what it does, and the questions an interviewer would ask.
- **330+ merged pull requests,** small and reviewable: at most one endpoint each.

## Engineering highlights

**Money and data**

- Money is stored as integer agorot (1/100 shekel), never a float:
  ₪0.10 + ₪0.20 is always ₪0.30.
- One transfer is one MongoDB transaction: the debit, the credit and the
  record commit together or not at all
  ([`transfer.ts`](server/src/store/mongo/transfer.ts)).
- An `Idempotency-Key` header makes a retried transfer safe: the same key
  returns the first result instead of sending the money twice.

**Security**

- Login lives in two httpOnly cookies: a 15-minute access token (JWT) and a
  7-day refresh token. The refresh token rotates on every use, and the
  database keeps only its SHA-256 hash
  ([`tokens.ts`](server/src/services/tokens.ts)).
- Passwords are hashed with Argon2. Passcodes expire in 5 minutes and allow
  5 tries.
- Rate limits: 5 failed logins per email and 20 per IP in 15 minutes.
- No account enumeration: an unknown email gets the same answer as a wrong
  password.
- CSRF defence on top of `SameSite=Lax`: a POST from a foreign `Origin`
  gets 403.
- The server fails closed: in production it refuses to start with insecure
  cookie settings.
- Secret scanning twice: a pre-push hook scans every commit before it
  leaves the machine, and CI scans the full history on every push.

**Delivery**

- The API ships as a multi-stage Docker image that runs as a non-root user
  ([`Dockerfile`](Dockerfile)).
- Render deploys a commit only after its CI checks pass on `main`.
- The pages and the API share one origin, so login cookies work without
  cross-site rules.
- Every error is JSON `{ code, message }` from one Express error handler.

## The help bot (phase 8)

A customer-service bot answers questions about the bank's rules. Visitors
who are not logged in get it on `POST /chat/visitor`. It runs on Claude
(`claude-haiku-5-5`) and never gets account data: no email, balance or
transaction.

- **One JSON answer.** Each reply says its kind: answered, off-topic, or
  unknown (the rules don't cover it). The server checks the shape before it
  trusts the text, and the page shows it as plain text.
- **Tested before it goes live.** 28 AI-written cases, each approved by me,
  are checked by code, not by another LLM. Attack cases must pass 20 runs
  of 20. A held-out set was scored only at the end, and two planted breaks
  prove the eval can fail. Every result, the failed ones too:
  [`docs/evals.md`](docs/evals.md).
- **Bounded cost.** Message caps per account, per IP and per day, a
  1,000-character message, a token cap and a monthly spend limit.
- **Traced** in Langfuse, with emails and codes masked.

## The banking assistant (phase 9)

Logged-in users get an AI assistant on `POST /chat`: a LangGraph graph on
the same Claude model ([`server/src/assistant/`](server/src/assistant/)).
It reads only the signed-in user's own account, and it can send money
after the user says yes.

- **Three tools.** `get_balance`, `get_recent_transactions` (the other
  person's email masked) and `send_money`.
- **The sender is the login, never the chat.** Our code binds the user
  from the JWT to the run; no tool has an argument for it.
- **No money moves without a yes.** `send_money` never runs as a tool. Our
  code builds a card from the call's arguments, the run pauses, and the
  money moves only on the user's yes to that card within 5 minutes,
  through the transfer service's own checks.
- **A transfer runs alone.** A reply that mixes `send_money` with another
  call is refused whole in code.
- **Demo accounts** may pay only another demo account, such as the shared
  one.
- **Bounded.** One 30 s budget per run for all its model calls, at most 5
  calls a run.
- **Traced** in Langfuse, with every number and email replaced.
- **Its eval:** the tuning set passed 34 of 34. The last held-out score
  failed 11 of 12; the one case is a known limit that moves no money:
  [`docs/evals.md`](docs/evals.md).

## Architecture

```mermaid
flowchart LR
    B[Browser: React app] -->|/api/*, same origin| S[Render static site]
    S -->|rewrite| A[API: Express in Docker]
    A --> M[(MongoDB Atlas)]
    A --> E[Resend: passcode and call emails]
    A --> C[Claude API: help bot, assistant]
    A -.-> L[Langfuse: chat traces]
    B -.->|video call, signed token| J[8x8 JaaS: Jitsi]
```

The request flows, step by step: [`docs/sequence-diagrams.md`](docs/sequence-diagrams.md).

## Tech stack

| Layer | Tools |
|---|---|
| Frontend | React 19, TypeScript, Material UI, Vite |
| Backend | Node.js 26, Express 5, TypeScript, Zod, jose (JWT), Argon2, Socket.IO |
| AI | Claude API, LangGraph, Langfuse |
| Data | MongoDB Atlas, Mongoose |
| Testing | Jest + Supertest, an in-memory MongoDB, Vitest, Playwright |
| Delivery | Docker, GitHub Actions, gitleaks, Render |
| API design | OpenAPI 3, Redocly lint, Postman |

## Tests and checks

Every pull request runs:

1. `npm run lint:api`: lints the OpenAPI spec.
2. Regenerates the client's API types and fails if they changed.
3. `npm run typecheck`: TypeScript over the server, the client and the tests.
4. `npm run build`: the client's production build.
5. `npm test`: API tests (Jest + Supertest against an in-memory MongoDB
   replica set), then the client's unit tests (Vitest).

A Playwright end-to-end test runs the full flow against the deployed site:
log in, send money, see it on the dashboard, log out.

## Run it locally

You need Node.js 26 and a MongoDB replica set (transactions need one; the
MongoDB Atlas free tier works).

```sh
npm ci
cp server/env.example server/.env   # fill in the values; comments explain each
npm run build -w server && npm start -w server   # API on http://localhost:3000
npm run dev -w client                            # app on http://localhost:5173
npm test                                         # all tests
```

In development, passcode emails go to Ethereal, a fake inbox: the server
prints a preview link for each one.

## Project layout

| Path | What is there |
|---|---|
| `client/` | The React app; `e2e/` holds the Playwright test |
| `server/src/` | The Express API: routes, services, MongoDB store |
| `server/test/` | API tests |
| `docs/` | The spec, sequence diagrams, UI design, deploy runbook |
| `postman/` | A Postman collection for the API |

## Roadmap

Built in 13 phases. Done: the API spec, the backend, MongoDB, the UI design,
the frontend, Docker and the deploy, live transfer notifications
(Socket.IO), a customer-service chatbot, an AI banking assistant
(LangGraph) and video calls with support (Jitsi). Next: backend and
frontend tests.
The plans:
[`docs/phases.md`](docs/phases.md).

## License

[MIT](LICENSE)
