"""Check the Postman collection in postman/ against docs/openapi.yaml (D33).

1. One request per spec operation, and no request the spec lacks.
2. No auth block or API-key header anywhere: login travels in cookies,
   which Postman's cookie jar sends (D5). Postman's import turns the
   spec's cookie scheme into a header, so a re-sync can bring it back.
3. One spec: Postman points at docs/openapi.yaml and keeps no copy.
4. The collection's baseUrl is the spec's server URL.
"""
import os, re, sys, yaml

root = sys.argv[1]
spec = yaml.safe_load(open(f"{root}/docs/openapi.yaml"))
ops = {(m.upper(), p) for p, item in spec["paths"].items() for m in item}
coll = f"{root}/postman/collections/Web Banking API"
bad, reqs = [], set()

for d, _, files in os.walk(f"{root}/postman"):
    for f in files:
        path = os.path.join(d, f)
        rel = os.path.relpath(path, root)
        text = open(path).read()
        if path.startswith(coll) and re.search(r"apikey|<API Key>", text, re.I):
            bad.append(f"{rel}: API-key auth (D5: cookies only)")
        if not f.endswith(".yaml"):
            continue
        doc = yaml.safe_load(text) or {}
        if "auth" in doc:
            bad.append(f"{rel}: has an auth block (D5: cookies only)")
        if f.endswith(".request.yaml"):
            m = re.fullmatch(r"\{\{baseUrl\}\}(/\S*)", doc.get("url", ""))
            key = (doc.get("method", ""), m[1] if m else doc.get("url"))
            reqs.add(key)
            if key not in ops:
                bad.append(f"{rel}: {key[0]} {key[1]} is not in the spec")

for op in sorted(ops - reqs):
    bad.append(f"spec has {op[0]} {op[1]}; the collection has no request for it")
if os.path.exists(f"{root}/postman/specs"):
    bad.append("postman/specs/ holds a copy of the spec; docs/openapi.yaml is the only one")
res = yaml.safe_load(open(f"{root}/.postman/resources.yaml"))
specs = (res.get("localResources") or {}).get("specs")
if specs != ["../docs/openapi.yaml"]:
    bad.append(f".postman/resources.yaml specs are {specs}, not ['../docs/openapi.yaml']")
base = yaml.safe_load(open(f"{coll}/.resources/definition.yaml"))["variables"]["baseUrl"]
if base != spec["servers"][0]["url"]:
    bad.append(f"baseUrl {base} differs from the spec's server {spec['servers'][0]['url']}")

print(f"{len(reqs)} requests, {len(ops)} spec operations, {len(bad)} problems")
print("\n".join(bad))
sys.exit(1 if bad else 0)
