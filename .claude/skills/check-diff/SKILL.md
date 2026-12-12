---
name: check-diff
description: Review a web-banking diff against the phase's "Watch AI for" list, AGENTS.md's rules and the spec, citing a requirement or decision per finding. Use before each task's commit (self-review), and fix every finding before the commit; at a phase end, hand its table to the developer instead. It runs in its own subagent, which sees none of this conversation and only reports: always pass the worktree's full path, then the commit range when the work is committed. Named check-diff because /review is a built-in command.
argument-hint: "<worktree path> [commit range]"
context: fork
agent: reviewer
background: false
---

# Check a diff

To check: $ARGUMENTS

That is the worktree's path, then a commit range or a branch when the work
is committed.

1. Get the diff there: the range if given, else `git diff HEAD` plus
   untracked files. No path given, or an empty diff: stop, and answer only
   `not checked: <no path, or empty diff in PATH>`. Never guess a folder.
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
   - Last line: `Checks: lint exit N, tests N/M passed` and the verdict
     `ready to commit` or `fix first`.
5. Report only: change no file, commit nothing.
