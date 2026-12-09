# ruff: noqa  -- a one-off replay kept as run, for the record (plans/score-timelines.md Results, H second try)
"""Feature H, second try: gems as cheap starters. Is a regular substitute who starts worth more than his cap cost?

Every LaLiga start (outfield) from Aug 2024 on, with his last 10 appearances before it. His cap cost is their average (Sorare's
LAST_TEN_PLAYED average; LaLiga games only here). Kinds: substitute (came on in 6+ of the 10), mixed (3-5), regular (0-2).
Edge = his score in the start minus his cap cost. A gem: a substitute-kind start whose expected level (his own starts in the
club's last 40 games, pulled to the position's starter level of the season before by 4 starts) is T+ above his cost. Graded per
season: the gem's edge against every substitute-kind start and every start, and how often it lands 10+ above cost.
Band: 1,000 resamples of players (5-95%).
Run from backend: python reports/experiments/score_timelines/h2_replay.py data/raw/sorare_games.jsonl <out.json>
"""

import json
import sys
from collections import defaultdict
from datetime import datetime

import numpy as np

GAMES, OUT = sys.argv[1], sys.argv[2]
games = sorted((json.loads(l) for l in open(GAMES, "rb")), key=lambda g: g["date"])


def season(date):
    d = datetime.fromisoformat(date.replace("Z", "+00:00"))
    return d.year if d.month >= 7 else d.year - 1


runs = defaultdict(list)
for g in games:
    for slug, p in g["players"].items():
        runs[slug].append(
            {
                "date": g["date"],
                "season": season(g["date"]),
                "played": bool(p.get("played")) and (p.get("mins") or 0) > 0,
                "started": bool(p.get("started")),
                "mins": p.get("mins") or 0,
                "score": float(p.get("score") or 0),
                "pos": p.get("pos"),
            }
        )
starter = defaultdict(list)
for run in runs.values():
    for r in run:
        if r["started"] and r["played"]:
            starter[(r["season"], r["pos"])].append(r["score"])
POS = {k: float(np.mean(v)) for k, v in starter.items()}

rows = []
for slug, run in runs.items():
    for i, r in enumerate(run):
        if not (r["started"] and r["played"]) or r["pos"] == "GK" or r["season"] < 2024:
            continue
        apps = [x for x in run[:i] if x["played"]][-10:]
        if len(apps) < 6:
            continue
        subs = sum(1 for x in apps if not x["started"])
        own = [x["score"] for x in run[max(0, i - 40) : i] if x["started"] and x["played"]]
        base = POS[(r["season"] - 1, r["pos"])]
        rows.append(
            {
                "slug": slug,
                "season": r["season"],
                "date": r["date"][:10],
                "kind": "sub" if subs >= 6 else "mixed" if subs >= 3 else "regular",
                "cost": float(np.mean([x["score"] for x in apps])),
                "level": (sum(own) + 4 * base) / (len(own) + 4),
                "own": len(own),
                "actual": r["score"],
            }
        )

rng = np.random.default_rng(7)


def band(sel):
    players = sorted({x["slug"] for x in sel})
    by = defaultdict(list)
    for x in sel:
        by[x["slug"]].append(x["actual"] - x["cost"])
    means = []
    for _ in range(1000):
        pick = rng.choice(players, len(players))
        vals = [v for p in pick for v in by[p]]
        means.append(np.mean(vals))
    return [round(float(np.percentile(means, 5)), 1), round(float(np.percentile(means, 95)), 1)]


def describe(sel):
    if not sel:
        return {"starts": 0}
    edge = [x["actual"] - x["cost"] for x in sel]
    return {
        "starts": len(sel),
        "players": len({x["slug"] for x in sel}),
        "edge": round(float(np.mean(edge)), 1),
        "band": band(sel),
        "ten_up": round(float(np.mean([e >= 10 for e in edge])), 3),
        "cost": round(float(np.mean([x["cost"] for x in sel])), 1),
        "actual": round(float(np.mean([x["actual"] for x in sel])), 1),
    }


report = {}
for s in sorted({x["season"] for x in rows}):
    here = [x for x in rows if x["season"] == s]
    out = {kind: describe([x for x in here if x["kind"] == kind]) for kind in ("sub", "mixed", "regular")}
    for cut in (0, 5, 10):
        out[f"gem_{cut}"] = describe([x for x in here if x["kind"] == "sub" and x["level"] - x["cost"] >= cut])
        out[f"gem_{cut}_own3"] = describe(
            [x for x in here if x["kind"] == "sub" and x["own"] >= 3 and x["level"] - x["cost"] >= cut]
        )
    report[str(s)] = out
report["ferran"] = [x for x in rows if x["slug"] == "ferran-torres-garcia" and x["kind"] == "sub"]
json.dump(report, open(OUT, "w"), indent=1)
for s, o in report.items():
    if s != "ferran":
        print(s, {k: (v.get("starts"), v.get("edge"), v.get("band"), v.get("ten_up")) for k, v in o.items()})
print("ferran", [(x["date"], round(x["cost"], 1), round(x["level"], 1), x["actual"]) for x in report["ferran"]])
