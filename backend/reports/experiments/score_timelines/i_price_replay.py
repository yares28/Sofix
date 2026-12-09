# ruff: noqa  -- a one-off replay kept as run, for the record (plans/score-timelines.md Results, I by price)
"""Feature I by price: does a comeback's card get cheap while he is out, and when is it best bought?

A price at a date: the median of the first 8 Limited sales in the 10 days from it, of that date's in-season card (the card season
of the date's season); a later price of the same card season. Fewer than 3 such sales: no price.
For each return of i_replay.py (a regular back after 4+ club games out):
  the dip: price at his return against the price when he went out;
  buying at the return / at the desk's moment (2 starts back at 75+ minutes and 85%+ of his old level): points a start over the
  next 10 starts per euro, and the card's price 60 days later against what was paid.
Band: 1,000 resamples of players (5-95%).
Run from backend: python reports/experiments/score_timelines/i_price_replay.py <i_points.json> <cache.json> <out.json>
"""

import json
import sys
from collections import defaultdict
from datetime import datetime, timedelta

import numpy as np

points = json.load(open(sys.argv[1]))
cache = json.load(open(sys.argv[2]))
OUT = sys.argv[3]


def when(iso):
    return datetime.fromisoformat(iso.replace("Z", "+00:00"))


def later(iso, days):
    return (when(iso) + timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%SZ")


def season(iso):
    d = when(iso)
    return d.year if d.month >= 7 else d.year - 1


def price(slug, date, card=None):
    """(median euros, card season) of the first sales from `date`, or None."""
    nodes = cache.get(f"{slug}|{date}")
    if not isinstance(nodes, list):
        return None
    card = card if card is not None else season(date)
    end = when(date) + timedelta(days=10)
    euros = [
        n["amounts"]["eurCents"] / 100
        for n in nodes
        if (n.get("card") or {}).get("seasonYear") == card and when(n["date"]) <= end and n.get("amounts")
    ][:8]
    return (float(np.median(euros)), card) if len(euros) >= 3 else None


rows = []
for p in points:
    out, back = price(p["slug"], p["out"]), price(p["slug"], p["back"])
    row = {"slug": p["slug"], "back": p["back"][:10], "missed": p["missed"], "level": p["level"]}
    if out and back and out[1] == back[1]:
        row["dip"] = back[0] / out[0] - 1
    if back and len(p["next_back"]) >= 3:
        row["ret_per_euro"] = float(np.mean(p["next_back"])) / back[0]
        after = price(p["slug"], later(p["back"], 60), back[1])
        if after:
            row["ret_60"] = after[0] / back[0] - 1
    if p["desk"]:
        desk = price(p["slug"], p["desk"])
        if desk and len(p["next_desk"]) >= 3:
            row["desk_per_euro"] = float(np.mean(p["next_desk"])) / desk[0]
            row["desk_vs_back_price"] = desk[0] / back[0] - 1 if back and back[1] == desk[1] else None
            after = price(p["slug"], later(p["desk"], 60), desk[1])
            if after:
                row["desk_60"] = after[0] / desk[0] - 1
    rows.append(row)

rng = np.random.default_rng(7)


def summary(key, sel=None):
    sel = [r for r in (sel or rows) if r.get(key) is not None]
    if not sel:
        return None
    players = sorted({r["slug"] for r in sel})
    by = defaultdict(list)
    for r in sel:
        by[r["slug"]].append(r[key])
    means = [np.mean([v for p in rng.choice(players, len(players)) for v in by[p]]) for _ in range(1000)]
    vals = [r[key] for r in sel]
    return {
        "cases": len(sel),
        "mean": round(float(np.mean(vals)), 3),
        "median": round(float(np.median(vals)), 3),
        "band": [round(float(np.percentile(means, 5)), 3), round(float(np.percentile(means, 95)), 3)],
    }


both = [r for r in rows if r.get("ret_per_euro") is not None and r.get("desk_per_euro") is not None]
for r in both:
    r["desk_gain"] = r["desk_per_euro"] / r["ret_per_euro"] - 1
report = {
    "returns": len(rows),
    "dip_while_out": summary("dip"),
    "dip_by_length": {
        b: summary("dip", [r for r in rows if lo <= r["missed"] <= hi])
        for b, (lo, hi) in {"4-7": (4, 7), "8-15": (8, 15), "16+": (16, 999)}.items()
    },
    "price_60_days_after_return": summary("ret_60"),
    "price_60_days_after_desk": summary("desk_60"),
    "desk_price_against_return_price": summary("desk_vs_back_price"),
    "points_per_euro_desk_against_return": summary("desk_gain", both),
    "isco": [r for r in rows if r["slug"] == "francisco-roman-alarcon-suarez"],
}
json.dump(report, open(OUT, "w"), indent=1)
print(json.dumps(report, indent=1, default=str))
