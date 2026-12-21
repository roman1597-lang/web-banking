#!/bin/sh
# Tests for scripts/heavy.sh (plan 142, Phase 3, H1-H5; fix wave 4, H6-H8,
# exports/145 section 9). Run by hand from the repo root:
# sh scripts/heavy.test.sh (about 1.5 min: H5 runs every test suite
# twice). CI never runs this file: CI=true takes heavy.sh's plain path.
# H1 and H1b make a process outgrow a 50M cap on purpose: only that scope
# is killed.
set -u
here=$(cd "$(dirname "$0")" && pwd)
heavy="$here/heavy.sh"
root=$(dirname "$here")
fails=0
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
unset CI HEAVY_OFF HEAVY_WAIT
own=$(cut -d: -f3 /proc/self/cgroup)
editors=$(pgrep -c -x code)

pass() { echo "PASS  $1"; }
fail() { echo "FAIL  $1: $2"; fails=$((fails + 1)); }
check() {  # check <name> <detail> <test command...>
    name=$1 detail=$2
    shift 2
    if "$@"; then pass "$name"; else fail "$name" "$detail"; fi
}
# A compound condition is computed first, because `check ... [ a ] && [ b ]`
# would run `&& [ b ]` outside check:
#   ok=1; [ a ] && [ b ] && ok=0; check <name> <detail> [ "$ok" = 0 ]

# H1: one process outgrows the cap: exit 137 and the hint
sh "$heavy" 50M python3 -c "x = b'a' * (200 * 1024 * 1024)" 2>"$tmp/h1"
rc=$?
check "H1: a 200 MB writer under 50M exits 137" "rc=$rc" [ "$rc" -eq 137 ]
check "H1: the hint names the cap" "$(cat "$tmp/h1")" \
    grep -q "killed by the memory cap (50M)" "$tmp/h1"

# H1b: several processes: the whole scope ends at once (OOMPolicy=kill)
start=$(date +%s)
sh "$heavy" 50M sh -c \
    'python3 -c "x = b\"a\" * (200 * 1024 * 1024)" & sleep 30; wait' \
    2>"$tmp/h1b"
rc=$?
took=$(($(date +%s) - start))
ok=1
if [ "$took" -lt 20 ] && { [ "$rc" -eq 137 ] ||
        grep -q "killed by the memory cap" "$tmp/h1b"; }; then ok=0; fi
check "H1b: one OOM kill ends the scope at once (rc=$rc, ${took}s)" \
    "$(cat "$tmp/h1b")" [ "$ok" = 0 ]
check "H1/H1b: nothing outside the scope was killed (VS Code, this shell)" \
    "code processes $editors -> $(pgrep -c -x code)" \
    [ "$(pgrep -c -x code)" -ge "$editors" ]

# H2: CI or HEAVY_OFF runs plain, in this shell's own cgroup
CI=1 sh "$heavy" 1G sh -c 'cut -d: -f3 /proc/self/cgroup' >"$tmp/h2a"
rc=$?
ok=1; [ "$rc" -eq 0 ] && [ "$(cat "$tmp/h2a")" = "$own" ] && ok=0
check "H2: CI=1 runs plain, exit 0, no scope" "rc=$rc $(cat "$tmp/h2a")" \
    [ "$ok" = 0 ]
HEAVY_OFF=1 sh "$heavy" 1G sh -c 'cut -d: -f3 /proc/self/cgroup' >"$tmp/h2b"
rc=$?
ok=1; [ "$rc" -eq 0 ] && [ "$(cat "$tmp/h2b")" = "$own" ] && ok=0
check "H2: HEAVY_OFF=1 runs plain, exit 0, no scope" \
    "rc=$rc $(cat "$tmp/h2b")" [ "$ok" = 0 ]
sh "$heavy" 1G sh -c 'cut -d: -f3 /proc/self/cgroup' >"$tmp/h2c"
check "H2: otherwise it runs in a scope of its own" "$(cat "$tmp/h2c")" \
    grep -q '/run-.*\.scope$' "$tmp/h2c"

# H3: no user bus: only the lock, exit 0
env -u DBUS_SESSION_BUS_ADDRESS XDG_RUNTIME_DIR=/nonexistent \
    sh "$heavy" 1G sh -c 'cut -d: -f3 /proc/self/cgroup' >"$tmp/h3"
rc=$?
ok=1; [ "$rc" -eq 0 ] && [ "$(cat "$tmp/h3")" = "$own" ] && ok=0
check "H3: no user bus: a plain locked run, exit 0" "rc=$rc $(cat "$tmp/h3")" \
    [ "$ok" = 0 ]

# H4: two runs at once: the second starts after the first ends
for n in 1 2; do
    sh "$heavy" 1G sh -c 'date +%s.%N >>"$1"; sleep 2' x "$tmp/h4" &
done
wait
gap=$(sort -n "$tmp/h4" | awk 'NR == 1 { a = $1 } NR == 2 { print $1 - a }')
check "H4: the second run waited for the first (gap ${gap}s)" "$gap" \
    awk -v g="$gap" 'BEGIN { exit !(g >= 1.9) }'
lock="${XDG_RUNTIME_DIR:-/tmp}/heavy.lock"
flock "$lock" sleep 4 &
sleep 1
HEAVY_WAIT=1 sh "$heavy" 1G true 2>"$tmp/h4b"
rc=$?
wait
ok=1; [ "$rc" -eq 75 ] && grep -q "another heavy run held" "$tmp/h4b" && ok=0
check "H4: a lock held past the wait exits 75 and says so" \
    "rc=$rc $(cat "$tmp/h4b")" [ "$ok" = 0 ]

# H6 (F12): a child the command leaves running doesn't hold the lock
sh "$heavy" 1G sh -c 'sleep 25 >/dev/null 2>&1 & echo $! >"$0"' "$tmp/h6.pid"
start=$(date +%s)
HEAVY_WAIT=3 sh "$heavy" 1G true 2>"$tmp/h6"
rc=$?
took=$(($(date +%s) - start))
kill "$(cat "$tmp/h6.pid")" 2>/dev/null
ok=1; [ "$rc" -eq 0 ] && [ "$took" -lt 3 ] && ok=0
check "H6: a child left running doesn't hold the lock (rc=$rc, ${took}s)" \
    "$(cat "$tmp/h6")" [ "$ok" = 0 ]

# H7 (F14): a cap that isn't digits and K, M or G exits 2 with one line
for cap in 2.2G '' 2200 M 22OOM; do
    sh "$heavy" "$cap" true 2>"$tmp/h7"
    rc=$?
    ok=1; [ "$rc" -eq 2 ] && [ "$(wc -l <"$tmp/h7")" -eq 1 ] && ok=0
    check "H7: cap '$cap' is refused, exit 2, one line" \
        "rc=$rc $(cat "$tmp/h7")" [ "$ok" = 0 ]
done
sh "$heavy" 2200M true
rc=$?
check "H7: cap 2200M runs (rc=$rc)" "rc=$rc" [ "$rc" -eq 0 ]

# H8 (F15): only CI=true, CI=1 and HEAVY_OFF=1 run plain
for e in CI=false HEAVY_OFF=0 HEAVY_OFF=yes; do
    env "$e" sh "$heavy" 1G sh -c 'cut -d: -f3 /proc/self/cgroup' >"$tmp/h8"
    check "H8: $e runs capped, in a scope of its own" "$(cat "$tmp/h8")" \
        grep -q '/run-.*\.scope$' "$tmp/h8"
done
for e in CI=true HEAVY_OFF=1; do
    env "$e" sh "$heavy" 1G sh -c 'cut -d: -f3 /proc/self/cgroup' >"$tmp/h8"
    check "H8: $e runs plain" "$(cat "$tmp/h8")" [ "$(cat "$tmp/h8")" = "$own" ]
done

# H5: the real suites, twice, through package.json
for n in 1 2; do
    (cd "$root" && npm test >"$tmp/h5t$n" 2>&1)
    rc=$?
    check "H5: npm test, run $n" "rc=$rc $(tail -5 "$tmp/h5t$n")" \
        [ "$rc" -eq 0 ]
    (cd "$root" && npm run typecheck >"$tmp/h5c$n" 2>&1)
    rc=$?
    check "H5: npm run typecheck, run $n" "rc=$rc $(tail -5 "$tmp/h5c$n")" \
        [ "$rc" -eq 0 ]
done
# F14: node reads the cap as npm does; an empty one fails here, and a
# malformed one makes heavy.sh exit 2 below
cap=$(node -p 'require(process.argv[1]).scripts.test.match(/(?:heavy|halves)\.sh\s+(\S+)/)[1]' \
    "$root/server/package.json" 2>/dev/null)
check "H5: the server's cap is read from its package.json (cap='$cap')" \
    "cap='$cap'" [ -n "$cap" ]
# In halves, as halves.sh runs it: in one process it no longer fits.
for half in 1/2 2/2; do
    (cd "$root/server" && HALF=$half sh "$heavy" "$cap" sh -c \
        'npx jest --shard=$HALF >/dev/null 2>&1; echo "rc=$?"
         grep "^oom_kill " /sys/fs/cgroup$(cut -d: -f3 /proc/self/cgroup)/memory.events') \
        >"$tmp/h5e"
    check "H5: the server suite, half $half, under its cap ($cap): oom_kill 0" \
        "$(cat "$tmp/h5e")" grep -q "^oom_kill 0" "$tmp/h5e"
    check "H5: ... and it passed" "$(cat "$tmp/h5e")" \
        grep -q "^rc=0" "$tmp/h5e"
done

echo
if [ "$fails" -eq 0 ]; then echo "all passed"; else echo "$fails failed"; fi
[ "$fails" -eq 0 ]
