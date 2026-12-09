"""The Stats page's scouting views: cap gems and comebacks (plans/score-timelines.md H and I).

From the kept games (app/jobs/timelines.py), for LaLiga's outfield players:

- **gems:** a player who would score well above his L10 (what a cap counts) if he starts, however often he starts. A score is
  his decisive level (35, moved by goals, assists and errors) plus his all-around points, so his level as a starter is read from
  every minute he played, off the bench too: his all-around points a minute (pulled toward his position's by `RATE_PRIOR`
  minutes) times a starter's minutes, plus 35 and his decisive bonus a game (pulled toward his position's by `DEC_PRIOR`
  games). A gem's level is `GEM_GAP`+ above his L10 and at least his position's usual starter's score; the page keeps the cheap
  ones (`CHEAP`, his cheapest listed in-season Limited card). Replayed on 2024-2026 (reports/experiments/score_timelines/
  h3_replay.py, `rate_T8_up`): such starts beat their L10 by 9.5 [7.7, 11.5] and 9.1 [5.7, 12.7] (2025/26, 2026/27), against
  1.4 and 1.9 for every start.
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
FEWEST_APPS = 5  # appearances before his L10 says anything
RATE_PRIOR = 150.0  # minutes' worth of his position's all-around a minute (set on 2024/25 in h3_replay.py)
DEC_PRIOR = 20.0  # games' worth of his position's decisive bonus
GEM_GAP = 8.0
CHEAP = 5.0  # euros (the owner, 9 Dec 2026)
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
    "gems": {"edge": [9.1, 9.5], "every": [1.4, 1.9], "starts": 304, "seasons": "2025-2026"},
    "comebacks": {"level": [97, 103], "returns": 266, "seasons": "2023-2026", "dip": [-9, -18], "afterProof": -21},
}


App = tuple[str, bool, float, str, str, int, float | None]  # date, started, score, position, club, minutes, all-around


def all_around(timeline: list[Any] | None) -> float | None:
    """His all-around points from his score timeline: each window's stat totals, less the decisive ones (a goal, an assist, a
    clean sheet or an error moves his level and shows with no points of its own)."""
    if not timeline:
        return None
    return sum(
        float(c.get("totalScore") or 0)
        for point in timeline
        for c in point.get("statChanges") or []
        if c.get("points") and c.get("stat") != "level_score"
    )


def _apps(rows: Mapping[str, Mapping[str, Any]]) -> dict[str, list[App]]:
    """Each player's appearances, oldest first, every kept competition."""
    out: dict[str, list[App]] = defaultdict(list)
    for game in sorted(rows.values(), key=lambda g: g["date"]):
        for slug, p in (game.get("players") or {}).items():
            mins = int(p.get("mins") or 0)
            if mins > 0:
                out[slug].append(
                    (
                        game["date"],
                        bool(p.get("started")),
                        float(p.get("score") or 0),
                        p.get("pos") or "",
                        p.get("team") or "",
                        mins,
                        all_around(p.get("tl")),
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


def positions(apps: Mapping[str, list[App]], clubs: Mapping[str, list[str]]) -> dict[str, dict[str, float]]:
    """LaLiga clubs' players by position: a starter's score and minutes, all-around a minute (every minute), decisive bonus a
    game."""
    acc: dict[str, dict[str, float]] = defaultdict(
        lambda: dict.fromkeys(("starts", "sscore", "smins", "aa", "mins", "dec", "games"), 0.0)
    )
    for his in apps.values():
        for _, started, score, pos, club, mins, aa in his:
            if club not in clubs or aa is None:
                continue
            a = acc[pos]
            a["aa"] += aa
            a["mins"] += mins
            a["dec"] += score - 35 - aa
            a["games"] += 1
            if started:
                a["starts"] += 1
                a["sscore"] += score
                a["smins"] += mins
    return {
        pos: {
            "start": a["sscore"] / a["starts"],
            "mins": a["smins"] / a["starts"],
            "rate": a["aa"] / a["mins"],
            "dec": a["dec"] / a["games"],
        }
        for pos, a in acc.items()
        if a["starts"] and a["mins"]
    }


def level(his: list[App], base: Mapping[str, float]) -> float:
    """His score as a starter: 35, his decisive bonus a game and his all-around a minute times a starter's minutes."""
    seen = [a for a in his if a[6] is not None]
    aa = sum(a[6] or 0 for a in seen)
    mins = sum(a[5] for a in seen)
    rate = (aa + RATE_PRIOR * base["rate"]) / (mins + RATE_PRIOR)
    dec = (sum(a[2] - 35 - (a[6] or 0) for a in seen) + DEC_PRIOR * base["dec"]) / (len(seen) + DEC_PRIOR)
    return 35 + dec + rate * base["mins"]


def gems(
    apps: Mapping[str, list[App]],
    clubs: Mapping[str, list[str]],
    l10: Mapping[str, float],
    bases: Mapping[str, Mapping[str, float]],
) -> list[dict[str, Any]]:
    """Every LaLiga outfield player whose level as a starter is `GEM_GAP`+ above his L10 and at least his position's usual
    starter's score (a gem scores well when he starts, not only above a low L10), biggest gap first. Price comes after."""
    out = []
    for slug, his in apps.items():
        last = his[-LAST:]
        pos, club = last[-1][3], last[-1][4]
        if club not in clubs or pos == "GK" or pos not in bases or len(last) < FEWEST_APPS:
            continue
        cost = l10.get(slug) or sum(a[2] for a in last) / len(last)
        mine = level(his, bases[pos])
        if mine - cost >= GEM_GAP and mine >= bases[pos]["start"]:
            seen = [a for a in his if a[6] is not None]
            mins = sum(a[5] for a in seen)
            out.append(
                {
                    "slug": slug,
                    "pos": pos,
                    "level": round(mine, 1),
                    "cost": round(cost, 1),
                    "gap": round(mine - cost, 1),
                    "starts": sum(1 for a in his if a[1]),
                    "per90": round(90 * sum(a[6] or 0 for a in seen) / mins, 1) if mins else None,
                    "last": [["S" if a[1] else "B", round(a[2]), a[5]] for a in last],
                }
            )
    return sorted(out, key=lambda g: -g["gap"])


def cheap(client: Any, found: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The gems whose cheapest listed in-season Limited card is under `CHEAP` (his market value when none is listed)."""
    from app.sorare import squads

    listed = squads.prices(client, [g["slug"] for g in found])
    out = []
    for g in found:
        price = listed.get(g["slug"]) or {}
        eur = price.get("in") if price.get("in") is not None else price.get("inEst")
        if eur is not None and eur < CHEAP:
            out.append({**g, "eur": round(eur, 2), "listed": price.get("in") is not None})
    return out


def comebacks(apps: Mapping[str, list[App]], clubs: Mapping[str, list[str]]) -> list[dict[str, Any]]:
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
    return {
        "at": now.isoformat(),
        "gems": gems(apps, clubs, l10, positions(apps, clubs)),
        "comebacks": comebacks(apps, clubs),
        "record": RECORD,
    }


def run(
    rows: Mapping[str, Mapping[str, Any]], l10: Mapping[str, float], now: datetime, client: Any = None
) -> dict[str, Any]:
    """Build and publish the block, with the comebacks' card prices when a client is given; R2 not set: nothing to write."""
    payload = build(rows, l10, now)
    if client is not None:
        payload["gems"] = cheap(client, payload["gems"])
        prices(client, payload["comebacks"], now)
    written = r2.put_block(KEY, payload, now) if r2.configured() else False
    return {"gems": len(payload["gems"]), "comebacks": len(payload["comebacks"]), "written": written}
