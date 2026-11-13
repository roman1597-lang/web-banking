---
name: check-diff
description: Review a web-banking diff against the phase's "Watch AI for" list, AGENTS.md's rules and the spec, citing a requirement or decision per finding. Use before each task's commit (self-review) and at a phase end, when the developer checks the phase. Named check-diff because /review is a built-in command.
---

# Check a diff

1. Get the diff: the argument if given (a commit range, a branch), else
   `git diff HEAD` plus untracked files.
2. Read the current phase's "Watch AI for" list in `PROGRESS.md`, the
   rules in `AGENTS.md`, and the parts of `docs/openapi.yaml` the diff
   touches.
3. Check each changed file against them. Run what can be run (the lint,
   the tests); quote only output from this run.
4. Report one table, most severe first:

   | # | File:line | Finding | Breaks | Fix |
   |---|---|---|---|---|

   - `Breaks` names a requirement row (`5b`), a decision (`D4`) or a
     "Watch AI for" item. A finding that can name none is dropped.
   - Last line: `Checks: lint exit N, tests N/M passed` and the verdict
     `ready to commit` or `fix first`.
5. In the flow, fix every finding before the commit. At a phase end, hand
   the table to the developer instead.
