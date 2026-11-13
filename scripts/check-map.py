"""Check that every endpoint, status and error code in PROGRESS.md's
Endpoint column exists in docs/openapi.yaml, and that the spec has no
operation the map lacks."""
import re, sys, yaml
root = sys.argv[1]
spec = yaml.safe_load(open(f"{root}/docs/openapi.yaml"))
enum = set(spec["components"]["schemas"]["Error"]["properties"]["code"]["enum"])
ops = {(m.upper(), p): op for p, item in spec["paths"].items()
       for m, op in item.items()}
rows = [l for l in open(f"{root}/PROGRESS.md") if re.match(r"\| [1-6][a-d] \|", l)]
bad, seen = [], set()
for row in rows:
    req, cell = row.split("|")[1].strip(), row.split("|")[3]
    eps = re.findall(r"`(GET|POST|PUT|PATCH|DELETE) (/[^`]*)`", cell)
    for ep in eps:
        seen.add(ep)
        if ep not in ops:
            bad.append(f"{req}: {ep} not in spec")
    if len(eps) == 1:
        for code in re.findall(r"\b([1-5][0-9]{2})\b", cell):
            if code not in ops.get(eps[0], {}).get("responses", {}):
                bad.append(f"{req}: {eps[0]} has no {code}")
    for name in re.findall(r"`([A-Z][A-Z_]+)`", cell):
        if name not in enum:
            bad.append(f"{req}: {name} not in Error.code enum")
for ep in ops:
    if ep not in seen:
        bad.append(f"spec has {ep}, which no requirement row names")
print(f"{len(rows)} rows, {len(ops)} operations, {len(bad)} problems")
print("\n".join(bad))
sys.exit(1 if bad else 0)
