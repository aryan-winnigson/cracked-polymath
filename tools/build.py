#!/usr/bin/env python3
"""Bundle data/goals/*.json into data/bundle.json, with generators expanded.

The page reads the bundle, so run this after editing any goal file:
    python3 tools/build.py
"""
import glob, json, os, sys

sys.path.insert(0, os.path.dirname(__file__))
from validate import expand  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Display order of the 27 goals, and how much of the daily time each one gets
# by default. The page lets these weights be changed; this is only the start.
ORDER = [
    ("ai", 22), ("cs", 18), ("math", 18), ("writing", 9),
    ("philosophy", 2), ("neuro", 2), ("vedanta", 2), ("hardware", 3), ("consciousness", 1.5),
    ("rival", 1.5), ("biochem", 2), ("infotheory", 2.5), ("physics", 2.5), ("quantum", 2),
    ("gametheory", 2), ("economics", 2), ("expdesign", 2.5), ("writing", 9), ("chessgo", 1.5),
    ("engineering", 3), ("repair", 1.5), ("japanese", 5),
    ("calisthenics", 4), ("snow", 2), ("flying", 6), ("climbing", 3), ("mma", 3),
    ("guitar", 3),
]
COLORS = {
    "ai": "#a78bfa", "cs": "#60a5fa", "math": "#f472b6", "writing": "#fbbf24", "philosophy": "#c4b5fd",
    "neuro": "#f87171", "vedanta": "#fb923c", "hardware": "#34d399", "consciousness": "#e879f9",
    "rival": "#fdba74", "biochem": "#4ade80", "infotheory": "#22d3ee", "physics": "#93c5fd",
    "quantum": "#818cf8", "gametheory": "#facc15", "economics": "#a3e635", "expdesign": "#2dd4bf",
    "chessgo": "#e5e7eb", "engineering": "#94a3b8", "repair": "#d6a35c", "japanese": "#fb7185",
    "calisthenics": "#f59e0b", "snow": "#bae6fd", "flying": "#38bdf8", "climbing": "#a8a29e",
    "mma": "#ef4444", "guitar": "#d946ef",
}


def main():
    weights = dict(ORDER)
    order = list(dict.fromkeys(k for k, _ in ORDER))
    goals = []
    for path in sorted(glob.glob(os.path.join(ROOT, "data/goals/*.json"))):
        g = json.load(open(path))
        g["units"] = expand(g["units"])
        g.setdefault("weight", weights.get(g["id"], 2))
        g.setdefault("color", COLORS.get(g["id"], "#9ca3af"))
        goals.append(g)
    goals.sort(key=lambda g: order.index(g["id"]) if g["id"] in order else 999)
    out = os.path.join(ROOT, "data/bundle.json")
    with open(out, "w") as f:
        json.dump({"built": __import__("time").strftime("%Y-%m-%d %H:%M"), "goals": goals}, f, ensure_ascii=False, separators=(",", ":"))
    n = sum(len(g["units"]) for g in goals)
    print(f"{len(goals)} goals, {n} units -> data/bundle.json ({os.path.getsize(out)//1024} KB)")


if __name__ == "__main__":
    main()
