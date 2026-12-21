# Decisions D129-D134 (fix wave 9, phase 7 kickoff)

Moved from `PROGRESS.md` on 2026-11-30 at the phase 8 kickoff, to keep it
at 100 lines or fewer (D99). Text unchanged; all are built and still hold
(`AGENTS.md` carries D129's and D130's steps).

**D129, D130 (2026-11-26, fix wave 9, `exports/164`): auto-picked (on his delegation, 2026-11-26).** D129 each task in its
own scratchpad worktree; this folder stays on `main`; merges drop `--delete-branch` (D59's shared tree only for reading). D130
pre-push and CI also scan commit and tag messages; the hook fails closed on gitleaks errors and stale `origin/*` refs.
D129 amended 2026-12-21 (his Q1 a and Q2 a, ledger SYS-391, inspector findings G8 F1 and F2): worktrees live under
`~/GitProject/wb-worktrees/`, not the scratchpad (a reboot wipes `/tmp`, and the backup never copied it); the main folder is
fast-forwarded with `git pull --ff-only` at task pick and after each merge.

**2026-11-28, phase 7 kickoff (`exports/168`; his picks):** D131 the event
contract is an AsyncAPI 3 file, `docs/asyncapi.yaml`, linted through
`redocly.yaml`'s `apis:`; its payload points at the spec's `Transaction`.
D132 `transfer:received` carries the new transaction, signed per viewer.
D133 the server closes a socket at its token's `exp`; the client refreshes
and reconnects. D134 no notice kept: each connect and reconnect reloads
`GET /account`. Auto-picks and reasons: `git show 50fc3da:docs/phases.md`.
