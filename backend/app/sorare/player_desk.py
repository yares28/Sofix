"""The player page's first section and the role under each card (plans/score-timelines.md Features F, J and T).

Run by the timelines job after the store is up to date, with the key. For every player with minutes in the kept games:

- **who he is:** Sorare's L5, L15 and L40, age, shirt, nation and his Limited cards' lowest prices (in-season and classic);
- **his roles:** starts and all-around points per 90 in each role his starts were named (`roles`), pulled towards the role's average
  while he has few starts there, and his usual role (what Play and Lineups show when Futbol Fantasy has no eleven);
- **his last ten starts:** score, opponent and crest;
- **card position:** for a player whose Limited cards are in more than one position (`Player.cardPositions`), Sorare's own score of his
  last eight games of 45 minutes or more as each position (`Game.playerGameScore(playerSlug, position)`: no model), his card of each
  season with its art, and the best card to buy (his average as the card's position per euro of its lowest price).

Published to R2 only: `player_roles` (each player's usual role, each club's league) and `player_desk:<first letter>` (the rest). What
Sorare answers is kept in `<store>/desk_cache.json` (crests, card seasons, the per-position scores), so a day asks only for what changed.
"""

from __future__ import annotations

import json
import logging
import time
from collections import defaultdict
from collections.abc import Callable, Iterable, Mapping
from datetime import datetime
from pathlib import Path
from typing import Any

from app.services import r2
from app.sorare import roles, squads
from app.sorare.client import SorareError
from app.sorare.model import SORARE_POSITION

logger = logging.getLogger(__name__)

ROLES_KEY = "player_roles"
DESK_PREFIX = "player_desk:"
CACHE = "desk_cache.json"
PRICE_FIELDS = ("eurIn", "eurInEst", "eurClassic", "l10", "l15", "cardPositions")
CHUNK = 40  # players a question: a profile is light, the key allows 30,000 complexity
CARD_CHUNK = 20  # card seasons a question
LAST_STARTS = 10
POSITION_GAMES = 8  # his last games of 45 minutes or more, scored as each card position
FULL = 45
ENUM = {"GK": "Goalkeeper", "DEF": "Defender", "MID": "Midfielder", "FWD": "Forward"}
LEAGUE = {"laliga-es": "LL", "premier-league-gb-eng": "PL", "bundesliga-de": "BL1", "ligue-1-fr": "FL1"}

PROFILE = (
    "... on Player { slug age shirtNumber country { name } cardPositions cardSupply { season { startYear } limited }"
    " l10: averageScore(type: LAST_TEN_PLAYED_SO5_AVERAGE_SCORE) l5: averageScore(type: LAST_FIVE_SO5_AVERAGE_SCORE) l15: averageScore(type: LAST_FIFTEEN_SO5_AVERAGE_SCORE)"
    " l40: averageScore(type: LAST_FORTY_SO5_AVERAGE_SCORE)"
    " commonPlayer(rarity: limited) { a: marketValue(rarity: limited, seasonEligibility: IN_SEASON) { eurCents }"
    " b: marketValue(rarity: limited, seasonEligibility: CLASSIC) { eurCents } } }"
)
CARD = "nodes { seasonYear anyPositions inSeasonEligible pictureUrl }"


def shard(slug: str) -> str:
    """The block a player is in: his slug's first letter (a digit or anything else: "0")."""
    first = slug[:1]
    return first if "a" <= first <= "z" else "0"


def _aliased(query: Callable[[int], str], items: list[Any], size: int) -> Iterable[tuple[list[Any], str]]:
    for start in range(0, len(items), size):
        chunk = items[start : start + size]
        yield chunk, query(len(chunk))


# One `players(slugs:)` root a question: Sorare refuses a root field asked twice, aliased or not ("Duplicated root field: anyPlayer").
PROFILE_QUERY = f"query($s:[String!]!){{ players(slugs:$s) {{ slug {PROFILE} }} }}"


def card_query(n: int) -> str:
    params = ",".join(f"$s{i}:String!,$y{i}:Int!" for i in range(n))
    fields = " ".join(
        f"c{i}: allCards(playerSlugs:[$s{i}], rarities:[limited], seasonStartYears:[$y{i}], first:1) {{ {CARD} }}"
        for i in range(n)
    )
    return f"query({params}){{ football {{ {fields} }} }}"


def crest_query(n: int) -> str:
    params = ",".join(f"$c{i}:String!" for i in range(n))
    fields = " ".join(f"c{i}: club(slug:$c{i}) {{ pictureUrl }}" for i in range(n))
    return f"query({params}){{ football {{ {fields} }} }}"


def score_query(asks: list[tuple[str, str]]) -> str:
    """One game's scores of these players as these positions: [(slug, position)]."""
    params = "".join(f",$p{i}:String!" for i in range(len(asks)))
    fields = " ".join(
        f"a{i}: playerGameScore(playerSlug:$p{i}, position:{ENUM[pos]}) {{ score }}" for i, (_, pos) in enumerate(asks)
    )
    return f"query($id:ID!{params}){{ anyGame(id:$id){{ ... on Game {{ {fields} }} }} }}"


def _euros(node: Mapping[str, Any] | None) -> float | None:
    cents = (node or {}).get("eurCents")
    return round(cents / 100, 2) if isinstance(cents, (int, float)) and cents > 0 else None


def _avg(value: Any) -> int | None:
    return round(value) if isinstance(value, (int, float)) and value > 0 else None


def profiles(client: Any, slugs: list[str]) -> dict[str, dict[str, Any]]:
    """Each player's Sorare profile. A question Sorare refuses leaves its players without one (the page shows what it has)."""
    out: dict[str, dict[str, Any]] = {}
    for start in range(0, len(slugs), CHUNK):
        chunk = slugs[start : start + CHUNK]
        try:
            answer = client.query(PROFILE_QUERY, {"s": chunk})
        except SorareError as exc:
            logger.warning("player desk: %d profiles left out (%s)", len(chunk), str(exc)[:120])
            continue
        for node in answer.get("players") or []:
            slug = (node or {}).get("slug")
            if not slug:
                continue
            common = node.get("commonPlayer") or {}
            out[slug] = {
                "l5": _avg(node.get("l5")),
                "l10": _avg(node.get("l10")),
                "l15": _avg(node.get("l15")),
                "l40": _avg(node.get("l40")),
                "age": node.get("age"),
                "shirt": node.get("shirtNumber"),
                "nation": (node.get("country") or {}).get("name"),
                "eurIn": _euros(common.get("a")),
                "eurClassic": _euros(common.get("b")),
                "cardPositions": [SORARE_POSITION[p] for p in node.get("cardPositions") or [] if p in SORARE_POSITION],
                "seasons": sorted(
                    (s.get("season") or {}).get("startYear")
                    for s in node.get("cardSupply") or []
                    if s.get("limited") and (s.get("season") or {}).get("startYear")
                ),
            }
    return out


def lowest(profile: Mapping[str, dict[str, Any]], prices: Mapping[str, Mapping[str, Any]]) -> None:
    """Each player's two cards at their lowest price (`squads.prices`); a kind with no card listed keeps Sorare's market value,
    marked an estimate (`eurInEst`, `eurClassicEst`)."""
    for slug, me in profile.items():
        price = prices.get(slug) or {}
        for field, key in (("eurIn", "in"), ("eurClassic", "cl")):
            listed = price.get(key)
            me[f"{field}Est"] = listed is None
            if listed is not None:
                me[field] = listed


def card_seasons(client: Any, wanted: list[tuple[str, int]]) -> dict[tuple[str, int], list[Any]]:
    """One Limited card of each (player, season): [season, position, in-season, art]."""
    out: dict[tuple[str, int], list[Any]] = {}
    for chunk, query in _aliased(card_query, wanted, CARD_CHUNK):
        variables: dict[str, Any] = {}
        for i, (slug, year) in enumerate(chunk):
            variables[f"s{i}"], variables[f"y{i}"] = slug, year
        try:
            answer = client.query(query, variables)["football"]
        except SorareError as exc:
            logger.warning("player desk: %d card seasons left out (%s)", len(chunk), str(exc)[:120])
            continue
        for i, key in enumerate(chunk):
            nodes = (answer.get(f"c{i}") or {}).get("nodes") or []
            if nodes:
                card = nodes[0]
                position = next(
                    (SORARE_POSITION[p] for p in card.get("anyPositions") or [] if p in SORARE_POSITION), None
                )
                if position:
                    out[key] = [
                        card.get("seasonYear"),
                        position,
                        bool(card.get("inSeasonEligible")),
                        card.get("pictureUrl"),
                    ]
    return out


def crests(client: Any, clubs: list[str]) -> dict[str, str]:
    """Each club's crest; Sorare's empty one is kept as "" (the page draws a shield)."""
    out: dict[str, str] = {}
    for chunk, query in _aliased(crest_query, clubs, CHUNK):
        try:
            answer = client.query(query, {f"c{i}": slug for i, slug in enumerate(chunk)})["football"]
        except SorareError as exc:
            logger.warning("player desk: %d crests left out (%s)", len(chunk), str(exc)[:120])
            continue
        for i, slug in enumerate(chunk):
            out[slug] = (answer.get(f"c{i}") or {}).get("pictureUrl") or ""
    return out


def _his_games(rows: Iterable[Mapping[str, Any]]) -> dict[str, list[tuple[Mapping[str, Any], Mapping[str, Any]]]]:
    """Each player's kept games, oldest first: (game, his row)."""
    out: dict[str, list[tuple[Mapping[str, Any], Mapping[str, Any]]]] = defaultdict(list)
    for game in sorted(rows, key=lambda g: (g["date"], g["id"])):
        for slug, player in (game.get("players") or {}).items():
            if player.get("mins") and player.get("score") is not None:
                out[slug].append((game, player))
    return out


def _full(
    games: list[tuple[Mapping[str, Any], Mapping[str, Any]]],
) -> list[tuple[Mapping[str, Any], Mapping[str, Any]]]:
    return [(g, p) for g, p in games if (p.get("mins") or 0) >= FULL][-POSITION_GAMES:]


def score_key(game: str, slug: str, position: str) -> str:
    return f"{game}|{slug}|{position}"


def asks(
    games: Mapping[str, list[tuple[Mapping[str, Any], Mapping[str, Any]]]],
    profile: Mapping[str, Mapping[str, Any]],
    known: Mapping[str, float | None],
) -> dict[str, list[tuple[str, str]]]:
    """By game: the (player, position) scores still to ask for, for players whose cards are in more than one position."""
    out: dict[str, list[tuple[str, str]]] = defaultdict(list)
    for slug, his in games.items():
        positions = (profile.get(slug) or {}).get("cardPositions") or []
        if len(positions) < 2:
            continue
        for game, player in _full(his):
            for position in positions:
                if position != player.get("pos") and score_key(game["id"], slug, position) not in known:
                    out[game["id"]].append((slug, position))
    return out


def position_scores(
    client: Any,
    wanted: Mapping[str, list[tuple[str, str]]],
    seconds: float,
    clock: Callable[[], float] = time.monotonic,
) -> dict[str, float | None]:
    """Sorare's score of each (game, player, position) asked for; None when it has none. Stops between two games after `seconds`."""
    out: dict[str, float | None] = {}
    started = clock()
    for game_id, items in wanted.items():
        if clock() - started >= seconds:
            break
        for start in range(0, len(items), CHUNK):
            chunk = items[start : start + CHUNK]
            try:
                answer = (
                    client.query(score_query(chunk), {"id": game_id, **{f"p{i}": s for i, (s, _) in enumerate(chunk)}})[
                        "anyGame"
                    ]
                    or {}
                )
            except SorareError as exc:
                logger.warning("player desk: scores of %s left for the next run (%s)", game_id, str(exc)[:120])
                break
            for i, (slug, position) in enumerate(chunk):
                score = (answer.get(f"a{i}") or {}).get("score")
                out[score_key(game_id, slug, position)] = (
                    round(float(score), 2) if isinstance(score, (int, float)) else None
                )
    return out


def _side(game: Mapping[str, Any], player: Mapping[str, Any]) -> tuple[str, Mapping[str, Any]]:
    """("H" or "A", the other side) of his game."""
    home = (game.get("home") or {}).get("slug") == player.get("team")
    return ("H", game.get("away") or {}) if home else ("A", game.get("home") or {})


def _opponent(game: Mapping[str, Any], player: Mapping[str, Any], crest: Mapping[str, str]) -> list[Any]:
    venue, other = _side(game, player)
    return [str(game["date"])[:10], other.get("name"), crest.get(other.get("slug") or "") or None, venue]


def card_position(
    his: list[tuple[Mapping[str, Any], Mapping[str, Any]]],
    positions: list[str],
    known: Mapping[str, float | None],
    crest: Mapping[str, str],
    slug: str,
) -> dict[str, Any] | None:
    """His last games of 45 minutes or more, each scored as every position his cards have, and the average as each. A game Sorare
    has not scored as every position is left out, so each average stands on the same games."""
    games = []
    for game, player in _full(his):
        scores = {
            position: float(player["score"])
            if position == player.get("pos")
            else known.get(score_key(game["id"], slug, position))
            for position in positions
        }
        if all(isinstance(v, (int, float)) for v in scores.values()):
            games.append(
                [*_opponent(game, player, crest), {p: round(v, 1) for p, v in scores.items() if v is not None}]
            )
    if not games:
        return None
    averages = {p: round(sum(g[4][p] for g in games) / len(games), 1) for p in positions}
    return {"avg": averages, "games": games}


def best_buy(profile: Mapping[str, Any], cards: list[list[Any]], averages: Mapping[str, float]) -> list[list[Any]]:
    """Every card kind he has on the market as [kind, position, average as that position, lowest price, points per euro], best first.
    The in-season card is the season Sorare lets enter in-season competitions; a classic price stands for one position only when all
    his classic seasons are that position (a price for cards of two positions is no price of either)."""
    positions = profile.get("cardPositions") or []
    current = next((c[1] for c in cards if c[2]), positions[0] if len(positions) == 1 else None)
    classic = {c[1] for c in cards if not c[2]} if cards else set(positions[:1])
    out = []
    for kind, position, eur in (
        ("in-season", current, profile.get("eurIn")),
        ("classic", next(iter(classic)) if len(classic) == 1 else None, profile.get("eurClassic")),
    ):
        average = averages.get(position or "")
        if position and isinstance(eur, (int, float)) and eur > 0 and average:
            out.append([kind, position, average, eur, round(average / eur, 1)])
    return sorted(out, key=lambda row: -row[4])


def build(
    rows: Iterable[Mapping[str, Any]],
    profile: Mapping[str, Mapping[str, Any]],
    cache: Mapping[str, Any],
) -> tuple[dict[str, Any], dict[str, dict[str, Any]]]:
    """The `player_roles` payload and each shard's players."""
    rows = list(rows)
    by = roles.gather(rows)
    norm = roles.norms(by)
    k = roles.pull(by, norm)
    crest: Mapping[str, str] = cache.get("crests") or {}
    known: Mapping[str, float | None] = cache.get("scores") or {}
    cards: Mapping[str, list[list[Any]]] = cache.get("cards") or {}
    games = _his_games(rows)
    leagues: dict[str, str] = {}
    badges: dict[str, str] = {}  # club name: crest, for games the page knows by the opponent's name only (xs_ahead)
    for game in rows:
        code = LEAGUE.get(game.get("comp") or "")
        for side in ("home", "away"):
            club = (game.get(side) or {}).get("slug")
            if club and (code or club not in leagues):
                leagues[club] = code or leagues.get(club) or "EU"
            if club and crest.get(club) and (name := (game.get(side) or {}).get("name")):
                badges[name] = crest[club]
    usual = {slug: role for slug, record in by.items() if (role := roles.usual(record))}
    shards: dict[str, dict[str, Any]] = defaultdict(dict)
    for slug, his in games.items():
        me = profile.get(slug) or {}
        positions = me.get("cardPositions") or []
        starts = [(g, p) for g, p in his if p.get("started")][-LAST_STARTS:]
        entry: dict[str, Any] = {
            "club": his[-1][1].get("team"),
            "league": leagues.get(his[-1][1].get("team") or ""),
            "last": [[*_opponent(g, p, crest), round(float(p["score"]))] for g, p in starts],
        }
        if me:
            entry["profile"] = {k2: v for k2, v in me.items() if k2 != "seasons" and v not in (None, [])}
        if slug in by:
            entry["roles"] = roles.table(by[slug], norm, k)
        his_cards = sorted(cards.get(slug) or [], key=lambda c: c[0])
        if len(positions) > 1:
            found = card_position(his, positions, known, crest, slug)
            if found:
                entry["positions"] = found
            if his_cards:
                entry["cards"] = his_cards
            averages = found["avg"] if found else {}
        else:
            full = _full(his)
            averages = (
                {positions[0]: round(sum(float(p["score"]) for _, p in full) / len(full), 1)}
                if positions and full
                else {}
            )
        buy = best_buy(me, his_cards, averages) if me else []
        if buy:
            entry["buy"] = buy
        shards[shard(slug)][slug] = entry
    return {"usual": usual, "leagues": leagues, "crests": badges, "norms": norm, "pull": k}, shards


def load_cache(folder: Path) -> dict[str, Any]:
    try:
        found = json.loads((folder / CACHE).read_text("utf-8"))
    except (OSError, ValueError):
        return {"crests": {}, "cards": {}, "scores": {}, "profiles": {}}
    return {key: found.get(key) or {} for key in ("crests", "cards", "scores", "profiles")}


def run(
    client: Any, folder: Path, rows: Mapping[str, Mapping[str, Any]], now: datetime, *, seconds: float = 600.0
) -> dict[str, Any]:
    """Ask Sorare for what is new, keep it, and publish the blocks."""
    cache = load_cache(folder)
    games = _his_games(rows.values())
    profile = profiles(client, sorted(games))
    lowest(profile, squads.prices(client, profile))
    # each player's price and form, kept for the Team page's card picks (a player Sorare did not answer keeps his last)
    cache["profiles"].update(
        {s: {k: me[k] for k in PRICE_FIELDS if me.get(k) not in (None, [])} for s, me in profile.items()}
    )
    clubs = sorted({(g.get(side) or {}).get("slug") for g in rows.values() for side in ("home", "away")} - {None})
    missing = [c for c in clubs if c not in cache["crests"]]
    cache["crests"].update(crests(client, missing))
    # a player's card of each season, asked again when Sorare lists a season the kept ones do not have
    wanted = [
        (slug, year)
        for slug, me in profile.items()
        if len(me.get("cardPositions") or []) > 1
        for year in me.get("seasons") or []
        if year not in {c[0] for c in cache["cards"].get(slug) or []}
    ]
    for (slug, _), card in card_seasons(client, wanted).items():
        kept = [c for c in cache["cards"].get(slug) or [] if c[0] != card[0]]
        cache["cards"][slug] = sorted([*kept, card], key=lambda c: c[0])
    cache["scores"].update(position_scores(client, asks(games, profile, cache["scores"]), seconds))
    (folder / CACHE).write_text(json.dumps(cache, separators=(",", ":")), "utf-8")
    summary, shards = build(rows.values(), profile, cache)
    published = 0
    if r2.configured():
        published += r2.put_block(ROLES_KEY, summary, now)
        for key, players in shards.items():
            published += r2.put_block(f"{DESK_PREFIX}{key}", {"norms": summary["norms"], "players": players}, now)
    return {"players": len(games), "profiles": len(profile), "multi": len(wanted), "blocks": published}
