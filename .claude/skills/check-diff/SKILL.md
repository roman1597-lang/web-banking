---
name: check-diff
description: Review a web-banking diff against the phase's "Watch AI for" list, AGENTS.md's rules and the spec, citing a requirement or decision per finding. Use for the self-review that AGENTS.md step 4 asks for, and fix every finding, or say in the PR why not; at a phase end, hand its table to the developer instead. It runs in its own subagent, which sees none of this conversation and only reports: always pass the worktree's full path; add a commit range only to check part of the work. Named check-diff because /review is a built-in command.
argument-hint: "<worktree path> [commit range]"
context: fork
agent: reviewer
background: false
---

# Check a diff

To check: $ARGUMENTS

That is the worktree's path, and a commit range when only part of the work
is to be checked.

1. Get the diff there: the range if given, else all of the branch's work,
   committed or not: `git diff --merge-base origin/main` plus untracked
   files. Stop and answer only `not checked: <why>` when no path is given,
   when the diff is empty, or when the folder is on `main` and no range is
   given. Never guess a folder.
2. Read the current phase's "Watch AI for" list in `PROGRESS.md`, the
   rules in `AGENTS.md`, and the parts of `docs/openapi.yaml` the diff
   touches, all from that worktree.
3. Check each changed file against them. Run what can be run (the lint,
   the tests); quote only output from this run.
4. Report one table, most severe first:

   | # | File:line | Finding | Breaks | Fix |
   |---|---|---|---|---|

   - `Breaks` names a requirement row (`5b`), a decision (`D4`) or a
     "Watch AI for" item. A plain bug that breaks none of them stays,
     marked `none`; any other finding that can name none is dropped.
   - Then `Checked: <path>, <range or "the branch's work">, <N> files`.
   - Last line: `Checks: lint exit N, tests N/M passed` and the verdict:
     `fix first` when there is a finding; `ready to commit` only when every
     check the diff needs ran here and passed; else `no findings, but not
     run: <which checks>`.
5. Report only: change no file, commit nothing.
