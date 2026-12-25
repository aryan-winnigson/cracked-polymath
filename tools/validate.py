#!/usr/bin/env python3
"""Validate goal files against data/SCHEMA.md and print a summary.

usage: python3 tools/validate.py data/goals/*.json
"""
import json, re, sys
from collections import Counter

MODES = {"mind", "body", "outing"}
KINDS = {"learn", "practice", "project", "test", "milestone"}
TYPES = {"video", "book", "problem", "topic", "article", "course", "drill", "tool", "place", "kit", "paper"}
GROUPS = {"Intellectual", "Physical", "Music"}
ID = re.compile(r"^[a-z0-9][a-z0-9-]*$")


def fill(v, e, n):
    if isinstance(v, str):
        v = v.replace("{n}", str(n))
        for k in ("t", "url", "learn"):
            v = v.replace("{" + k + "}", str(e.get(k, "")))
        return v
    if isinstance(v, list):
        return [fill(x, e, n) for x in v]
    if isinstance(v, dict):
        return {k: fill(x, e, n) for k, x in v.items()}
    return v


def expand(units):
    out = []
    for u in units:
        if "each" in u or "repeat" in u:
            entries = u.get("each") or [{} for _ in range(int(u.get("repeat", 0)))]
            base = {k: v for k, v in u.items() if k not in ("each", "repeat")}
            for i, e in enumerate(entries, 1):
                x = fill(base, e, i)
                for k, v in e.items():
                    if k not in ("t", "url", "learn"):
                        x[k] = fill(v, e, i)
                if "items" in x:
                    x["items"] = [{k: v for k, v in it.items() if v != ""} for it in x["items"]]
                out.append(x)
        else:
            out.append(u)
    return out


def check(path):
    errs = []
    g = json.load(open(path))
    E = errs.append
    for k in ("id", "name", "group", "glyph", "comparison", "combine", "summary", "tracks", "units"):
        if k not in g:
            E(f"missing top-level '{k}'")
    if g.get("group") not in GROUPS:
        E("bad group")
    if g.get("combine") not in ("max", "mean"):
        E("bad combine")
    tracks = {t["id"] for t in g.get("tracks", [])}
    for t in g.get("tracks", []):
        lv = t.get("levels", [])
        if [l.get("tier") for l in lv] != list(range(1, 8)):
            E(f"track {t.get('id')}: levels must be tiers 1..7 in order")
        for l in lv:
            if not l.get("text") or not l.get("proof"):
                E(f"track {t.get('id')} tier {l.get('tier')}: needs text and proof")
    mids = set()
    for m in g.get("metrics", []):
        mids.add(m.get("id"))
        if m.get("track") not in tracks:
            E(f"metric {m.get('id')}: unknown track")
        if len(m.get("thresholds", [])) != 7:
            E(f"metric {m.get('id')}: thresholds must have 7 entries")
    units = expand(g.get("units", []))
    seen = set()
    for u in units:
        uid = u.get("id", "?")
        if not ID.match(str(uid)):
            E(f"unit id '{uid}' not lowercase-dash")
        if uid in seen:
            E(f"duplicate unit id '{uid}'")
        seen.add(uid)
        for k in ("track", "tier", "mode", "kind", "min", "title", "outcome", "items"):
            if k not in u:
                E(f"unit {uid}: missing {k}")
        if u.get("track") not in tracks:
            E(f"unit {uid}: unknown track {u.get('track')}")
        if u.get("tier") not in range(1, 8):
            E(f"unit {uid}: bad tier")
        if u.get("mode") not in MODES:
            E(f"unit {uid}: bad mode")
        if u.get("kind") not in KINDS:
            E(f"unit {uid}: bad kind")
        if u.get("kind") == "milestone" and u.get("grants") not in range(1, 8):
            E(f"unit {uid}: milestone needs grants 1..7")
        if not isinstance(u.get("min"), (int, float)) or u["min"] <= 0:
            E(f"unit {uid}: bad min")
        if "{" in u.get("title", "") or "{" in u.get("outcome", ""):
            E(f"unit {uid}: unfilled placeholder")
        if "skipIf" in u and u["skipIf"].get("metric") not in mids:
            E(f"unit {uid}: skipIf references unknown metric")
        for it in u.get("items", []):
            if it.get("type") not in TYPES:
                E(f"unit {uid}: bad item type {it.get('type')}")
            if not it.get("title"):
                E(f"unit {uid}: item without title")
            if "url" in it and not str(it["url"]).startswith("http"):
                E(f"unit {uid}: bad url {it['url']}")
    tiers = Counter((u.get("track"), u.get("tier"), u.get("mode")) for u in units)
    mins = Counter(u.get("mode") for u in units for _ in range(int(u.get("min", 0))))
    cost = sum(u.get("cost", 0) or 0 for u in units)
    return g, units, errs, tiers, mins, cost


def main():
    bad = 0
    for p in sys.argv[1:]:
        try:
            g, units, errs, tiers, mins, cost = check(p)
        except Exception as e:  # noqa
            print(f"✗ {p}: {e}")
            bad += 1
            continue
        mark = "✓" if not errs else "✗"
        print(f"{mark} {p}: {len(units)} units · mind {mins['mind']//60}h · body {mins['body']//60}h · outing {mins['outing']//60}h · ${cost:,.0f}")
        for (tr, ti, mo), c in sorted(tiers.items(), key=lambda x: (str(x[0][0]), x[0][1], x[0][2])):
            print(f"    {tr:>12} tier {ti} {mo:<6} {c}")
        for e in errs[:40]:
            print("    ERROR", e)
        if len(errs) > 40:
            print(f"    … {len(errs) - 40} more errors")
        bad += bool(errs)
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
