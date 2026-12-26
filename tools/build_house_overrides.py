#!/usr/bin/env python3
"""Validate and compile visaginas-diorama/data/houses/*.json into data/house_overrides.json."""
import json
import math
import sys
from pathlib import Path


DATA = Path(__file__).resolve().parents[1] / "data"
HOUSES_DIR = DATA / "houses"
OUT_PATH = DATA / "house_overrides.json"
city = json.loads((DATA / "city.json").read_text(encoding="utf-8"))
footprints = {b["i"]: b["p"] for b in city["buildings"]}

houses = {}
errors = []

def finite(v):
    return type(v) in (int, float) and math.isfinite(v)

for fp in sorted(HOUSES_DIR.glob("*.json")):
    try:
        obj = json.loads(fp.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        errors.append(f"{fp}: invalid JSON ({e})")
        continue
    way = obj.get("way")
    if type(way) is not int or way not in footprints or fp.name != f"{way}.json":
        errors.append(f"{fp}: invalid way {way}")
        continue
    if "entryEdges" in obj:
        edges = obj["entryEdges"]
        if ("entryAspect" in obj or "stairCount" not in obj or not isinstance(edges, list)
                or not edges or not all(type(i) is int and 0 <= i < len(footprints[way]) // 2 for i in edges)
                or len(set(edges)) != len(edges)):
            errors.append(f"{fp}: bad entryEdges {edges}")
    if "entryAspect" in obj:
        ea = obj["entryAspect"]
        if not (isinstance(ea, list) and len(ea) in (2, 3) and all(finite(x) for x in ea)):
            errors.append(f"{fp}: bad entryAspect {ea}")
    if "stairCount" in obj:
        if not (type(obj["stairCount"]) is int and 1 <= obj["stairCount"] <= 20):
            errors.append(f"{fp}: bad stairCount {obj['stairCount']}")
    for wk in obj.get("walks", []):
        p = wk.get("p")
        if not (isinstance(p, list) and len(p) >= 4 and len(p) % 2 == 0 and all(finite(x) for x in p)):
            errors.append(f"{fp}: bad walk {wk}")
    for pv in obj.get("paving", []):
        p = pv.get("p")
        if not (isinstance(p, list) and len(p) >= 6 and len(p) % 2 == 0 and all(finite(x) for x in p)):
            errors.append(f"{fp}: bad paving {pv}")
    for ct in obj.get("clearTrees", []):
        if not (isinstance(ct, list) and len(ct) == 3 and all(finite(x) for x in ct) and 0 < ct[2] <= 25):
            errors.append(f"{fp}: bad clearTrees {ct}")
    for tr in obj.get("trees", []):
        if not (finite(tr.get("x")) and finite(tr.get("z")) and tr.get("kind") in (0, 1, 2, 3, 4)):
            errors.append(f"{fp}: bad tree {tr}")
    for pc in obj.get("parkedCars", []):
        if not (finite(pc.get("x")) and finite(pc.get("z"))):
            errors.append(f"{fp}: bad parkedCar {pc}")
    houses[str(way)] = obj

if not houses:
    errors.append("No house records found")
if errors:
    for e in errors:
        print("ERROR:", e, file=sys.stderr)
    sys.exit(1)

compiled = json.dumps({"houses": houses}, indent=2, ensure_ascii=False) + "\n"
if "--check" in sys.argv:
    if OUT_PATH.read_text(encoding="utf-8") != compiled:
        sys.exit("Rebuild data/house_overrides.json with tools/build_house_overrides.py")
else:
    OUT_PATH.write_text(compiled, encoding="utf-8")
print(f"Validated {len(houses)} house overrides")
