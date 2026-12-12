"""The player page's verdict (plans/score-timelines.md Feature J), from the refresh's LaLiga market.

His expected points a gameweek are Sofix's xS if he starts over his next five LaLiga games (`xs_ahead:LL`) times his start chance
(the market's `p`: Futbol Fantasy, then Sorare, then Sofix). Their price is his card's lowest price on the market, so his points a euro
read against his position's median (every priced player of that position) give his ratio. The labels are first bands set by rank
among the regulars (start chance `REGULAR`+): the top 15% Very good buy, the next 25% Good buy, the next 30% Maybe and the bottom 30%
Sell; a cap gem (`scouting`) at Good buy or better is a Gem. They stand until the 2024-2026 replay on the kept card prices sets
them (j_points.py, j_prices.py); Sell now waits for it too. A player below `REGULAR` gets his numbers and no label.

Published R2-only as `verdicts`: {at, cuts, medians, players: {slug: [label, ratio, points a euro, points a GW, xS, p, euros]},
cards: {slug: [name, club, crest, picture, position]} for the labelled ones (the dialog's lists)}.
"""

from __future__ import annotations

import statistics
from collections import defaultdict
from collections.abc import Iterable, Mapping
from datetime import datetime
from typing import Any

from app.services import r2

KEY = "verdicts"
AHEAD = "xs_ahead:LL"
GAMES = 5
REGULAR = 0.6
BANDS = ((0.85, "Very good buy"), (0.6, "Good buy"), (0.3, "Maybe"), (0.0, "Sell"))
POSITIONS = ("GK", "DEF", "MID", "FWD")


def expected(rows: Iterable[list[Any]], now: datetime) -> float | None:
    """His xS if he starts, averaged over his next LaLiga games; None with none ahead."""
    ahead = sorted(r for r in rows if r[1] == "laliga-es" and str(r[0]) > now.isoformat())[:GAMES]
    return statistics.mean(float(r[4]) for r in ahead) if ahead else None


def build(
    market: Iterable[Mapping[str, Any]], ahead: Mapping[str, list[list[Any]]], gems: Iterable[str], now: datetime
) -> dict[str, Any]:
    priced: dict[str, tuple[Mapping[str, Any], float, float]] = {}
    for row in market:
        slug, eur, p = row.get("slug"), row.get("eur"), row.get("p")
        if not slug or row.get("pos") not in POSITIONS or not eur or eur <= 0 or p is None:
            continue
        xs = expected(ahead.get(slug) or [], now)
        if xs is not None:
            priced[slug] = (row, xs, float(p))
    by_pos: dict[str, list[float]] = defaultdict(list)
    for row, xs, p in priced.values():
        by_pos[row["pos"]].append(xs * p / row["eur"])
    medians = {pos: statistics.median(v) for pos, v in by_pos.items()}
    ratio = {
        s: (xs * p / row["eur"]) / medians[row["pos"]] for s, (row, xs, p) in priced.items() if medians[row["pos"]]
    }
    regulars = sorted(r for s, r in ratio.items() if priced[s][2] >= REGULAR)
    cuts = [regulars[min(len(regulars) - 1, int(len(regulars) * q))] for q, _ in BANDS[:3]] if regulars else []
    gem = set(gems)
    players: dict[str, list[Any]] = {}
    cards: dict[str, list[Any]] = {}
    for slug, (row, xs, p) in priced.items():
        r = ratio.get(slug)
        if r is None:
            continue
        label = None
        if p >= REGULAR and cuts:
            label = next(name for (_, name), cut in zip(BANDS, [*cuts, float("-inf")], strict=True) if r >= cut)
            if slug in gem and r >= cuts[1]:
                label = "Gem"
            cards[slug] = [row.get("name"), row.get("club"), row.get("crest"), row.get("pic"), row["pos"]]
        exp = xs * p
        players[slug] = [label, round(r, 2), round(exp / row["eur"], 2), round(exp, 1), round(xs, 1), p, row["eur"]]
    return {
        "at": now.isoformat(),
        "cuts": [round(c, 3) for c in cuts],
        "medians": {k: round(v, 2) for k, v in medians.items()},
        "players": players,
        "cards": cards,
    }


def run(market: Iterable[Mapping[str, Any]], now: datetime) -> dict[str, Any]:
    """Read xS ahead and the cap gems from R2, build and publish; R2 not set: nothing to write."""
    if not r2.configured():
        return {"published": False}
    ahead = (r2.read(AHEAD) or {}).get("players") or {}
    gems = [g["slug"] for g in (r2.read("scouting") or {}).get("gems") or [] if g.get("slug")]
    payload = build(market, ahead, gems, now)
    labels: dict[str, int] = defaultdict(int)
    for row in payload["players"].values():
        labels[str(row[0])] += 1
    return {"published": r2.put_block(KEY, payload, now), "labels": dict(labels)}
