# ruff: noqa  -- a one-off replay kept as run, for the record (plans/score-timelines.md Results, I)
"""Feature I replay: the comeback curve, and whether buying at the desk's moment beats buying at the return.

A return: a LaLiga regular (6+ starts in his club's 10 games before) who then missed 4+ club games in a row and played again
for the same club. The reason is unknown before Futbol Fantasy's news (an injury and being dropped look the same here).
Curve: minutes and score against his level before (mean of those starts) in his 1st to 6th starts back, by absence length.
The desk shows him after his k-th start back when his last k starts back were all 75+ minutes and averaged 85%+ of his level
before (k = 2 and 3; searched over his club's next 20 games). Graded: the mean score of the next 10 starts after each buying
moment (at least 3), and against his cap cost then (the average of his last 10 appearances). Band: 1,000 resamples of players.
Run from backend: python reports/experiments/score_timelines/i_replay.py data/raw/sorare_games.jsonl <out.json>
"""

import json
import sys
from collections import defaultdict

import numpy as np

GAMES, OUT = sys.argv[1], sys.argv[2]
games = sorted((json.loads(l) for l in open(GAMES, "rb")), key=lambda g: g["date"])
ISCO = "francisco-roman-alarcon-suarez"

runs = defaultdict(list)
for g in games:
    for slug, p in g["players"].items():
        runs[slug].append(
            {
                "date": g["date"],
                "team": p.get("team"),
                "played": bool(p.get("played")) and (p.get("mins") or 0) > 0,
                "started": bool(p.get("started")),
                "mins": p.get("mins") or 0,
                "score": float(p.get("score") or 0),
                "pos": p.get("pos"),
            }
        )


def next_starts(run, j, n=10):
    """Scores of his next n starts from index j on."""
    return [r["score"] for r in run[j:] if r["started"] and r["played"]][:n]


def cost(run, j):
    apps = [r["score"] for r in run[:j] if r["played"]][-10:]
    return float(np.mean(apps)) if apps else None


def bucket(n):
    return "4-7" if n <= 7 else "8-15" if n <= 15 else "16+"


returns = []
for slug, run in runs.items():
    i = 10
    while i < len(run):
        if run[i]["played"]:
            i += 1
            continue
        start = i
        while i < len(run) and not run[i]["played"]:
            i += 1
        if i >= len(run) or i - start < 4:
            continue
        before = run[start - 10 : start]
        starts = [r for r in before if r["started"] and r["played"]]
        if len(starts) < 6 or run[i]["team"] != run[start - 1]["team"] or run[i]["pos"] == "GK":
            continue
        returns.append(
            {
                "slug": slug,
                "run": run,
                "back": i,
                "missed": i - start,
                "level": float(np.mean([r["score"] for r in starts])),
                "date": run[i]["date"][:10],
                "pos": run[i]["pos"],
            }
        )

curve = defaultdict(lambda: defaultdict(list))
for c in returns:
    back = [r for r in c["run"][c["back"] : c["back"] + 20] if r["started"] and r["played"]][:6]
    for n, r in enumerate(back, 1):
        curve[bucket(c["missed"])][n].append((r["mins"], r["score"] / c["level"]))
report = {
    "returns": len(returns),
    "curve": {
        b: {
            n: {
                "cases": len(v),
                "mins": round(float(np.mean([m for m, _ in v])), 1),
                "of_level": round(float(np.mean([s for _, s in v])), 3),
            }
            for n, v in sorted(d.items())
        }
        for b, d in sorted(curve.items())
    },
}


def desk(c, k):
    """Index after which the desk shows him, or None."""
    run, j = c["run"], c["back"]
    seen = []
    for t in range(j, min(j + 20, len(run))):
        r = run[t]
        if r["started"] and r["played"]:
            seen.append(r)
            last = seen[-k:]
            if (
                len(last) == k
                and all(x["mins"] >= 75 for x in last)
                and np.mean([x["score"] for x in last]) >= 0.85 * c["level"]
            ):
                return t + 1
    return None


rng = np.random.default_rng(7)
for k in (2, 3):
    at_return, at_desk, never, paired = [], [], [], []
    for c in returns:
        r_next = next_starts(c["run"], c["back"])
        if len(r_next) < 3:
            continue
        rec = {
            "slug": c["slug"],
            "ret": float(np.mean(r_next)),
            "ret_cost": cost(c["run"], c["back"]),
            "level": c["level"],
        }
        at_return.append(rec)
        m = desk(c, k)
        d_next = next_starts(c["run"], m) if m is not None else []
        if m is not None and len(d_next) >= 3:
            rec2 = {**rec, "desk": float(np.mean(d_next)), "desk_cost": cost(c["run"], m)}
            at_desk.append(rec2)
        elif m is None:
            never.append(rec)
    # The plain wait: buy after his k-th start back whatever it showed (is the desk's test worth more than the wait?).
    waited = []
    for c in returns:
        if len(next_starts(c["run"], c["back"])) < 3:
            continue
        back = [
            t
            for t in range(c["back"], min(c["back"] + 20, len(c["run"])))
            if c["run"][t]["started"] and c["run"][t]["played"]
        ]
        if len(back) >= k:
            w_next = next_starts(c["run"], back[k - 1] + 1)
            if len(w_next) >= 3:
                waited.append(float(np.mean(w_next)))
    players = sorted({x["slug"] for x in at_return})
    diff = []
    for _ in range(1000):
        pick = rng.choice(players, len(players))
        w = defaultdict(int)
        for p in pick:
            w[p] += 1
        a = [x["ret"] for x in at_return for _ in range(w[x["slug"]])]
        d = [x["desk"] for x in at_desk for _ in range(w[x["slug"]])]
        if a and d:
            diff.append(np.mean(d) - np.mean(a))
    report[f"k{k}"] = {
        "graded_returns": len(at_return),
        "shown": len(at_desk),
        "never_shown": len(never),
        "buy_at_return": round(float(np.mean([x["ret"] for x in at_return])), 1),
        "buy_at_desk": round(float(np.mean([x["desk"] for x in at_desk])), 1),
        "desk_minus_return_band": [round(float(np.percentile(diff, 5)), 1), round(float(np.percentile(diff, 95)), 1)],
        "plain_wait": {"cases": len(waited), "next10": round(float(np.mean(waited)), 1)},
        "same_players_at_return": round(float(np.mean([x["ret"] for x in at_desk])), 1),
        "never_shown_next10": round(float(np.mean([x["ret"] for x in never])), 1) if never else None,
        "of_level": {
            "return": round(float(np.mean([x["ret"] / x["level"] for x in at_return])), 3),
            "desk": round(float(np.mean([x["desk"] / x["level"] for x in at_desk])), 3),
            "never": round(float(np.mean([x["ret"] / x["level"] for x in never])), 3) if never else None,
        },
        "above_cost": {
            "return": round(
                float(np.mean([x["ret"] - x["ret_cost"] for x in at_return if x["ret_cost"] is not None])), 1
            ),
            "desk": round(
                float(np.mean([x["desk"] - x["desk_cost"] for x in at_desk if x["desk_cost"] is not None])), 1
            ),
        },
    }
report["isco"] = [
    {
        "back": c["date"],
        "missed": c["missed"],
        "level_before": round(c["level"], 1),
        "next10_from_return": round(float(np.mean(next_starts(c["run"], c["back"]) or [0])), 1),
        "desk_k3_after_start": (lambda m: c["run"][m - 1]["date"][:10] if m else None)(desk(c, 3)),
    }
    for c in returns
    if c["slug"] == ISCO
]
# The dates to price (i_prices.py fetches each card sale after them): out, back, the desk's moment (k = 2).
if len(sys.argv) > 3:
    points = []
    for c in returns:
        start = c["back"] - c["missed"]
        m = desk(c, 2)
        points.append(
            {
                "slug": c["slug"],
                "out": c["run"][start]["date"],
                "back": c["run"][c["back"]]["date"],
                "desk": c["run"][m]["date"] if m is not None and m < len(c["run"]) else None,
                "level": c["level"],
                "missed": c["missed"],
                "next_back": next_starts(c["run"], c["back"]),
                "next_desk": next_starts(c["run"], m) if m is not None else [],
            }
        )
    json.dump(points, open(sys.argv[3], "w"), indent=1)
json.dump(report, open(OUT, "w"), indent=1)
print(json.dumps(report, indent=1))
