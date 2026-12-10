"""Keep every LaLiga player's card prices, day by day (plans/score-timelines.md J1).

    python -m app.jobs.price_history --games .cache/sorare_games.jsonl [--dir .cache/prices] [--seconds 900]

Sorare lists every sale of a player's cards (`Player.tokenPrices`, public, read only), oldest first from a date, and can be asked for
one card season (`season:`): a card's price is its own season's, since sales of old and new cards mix (16.49 and 3.04 euros the same
day for Oyarzabal). For each player with a LaLiga game from 2024/25 on (the games export's file), and each season he played, this
keeps the Limited sales of that season's card as one figure a day: the median price in cents and the number of sales. A card's
season is followed from 1 July to the next 1 September, then closed. A day is read again whole when a run stops inside it.

Players never read go first, then the longest unread; `--seconds` stops between two players, so a cold store fills over a few runs.
Kept as `<dir>/laliga-es.json` in the games export's Actions cache and on R2 as `prices/laliga-es.json.gz`, never in Neon. The
verdict's replay and the player page read it (Feature J); a day with no sale has no figure, never nought.
"""

from __future__ import annotations

import argparse
import gzip
import json
import logging
import statistics
import sys
import time
from collections import defaultdict
from collections.abc import Iterable, Mapping
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from app.jobs.export_history import RateLimited, _Patient
from app.logging_config import configure_logging
from app.services import r2
from app.sorare.client import SorareClient, SorareError

logger = logging.getLogger(__name__)

OBJECT = "prices/laliga-es.json.gz"
FIRST_SEASON = 2024
PAGE = 1000  # sales a question: ~5,000 complexity, under the key's 30,000
COOL_DOWN = 75.0
QUERY = """query {{ anyPlayer(slug: {slug}) {{ ... on Player {{
  tokenPrices(rarity: limited, season: {season}, first: {first}, since: {since}{after}) {{
    pageInfo {{ hasNextPage endCursor }} nodes {{ date amounts {{ eurCents }} }} }} }} }} }}"""


def season_of(iso: str) -> int:
    return int(iso[:4]) if int(iso[5:7]) >= 7 else int(iso[:4]) - 1


def wanted(games: Iterable[Mapping[str, Any]]) -> dict[str, set[int]]:
    """Each player who played a LaLiga game from 2024/25 on, and the seasons he played."""
    out: dict[str, set[int]] = defaultdict(set)
    for game in games:
        season = season_of(str(game.get("date") or "1900-01-01"))
        if season < FIRST_SEASON:
            continue
        for slug, player in (game.get("players") or {}).items():
            if player.get("played") and (player.get("mins") or 0) > 0:
                out[slug].add(season)
    return out


def _closes(season: int) -> str:
    return f"{season + 1}-09-01"


def read_season(client: Any, slug: str, season: int, kept: Mapping[str, Any] | None, now: datetime) -> dict[str, Any]:
    """One card season's days, read on from the last day kept (that day again, whole)."""
    days: dict[str, list[int]] = dict((kept or {}).get("days") or {})
    through = (kept or {}).get("through")
    start = (through or f"{season}-07-01")[:10]
    for day in [d for d in days if d >= start]:
        del days[day]
    sales: dict[str, list[int]] = defaultdict(list)
    after = None
    last = through
    while True:
        text = QUERY.format(
            slug=json.dumps(slug),
            season=season,
            first=PAGE,
            since=json.dumps(f"{start}T00:00:00Z"),
            after=f", after: {json.dumps(after)}" if after else "",
        )
        connection = ((client.query(text).get("anyPlayer") or {}).get("tokenPrices")) or {}
        for node in connection.get("nodes") or []:
            date = str(node.get("date") or "")
            cents = (node.get("amounts") or {}).get("eurCents")
            if not date or cents is None or date >= _closes(season):
                continue
            sales[date[:10]].append(int(cents))
            last = max(last or date, date)
        info = connection.get("pageInfo") or {}
        if not info.get("hasNextPage") or not info.get("endCursor"):
            break
        after = info["endCursor"]
    for day, cents in sales.items():
        days[day] = [round(statistics.median(cents)), len(cents)]
    return {
        "days": dict(sorted(days.items())),
        "through": last,
        "checked": now.isoformat(),
        "closed": now.strftime("%Y-%m-%d") >= _closes(season),
    }


def run(client: Any, store: dict[str, Any], players: Mapping[str, set[int]], now: datetime, deadline: float) -> int:
    """Read the players most in need until the deadline; how many were read."""

    def need(slug: str) -> tuple[int, str]:
        kept = store.get(slug) or {}
        open_seasons = [s for s in players[slug] if not (kept.get(str(s)) or {}).get("closed")]
        if not open_seasons:
            return (2, "")
        oldest = min(((kept.get(str(s)) or {}).get("checked") or "") for s in open_seasons)
        return (0 if not oldest else 1, oldest)

    order = sorted((s for s in players if need(s)[0] < 2), key=lambda s: (need(s), s))
    done = 0
    for slug in order:
        if time.monotonic() >= deadline:
            break
        kept = store.setdefault(slug, {})
        for season in sorted(players[slug]):
            if (kept.get(str(season)) or {}).get("closed"):
                continue
            kept[str(season)] = read_season(client, slug, season, kept.get(str(season)), now)
        done += 1
    return done


LINES = "card_prices:"
LINE_DAYS = 90
SALES = 2  # a day with a single sale is left off the line, as on the canvas: one buyer is not a price


def lines(store: Mapping[str, Any], now: datetime) -> dict[str, dict[str, list[list[int | str]]]]:
    """The player page's price line: each player's current-season card, [day, median cents] over the last LINE_DAYS days with
    two sales or more, in shards by his slug's first letter (`card_prices:<letter>`, as the player desk)."""
    season = str(season_of(now.date().isoformat()))
    since = (now - timedelta(days=LINE_DAYS)).date().isoformat()
    out: dict[str, dict[str, list[list[int | str]]]] = defaultdict(dict)
    for slug, seasons in store.items():
        days = [
            [d, v[0]]
            for d, v in ((seasons.get(season) or {}).get("days") or {}).items()
            if d >= since and v[1] >= SALES
        ]
        if days:
            out[slug[0] if "a" <= slug[:1] <= "z" else "0"][slug] = days
    return dict(out)


def load(path: Path) -> dict[str, Any]:
    if path.exists():
        loaded: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
        return loaded
    if r2.configured():
        response = r2.request("GET", OBJECT)
        if response.status_code == 200:
            restored: dict[str, Any] = json.loads(gzip.decompress(response.content))
            return restored
    return {}


def save(path: Path, store: Mapping[str, Any]) -> bool:
    path.parent.mkdir(parents=True, exist_ok=True)
    body = json.dumps(store, separators=(",", ":"))
    path.write_text(body, encoding="utf-8")
    if not r2.configured():
        return False
    response = r2.request("PUT", OBJECT, gzip.compress(body.encode(), mtime=0))
    if response.status_code != 200:
        logger.warning("prices: R2 upload answered HTTP %d", response.status_code)
    return response.status_code == 200


def main(argv: list[str] | None = None) -> int:
    configure_logging()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--games", type=Path, required=True)
    parser.add_argument("--dir", type=Path, default=Path(".cache/prices"))
    parser.add_argument("--seconds", type=float, default=900.0)
    args = parser.parse_args(argv)
    deadline = time.monotonic() + args.seconds
    with args.games.open("rb") as handle:
        players = wanted(json.loads(line) for line in handle if line.strip().endswith(b"}"))
    path = args.dir / "laliga-es.json"
    store = load(path)
    code = 0
    with SorareClient() as client:
        try:
            done = run(_Patient(client, COOL_DOWN), store, players, datetime.now(UTC), deadline)
        except (RateLimited, SorareError) as exc:
            logger.warning("prices: Sorare refused (%s); the next run goes on from here", str(exc)[:200])
            done, code = -1, 1
    uploaded = save(path, store)
    if r2.configured():
        now = datetime.now(UTC)
        for shard, line in lines(store, now).items():
            r2.put_block(f"{LINES}{shard}", line, now)
    logger.info("prices: %d players read, %d kept, uploaded %s", done, len(store), uploaded)
    return code


if __name__ == "__main__":
    sys.exit(main())
