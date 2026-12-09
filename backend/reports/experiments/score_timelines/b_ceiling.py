# ruff: noqa  -- a one-off replay kept as run, for the record (plans/score-timelines.md Results, step 7)
"""Feature B ceiling: with hindsight of each game's real ahead/level/behind minutes, do a starter's per-state rates predict
his all-around points (goal and clean sheet left out) better than his one rate? Games before the cut train, later ones test.
Run from backend/: .venv/Scripts/python b_ceiling.py <timelines dir> <league|all>
"""

import json
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np

sys.path.insert(0, ".")
from app.sorare import coach_sheet as sheet  # noqa: E402
from app.sorare import team_page as tp  # noqa: E402

root, league = Path(sys.argv[1]), sys.argv[2]
dirs = [p for p in root.iterdir() if p.is_dir() and (league == "all" or p.name == league)]
games = []
for d in dirs:
    for f in sorted(d.glob("*.jsonl")):
        games += [json.loads(x) for x in f.read_bytes().splitlines() if x.strip()]
games.sort(key=lambda g: g["date"])
STATES = sheet.STATES
K = 300.0  # minutes' worth of the norm


def starts(game):
    """(slug, pos, minutes in each state, points in each state) for every starter of a game whose goals add up."""
    goals = sheet._goals(game)
    if goals is None:
        return []
    acc = defaultdict(lambda: [defaultdict(float), defaultdict(float)])
    for team, slug, pos, minute, share in tp._spread(game, goals):
        if not (game["players"][slug].get("started")):
            continue
        s = sheet._state(goals, team, minute)
        acc[(slug, pos)][0][s] += 1
        acc[(slug, pos)][1][s] += share
    return [(slug, pos, m, p) for (slug, pos), (m, p) in acc.items()]


cut = games[int(len(games) * 0.6)]["date"]
train = [s for g in games if g["date"] < cut for s in starts(g)]
test = [s for g in games if g["date"] >= cut for s in starts(g)]
pm, pp = defaultdict(lambda: defaultdict(float)), defaultdict(lambda: defaultdict(float))
him_m, him_p = defaultdict(lambda: defaultdict(float)), defaultdict(lambda: defaultdict(float))
for slug, pos, m, p in train:
    for s in STATES:
        pm[pos][s] += m[s]
        pp[pos][s] += p[s]
        him_m[slug][s] += m[s]
        him_p[slug][s] += p[s]
pos_rate = {pos: sum(pp[pos].values()) / sum(pm[pos].values()) for pos in pm}
pos_ratio = {pos: {s: (pp[pos][s] / pm[pos][s]) / pos_rate[pos] for s in STATES} for pos in pm}

plain_err, state_err, n, moved = [], [], 0, []
for slug, pos, m, p in test:
    tot = sum(him_m[slug].values())
    if tot < 3 * 60 or pos not in pos_rate:
        continue
    rate = (sum(him_p[slug].values()) + K * pos_rate[pos]) / (tot + K)
    srate = (
        {s: rate * pos_ratio[pos][s] for s in STATES}
        if "--pos" in sys.argv
        else {s: (him_p[slug][s] + K * rate * pos_ratio[pos][s]) / (him_m[slug][s] + K) for s in STATES}
    )
    y = sum(p.values())
    plain = rate * sum(m.values())
    state = sum(srate[s] * m[s] for s in STATES)
    plain_err.append(y - plain)
    state_err.append(y - state)
    moved.append(state - plain)
a, b, mv = np.abs(plain_err), np.abs(state_err), np.abs(moved)
print(
    json.dumps(
        {
            "league": league,
            "games": len(games),
            "cut": cut,
            "testStarts": len(a),
            "positionRatios": {k: {s: round(v, 2) for s, v in r.items()} for k, r in pos_ratio.items()},
            "within7": {"oneRate": int((a <= 7).sum()), "byState": int((b <= 7).sum())},
            "mae": {"oneRate": round(float(a.mean()), 2), "byState": round(float(b.mean()), 2)},
            "moved": {"median": round(float(np.median(mv)), 2), "over3": int((mv > 3).sum())},
        },
        indent=1,
    )
)
