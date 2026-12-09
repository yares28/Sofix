# ruff: noqa  -- a one-off replay kept as run, for the record (plans/score-timelines.md Results, J and R)
"""Features J and R, step 1: what Sofix would have known on each date, and which card prices the replay needs.

Buy labels (J): on the 1st of each month from October to April of 2024/25 and 2025/26, every LaLiga player who played in 3+ of
his club's last 10 games. Known then: his level as a starter (the shipped gem rule: all-around a minute over every minute, bench
included, pulled to his position's by 150 minutes, times a starter's minutes, plus 35 and his decisive bonus pulled by 20 games),
his starts and bench appearances in the last 10, his L10. Expected a gameweek: start share x level + bench share x the position's
bench score. What happened: his scores in his club's next 10 games (0 when he did not play).
Sell now (J): a regular (7+ starts in his club's 10 games before) who then did not start two club games in a row: the date after
the second. Bad-luck dips (R): a regular (6+ starts in 10) whose start scored under 40 for a reason not his own: taken off before
60 minutes and starting the next club game (not hurt), or a teammate sent off; he was not sent off himself.
Prices are asked for at each date (and 30 and 60 days on, and 10 days before an event).
Run from backend: python reports/experiments/score_timelines/j_points.py data/raw/sorare_games.jsonl <points.json> <pairs.json>
"""

import json
import sys
from collections import defaultdict
from datetime import datetime, timedelta

import numpy as np

GAMES, POINTS, PAIRS = sys.argv[1:4]
games = sorted((json.loads(l) for l in open(GAMES, "rb")), key=lambda g: g["date"])
M, D = 150, 20


def season(date):
    d = datetime.fromisoformat(date.replace("Z", "+00:00"))
    return d.year if d.month >= 7 else d.year - 1


def shift(iso, days):
    return (datetime.fromisoformat(iso.replace("Z", "+00:00")) + timedelta(days=days)).strftime("%Y-%m-%dT00:00:00Z")


club_games = defaultdict(list)
runs = defaultdict(list)
for g in games:
    sent_off = {
        side: any(
            (p.get("stats") or {}).get("red_card") for p in g["players"].values() if p.get("team") == g[side]["slug"]
        )
        for side in ("home", "away")
    }
    for side in ("home", "away"):
        club_games[g[side]["slug"]].append(g["date"])
    for slug, p in g["players"].items():
        played = bool(p.get("played")) and (p.get("mins") or 0) > 0
        side = "home" if p.get("team") == g["home"]["slug"] else "away"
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
                "red": bool((p.get("stats") or {}).get("red_card")),
                "team_red": sent_off[side],
            }
        )

acc = defaultdict(lambda: {"s": [], "m": [], "aa": 0.0, "mins": 0, "dec": [], "b": []})
for run in runs.values():
    for r in run:
        if not r["played"]:
            continue
        a = acc[(r["season"], r["pos"])]
        a["aa"] += r["aa"]
        a["mins"] += r["mins"]
        a["dec"].append(r["dec"])
        (a["s"] if r["started"] else a["b"]).append(r["score"])
        if r["started"]:
            a["m"].append(r["mins"])
POS = {
    k: {
        "start": np.mean(v["s"]),
        "mins": np.mean(v["m"]),
        "rate": v["aa"] / v["mins"],
        "dec": np.mean(v["dec"]),
        "bench": np.mean(v["b"]),
    }
    for k, v in acc.items()
    if v["s"] and v["b"]
}


def club_window(club, before, n):
    """His club's last n games before a date, and its next n from it."""
    dates = club_games.get(club, [])
    past = [d for d in dates if d < before][-n:]
    ahead = [d for d in dates if d >= before][:n]
    return past, ahead


def state(slug, date):
    """What was known of him on a date: None when he is not a LaLiga player with 3+ appearances in his club's last 10."""
    run = [r for r in runs[slug] if r["date"] < date]
    if not run:
        return None
    club, pos = run[-1]["club"], run[-1]["pos"]
    past, ahead = club_window(club, date, 10)
    if len(past) < 10 or len(ahead) < 10:
        return None
    mine = {r["date"]: r for r in run}
    last10 = [mine.get(d) for d in past]
    apps = [r for r in last10 if r and r["played"]]
    if len(apps) < 3 or pos is None:
        return None
    base = POS.get((season(date) - 1, pos)) or POS.get((season(date), pos))
    if not base:
        return None
    since = club_window(club, date, 40)[0]
    w = [r for r in run if r["played"] and since and r["date"] >= since[0]]
    mins = sum(r["mins"] for r in w)
    rate = (sum(r["aa"] for r in w) + M * base["rate"]) / (mins + M)
    dec = (sum(r["dec"] for r in w) + D * base["dec"]) / (len(w) + D)
    level = 35 + dec + rate * base["mins"]
    starts = sum(1 for r in apps if r["started"])
    bench = len(apps) - starts
    later = {r["date"]: r for r in runs[slug] if r["date"] >= date}
    next10 = [later.get(d) for d in ahead]
    l10 = [r["score"] for r in run if r["played"]][-10:]
    return {
        "slug": slug,
        "date": date,
        "season": season(date),
        "pos": pos,
        "club": club,
        "level": round(level, 1),
        "starts": starts,
        "bench": bench,
        "l10": round(float(np.mean(l10)), 1),
        "expected": round(starts / 10 * level + bench / 10 * base["bench"], 1),
        "gem": bool(level - float(np.mean(l10)) >= 8 and level >= base["start"]),
        "actual": round(sum(r["score"] for r in next10 if r and r["played"]) / 10, 1),
        "actual_starts": sum(1 for r in next10 if r and r["started"]),
    }


points = {"buy": [], "sell_now": [], "dips": []}
for year in (2024, 2025):
    for month in (10, 11, 12, 1, 2, 3, 4):
        date = f"{year + (month < 7)}-{month:02d}-01T00:00:00Z"
        for slug in runs:
            s = state(slug, date)
            if s:
                points["buy"].append(s)

for slug, run in runs.items():
    for i, r in enumerate(run):
        if r["season"] not in (2024, 2025):
            continue
        past, _ = club_window(r["club"], r["date"], 10)
        mine = {x["date"]: x for x in run[:i]}
        prior = [mine.get(d) for d in past]
        starts = sum(1 for x in prior if x and x["started"])
        # Sell now: a regular who then did not start two club games in a row (the date after the second).
        if i >= 1 and not r["started"] and len(past) == 10:
            prev = mine.get(past[-1])
            past2, _ = club_window(r["club"], past[-1], 10)
            before = sum(1 for d in past2 if (mine.get(d) or {}).get("started"))
            if prev and not prev["started"] and before >= 7 and (mine.get(past2[-1]) or {}).get("started"):
                points["sell_now"].append(
                    {"slug": slug, "date": shift(r["date"], 1), "season": r["season"], "pos": r["pos"]}
                )
        # Bad-luck dips: a regular's low start that was not his doing.
        if r["started"] and r["score"] < 40 and starts >= 6 and not r["red"] and len(past) == 10:
            nxt = run[i + 1] if i + 1 < len(run) else None
            tactical = r["mins"] < 60 and nxt is not None and nxt["started"] and nxt["club"] == r["club"]
            if tactical or r["team_red"]:
                points["dips"].append(
                    {
                        "slug": slug,
                        "date": shift(r["date"], 1),
                        "season": r["season"],
                        "pos": r["pos"],
                        "score": r["score"],
                        "mins": r["mins"],
                        "why": "taken off" if tactical else "a teammate sent off",
                    }
                )

pairs = set()
GRID = [f"{y + (m < 7)}-{m:02d}-01T00:00:00Z" for y in (2024, 2025) for m in (10, 11, 12, 1, 2, 3, 4, 5, 6)]
for p in points["buy"]:  # 30 and 60 days on: the 1st of the next two months
    k = GRID.index(p["date"])
    for date in GRID[k : k + 3]:
        pairs.add((p["slug"], date))
for p in points["sell_now"] + points["dips"]:
    for days in (-10, 0, 30, 60):
        pairs.add((p["slug"], shift(p["date"], days)))
pairs = sorted(x for x in pairs if x[1] < "2026-12-01")
json.dump(points, open(POINTS, "w"))
json.dump(pairs, open(PAIRS, "w"))
print({k: len(v) for k, v in points.items()}, "price dates", len(pairs), "players", len({p[0] for p in pairs}))
