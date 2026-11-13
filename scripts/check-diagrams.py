"""Cross-check docs/sequence-diagrams.md against docs/openapi.yaml (step 7).

1. Every request (a browser to the API, solid arrow) names an operation
   in the spec.
2. Every response (the API to a browser, dashed arrow) has a status that
   operation lists, and each error code it names belongs to that status.
3. Every operation, status (except `default`) and error code in the spec
   shows up in some diagram.
"""
import re, sys, yaml

root = sys.argv[1]
spec = yaml.safe_load(open(f"{root}/docs/openapi.yaml"))
comps = spec["components"]
enum = set(comps["schemas"]["Error"]["properties"]["code"]["enum"])
CODE = re.compile(r"\b[A-Z]+(?:_[A-Z]+)+\b")


def codes_of(resp):
    """The error codes a response names: its example's and its description's."""
    if "$ref" in resp:
        resp = comps["responses"][resp["$ref"].split("/")[-1]]
    found = set(CODE.findall(resp.get("description", "")))
    for media in resp.get("content", {}).values():
        found.add((media.get("example") or {}).get("code"))
    return found & enum


want = {(m.upper(), p, s): codes_of(r)
        for p, item in spec["paths"].items() for m, op in item.items()
        for s, r in op["responses"].items() if s != "default"}
ops = {k[:2] for k in want}

text = open(f"{root}/docs/sequence-diagrams.md").read()
blocks = re.findall(r"```mermaid\n(.*?)```", text, re.S)
ARROW = re.compile(r"^\s*(\w+)\s*(-->>|->>)\s*(\w+)\s*:\s*(.*)$")
REQ = re.compile(r"\b(GET|POST|PUT|PATCH|DELETE) (/[\w/{}-]*)")
bad, seen, seen_codes, calls = [], set(), set(), 0

for n, block in enumerate(blocks, 1):
    names = dict(re.findall(r"^\s*participant (\w+) as (.+)$", block, re.M))
    browsers = {k for k, v in names.items() if "browser" in v.lower()}
    api = {k for k, v in names.items() if v.strip() == "API"}
    if not browsers or not api:
        bad.append(f"diagram {n}: needs a participant 'as API' and one 'as ...Browser'")
    op = None
    for line in block.splitlines():
        m = ARROW.match(line)
        if not m:
            continue
        src, arrow, dst, msg = m.groups()
        if src in browsers and dst in api:
            calls += 1
            r = REQ.search(msg)
            op = (r[1], r[2]) if r else None
            if arrow != "->>":
                bad.append(f"diagram {n}: a request needs a solid arrow: {msg}")
            if not r:
                bad.append(f"diagram {n}: request names no METHOD /path: {msg}")
            elif op not in ops:
                bad.append(f"diagram {n}: {op[0]} {op[1]} is not in the spec")
        elif src in api and dst in browsers:
            s = re.match(r"([1-5][0-9]{2})\b", msg)
            if arrow != "-->>":
                bad.append(f"diagram {n}: a response needs a dashed arrow: {msg}")
            if not s or op is None:
                bad.append(f"diagram {n}: response with no status or no request: {msg}")
                continue
            key = (*op, s[1])
            if key not in want:
                bad.append(f"diagram {n}: {op[0]} {op[1]} has no {s[1]} in the spec")
                continue
            seen.add(key)
            named = set(CODE.findall(msg))
            for c in sorted(named - enum):
                bad.append(f"diagram {n}: {c} is not in Error.code enum")
            for c in sorted((named & enum) - want[key]):
                bad.append(f"diagram {n}: {op[0]} {op[1]} {s[1]} gives "
                           f"{sorted(want[key])} in the spec, not {c}")
            if want[key] and not named & want[key]:
                bad.append(f"diagram {n}: {op[0]} {op[1]} {s[1]} names none of its "
                           f"spec codes {sorted(want[key])}")
            seen_codes |= {(key, c) for c in named & want[key]}

for key in sorted(want):
    if key not in seen:
        bad.append(f"spec has {' '.join(key)}; no diagram shows it")
    for c in sorted(want[key]):
        if key in seen and (key, c) not in seen_codes:
            bad.append(f"spec has {' '.join(key)} {c}; no diagram shows it")

print(f"{len(blocks)} diagrams, {calls} requests; {len(seen)} of {len(want)} "
      f"spec responses shown; {len(bad)} problems")
print("\n".join(bad))
sys.exit(1 if bad or not blocks else 0)
