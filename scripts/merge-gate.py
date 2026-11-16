"""Merge gate (D56, D79): exit 0 only when every check on the pull
request's head commit succeeded and the checks this repo needs are among
them. GitHub enforces nothing on this private repo (D26), and a pull
request that deletes a workflow would otherwise pass with fewer checks.

Usage: npm run -s gate -- <pr-number>
"""
import json
import os
import subprocess
import sys
import time

NEED = {"CI / checks", "gitleaks / scan"}
TRIES = int(os.environ.get("GATE_TRIES", "60"))  # 60 x 10 s = 10 min
WAIT = 10


def checks(pr):
    out = subprocess.run(
        ["gh", "pr", "view", pr, "--json", "statusCheckRollup"],
        check=True, capture_output=True, text=True).stdout
    found = {}
    for c in json.loads(out)["statusCheckRollup"]:
        if c.get("__typename") == "StatusContext":
            state = c.get("state")
            found[c.get("context")] = (state != "PENDING", state)
        else:
            name = f'{c.get("workflowName")} / {c.get("name")}'
            found[name] = (c.get("status") == "COMPLETED", c.get("conclusion"))
    return found


def main():
    if len(sys.argv) != 2:
        sys.exit("usage: merge-gate.py <pr-number>")
    pr = sys.argv[1]
    for _ in range(TRIES):
        found = checks(pr)
        if NEED <= found.keys() and all(done for done, _ in found.values()):
            bad = {n: r for n, (_, r) in found.items() if r != "SUCCESS"}
            for n in sorted(found):
                print(f"{found[n][1]:<10} {n}")
            if bad:
                sys.exit(f"gate: red: {', '.join(sorted(bad))}")
            print("gate: green")
            return
        time.sleep(WAIT)
    missing = sorted(NEED - checks(pr).keys())
    sys.exit(f"gate: timed out; missing or unfinished: {', '.join(missing) or 'a check still running'}")


main()
