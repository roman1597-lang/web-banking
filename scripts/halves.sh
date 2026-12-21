#!/bin/sh
# Runs a whole Jest suite as two halves, one after the other, each in its
# own memory-capped scope (heavy.sh). His pick, 2026-12-21 (WB-224).
# Usage: sh scripts/halves.sh <cap> <jest command...>
#
# Why: outside CI the server's suite runs in one process, which grows with
# each test file; at 102 files it passed the 2600M cap once (2026-12-21).
# Two processes each hold half of the files.
#
# One run, not two, when:
#   - arguments follow the command (npm test -w server -- <file>): Jest
#     gets them as they are;
#   - CI=true or 1, or HEAVY_OFF=1: no cap there (as in heavy.sh).
# Both halves always run, so one failure doesn't hide the other's. The exit
# code is the first half's failure, else the second's: 0 only if both pass.
set -u
if [ "$#" -lt 2 ]; then
    echo "usage: sh scripts/halves.sh <memory cap, e.g. 2600M> <jest command...>" >&2
    exit 2
fi
heavy=$(dirname "$0")/heavy.sh
if [ "$#" -gt 2 ] || [ "${CI:-}" = true ] || [ "${CI:-}" = 1 ] ||
    [ "${HEAVY_OFF:-}" = 1 ]; then
    sh "$heavy" "$@"
    exit $?
fi
sh "$heavy" "$@" --shard=1/2
first=$?
sh "$heavy" "$@" --shard=2/2
second=$?
echo "halves.sh: first half exit $first, second half exit $second"
[ "$first" -ne 0 ] && exit "$first"
exit "$second"
