---
name: phase-report
description: At each web-banking phase end (the D49 break), show the developer what the phase built, in one fixed, scannable shape, so he can verify it looks right before the next phase. Use when the last task of a phase is committed, or when he asks what a phase did.
---

# Phase report: the break

Write it in chat, in this order, from what is on disk and in git now:
`git log` for the phase, `PROGRESS.md` (Requirements, Decisions, session
log), the check outputs of this run. Plain words; no claim without a file,
a commit or an output behind it.

```markdown
## Phase N - <name>: done, waiting for your check

**In one line:** <what exists now that did not before>

### What was built
| Req | What it does now | Where | Check |
|---|---|---|---|
| 5a | sends money by email + amount | `server/src/transfer.ts`, `a1b2c3d` | test 5a passes |

### Decisions this phase
| # | Pick | How |
|---|---|---|
| D13 | Argon2id | you, 2026-11-14 / auto-picked (no viable alternative, D48) |

### What the AI got wrong, and what caught it
- <from the phase's session-log rows; "nothing caught" if none>

### See it yourself (about 10 minutes)
1. `<command>` -> expect `<output>`
2. Open `<file>`: <the one part to look at, and why>

### Your checks
- **Done when:** `<command>`; it passes when <what it prints>.
- **Explain-back (D42):** <questions on the auth middleware, the
  transfer or the LangGraph graph, when the phase built one>
- **Quiz (D44):** <the phase's worksheet questions, one line each>

Reply "looks good" to close the phase, or name what is wrong.
```

Rules:

- **Every built row has a check result** from this run. A row with no
  check says "not checked" in bold; never "should work".
- **"See it yourself"** gives at most 3 steps he can run or open, each with
  the expected result, so he sees the work and does not only read about it.
- **The explain-back and the quiz together** get the fewest questions that
  cover every topic the phase added, never a fixed count (`AGENTS.md`,
  step 7). Their questions follow the quiz rules in
  `~/GitProject/.claude/rules/ai-projects.md`.
- After "looks good": tick the phase in `PROGRESS.md` (Status table), add
  the playbook entries its log rows earned to `~/GitProject/AI_LEARNING.md`, commit,
  and wait for him to start the next phase (D49).
