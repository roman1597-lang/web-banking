#!/usr/bin/env bash
# PostToolUse hook (D43): after Claude edits a file under docs/, run the
# spec lint. A failure goes back to Claude: exit 2 shows stderr to it, and
# the edit stays (PostToolUse cannot undo it). Tests are not run here: from
# phase 2 they are written first (D41), so they fail until a task is done;
# the flow runs them at the end of each task (AGENTS.md, "The flow").
# The app root comes from this script's own place, not CLAUDE_PROJECT_DIR:
# sessions start in GitProject (D50), whose settings run this hook too.
root=$(cd "$(dirname "$0")/../.." && pwd)
file=$(python3 -I -c 'import json, sys
print(json.load(sys.stdin).get("tool_input", {}).get("file_path", ""))' \
       2>/dev/null)
case "$file" in
    "$root"/docs/*) ;;
    *) exit 0 ;;
esac
cd "$root" || exit 0
if ! out=$(npm run --silent lint:api 2>&1); then
    {
        printf 'npm run lint:api failed after the edit to %s:\n' "$file"
        printf '%s\n' "$out" | tail -n 40
    } >&2
    exit 2
fi
exit 0
