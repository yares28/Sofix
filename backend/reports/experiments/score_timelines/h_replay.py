# ruff: noqa  -- a one-off replay kept as run, for the record (plans/score-timelines.md Results, H)
"""Feature H replay: can a regular substitute's starter level be told from his bench games, well enough to call gems?

Cases: a LaLiga player who, before one of his club's games, came on in at least 6 of his last 10 appearances and then started
at least 3 of the club's next 10 games (one case per player and season, the first). His cap cost is the average of his last
10 appearances (Sorare's LAST_TEN_PLAYED average; LaLiga games only here). Actual: the mean score of those starts.
Predictions, all from games before the case only:
  naive  his bench points a minute times 90 (the Ferran rule the owner warned about),
  pos    the position's average starter score,
  own    his own starts in the club's last 40 games, pulled to the position by 4 starts,
  model  `own`, with the position moved by his bench all-around points a 90 against the position's (slope fitted on
         earlier seasons' cases only).
A gem is a case predicted 10+ above its cap cost. Graded on later seasons: how many gems really started 10+ above it,
against every case; band from 1,000 resamples of players (5-95%).
Run from backend: python reports/experiments/score_timelines/h_replay.py data/raw/sorare_games.jsonl <out.json>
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


# Each player's run of his club's games, in order.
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
                "aa": float(p.get("aa") or 0),
                "pos": p.get("pos"),
            }
        )

cases = []
for slug, run in runs.items():
    seen = set()
    for i, now in enumerate(run):
        if now["season"] in seen or now["pos"] == "GK":
            continue
        apps = [r for r in run[:i] if r["played"]][-10:]
        if len(apps) < 6:
            continue
        bench = [r for r in apps if not r["started"]]
        if len(bench) < 6:
            continue
        after = [r for r in run[i : i + 10] if r["started"] and r["played"]]
        if len(after) < 3:
            continue
        mins = sum(r["mins"] for r in bench)
        if mins < 60:
            continue
        own = [r["score"] for r in run[max(0, i - 40) : i] if r["started"] and r["played"]]
        cases.append(
            {
                "slug": slug,
                "season": now["season"],
                "date": now["date"],
                "pos": now["pos"],
                "cost": float(np.mean([r["score"] for r in apps])),
                "naive": sum(r["score"] for r in bench) / mins * 90,
                "bench_aa90": sum(r["aa"] for r in bench) / mins * 90,
                "own": own,
                "actual": float(np.mean([r["score"] for r in after])),
                "starts": len(after),
            }
        )
        seen.add(now["season"])

# Position starter levels, from all starts of a season (used one season later).
starter = defaultdict(list)
for slug, run in runs.items():
    for r in run:
        if r["started"] and r["played"] and r["pos"] != "GK":
            starter[(r["season"], r["pos"])].append(r["score"])
POS = {k: float(np.mean(v)) for k, v in starter.items()}


def pos_level(c):
    return POS.get((c["season"] - 1, c["pos"]), POS[(c["season"], c["pos"])] if c["season"] == 2023 else None)


def own_level(c, base):
    n = len(c["own"])
    return (sum(c["own"]) + 4 * base) / (n + 4)


report = {"cases": len(cases), "by_season": {}, "named": {}}
seasons = sorted({c["season"] for c in cases})
for test in seasons[1:]:
    train = [c for c in cases if c["season"] < test]
    held = [c for c in cases if c["season"] == test]
    # The slope: actual minus position level, against bench all-around a 90 minus its position mean (training cases only).
    aa_mean = {
        pos: float(np.mean([c["bench_aa90"] for c in train if c["pos"] == pos])) for pos in ("DEF", "MID", "FWD")
    }
    x = np.array([c["bench_aa90"] - aa_mean[c["pos"]] for c in train])
    y = np.array([c["actual"] - pos_level(c) for c in train])
    slope = float((x * y).sum() / (x * x).sum())
    rows = []
    for c in held:
        base = pos_level(c)
        moved = base + slope * (c["bench_aa90"] - aa_mean[c["pos"]])
        preds = {"naive": c["naive"], "pos": base, "own": own_level(c, base), "model": own_level(c, moved)}
        rows.append((c, preds))
    mae = {
        k: round(float(np.mean([abs(p[k] - c["actual"]) for c, p in rows])), 2)
        for k in ("naive", "pos", "own", "model")
    }
    real = np.array([c["actual"] - c["cost"] >= 10 for c, _ in rows])
    out = {"cases": len(rows), "slope": round(slope, 3), "mae": mae, "base_rate": round(float(real.mean()), 3)}
    rng = np.random.default_rng(7)
    players = sorted({c["slug"] for c, _ in rows})
    for k in ("naive", "own", "model"):
        flag = np.array([p[k] - c["cost"] >= 10 for c, p in rows])
        hits = real & flag
        lift = []
        for _ in range(1000):
            pick = set(rng.choice(players, len(players)))
            m = np.array([c["slug"] in pick for c, _ in rows])
            if flag[m].sum() and m.sum():
                lift.append(hits[m].sum() / flag[m].sum() - real[m].mean())
        out[k] = {
            "gems": int(flag.sum()),
            "right": int(hits.sum()),
            "precision": round(float(hits.sum() / flag.sum()), 3) if flag.sum() else None,
            "lift_band": [round(float(np.percentile(lift, 5)), 3), round(float(np.percentile(lift, 95)), 3)]
            if lift
            else None,
            "gap_flagged": round(float(np.mean([c["actual"] - c["cost"] for (c, _), f in zip(rows, flag) if f])), 1)
            if flag.sum()
            else None,
            "gap_rest": round(float(np.mean([c["actual"] - c["cost"] for (c, _), f in zip(rows, flag) if not f])), 1),
        }
    # Stricter calls: a bigger predicted gap, and at least 3 of his own starts behind the prediction.
    for cut, need in ((15, 0), (10, 3), (15, 3)):
        flag = np.array([p["model"] - c["cost"] >= cut and len(c["own"]) >= need for c, p in rows])
        out[f"model_{cut}_own{need}"] = {
            "gems": int(flag.sum()),
            "right": int((real & flag).sum()),
            "precision": round(float((real & flag).sum() / flag.sum()), 3) if flag.sum() else None,
        }
    report["by_season"][str(test)] = out
    for c, p in rows:
        if c["slug"] in ("ferran-torres-garcia", "logan-costa"):
            report["named"].setdefault(c["slug"], []).append(
                {
                    "season": c["season"],
                    "date": c["date"][:10],
                    "cost": round(c["cost"], 1),
                    "actual": round(c["actual"], 1),
                    "naive": round(p["naive"], 1),
                    "model": round(p["model"], 1),
                    "own": round(p["own"], 1),
                    "starts": c["starts"],
                }
            )
# The named cases also in the first season (no earlier season to fit on, so shown as plain numbers).
for c in cases:
    if c["slug"] in ("ferran-torres-garcia", "logan-costa") and c["season"] == seasons[0]:
        report["named"].setdefault(c["slug"], []).append(
            {
                "season": c["season"],
                "date": c["date"][:10],
                "cost": round(c["cost"], 1),
                "actual": round(c["actual"], 1),
                "naive": round(c["naive"], 1),
                "starts": c["starts"],
            }
        )
json.dump(report, open(OUT, "w"), indent=1)
print(json.dumps(report, indent=1))
