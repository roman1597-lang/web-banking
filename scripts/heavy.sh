#!/bin/sh
# Runs a heavy command (a test suite) in its own memory-capped scope, one
# heavy run at a time (plan 142, Phase 3, N3; his pick K4 a, 2026-11-23).
# Usage: sh scripts/heavy.sh <cap> <command...>    e.g. heavy.sh 2200M jest
#
# Why: VS Code and every Claude Code session share one cgroup scope; on
# 2026-11-19 systemd-oomd killed that whole scope during a full jest run.
# In a scope of its own, a run that outgrows <cap> is killed alone.
#   MemoryMax=<cap>, MemorySwapMax=0  the kernel's hard cap, no swap: a
#                                     runaway hits it at once (exit 137)
#   OOMPolicy=kill                    one killed process ends the scope
#   no MemoryHigh                     throttling raises memory pressure,
#                                     which systemd-oomd acts on, and slows
#                                     tests past jest's timeout
#   flock -o -w 600                   one heavy run at a time across
#                                     sessions; waits up to 10 min; -o
#                                     closes the lock for the command, so
#                                     a child it leaves running never
#                                     holds the lock (fix wave 4, F12)
# Caps (package.json): each workspace's peak x 1.5, measured with swap off
# on 2026-11-23 (server 1.47 GB, client 415 MB).
# <cap> must be digits and K, M or G (2200M): anything else exits 2, so a
# package.json typo can't run a suite uncapped (fix wave 4, F14).
# CI=true or CI=1 (GitHub Actions sets CI=true), or HEAVY_OFF=1: the
# command runs plain. Any other value (CI=false, HEAVY_OFF=0) runs capped
# (fix wave 4, F15). No user bus: only the lock.
# Plain sh, not bash: npm runs scripts with sh (dash here).
set -u
if [ "$#" -lt 2 ]; then
    echo "usage: sh scripts/heavy.sh <memory cap, e.g. 2200M> <command...>" >&2
    exit 2
fi
cap=$1
shift
case ${cap%?} in
    '' | *[!0-9]*) unit= ;;
    *) unit=${cap#"${cap%?}"} ;;
esac
case $unit in
    K | M | G) ;;
    *)
        echo "heavy.sh: memory cap '$cap' is not digits and K, M or G (2200M)" >&2
        exit 2
        ;;
esac
if [ "${CI:-}" = true ] || [ "${CI:-}" = 1 ] || [ "${HEAVY_OFF:-}" = 1 ]; then
    "$@"
    exit $?
fi
wait_s=${HEAVY_WAIT:-600}
dir=${XDG_RUNTIME_DIR:-/tmp}
if [ ! -d "$dir" ] || [ ! -w "$dir" ]; then
    dir=/tmp
fi
lock="$dir/heavy.lock"
scoped=0
# No `exec`: this shell stays to print a hint after the run.
if systemctl --user show-environment >/dev/null 2>&1; then
    scoped=1
    systemd-run --user --scope --quiet -p MemoryMax="$cap" \
        -p MemorySwapMax=0 -p OOMPolicy=kill -- \
        flock -o -E 75 -w "$wait_s" "$lock" "$@"
else
    flock -o -E 75 -w "$wait_s" "$lock" "$@"
fi
rc=$?
if [ "$rc" -eq 137 ] && [ "$scoped" -eq 1 ]; then
    echo "heavy.sh: killed by the memory cap ($cap); raise it in package.json" \
        "or run with HEAVY_OFF=1" >&2
elif [ "$rc" -eq 75 ]; then
    echo "heavy.sh: another heavy run held $lock for ${wait_s}s; retry," \
        "or run with HEAVY_OFF=1" >&2
fi
exit "$rc"
