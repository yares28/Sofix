"""The Stats page's scouting views: cap gems and comebacks (plans/score-timelines.md H and I).

From the kept games (app/jobs/timelines.py), for LaLiga's outfield players:

- **gems:** a player who came off the bench in 6+ of his last ten appearances costs little against a cap (his L10, which counts
  those short games) but scores like a starter when he starts. His level as a starter is his own starts in the kept games pulled
  towards his position's starter level (`PRIOR` starts' worth); a gem is one whose level is `GEM_GAP`+ above his L10. Replayed on
  2024-2026 (reports/experiments/score_timelines/h2_replay.py): such starts beat their cap cost by 6.7 to 9.2 a start, against
  0.2 to 0.4 for regular starters.
- **comebacks:** a regular (6+ starts in his club's ten games before) who missed `OUT`+ club games in a row: still out, or back
  in his last `BACK` club games, with his level before, his starts since and his in-season card's price against the one before the
  break. Replayed on 2023-2026 (i_replay.py, i_price_replay.py): returners score 97-103% of their level before from the first start
  back, their card is 9% cheaper on average when they return (median 18%), and buying once a few starts have proved him back pays
  more: that card lost 21% in the next 60 days.

Published to R2 only, as `scouting`.
"""

from __future__ import annotations

import logging
from collections import defaultdict
from collections.abc import Mapping
from datetime import datetime, timedelta
from typing import Any

from app.services import r2
from app.sorare.client import SorareError

logger = logging.getLogger(__name__)

KEY = "scouting"
LEAGUE = "laliga-es"
LAST = 10  # appearances that make his L10
SUBS = 6  # of them off the bench: a substitute
PRIOR = 4.0  # starts' worth of his position's starter level
GEM_GAP = 5.0
REGULAR = 6  # starts in his club's ten games before the absence
FEWEST = 4  # club games kept before it
OUT = 4  # club games missed in a row
BACK = 6  # club games since his return that keep him in the view

SALES = 8  # sales a price is the median of
FEWEST_SALES = 3
SALE_DAYS = 10  # the price before the break: the first sales in the days after his last game
PRICES = (
    "query($s: String!, $since: ISO8601DateTime!) { anyPlayer(slug: $s) { ... on Player {"
    " a: tokenPrices(rarity: limited, first: 30, since: $since) { nodes { date amounts { eurCents } card { seasonYear } } }"
    " b: tokenPrices(rarity: limited, last: 30) { nodes { date amounts { eurCents } card { seasonYear } } } } } }"
)

# What the replays found (plans/score-timelines.md Results H v2 and I), shown beside the views.
RECORD = {
    "gems": {"edge": [6.7, 9.2], "regular": [0.2, 0.4], "starts": 967, "seasons": "2024-2026"},
    "comebacks": {"level": [97, 103], "returns": 266, "seasons": "2023-2026", "dip": [-9, -18], "afterProof": -21},
}


def _apps(rows: Mapping[str, Mapping[str, Any]]) -> dict[str, list[tuple[str, bool, float, str, str]]]:
    """Each player's appearances (date, started, score, position, club), oldest first, every kept competition."""
    out: dict[str, list[tuple[str, bool, float, str, str]]] = defaultdict(list)
    for game in sorted(rows.values(), key=lambda g: g["date"]):
        for slug, p in (game.get("players") or {}).items():
            if (p.get("mins") or 0) > 0:
                out[slug].append(
                    (
                        game["date"],
                        bool(p.get("started")),
                        float(p.get("score") or 0),
                        p.get("pos") or "",
                        p.get("team") or "",
                    )
                )
    return out


def _league_clubs(rows: Mapping[str, Mapping[str, Any]]) -> dict[str, list[str]]:
    """Each LaLiga club's kept games' dates (the league and Europe), oldest first."""
    ordered = sorted(rows.values(), key=lambda g: g["date"])
    league = {(g.get(side) or {}).get("slug") for g in ordered if g.get("comp") == LEAGUE for side in ("home", "away")}
    out: dict[str, list[str]] = defaultdict(list)
    for game in ordered:
        for side in ("home", "away"):
            club = (game.get(side) or {}).get("slug")
            if club in league:
                out[club].append(game["date"])
    return out


def starter_levels(
    apps: Mapping[str, list[tuple[str, bool, float, str, str]]], clubs: Mapping[str, list[str]]
) -> dict[str, float]:
    """The mean score of a LaLiga club's starters, by position (every kept competition)."""
    scores: dict[str, list[float]] = defaultdict(list)
    for his in apps.values():
        for _, started, score, pos, club in his:
            if started and club in clubs:
                scores[pos].append(score)
    return {pos: sum(v) / len(v) for pos, v in scores.items() if v}


def gems(
    apps: Mapping[str, list[tuple[str, bool, float, str, str]]],
    clubs: Mapping[str, list[str]],
    l10: Mapping[str, float],
    levels: Mapping[str, float],
) -> list[dict[str, Any]]:
    out = []
    for slug, his in apps.items():
        last = his[-LAST:]
        pos, club = last[-1][3], last[-1][4]
        subs = sum(1 for a in last if not a[1])
        if club not in clubs or pos == "GK" or pos not in levels or len(last) < SUBS or subs < SUBS:
            continue
        cost = l10.get(slug) or sum(a[2] for a in last) / len(last)
        own = [a[2] for a in his if a[1]]
        level = (sum(own) + PRIOR * levels[pos]) / (len(own) + PRIOR)
        if level - cost >= GEM_GAP:
            out.append(
                {
                    "slug": slug,
                    "pos": pos,
                    "level": round(level, 1),
                    "cost": round(cost, 1),
                    "gap": round(level - cost, 1),
                    "starts": len(own),
                    "last": [["S" if a[1] else "B", round(a[2])] for a in last],
                }
            )
    return sorted(out, key=lambda g: -g["gap"])


def comebacks(
    apps: Mapping[str, list[tuple[str, bool, float, str, str]]], clubs: Mapping[str, list[str]]
) -> list[dict[str, Any]]:
    """Regulars out for `OUT`+ club games in a row: still out, or back within his club's last `BACK` games."""
    out = []
    for slug, his in apps.items():
        club, pos = his[-1][4], his[-1][3]
        dates = clubs.get(club)
        if not dates or pos == "GK":
            continue
        played = {a[0]: a for a in his if a[4] == club}
        run = [played.get(d) for d in dates]  # his club's league games: his appearance or None
        # his latest absence of `OUT`+ games in a row that ended no more than `BACK` club games ago (or goes on)
        end = len(run)
        found = None
        while end > 0 and len(run) - end <= BACK:
            if run[end - 1] is not None:
                end -= 1
                continue
            start = end
            while start > 0 and run[start - 1] is None:
                start -= 1
            if end - start >= OUT:
                found = (start, end)
                break
            end = start
        if found is None:
            continue
        start, end = found
        back = len(run) - end  # club games since the first one he played again (0: still out)
        missed = end - start
        kept = run[max(0, start - 10) : start]
        before = [a for a in kept if a is not None and a[1]]
        # 6 starts in the 10 games before, or the same share when fewer are kept (the store holds three months)
        if len(kept) < FEWEST or len(before) < REGULAR * len(kept) / 10:
            continue
        level = sum(a[2] for a in before) / len(before)
        since = [a for a in run[end:] if a is not None and a[1]]
        out.append(
            {
                "slug": slug,
                "pos": pos,
                "level": round(level, 1),
                "missed": missed,
                "out": run[start - 1][0][:10] if start else None,
                "back": run[end][0][:10] if back else None,
                "since": [round(a[2]) for a in since],
                "share": round(100 * sum(a[2] for a in since) / len(since) / level) if since and level else None,
            }
        )
    return sorted(out, key=lambda c: (c["back"] is None, -(c["share"] or 0), -c["level"]))


def season(iso: str) -> int:
    return int(iso[:4]) if int(iso[5:7]) >= 7 else int(iso[:4]) - 1


def _euros(nodes: list[Any], card: int, start: str, end: str, newest: bool) -> float | None:
    """The median of `SALES` sales of the season's card between two times (the first ones, or the newest)."""
    found = [
        n["amounts"]["eurCents"] / 100
        for n in nodes
        if (n.get("card") or {}).get("seasonYear") == card
        and start <= n.get("date", "") <= end
        and (n.get("amounts") or {}).get("eurCents")
    ]
    found = found[-SALES:] if newest else found[:SALES]
    return sorted(found)[len(found) // 2] if len(found) >= FEWEST_SALES else None


def prices(client: Any, comebacks: list[dict[str, Any]], now: datetime) -> None:
    """Each comeback's in-season card: its price after his last game before the break, today's, and the change (in place)."""
    card = season(now.isoformat())
    for c in comebacks:
        if not c["out"] or season(c["out"]) != card:
            continue
        try:
            answer = client.query(PRICES, {"s": c["slug"], "since": f"{c['out']}T00:00:00Z"})
        except SorareError as exc:
            logger.warning("scouting: no prices for %s (%s)", c["slug"], str(exc)[:120])
            continue
        me = answer.get("anyPlayer") or {}
        end = (datetime.fromisoformat(c["out"]) + timedelta(days=SALE_DAYS)).strftime("%Y-%m-%d") + "T23:59:59Z"
        before = _euros((me.get("a") or {}).get("nodes") or [], card, c["out"], end, newest=False)
        today = _euros(
            (me.get("b") or {}).get("nodes") or [],
            card,
            (now - timedelta(days=30)).isoformat()[:10],
            "9999",
            newest=True,
        )
        if before and today:
            c["price"] = {
                "before": round(before, 2),
                "now": round(today, 2),
                "change": round(100 * (today / before - 1)),
            }


def build(rows: Mapping[str, Mapping[str, Any]], l10: Mapping[str, float], now: datetime) -> dict[str, Any]:
    apps = _apps(rows)
    clubs = _league_clubs(rows)
    levels = starter_levels(apps, clubs)
    return {
        "at": now.isoformat(),
        "gems": gems(apps, clubs, l10, levels),
        "comebacks": comebacks(apps, clubs),
        "record": RECORD,
    }


def run(
    rows: Mapping[str, Mapping[str, Any]], l10: Mapping[str, float], now: datetime, client: Any = None
) -> dict[str, Any]:
    """Build and publish the block, with the comebacks' card prices when a client is given; R2 not set: nothing to write."""
    payload = build(rows, l10, now)
    if client is not None:
        prices(client, payload["comebacks"], now)
    written = r2.put_block(KEY, payload, now) if r2.configured() else False
    return {"gems": len(payload["gems"]), "comebacks": len(payload["comebacks"]), "written": written}
