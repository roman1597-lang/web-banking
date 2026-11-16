"""Proves the pre-push tests can fail (D86): breaks the hook one defence
at a time and runs scripts/test-pre-push.sh on each broken copy. Each
break replaces exactly one line of the hook and must fail the case named
beside it; a break the tests still pass, one that fails only other cases,
one that leaves the hook unable to parse, or a defence this list no
longer finds in the hook, fails the run.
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

# name: (text in the hook, what replaces it, text of the FAIL line it must
# cause). Each text must occur once in the hook.
BREAKS = {
    "no-version": ('[ "$have" = "$want" ] ||', 'true ||',
        "another gitleaks version"),
    "no-unset": ('unset GITLEAKS_CONFIG GITLEAKS_CONFIG_TOML\n', '\n',
        "GITLEAKS_CONFIG set to an allow-all file"),
    "no-file-check": ('[ ! -e "$f" ] ||', 'true ||',
        "an untracked .gitleaks.toml"),
    "no-replace-env": ('export GIT_NO_REPLACE_OBJECTS=1\n', '\n',
        "hidden behind git replace"),
    "no-grafts-check": ('[ ! -e "$(git rev-parse --git-path info/grafts)" ] ||', 'true ||',
        "info/grafts"),
    "no-insteadof": ('[ "$(git ls-remote --get-url -- "$location" </dev/null)" = "$location" ] ||',
                     'true ||',
        "insteadOf rule that would list another repo"),
    "no-url-section": ('[ "${sub%.*}" != "$location" ] ||', 'true ||',
        "remote section named after the push URL"),
    "fetch-url": ('git ls-remote -- "$location"', 'git ls-remote -- "$1"',
        "the fetch URL has and the push URL lacks"),
    "no-commit-check": ('git cat-file -e "$local_sha^{commit}" 2>/dev/null ||\n', 'true ||\n',
        "a tag that points at a blob"),
    "no-skip": ("grep -q '^[^-]' <<<\"$listed\" || continue", 'true',
        "a new branch at a commit the remote has"),
    "no-boundary": ('[ -z "$boundary" ] || range+=(--not $boundary)', 'true',
        "a clean commit on top of a secret"),
    "no-hits-check": ('[ -z "$hits" ] ||', 'true ||',
        "an allowlist added and removed"),
    "pin-no-diff-merges": ('pin="--diff-merges=separate --text', 'pin="--text',
        "a secret added in a merge commit"),
    "pin-no-text": ('separate --text --no-textconv', 'separate --no-textconv',
        ".gitattributes marks -diff"),
    "pin-no-textconv": ('--text --no-textconv --no-color --root"', '--text --no-color --root"',
        "a textconv that hides it"),
    "pin-no-color": ('--no-textconv --no-color --root"', '--no-textconv --root"',
        "color.ui=always"),
    "pin-no-root": ('--no-color --root"', '--no-color"',
        "log.showRoot=false"),
    "no-ignore-allow": ('--ignore-gitleaks-allow ', '',
        "a gitleaks:allow comment"),
    "no-leak-check": ('[ "$rc" -ne 42 ] ||', 'true ||',
        "gitleaks found a secret"),
    "no-rc-check": ('[ "$rc" -eq 0 ] ||', 'true ||',
        "gitleaks exits 3"),
    "no-err-grep": ("grep -qE '^[^ ]+ (ERR|FTL) ' <<<\"$log\"", 'false',
        "logs an error and exits 0"),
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
        for name, (old, new, want) in BREAKS.items():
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
            if subprocess.run(["bash", "-n", path], capture_output=True).returncode:
                print(f"BROKEN    {name}: the broken copy does not parse")
                bad += 1
                continue
            rc, fails = run_tests(d)
            hit = [ln for ln in fails if want in ln]
            if rc == 0:
                print(f"SURVIVED  {name}: every case still passes")
                bad += 1
            elif not hit:
                print(f"ELSEWHERE {name}: no FAIL line has {want!r}; first: "
                      f"{fails[0][6:] if fails else 'exit ' + str(rc)}")
                bad += 1
            else:
                print(f"caught    {name}: {hit[0][6:]}")
    if bad:
        print(f"{bad} of {len(BREAKS)} breaks not caught")
        return 1
    print(f"all {len(BREAKS)} breaks caught")
    return 0


if __name__ == "__main__":
    sys.exit(main())
