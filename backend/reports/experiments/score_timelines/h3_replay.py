# ruff: noqa  -- a one-off replay kept as run, for the record (plans/score-timelines.md Results, H third try)
"""Feature H, third try: a gem is a player who would score well if he starts, whatever he did before.

A Sorare score is his decisive level (35 unless a goal, assist or error moved it) plus his all-around points. So a player's
level as a starter can be read from every minute he played, off the bench too: his all-around points per minute, pulled toward
his position's rate by M minutes' worth, times a starter's minutes, plus his decisive part (his own share of decisive games,
pulled to the position's). Every LaLiga outfield start from Aug 2024 on is predicted from the club's games before it only:

  old    his own starts in the last 40 club games, pulled to the position's starter level by 4 starts (the shipped gem)
  rate   all-around per minute over his last 40 club games (starts and bench), pulled to the position by M minutes,
         times the position's starter minutes, plus 35 and his decisive bonus
  blend  `rate` and his own starts together, each by its weight in minutes

Graded on 2025/26 and 2026/27 (the weights are set on 2024/25 only): error of each against what he scored, for every start and
for players with 0-2 starts in those 40 games; then the gem call, predicted level T+ above his cap cost (his last 10
appearances' average, Sorare's L10): edge (score minus cost) and how often he scores 10+ above cost and 60+.
Band: 1,000 resamples of players (5-95%).
Run from backend: python reports/experiments/score_timelines/h3_replay.py data/raw/sorare_games.jsonl <out.json>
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


club_games = defaultdict(list)  # club -> dates in order
runs = defaultdict(list)
for g in games:
    for side in ("home", "away"):
        club_games[g[side]["slug"]].append(g["date"])
    for slug, p in g["players"].items():
        played = bool(p.get("played")) and (p.get("mins") or 0) > 0
        runs[slug].append(
            {
                "date": g["date"],
                "season": season(g["date"]),
                "club": p.get("team"),
                "played": played,
                "started": bool(p.get("started")) and played,
                "mins": p.get("mins") or 0,
                "score": float(p.get("score") or 0),
                "aa": float(p.get("aa") or 0),
                "dec": float(p.get("level") or 35) - 35,
                "pos": p.get("pos"),
            }
        )

# position figures, by season: starters' score, minutes, all-around a minute (all minutes), decisive bonus a game
acc = defaultdict(lambda: {"s": [], "m": [], "aa": 0.0, "mins": 0, "dec": []})
for run in runs.values():
    for r in run:
        if not r["played"]:
            continue
        a = acc[(r["season"], r["pos"])]
        a["aa"] += r["aa"]
        a["mins"] += r["mins"]
        a["dec"].append(r["dec"])
        if r["started"]:
            a["s"].append(r["score"])
            a["m"].append(r["mins"])
POS = {
    k: {"start": np.mean(v["s"]), "mins": np.mean(v["m"]), "rate": v["aa"] / v["mins"], "dec": np.mean(v["dec"])}
    for k, v in acc.items()
    if v["s"]
}


def window(run, i, n=40):
    """His appearances in his club's last n games before run[i]."""
    club = run[i]["club"]
    dates = club_games.get(club, [])
    k = dates.index(run[i]["date"]) if run[i]["date"] in dates else len(dates)
    since = dates[max(0, k - n)] if k else run[i]["date"]
    return [x for x in run[:i] if x["played"] and x["date"] >= since]


def predict(run, i, base, M, D, W):
    w = window(run, i)
    starts = [x["score"] for x in w if x["started"]]
    old = (sum(starts) + 4 * base["start"]) / (len(starts) + 4)
    mins = sum(x["mins"] for x in w)
    rate = (sum(x["aa"] for x in w) + M * base["rate"]) / (mins + M)
    dec = (sum(x["dec"] for x in w) + D * base["dec"]) / (len(w) + D)
    by_rate = 35 + dec + rate * base["mins"]
    # blend: his own starts carry their minutes, the rate the rest of W
    own_m = sum(x["mins"] for x in w if x["started"])
    blend = (np.mean(starts) * own_m + by_rate * W) / (own_m + W) if starts else by_rate
    return old, by_rate, blend, len(starts), mins


rows = []
for slug, run in runs.items():
    for i, r in enumerate(run):
        if not r["started"] or r["pos"] in (None, "GK") or r["season"] < 2024:
            continue
        apps = [x for x in run[:i] if x["played"]][-10:]
        base = POS.get((r["season"] - 1, r["pos"]))
        if len(apps) < 5 or not base:
            continue
        rows.append(
            {
                "slug": slug,
                "season": r["season"],
                "run": run,
                "i": i,
                "base": base,
                "cost": float(np.mean([x["score"] for x in apps])),
                "actual": r["score"],
                "subs": sum(1 for x in apps if not x["started"]),
            }
        )

rng = np.random.default_rng(7)


def band(sel, f):
    players = sorted({x["slug"] for x in sel})
    by = defaultdict(list)
    for x in sel:
        by[x["slug"]].append(f(x))
    vals = []
    for _ in range(1000):
        pick = rng.choice(len(players), len(players))
        v = [y for j in pick for y in by[players[j]]]
        vals.append(np.mean(v))
    return [round(float(np.percentile(vals, 5)), 1), round(float(np.percentile(vals, 95)), 1)]


def score(M, D, W, seasons):
    sel = [x for x in rows if x["season"] in seasons]
    for x in sel:
        x["old"], x["rate"], x["blend"], x["own"], x["mins"] = predict(x["run"], x["i"], x["base"], M, D, W)
    return sel


# set M, D, W on 2024/25: least absolute error of `blend`
best = None
for M in (150, 300, 600, 900):
    for D in (5, 10, 20):
        for W in (270, 900, 1800, 3600):
            sel = score(M, D, W, {2024})
            err = np.mean([abs(x["blend"] - x["actual"]) for x in sel])
            if best is None or err < best[0]:
                best = (err, M, D, W)
_, M, D, W = best
print("set on 2024/25: M", M, "D", D, "W", W)

result = {"M": M, "D": D, "W": W, "seasons": {}}
for s in (2025, 2026):
    sel = score(M, D, W, {s})
    few = [x for x in sel if x["own"] <= 2]
    out = {"starts": len(sel), "few": len(few)}
    for k in ("cost", "old", "rate", "blend"):
        out[f"err_{k}"] = round(float(np.mean([abs(x[k] - x["actual"]) for x in sel])), 2)
        out[f"err_{k}_few"] = round(float(np.mean([abs(x[k] - x["actual"]) for x in few])), 2) if few else None
        out[f"bias_{k}_few"] = round(float(np.mean([x["actual"] - x[k] for x in few])), 2) if few else None
    out["all_edge"] = round(float(np.mean([x["actual"] - x["cost"] for x in sel])), 1)
    for k in ("old", "rate", "blend"):
        for T in (5, 8, 10):
            g = [x for x in sel if x[k] - x["cost"] >= T]
            if len(g) < 20:
                continue
            g_up = [x for x in g if x[k] >= x["base"]["start"]]
            g_few = [x for x in g if x["own"] <= 2]
            for name, gg in (("up", g_up), ("few", g_few)):
                if len(gg) >= 20:
                    out[f"{k}_T{T}_{name}"] = {
                        "calls": len(gg),
                        "players": len({x["slug"] for x in gg}),
                        "edge": round(float(np.mean([x["actual"] - x["cost"] for x in gg])), 1),
                        "band": band(gg, lambda x: x["actual"] - x["cost"]),
                        "60plus": round(100 * float(np.mean([x["actual"] >= 60 for x in gg]))),
                        "actual": round(float(np.mean([x["actual"] for x in gg])), 1),
                    }
            out[f"{k}_T{T}"] = {
                "calls": len(g),
                "players": len({x["slug"] for x in g}),
                "edge": round(float(np.mean([x["actual"] - x["cost"] for x in g])), 1),
                "band": band(g, lambda x: x["actual"] - x["cost"]),
                "10plus": round(100 * float(np.mean([x["actual"] - x["cost"] >= 10 for x in g]))),
                "60plus": round(100 * float(np.mean([x["actual"] >= 60 for x in g]))),
                "subs6": round(100 * float(np.mean([x["subs"] >= 6 for x in g]))),
            }
    result["seasons"][s] = out
    print(s, json.dumps(out))
json.dump(result, open(OUT, "w"), indent=1)
