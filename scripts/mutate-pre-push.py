"""Proves the pre-push tests can fail (D86): breaks the hook one defence
at a time and runs scripts/test-pre-push.sh on each broken copy. Each
break replaces exactly one line of the hook; a break the tests still
pass, or a defence this list no longer finds in the hook, fails the run.
Run after any change to the hook or its tests:
    python3 -I scripts/mutate-pre-push.py        (about 3 minutes)
Exit 0 only when the real hook passes and every break fails a case.
"""
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
HOOK = os.path.join(HERE, "git-hooks", "pre-push")
TESTS = os.path.join(HERE, "test-pre-push.sh")

# name: (text in the hook, what replaces it). Each text must occur once.
BREAKS = {
    "no-version": ('[ "$have" = "$want" ] ||', 'true ||'),
    "no-unset": ('unset GITLEAKS_CONFIG GITLEAKS_CONFIG_TOML\n', '\n'),
    "no-file-check": ('[ ! -e "$f" ] ||', 'true ||'),
    "no-replace-env": ('export GIT_NO_REPLACE_OBJECTS=1\n', '\n'),
    "no-grafts-check": ('[ ! -e "$(git rev-parse --git-path info/grafts)" ] ||', 'true ||'),
    "no-insteadof": ('[ "$(git ls-remote --get-url -- "$location" </dev/null)" = "$location" ] ||',
                     'true ||'),
    "no-url-section": ('[ "${sub%.*}" != "$location" ] ||', 'true ||'),
    "fetch-url": ('git ls-remote -- "$location"', 'git ls-remote -- "$1"'),
    "no-commit-check": ('git cat-file -e "$local_sha^{commit}" 2>/dev/null ||\n', 'true ||\n'),
    "no-skip": ("grep -q '^[^-]' <<<\"$listed\" || continue", 'true'),
    "no-boundary": ('[ -z "$boundary" ] || range+=(--not $boundary)', 'true'),
    "no-hits-check": ('[ -z "$hits" ] ||', 'true ||'),
    "pin-no-diff-merges": ('pin="--diff-merges=separate --text', 'pin="--text'),
    "pin-no-text": ('separate --text --no-textconv', 'separate --no-textconv'),
    "pin-no-textconv": ('--text --no-textconv --no-color --root"', '--text --no-color --root"'),
    "pin-no-color": ('--no-textconv --no-color --root"', '--no-textconv --root"'),
    "pin-no-root": ('--no-color --root"', '--no-color"'),
    "no-ignore-allow": ('--ignore-gitleaks-allow ', ''),
    "no-leak-check": ('[ "$rc" -ne 42 ] ||', 'true ||'),
    "no-rc-check": ('[ "$rc" -eq 0 ] ||', 'true ||'),
    "no-err-grep": ("grep -qE '^[^ ]+ (ERR|FTL) ' <<<\"$log\"", 'false'),
}


def run_tests(hook_dir):
    env = dict(os.environ, HOOKS=hook_dir)
    r = subprocess.run(["bash", TESTS], env=env, capture_output=True, text=True)
    fails = [ln for ln in r.stdout.splitlines() if ln.startswith("FAIL")]
    return r.returncode, fails


def main():
    rc, fails = run_tests(os.path.dirname(HOOK))
    if rc != 0:
        print("the real hook fails its tests; fix that first:")
        print("\n".join(fails))
        return 1
    source = open(HOOK).read()
    bad = 0
    with tempfile.TemporaryDirectory() as tmp:
        for name, (old, new) in BREAKS.items():
            if source.count(old) != 1:
                print(f"STALE     {name}: its text occurs {source.count(old)} times in the hook")
                bad += 1
                continue
            d = os.path.join(tmp, name)
            os.mkdir(d)
            path = os.path.join(d, "pre-push")
            with open(path, "w") as f:
                f.write(source.replace(old, new))
            os.chmod(path, 0o755)
            rc, fails = run_tests(d)
            if rc == 0:
                print(f"SURVIVED  {name}: every case still passes")
                bad += 1
            else:
                print(f"caught    {name}: {fails[0][6:] if fails else 'exit ' + str(rc)}")
    if bad:
        print(f"{bad} of {len(BREAKS)} breaks not caught")
        return 1
    print(f"all {len(BREAKS)} breaks caught")
    return 0


if __name__ == "__main__":
    sys.exit(main())
