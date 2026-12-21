#!/bin/sh
# Tests for scripts/halves.sh, by hand: sh scripts/halves.test.sh (1 s).
# A copy of it runs beside a fake heavy.sh, which writes down each run and
# exits with the code the case asks for (R1, R2: a half; R0: a whole run).
set -u
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
unset CI HEAVY_OFF
cp "$here/halves.sh" "$tmp/"
cat >"$tmp/heavy.sh" <<'FAKE'
echo "$*" >>"$LOG"
case "$*" in
    *1/2) exit "${R1:-0}" ;;
    *2/2) exit "${R2:-0}" ;;
    *) exit "${R0:-0}" ;;
esac
FAKE
fails=0
both='9M jest --shard=1/2;9M jest --shard=2/2'

# check <name> <want exit> <want runs> <VAR=value...> -- <arguments...>
check() {
    name=$1 want="$2 $3"
    shift 3
    vars=
    while [ "$1" != -- ]; do vars="$vars $1"; shift; done
    shift
    : >"$tmp/log"
    # $vars unquoted on purpose: one word per setting.
    env LOG="$tmp/log" $vars sh "$tmp/halves.sh" "$@" >/dev/null 2>&1
    got="$? $(paste -sd';' "$tmp/log")"
    if [ "$got" = "$want" ]; then echo "PASS  $name"; else
        echo "FAIL  $name: want '$want', got '$got'"
        fails=$((fails + 1))
    fi
}
check 'both halves pass' 0 "$both" -- 9M jest
check 'the first fails: the second still runs' 1 "$both" R1=1 -- 9M jest
check 'the second is killed by its cap' 137 "$both" R2=137 -- 9M jest
check 'both fail: the first code' 3 "$both" R1=3 R2=4 -- 9M jest
check 'one file: one run, its code' 5 '9M jest test/a.test.ts' R0=5 -- \
    9M jest test/a.test.ts
check 'CI: one run' 0 '9M jest' CI=true -- 9M jest
check 'HEAVY_OFF: one run' 0 '9M jest' HEAVY_OFF=1 -- 9M jest
check 'CI=false: halves' 0 "$both" CI=false -- 9M jest
check 'no command: usage' 2 '' -- 9M
exit "$fails"
