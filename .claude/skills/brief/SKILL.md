---
name: brief
description: Pick the next web-banking task whose decisions are made, write its brief (goal, limits, check), and list the decisions the tasks after it will need. Use at the start of every task in the flow (AGENTS.md, "The flow", steps 1-2 and 5).
---

# Brief the next task

1. Read `PROGRESS.md`: the current phase's unticked items, the Decisions
   tables, the phase's "Done when" and "Watch AI for".
2. Pick the first unticked item that needs no open decision. If every item
   waits on one, stop and name the decisions it waits on.
3. Print the brief, at most 8 lines:

   ```text
   Task:   <the PROGRESS.md item, word for word>
   Goal:   <what exists when it is done, one line>
   Limits: <the decision ids and spec parts it must follow, e.g. D4, D10>
   Files:  <what it creates or changes>
   Check:  <the command that proves it, and what it must print>
   Watch:  <the "Watch AI for" items that apply to this task>
   ```

4. **Look ahead:** read the next two or three items. For each decision they
   need that is still open, ask it now in chat: 2-4 options, the
   recommended one first, a one-line trade-off each. Add each new one to
   the "Open" table in `PROGRESS.md`. Then start the task; do not wait.
   When no other option is a real choice (it breaks a decision, the spec
   or a vendor limit), do not ask: pick the recommended one, add it to
   "Decided" marked "auto-picked (no viable alternative)", and say so in one line
   (D48).
