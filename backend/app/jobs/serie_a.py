"""Serie A for Squads' Champion teams (the owner, 13 Dec 2026), once a night: Champion takes cards of the top five leagues and Sofix
keeps the other four already.

    python -m app.jobs.serie_a

Read only on Sorare: the clubs' squads, every game of the season, each player's lowest price, Sorare averages and card art. Writes
R2 only: `squads:SA` (the same block as the other leagues, without a Pro board: Sorare runs none) and `serie_a_people` (stat sheets, age,
nation and averages). Runs in the League history workflow.
"""

# ponytail: every game of the season is read again each night (at most 380 questions); keep the past ones if that gets slow.
from __future__ import annotations

import logging
from collections import defaultdict
from collections.abc import Iterable, Mapping
from datetime import UTC, datetime
from typing import Any

from app.db import SessionLocal
from app.logging_config import configure_logging
from app.research.league_xscore_data import LIST_QUERY
from app.services import kept_blocks, r2
from app.sorare import card_art, sheets, squads, sync
from app.sorare.client import SorareClient, SorareError
from app.sorare.player_games import season_start

logger = logging.getLogger(__name__)

SLUG = "serie-a-it"
CODE = "SA"
PEOPLE = "serie_a_people"
POS = {"Goalkeeper": "GK", "Defender": "DEF", "Midfielder": "MID", "Forward": "FWD"}
ART_YEARS = 8  # most of the league has no card this season: the picture is his newest Limited card of the last eight
# Sorare has no picture for some clubs: their crest from football-data.org, as the LaLiga pages use.
CRESTS = dict(
    zip(
        [
            "Atalanta",
            "Bologna",
            "Cagliari",
            "Como",
            "Fiorentina",
            "Frosinone",
            "Genoa",
            "Internazionale",
            "Juventus",
            "Lazio",
            "Lecce",
            "Milan",
            "Monza",
            "Napoli",
            "Parma",
            "Roma",
            "Sassuolo",
            "Torino",
            "Udinese",
            "Venezia",
        ],
        (102, 103, 104, 7397, 99, 470, 107, 108, 109, 110, 5890, 98, 5911, 113, 112, 100, 471, 586, 115, 454),
        strict=True,
    )
)
SQUAD = """query($s:String!,$a:String){football{club(slug:$s){name shortName pictureUrl activePlayers(first:40,after:$a){
 pageInfo{hasNextPage endCursor} nodes{slug displayName position age country{name}}}}}}"""
GAME = """query($id:ID!){anyGame(id:$id){id date ... on Game {homeTeam{slug name} awayTeam{slug name}
 playerGameScores{score scoreStatus positionTyped anyPlayer{slug}
  anyPlayerGameStats{playedInGame ... on PlayerGameStats{gameStarted minsPlayed anyTeam{slug}}}
  ... on PlayerGameScore{decisiveScore{totalScore} detailedScore{stat statValue totalScore}}}}}}"""
AVERAGES = """query($s:[String!]!){players(slugs:$s){slug ... on Player{l5:averageScore(type:LAST_FIVE_SO5_AVERAGE_SCORE)
 l15:averageScore(type:LAST_FIFTEEN_SO5_AVERAGE_SCORE) l40:averageScore(type:LAST_FORTY_SO5_AVERAGE_SCORE)}}}"""


def when(text: str) -> datetime:
    return datetime.fromisoformat(text.replace("Z", "+00:00"))


def squad(client: SorareClient, club: str) -> dict[str, Any]:
    people: list[dict[str, Any]] = []
    after = None
    while True:
        x = client.query(SQUAD, {"s": club, "a": after})["football"]["club"]
        people += x["activePlayers"]["nodes"]
        page = x["activePlayers"]["pageInfo"]
        if not page["hasNextPage"]:
            return {"name": x["shortName"] or x["name"], "crest": x["pictureUrl"], "players": people}
        after = page["endCursor"]


def season_games(client: SorareClient, start: datetime) -> list[dict[str, Any]]:
    ids: list[str] = []
    after = None
    while True:
        page = client.query(LIST_QUERY, {"league": SLUG, "after": after})["football"]["competition"]["pastGames"]
        ids += [n["id"] for n in page["nodes"] if when(n["date"]) >= start and n["statusTyped"] == "played"]
        if not page["pageInfo"]["hasNextPage"] or any(when(n["date"]) < start for n in page["nodes"]):
            return [client.query(GAME, {"id": i})["anyGame"] for i in ids]
        after = page["pageInfo"]["endCursor"]


def read_games(raw: Iterable[Mapping[str, Any]]) -> tuple[dict[str, list[dict[str, Any]]], list[dict[str, Any]]]:
    """Each player's games as `squads.load_games` gives them, and the games as `sheets.sheets_from_games` reads them."""
    games: dict[str, list[dict[str, Any]]] = defaultdict(list)
    export = []
    for g in raw:
        people = {}
        for r in g["playerGameScores"]:
            slug, st = (r.get("anyPlayer") or {}).get("slug"), r.get("anyPlayerGameStats") or {}
            if not slug:
                continue
            games[slug].append(
                {
                    "game_id": g["id"],
                    "date": when(g["date"]),
                    "competition": SLUG,
                    "home": g["homeTeam"]["name"],
                    "away": g["awayTeam"]["name"],
                    "score": r.get("score"),
                    "status": r.get("scoreStatus"),
                    "played": bool(st.get("playedInGame")),
                    "started": st.get("gameStarted") in (1, True),
                    "mins": st.get("minsPlayed"),
                }
            )
            if st.get("gameStarted") and r.get("detailedScore") and r.get("decisiveScore"):
                people[slug] = {
                    "pos": POS.get(r["positionTyped"]),
                    "team": (st.get("anyTeam") or {}).get("slug"),
                    "played": True,
                    "started": True,
                    "score": r["score"],
                    "level": r["decisiveScore"]["totalScore"],
                    "mins": st.get("minsPlayed"),
                    "stats": {
                        d["stat"]: [d["statValue"], d["totalScore"]]
                        for d in r["detailedScore"]
                        if d.get("statValue") is not None
                        and d.get("totalScore") is not None
                        and d["stat"] not in ("level_score", "mins_played")
                    },
                }
        export.append({"date": g["date"], "home": g["homeTeam"], "away": g["awayTeam"], "players": people})
    return games, export


def market(clubs: Iterable[Mapping[str, Any]], games: Mapping[str, list[dict[str, Any]]]) -> list[dict[str, Any]]:
    """Every player of the squads who started a game this season, as a market row."""
    return [
        {
            "slug": p["slug"],
            "name": p["displayName"],
            "pos": POS[p["position"]],
            "club": c["name"],
            "crest": c["crest"]
            or (f"https://crests.football-data.org/{CRESTS[c['name']]}.png" if c["name"] in CRESTS else None),
            "eur": 0.0,
            "est": True,
        }
        for c in clubs
        for p in c["players"]
        if p["position"] in POS and any(g["started"] for g in games.get(p["slug"], []))
    ]


def pictures(client: SorareClient, slugs: list[str], kept: Mapping[str, str], year: int) -> dict[str, str]:
    """Each player's newest Limited card; one found before is not asked for again."""
    out = {s: kept[s] for s in slugs if s in kept}
    for season in range(year, year - ART_YEARS, -1):
        left = [s for s in slugs if s not in out]
        for i in range(0, len(left), 10):
            some = left[i : i + 10]
            try:
                found = card_art.read_art(client.query(card_art.art_query(some, season))["football"], some)
            except (SorareError, KeyError, TypeError) as error:
                logger.warning("serie a: %d pictures not answered: %s", len(some), error)
                continue
            out |= {s: url for s, url in found.items() if url}
    return out


def averages(client: SorareClient, slugs: list[str]) -> dict[str, list[float | None]]:
    out: dict[str, list[float | None]] = {}
    for i in range(0, len(slugs), 20):
        try:
            for x in client.query(AVERAGES, {"s": slugs[i : i + 20]})["players"]:
                out[x["slug"]] = [x.get("l5"), x.get("l15"), x.get("l40")]
        except (SorareError, KeyError, TypeError) as error:
            logger.warning("serie a: averages not answered: %s", error)
    return out


def run(client: SorareClient, now: datetime, *, write: bool = True) -> dict[str, Any]:
    start = season_start(now)
    names = [x["slug"] for x in client.query(sync.CLUBS, {"s": SLUG})["football"]["competition"]["teams"]["nodes"]]
    clubs = [squad(client, c) for c in names]
    games, export = read_games(season_games(client, start))
    rows = market(clubs, games)
    slugs = [r["slug"] for r in rows]
    with SessionLocal() as db:
        sorare = kept_blocks.read(db, "sorare")
        prior = kept_blocks.read(db, f"{squads.PREFIX}{CODE}")
        elsewhere = squads.load_games(db, set(slugs), start)  # his European games, where Sofix keeps them
        db.rollback()
    for s, gs in elsewhere.items():
        games[s] += [g for g in gs if g["competition"] != SLUG]
    today = squads.prices(client, slugs)
    if not today:
        raise SystemExit("Sorare gave no Serie A prices: the last block stays.")
    squads.price_rows(rows, today)
    before = {
        s: p["art"]
        for c in ((prior.payload if prior else None) or {}).get("clubs") or []
        for s, p in c["players"].items()
        if p.get("art")
    }
    limited = [
        c
        for c in ((sorare.payload if sorare else None) or {}).get("collection") or []
        if c.get("rarity") == "limited" and c.get("player")
    ]
    owned = frozenset(c["player"] for c in limited if c.get("inSeason"))
    block = squads.league_block(
        SLUG,
        rows,
        games,
        now,
        owned=owned,
        owned_classic=frozenset(c["player"] for c in limited) - owned,
        art=pictures(client, slugs, before, start.year),
        board=None,
        lines=[],
        season=squads.SEASON,
        prices=today,
        logo=squads.logos(client).get(SLUG),
    )
    form = averages(client, slugs)
    people = {
        **sheets.sheets_from_games(export),
        "people": {
            p["slug"]: {
                "age": p.get("age"),
                "nation": (p.get("country") or {}).get("name"),
                "form": form.get(p["slug"]),
            }
            for c in clubs
            for p in c["players"]
            if p["slug"] in form
        },
    }
    summary = {"clubs": len(block["clubs"]), "players": len(rows), "prices": len(today), "games": len(export)}
    if write:
        ok = r2.put_block(PEOPLE, people, now) and r2.put_block(f"{squads.PREFIX}{CODE}", block, now)
        if not ok:
            raise SystemExit("R2 did not take the Serie A blocks.")
    return summary


def main() -> int:
    configure_logging()
    if not r2.configured():
        print("R2 is not configured: nowhere to write Serie A.")
        return 1
    print(f"Serie A: {run(SorareClient(), datetime.now(UTC))}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
