# ruff: noqa  -- a one-off check kept as run, for the record (plans/score-timelines.md Results, K)
"""K check: do clubs differ in the all-around points they give away to each role? Split-half reliability per season."""

import json, sys
from collections import defaultdict
import numpy as np

sys.path.insert(0, ".")
from app.sorare import roles

GROUP = {
    "ST": "Strikers",
    "RW": "Wingers",
    "LW": "Wingers",
    "RM": "Wingers",
    "LM": "Wingers",
    "AM": "Attacking mids",
    "RWB": "Wing-backs",
    "LWB": "Wing-backs",
    "RB": "Full-backs",
    "LB": "Full-backs",
    "CB": "Centre-backs",
    "DM": "Holding mids",
    "CM": "Central mids",
    "GK": "Keepers",
}
games = sorted((json.loads(l) for l in open("data/raw/sorare_games.jsonl", "rb")), key=lambda g: g["date"])
for season, lo, hi in (
    ("2023/24", "2023-07", "2024-07"),
    ("2024/25", "2024-07", "2025-07"),
    ("2025/26", "2025-07", "2026-07"),
):
    by = defaultdict(lambda: defaultdict(list))  # role group -> opponent -> [(game index for that opponent, aa)]
    count = defaultdict(int)
    for g in games:
        if not lo <= g["date"][:7] < hi:
            continue
        sides = {}
        for side in ("home", "away"):
            xi = (g.get("xi") or {}).get(side) or {}
            if xi.get("available"):
                sides[g[side]["slug"]] = roles.roles_of(xi.get("start") or [])
        if len(sides) != 2:
            continue
        a, b = list(sides)
        for club, opp in ((a, b), (b, a)):
            count[opp] += 1
        for slug, p in g["players"].items():
            t = p.get("team")
            if t not in sides or not p.get("started") or p.get("aa") is None or (p.get("mins") or 0) < 60:
                continue
            opp = b if t == a else a
            grp = GROUP.get(sides[t].get(slug))
            if grp:
                by[grp][opp].append((count[opp], float(p["aa"]) * 90 / max(60, p["mins"])))
    out = {}
    for grp, clubs in by.items():
        h1 = [np.mean([x for i, x in v if i % 2]) for v in clubs.values() if len(v) > 10]
        h2 = [np.mean([x for i, x in v if not i % 2]) for v in clubs.values() if len(v) > 10]
        full = [np.mean([x for _, x in v]) for v in clubs.values()]
        out[grp] = {
            "r": round(float(np.corrcoef(h1, h2)[0, 1]), 2),
            "spread": round(float(np.std(full)), 1),
            "mean": round(float(np.mean(full)), 1),
            "clubs": len(h1),
        }
    print(season, json.dumps(dict(sorted(out.items(), key=lambda kv: -kv[1]["r"]))))
