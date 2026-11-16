"""Merge gate (D56, D79): exit 0 only when the pull request's head is the
commit checked out here, every check on it succeeded, and the checks this
repo needs are among them. GitHub enforces nothing on this private repo
(D26), and a pull request that deletes a workflow would otherwise pass
with fewer checks.

- Every entry counts: a red run is not hidden by a green duplicate.
- A needed check counts only as a check run of that workflow and job,
  never as a commit status that borrows the name.
- The head must match `git rev-parse HEAD`, so a push after the checks
  ran cannot merge untested; merge with --match-head-commit <that sha>.
- A pull request that changes a guarded file (CI, this gate, gitleaks
  settings) exits 3: the developer reviews it (D84). Pass --developer-ok
  only right after his chat message "merge #<number>".
- Run main's copy, so a pull request cannot edit the gate it is judged by:
  git fetch -q origin main &&
  git show origin/main:scripts/merge-gate.py | python3 -I - <pr> [--developer-ok]
"""
import json
import os
import subprocess
import sys
import time

NEED = {("CI", "checks"), ("gitleaks", "scan")}
GUARDED = (".github/", "scripts/merge-gate.py", ".gitleaks.toml",
           ".gitleaksignore")
TRIES = int(os.environ.get("GATE_TRIES", "60"))  # 60 x 10 s = 10 min
WAIT = 10


def run(*cmd):
    return subprocess.run(cmd, check=True, capture_output=True,
                          text=True).stdout.strip()


def state(pr):
    data = json.loads(run("gh", "pr", "view", pr, "--json",
                          "headRefOid,statusCheckRollup"))
    entries = []
    for c in data["statusCheckRollup"]:
        if c.get("__typename") == "CheckRun":
            key = (c.get("workflowName"), c.get("name"))
            entries.append((key, c.get("status") == "COMPLETED",
                            c.get("conclusion")))
        else:
            key = ("status", c.get("context"))
            entries.append((key, c.get("state") != "PENDING", c.get("state")))
    return data["headRefOid"], entries


def guarded(pr):
    files = run("gh", "pr", "diff", pr, "--name-only").splitlines()
    return [f for f in files
            if f.startswith(GUARDED[0]) or f in GUARDED[1:]]


def main():
    args = sys.argv[1:]
    ok = "--developer-ok" in args
    args = [a for a in args if a != "--developer-ok"]
    if len(args) != 1:
        sys.exit("usage: merge-gate.py <pr-number> [--developer-ok]")
    pr, local = args[0], run("git", "rev-parse", "HEAD")
    for _ in range(TRIES):
        head, entries = state(pr)
        if head != local:
            sys.exit(f"gate: PR head {head[:7]} is not local HEAD {local[:7]}")
        names = {key for key, _, _ in entries}
        if NEED <= names and all(done for _, done, _ in entries):
            for key, _, result in sorted(entries, key=lambda e: str(e[0])):
                print(f"{result:<10} {key[0]} / {key[1]}")
            bad = [k for k, _, r in entries if r != "SUCCESS"]
            if bad:
                sys.exit("gate: red: "
                         + ", ".join(f"{a} / {b}" for a, b in sorted(bad, key=str)))
            touched = guarded(pr)
            if touched and not ok:
                print("gate: guarded files changed: " + ", ".join(touched))
                print("gate: the developer reviews this PR (D84); "
                      "rerun with --developer-ok after his \"merge #"
                      + pr + "\"")
                sys.exit(3)
            if touched:
                print("gate: guarded files approved by the developer: "
                      + ", ".join(touched))
            print(f"gate: green at {head}")
            return
        time.sleep(WAIT)
    missing = sorted(NEED - {key for key, _, _ in state(pr)[1]})
    sys.exit("gate: timed out; missing or unfinished: "
             + (", ".join(f"{a} / {b}" for a, b in missing)
                or "a check still running"))


main()
