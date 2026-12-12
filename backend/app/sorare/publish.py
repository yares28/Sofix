"""Turn a Sorare snapshot into the finished page data the app reads.

The app does no work of its own: this builds the gameweek timeline, the competitions you can and cannot play
(with the reason), the five whole-gameweek plans and, for the gameweek just played, the same plans replayed
against what really happened.
"""

from __future__ import annotations

import logging
import math
import zlib
from collections import Counter
from collections.abc import Callable, Mapping
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from statistics import mean, stdev
from typing import Any

import numpy as np

from app.services.european_fdr import CONFERENCE_NOTE
from app.services.scoring import difficulty_label, difficulty_score, label_bucket
from app.services.timeutil import Laps
from app.sorare import expected, plan_inputs, pro, pro_sheets, projection, rules, sofix_v1, strategies, xg
from app.sorare.forecast import GameStart, PlayerWeek, bench_record, cup_dates, own_start
from app.sorare.forecast import forecasts as build_forecasts
from app.sorare.model import ESSENCE_ORDER, SORARE_POSITION, Card, Competition, Forecast
from app.sorare.planner import (
    DRAWS,
    Lineup,
    Plan,
    boost,
    build,
    enterable,
    evaluate,
    fill_bench,
    plans,
    replay_rewards,
    score_at_rank,
    simulate,
    weighted_worth,
    worth,
)
from app.sorare.score_fixes import ScoreFix
from app.sorare.scores import Made

logger = logging.getLogger(__name__)

POSITION_WORDS = {"GK": "goalkeeper", "DEF": "defender", "MID": "midfielder", "FWD": "forward"}
PAYLOAD_VERSION = 8
"""The shape of the published page. A run only keeps a finished gameweek's replay from the payload the app is
already showing when that payload was built by this same version."""
LIVE_STATES = {"started", "live"}
ARCHIVE_PREFIX = "sorare_week:"
ALT_PREFIX = "sorare_alt:"
"""The week being planned again on Sorare's own projections (`sorare_alt:<slug>`): the Play page's Sorare plans, read on demand."""
"""A finished gameweek is kept whole under `sorare_week:<its slug>` in `read_models`, apart from the main page."""
EARLY_DRAWS = 600
"""Simulated weeks per lineup in an early plan: a fifth of a real plan's, which keeps each under a few seconds. It is a first
guess anyway, and Sorare's own numbers replace it the moment the week opens."""
AHEAD_PREFIX = "sorare_ahead:"
"""An early plan for a LaLiga round Sorare has not opened is kept whole under `sorare_ahead:<round>`, rewritten every run."""
SETTLE = timedelta(hours=24)
"""How long after a gameweek ends its scores can still move (Sorare reviews some for a while). A replay built earlier
is rebuilt; one built later is final, kept as it is, and written to the archive."""
GIVE_UP = timedelta(days=7)
"""A replay built from everything Sorare was asked is final once SETTLE has passed. One that still lacks something (a call
that got no answer) is rebuilt on every run until it has it; if that has not happened this long after the week ended,
waiting will not bring it, and the replay is kept as it is."""


# A player's score if he starts, worked out from each game itself: (his card, his games, Sorare's projection, his past games) -> one score a game (scores.py)
ScoresOf = Callable[[dict[str, Any], list[dict[str, Any]], float | None, list[dict[str, Any]]], Made]


def _dt(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def is_final(week: dict[str, Any], at: datetime) -> bool:
    """Whether a replay built at `at` is the last word on its week: its scores have settled, and nothing it was built from
    was missing (`complete`), unless it has lacked something for so long that it is kept as it is."""
    ended = _dt(week["gameweek"]["end"])
    if at < ended + SETTLE:
        return False
    return bool(week.get("complete", True)) or at >= ended + GIVE_UP


# --------------------------------------------------------------------------- cards
def read_cards(rows: list[dict[str, Any]]) -> tuple[list[Card], list[dict[str, str]]]:
    """Your cards, minus the ones Sorare will not let you play: sealed, for sale, or inside an offer."""
    usable: list[Card] = []
    left_out: list[dict[str, str]] = []
    for row in rows:
        player = row["player"]
        reason = (
            "sealed"
            if row.get("sealed")
            else "for sale"
            if row.get("liveSingleSaleOffer")
            else "in an offer"
            if row.get("sentInLiveOffers")
            else None
        )
        if reason:
            left_out.append({"name": player["displayName"], "why": reason, "rarity": row["rarityTyped"]})
            continue
        club = player.get("activeClub") or {}
        usable.append(
            Card(
                slug=row["slug"],
                player=player["slug"],
                name=player["displayName"],
                positions=tuple(SORARE_POSITION[p] for p in (row.get("anyPositions") or [player["position"]])),
                rarity=row["rarityTyped"],
                in_season=bool(row["inSeasonEligible"]),
                level=int(row.get("grade") or 0),
                average=float(player.get("average") or 0.0),
                birth_day=player.get("birthDay"),
                league=(club.get("domesticLeague") or {}).get("slug"),
                club=club.get("slug"),
                club_name=club.get("shortName") or club.get("name"),
                club_crest=club.get("pictureUrl"),
                picture=row.get("pictureUrl") or "",
                avatar=player.get("avatarPictureUrl") or "",
                l5=_score(player.get("l5")),
                l40=_score(player.get("l40")),
                started5=_started(player.get("lastFiveSo5Appearances"), 5),
                started10=_started(player.get("lastTenSo5Appearances"), 10),
                started40=_started(player.get("lastFortySo5Appearances"), 40),
                stars=_STARS.get(player.get("gameplayTier") or ""),
            )
        )
    return usable, left_out


def _expected(forecast: Forecast | None) -> float:
    """What a player is expected to score, counting the chance he does not play at all."""
    return forecast.p_play * forecast.mu if forecast else 0.0


def _goals(price: Any) -> float | None:
    """The goals a clean-sheet price implies. The chance a side keeps a clean sheet is the chance the other scores none,
    e^-goals for a Poisson count, so a price of 1.80 (56%) means the other side scores 0.59 a game. Its margin makes the
    chance a little high and the goals a little low."""
    if isinstance(price, int | float) and not isinstance(price, bool) and price > 1:
        return round(math.log(price), 2)
    return None


def game_odds(game: dict[str, Any], at_home: bool) -> dict[str, Any] | None:
    """Sorare's own odds for the side the player is on, read the way the board reads a game.

    Win, draw and loss are Sorare's basis points; the clean sheet is the chance behind its decimal price (so a
    point or two high, the bookmaker's margin is in it). `goalsFor` and `goalsAgainst` are the goals each side's clean-sheet
    price implies, which the overlay uses to say how many goals his side is expected to score. Difficulty and label use the board's formula and its
    home/away cut points, so a 35 here is the 35 on /difficulty. A game Sorare has not priced yet (it fills the
    odds only in the last few days) has no block at all: an absent number, never a zero.
    """
    stats = game.get("homeStats" if at_home else "awayStats") or {}
    basis = [stats.get(key) for key in ("winOddsBasisPoints", "drawOddsBasisPoints", "loseOddsBasisPoints")]
    if not all(isinstance(value, int | float) and not isinstance(value, bool) for value in basis):
        return None
    win, draw, loss = (float(value) / 10000 for value in basis)  # type: ignore[arg-type]
    if win + draw + loss <= 0:
        return None
    score = difficulty_score(win, draw, loss)
    label = difficulty_label(score, "H" if at_home else "A")
    price = stats.get("cleanSheetOdds")
    clean = (
        round(1 / price, 3) if isinstance(price, int | float) and not isinstance(price, bool) and price > 1 else None
    )
    other = game.get("awayStats" if at_home else "homeStats") or {}
    return {
        "win": round(win, 4),
        "draw": round(draw, 4),
        "loss": round(loss, 4),
        "cleanSheet": clean,
        "goalsFor": _goals(other.get("cleanSheetOdds")),
        "goalsAgainst": _goals(price),
        "difficulty": round(score, 1),
        "label": label,
        "bucket": label_bucket(label),
        "source": "sorare",
    }


def _with_chances(games: list[dict[str, Any]], forecast: Forecast | None) -> list[dict[str, Any]]:
    """His games, each with its own chance of starting, where it is told game by game (Futbol Fantasy speaks about one).

    `pStart` and `pOn` are that game's, `startSource` whose number the start chance is (futbolfantasy, sorare or sofix), and
    the rest (`startAt`, `ffStatus`, `ffMatch`, `ffPlayer`, `ffChanged`) what Futbol Fantasy said and when. A player it
    has nothing on keeps his games as they were: one chance for the week, as before.
    """
    games = [{**game, **_game_numbers(games, forecast).get(game["id"], {})} for game in games]
    if not forecast or not forecast.per_game:
        return games
    told = {chance.game: chance for chance in forecast.per_game}
    return [
        {**game, "pStart": round(c.p_start, 3), "pOn": round(c.p_on, 3), "startSource": c.source, **c.info}
        if (c := told.get(game["id"]))
        else game
        for game in games
    ]


def _versions(model: Any, previous_on: float | None) -> dict[str, Any]:
    """A game Sofix v1 worked out, in every xS version the switch offers (plans/xscore-versions.md): v2's most likely score
    (`startPoint`, `subPoint`), v0's (`startPrev`, `subPrev`), and the decisive scenario, his chance of a positive decisive
    action and his whole score if it comes (`pDec`/`decIf` if he starts, `subPDec`/`subDecIf` if he comes on). A chance of none
    names no score."""
    sub = model.sub.outcome
    return {
        "modelVersion": model.version,
        "startPoint": model.point,
        "subPoint": model.sub.point,
        **({"startPrev": round(model.previous, 1)} if model.previous is not None else {}),
        **({"subPrev": previous_on} if previous_on is not None else {}),
        "pDec": round(model.p_decisive, 3),
        **({"decIf": round(model.if_decisive, 1)} if model.p_decisive > 0 else {}),
        "subPDec": round(sub.p_decisive, 3),
        **({"subDecIf": round(sub.if_decisive, 1)} if sub.p_decisive > 0 else {}),
        **_v3(model.previous_outcome),
    }


def v3_shape(before: Any) -> list[float]:
    """v0's game as one list: [decisive chance, normal score, decisive score, normal score's spread, decisive score's spread]."""
    return [
        round(before.p_decisive, 3),
        round(before.if_plain, 1),
        round(before.if_decisive, 1),
        round(before.sd_plain, 1),
        round(before.sd_decisive, 1),
    ]


def _v3(before: Any) -> dict[str, Any]:
    """Sofix v3 for a starter (`sofix_v1.v3_start`), from v0's game; its decisive scenario only while the number has not switched
    to it, so a card never names the same score twice. Nothing without v0 on file (the page then shows v2's)."""
    if before is None:
        return {}
    switched = before.p_decisive >= sofix_v1.V3_SWITCH
    return {
        "startV3": round(sofix_v1.v3_start(before.if_plain, before.if_decisive, before.p_decisive), 1),
        # v3's whole model, for adding lineups up (Arcade's odds, owner 24 Nov 2026): [chance, normal, decisive, sd normal, sd decisive]
        "v3Shape": v3_shape(before),
        **(
            {"pDecPrev": round(before.p_decisive, 3), "decPrevIf": round(before.if_decisive, 1)}
            if not switched and before.p_decisive > 0
            else {}
        ),
    }


def _game_numbers(games: list[dict[str, Any]], forecast: Forecast | None) -> dict[str, dict[str, Any]]:
    """Each game's own numbers by game id: `x` what he is expected to score in it, `start` if he starts it (the forecast holds them in
    kickoff order), and the other xS versions when Sofix v1 worked the game out (`_versions`). A Pro or Arcade card plays one game, so
    the overlay shows that game's; the week's numbers stay for the rest."""
    if not forecast or len(forecast.game_x) != len(games) or len(forecast.game_start) != len(games):
        return {}
    ordered = sorted(games, key=lambda g: g.get("kickoff") or "")
    return {
        g["id"]: {
            "x": x,
            "start": start,
            **(_versions(model, forecast.previous_on) if model else {}),
        }
        for i, (g, x, start) in enumerate(zip(ordered, forecast.game_x, forecast.game_start, strict=True))
        if g.get("id")
        for model in [forecast.game_models[i] if i < len(forecast.game_models) else None]
    }


def _shape_out(shape: Any) -> dict[str, Any] | None:
    """The picture of a game for the panel: the chance of a decisive action, the score with and without one, how far each spreads, where he
    lands 8 times in 10 and what moves the number, in whole points (the three biggest, none under a point)."""
    if shape is None:
        return None
    why = [[name, round(points)] for name, points in shape.why if round(points) != 0][:3]
    return {
        "p": round(shape.p_decisive, 3),
        "dec": round(shape.if_decisive, 1),
        "plain": round(shape.if_plain, 1),
        "sdDec": round(shape.sd_decisive, 1),
        "sdPlain": round(shape.sd_plain, 1),
        "low": round(shape.low),
        "high": round(shape.high),
        "why": why,
    }


def _split_out(forecast: Forecast | None) -> dict[str, Any]:
    """His score if he starts and if he does not, and the chance of each (O9). For the overlay; plans never use it."""
    if not forecast or forecast.start is None or forecast.bench is None:
        return {}
    shape, on_shape = _shape_out(forecast.shape), _shape_out(forecast.on_shape)
    return {
        **({"shape": shape} if shape else {}),
        **({"onShape": on_shape} if on_shape else {}),
        "start": forecast.start,
        "bench": forecast.bench,
        **({"on": forecast.on} if forecast.on is not None else {}),
        "pStart": forecast.p_start if forecast.p_start is not None else 0.0,
        "pOn": forecast.p_on if forecast.p_on is not None else 0.0,
        "startSource": forecast.start_source,
        "sources": forecast.by_source,
        **({"benchedOn": forecast.benched_on} if forecast.benched_on is not None else {}),
        **({"benchRecord": forecast.bench_record} if forecast.bench_record else {}),
    }


def card_games(rows: list[dict[str, Any]], key: str) -> dict[str, list[dict[str, Any]]]:
    """Each player's games inside one gameweek, with the opponent as the app shows it (and Sorare's odds, if priced)."""
    out: dict[str, list[dict[str, Any]]] = {}
    for row in rows:
        player = row["player"]
        games = player.get(key) or []
        if not games or player["slug"] in out:
            continue
        club = (player.get("activeClub") or {}).get("slug")
        nation = (player.get("activeNationalTeam") or {}).get("slug")
        mine = {club, nation}
        listed = []
        for game in games:
            home, away = game["homeTeam"], game["awayTeam"]
            at_home = home["slug"] in mine
            team = home if at_home else away
            other = away if at_home else home
            odds = game_odds(game, at_home)
            listed.append(
                {
                    "id": game["id"],
                    "kickoff": game["date"],
                    "competition": game["competition"]["slug"],
                    "team": team.get("shortName") or team["name"],
                    "teamName": team["name"],
                    "teamSlug": team["slug"],
                    "opponentName": other["name"],
                    "opponentSlug": other["slug"],
                    "teamCrest": team.get("pictureUrl"),
                    "opponent": other.get("shortName") or other["name"],
                    "opponentCrest": other.get("pictureUrl"),
                    # what stands in for a crest Sorare does not have: the club's three letters on its colour
                    "opponentCode": other.get("code"),
                    "opponentColor": other.get("styleGuideColor"),
                    "venue": "H" if at_home else "A",
                    **({"odds": odds} if odds else {}),
                }
            )
        out[player["slug"]] = listed
    return out


Board = Callable[[dict[str, Any]], dict[str, Any] | None]


def with_board(games: dict[str, list[dict[str, Any]]], board: Board | None) -> dict[str, list[dict[str, Any]]]:
    """One read of each game everywhere: the board's own, where it rates the game, over Sorare's odds (what the overlay and
    /difficulty show; plans/overlay-v2.md finding 3). A game off the boards keeps Sorare's odds, or none."""
    if board is None:
        return games
    out: dict[str, list[dict[str, Any]]] = {}
    for slug, listed in games.items():
        out[slug] = [{**game, "odds": rated} if (rated := board(game)) else game for game in listed]
    return out


def _banned(rows: list[dict[str, Any]], first: dict[str, Any] | None) -> bool:
    """A red or a completed five-yellow cycle bans the next LaLiga game; an intervening game serves it."""
    if first is None or first.get("competition") != expected.LALIGA or not first.get("kickoff"):
        return False
    before = [h for h in rows if h.get("competition") == expected.LALIGA and _dt(h["date"]) < _dt(first["kickoff"])]
    if not before:
        return False
    last = max(before, key=lambda h: _dt(h["date"]))
    if last.get("red"):
        return True
    # RFEF Disciplinary Code, ratified 3 Mar 2026, arts 119.1-2 (five yellows, new cycle after one game),
    # 119.4 (no cycle ban from the season's last game), 120-121 (second yellow/direct red: at least one game).
    # https://rfef.es/sites/default/files/2026-03/1283_Codigo_Disciplinario__Futbol__CD_03.03.2026.pdf
    kickoff = _dt(first["kickoff"])
    season = datetime(kickoff.year if kickoff.month >= 7 else kickoff.year - 1, 7, 1, tzinfo=UTC)
    if _dt(last["date"]) < season or not last.get("yellow"):
        return False
    total = last.get("seasonYellows")
    if total is None:
        total = sum(h.get("yellow") or 0 for h in before if _dt(h["date"]) >= season)
    return total > 0 and total % 5 == 0


DECISIVE_STATS = ("goals", "goal_assist", "assist_penalty_won", "clearance_off_line", "last_man_tackle", "penalty_save")


def own_decisive(past: list[dict[str, Any]], pos: str | None) -> float | None:
    """How often his starts brought a decisive action (a keeper's clean sheet counts, as in mission_pool): his real record, with
    nothing added. None when no start of his has its detailed score: no number is better than a made-up one (the owner, 14 Oct 2026)."""
    hits = starts = 0
    for h in past:
        if not (h.get("played") and h.get("started")) or h.get("stats") is None:
            continue
        raw = h["stats"]
        stats = {s["stat"]: s.get("statValue") for s in raw} if isinstance(raw, list) else raw
        starts += 1
        hits += any(float(stats.get(s) or 0) > 0 for s in DECISIVE_STATS) or (
            pos == "GK" and float(stats.get("clean_sheet_60") or 0) > 0
        )
    return hits / starts if starts else None


def player_weeks(
    rows: list[dict[str, Any]],
    games: dict[str, list[dict[str, Any]]],
    history: dict[str, list[dict[str, Any]]],
    lock: datetime,
    window: tuple[datetime, datetime] | None,
    use_sorare: bool,
    ff: Callable[[str, list[dict[str, Any]]], list[GameStart]] | None = None,
    scores: ScoresOf | None = None,
    projections: Mapping[str, Mapping[str, Mapping[str, Any]]] | None = None,
    seen: Mapping[str, Mapping[str, Any]] | None = None,
) -> dict[str, PlayerWeek]:
    """What is known about each player before the lock (and, for a played gameweek, what he scored).

    `projections` is Sorare's number game by game (`sync.game_projections`): his first game's is his projection. Without it (or for
    a game it was not read for) Sorare's `nextClassicFixture*` numbers stand in, but only when his next game is this week's: while
    he still has a game to play in an earlier week, they are that game's.

    `seen` is Sorare's starting chance as its own page showed it (`starts.seen_on_sorare`: game, then player, then basis points and
    when it was seen): the public API answers null for it, so this is Sorare's number in practice. Only a reading from before the lock.

    `ff` answers, for a player and his games in kickoff order, Futbol Fantasy's chance for each game it has one for. It is
    only passed for a week still to come, the one being planned or the early plan of the round it has: it knows each
    team's next game and nothing further, so it has nothing to say about the games of any other round.

    `scores` works his score if he starts out from each game itself (the football model's numbers and the goals line, `scores.py`);
    without it, or for a game it cannot tell, his number is what it was.
    """
    weeks: dict[str, PlayerWeek] = {}
    for row in rows:
        player = row["player"]
        slug = player["slug"]
        if slug in weeks:
            continue
        mine = games.get(slug) or []
        # A game Sorare has not scored yet comes back as a PENDING row (no score, playedInGame false): it is a game to
        # come, not one he missed, so it is no part of his form. DID_NOT_PLAY is the real miss and stays.
        past = [h for h in history.get(slug, []) if _dt(h["date"]) < lock and h.get("status") != "PENDING"]
        past.sort(key=lambda h: h["date"], reverse=True)
        first = min(mine, key=lambda g: g.get("kickoff") or "") if mine else None
        earlier = (
            first is not None
            and bool(first.get("kickoff"))
            and any(
                h.get("status") == "PENDING" and _dt(h["date"]) < _dt(first["kickoff"]) for h in history.get(slug, [])
            )
        )
        odds = {} if earlier else (player.get("nextClassicFixturePlayingStatusOdds") or {})
        sorare_number = player.get("nextClassicFixtureProjectedScore") if use_sorare and not earlier else None
        if use_sorare and first is not None and projections is not None and first.get("id") in projections:
            found = projections[first["id"]].get(slug) or {}
            sorare_number = found.get("score")
        plays = None
        start_odds = None
        if use_sorare and odds:
            starter, sub = odds.get("starterOddsBasisPoints") or 0, odds.get("substituteOddsBasisPoints") or 0
            plays = (starter + sub) / 10000
            start_odds = starter / 10000
        elif use_sorare and first is not None and seen:
            reading = (seen.get(first.get("id") or "") or {}).get(slug)
            if reading and reading[1] < lock.timestamp():
                start_odds = reading[0] / 10000  # the starter chance alone: `forecast` splits the rest by his form
        actual = None
        if window:
            played = [
                h["score"]
                for h in history.get(slug, [])
                if window[0] <= _dt(h["date"]) < window[1] and h["played"] and h["score"] is not None
            ]
            actual = max(played) if played else None
        ordered = sorted(mine, key=lambda g: _dt(g["kickoff"])) if ff else mine
        told = ff(slug, ordered) if ff else []
        pos = SORARE_POSITION.get(player.get("position") or "")
        made = (
            scores(player, [{**g, "forecastBefore": lock.isoformat()} for g in mine], sorare_number, past)
            if scores
            else Made((), None)
        )
        weeks[slug] = PlayerWeek(
            games=len(mine),
            projection=sorare_number,
            plays_odds=plays,
            history=[(h["date"], h["score"] or 0.0, h["played"]) for h in past],
            actual=actual,
            start_odds=start_odds,
            # Only games he played have a role worth recording; a snapshot from before O9 has none.
            starts={h["date"]: bool(h["started"]) for h in past if h["played"] and h.get("started") is not None},
            cups=cup_dates(past, ((player.get("activeClub") or {}).get("domesticLeague") or {}).get("slug")),
            banned=_banned(history.get(slug, []), first),
            pos=pos,
            game_ids=[g["id"] for g in ordered] if told else [],
            game_starts=told,
            game_scores=tuple(o.start if o is not None else None for o in made.outcomes),
            game_models=tuple(o if isinstance(o, sofix_v1.GameScore) else None for o in made.outcomes),
            shape=next((o for o in made.outcomes if o is not None), None),
            sub=made.sub,
            game_dec=tuple(o.p_decisive if o is not None else (own_decisive(past, pos) or 0.0) for o in made.outcomes),
            dec=own_decisive(past, pos),
            waiting=made.waiting,
            # His last ten games as of now, not as of the lock: a game played this week is part of what the panel shows.
            bench_record=bench_record(sorted(history.get(slug, []), key=lambda h: h["date"], reverse=True)),
        )
    return weeks


# --------------------------------------------------------------------------- competitions
def season_reference(references: dict[str, Any], slugs: list[str]) -> dict[str, Any]:
    """Each competition's reward bar from several finished weeks: at every rank, the mean score that was paid there; the rooms of 10 of
    all of them pooled. A week whose whole field fits under a rank (anyone was paid there) says nothing about that rank."""
    by_key: dict[str, list[dict[str, Any]]] = {}
    for slug in slugs:
        for key, kept in (references.get(slug) or {}).items():
            if isinstance(kept, dict):
                by_key.setdefault(key, []).append(kept)
    out: dict[str, Any] = {}
    for key, entries in by_key.items():
        weeks = [
            ({int(r): float(v) for r, v in e["cuts"].items()}, int(e.get("entries") or 0))
            for e in entries
            if e.get("cuts")
        ]
        entry: dict[str, Any] = {
            "label": f"{len(entries)} weeks" if len(entries) > 1 else f"GW{entries[0].get('gameweek')}",
        }
        cuts: dict[int, float] = {}
        for rank in sorted({r for week, _ in weeks for r in week}):
            said = [score_at_rank(week, rank) for week, field in weeks if not field or rank < field]
            paid = [s for s in said if s is not None]
            if paid:
                cuts[rank] = round(sum(paid) / len(paid), 2)
        if cuts:
            entry["cuts"] = cuts
        rooms = [float(v) for e in entries for v in e.get("rooms") or []]
        if rooms:
            entry["rooms"] = rooms
        out[key] = entry
    return out


def read_competitions(
    raw: list[dict[str, Any]], references: dict[str, Any], expected_from: str | None = None
) -> list[Competition]:
    """The competitions of one gameweek with the scores that paid in a finished one.

    `expected_from` marks them as the ones Sorare is going to open, copied from that finished gameweek (`GW15`).
    """
    comps = []
    for payload in raw:
        if payload.get("skipped") or not payload.get("appearances"):
            continue
        try:
            comp = rules.competition(payload)
        except (KeyError, TypeError, ValueError) as exc:  # a shape never seen: left out, the week is still planned
            logger.warning("sorare: could not read the rules of %s (%r)", payload.get("slug"), exc)
            continue
        reference = references.get(comp.key) or {}
        comp.reference = {int(k): float(v) for k, v in (reference.get("cuts") or {}).items()}
        comp.reference_rooms = [float(v) for v in (reference.get("rooms") or [])]
        comp.reference_from = reference.get("label") or (
            f"GW{reference['gameweek']}" if reference.get("gameweek") else ""
        )
        if expected_from:
            comp.expected, comp.expected_from = True, expected_from
        comps.append(comp)
    return comps


def official_laliga(comps: list[Competition]) -> bool:
    """Whether Sorare lists a competition that counts LaLiga games for this gameweek."""
    return any(expected.LALIGA in (comp.leagues or ()) for comp in comps)


def expected_competitions(snapshot: dict[str, Any], laliga_games: int) -> list[Competition]:
    """The LaLiga competitions Sorare is going to open for a week with this many LaLiga games, from the finished week of its kind.

    Nothing when the week holds no LaLiga game, or when no finished week of its kind has been read yet (`expected`).
    """
    if not expected.gets_laliga(laliga_games):
        return []
    template = (snapshot.get("expected") or {}).get(expected.band(laliga_games))
    if not template:
        return []
    reference = (snapshot.get("references") or {}).get(template["slug"], {})
    return read_competitions(template["competitions"], reference, expected_from=f"GW{template['number']}")


def reference_of_week(snapshot: dict[str, Any], week: dict[str, Any], plan_reference: dict[str, Any]) -> dict[str, Any]:
    """The reward cut-offs a gameweek opened ahead is judged by.

    The week being planned is judged by the finished week with about as much football in it; a week further ahead can be of
    another kind (the weekend round after an international break), and that finished week had no LaLiga competition at all. A
    week holding LaLiga games takes the cut-offs of the finished week of its kind (`expected`) for its LaLiga competitions.
    """
    laliga = int(week.get("laliga") or 0)
    template = (snapshot.get("expected") or {}).get(expected.band(laliga)) if expected.gets_laliga(laliga) else None
    if not template:
        return plan_reference
    return {**plan_reference, **(snapshot.get("references") or {}).get(template["slug"], {})}


def with_expected(snapshot: dict[str, Any], comps: list[Competition], week: dict[str, Any]) -> list[Competition]:
    """A gameweek Sorare has opened, plus the LaLiga competitions it has not listed for it yet.

    Only when the week holds a LaLiga game and Sorare lists none for it: once it lists them they are the week's own, and the
    expected ones are not added, so no competition is ever shown twice.
    """
    if official_laliga(comps):
        return comps
    return [*comps, *expected_competitions(snapshot, int(week.get("laliga") or 0))]


def in_week(cards: list[Card], games: dict[str, list[dict[str, Any]]]) -> list[Card]:
    """Your cards with the competitions each one plays in this gameweek: a competition made of one of them (European Champions is
    the Champions League) takes the players who have a game in it, whatever their club's own league."""
    return [
        replace(c, plays_in=frozenset(g["competition"] for g in games.get(c.player, []) if g.get("competition")))
        for c in cards
    ]


def why_not(comp: Competition, cards: list[Card], forecasts: dict[str, Forecast]) -> str:
    """Why a competition can't be entered, in the words the app shows."""
    playable = [c for c in cards if comp.allows(c) and (forecasts.get(c.player) or Forecast(0, 0)).p_play > 0]
    league = rules.LEAGUE_NAMES.get(comp.key.split(" | ")[0], comp.key.split(" | ")[0])
    rare = "Rare " if comp.rarity == "rare" else ""
    if comp.rarity == "rare" and not any(c.rarity == "rare" for c in cards):
        return "No Rare cards"
    if not playable:
        if comp.leagues:
            return f"No {rare}{league} cards" if len(comp.leagues) == 1 else f"No {rare}cards from its leagues"
        if comp.age_max:
            return f"No players aged {comp.age_max} or under"
        return "None of your cards play"
    need: dict[str, int] = {}
    for slot in comp.starters:
        if len(slot) == 1:
            need[slot[0]] = need.get(slot[0], 0) + 1
    have: dict[str, int] = {}
    for card in playable:
        have[card.positions[0]] = have.get(card.positions[0], 0) + 1
    for position, count in need.items():
        if have.get(position, 0) < count:
            word = POSITION_WORDS[position]
            who = f"a {rare}{word}" if count == 1 else f"{count} {rare}{word}s"
            if comp.age_max:
                who += f" aged {comp.age_max} or under"
            elif comp.leagues and len(comp.leagues) == 1:
                who += f" from {league}"
            elif comp.leagues:
                who += " from its leagues"
            return f"Needs {who}"
    people = len({c.player for c in playable})
    if people < comp.size:
        return f"Needs {comp.size} players · you have {people}"
    if comp.min_in_season:
        in_season = len({c.player for c in playable if c.in_season})
        if in_season < comp.min_in_season:
            return f"Needs {comp.min_in_season} in-season cards · you have {in_season}"
    if comp.cap:
        return f"No {comp.size} under the {int(comp.cap)} cap"
    return "No lineup fits its rules"


def _expected_flags(comp: Competition) -> dict[str, Any]:
    """What marks a competition Sorare has not opened: it is copied from a finished gameweek and cannot be entered."""
    return {"expected": True, "expectedFrom": comp.expected_from} if comp.expected else {}


def lineups_possible(comp: Competition, cards: list[Card], forecasts: dict[str, Forecast]) -> int:
    """How many lineups your cards could fill in this competition, up to its own limit."""
    pool = list(cards)
    made = 0
    while made < comp.teams_cap:
        from app.sorare.planner import best_starters

        found = best_starters(comp, pool, forecasts, keep=1)
        if not found:
            break
        made += 1
        used = {c.slug for c in found[0]}
        pool = [c for c in pool if c.slug not in used]
    return made


# --------------------------------------------------------------------------- payload
def with_roles(forecasts: dict[str, Forecast], usual: Mapping[str, str]) -> dict[str, Forecast]:
    """Each forecast with where he plays: Futbol Fantasy's predicted eleven for his first game, else his usual role (`player_roles`)."""
    return {
        slug: replace(f, role=role)
        if (role := (f.per_game[0].info.get("ffRole") if f.per_game else None) or usual.get(slug))
        else f
        for slug, f in forecasts.items()
    }


def _start_of(forecast: Forecast) -> dict[str, Any]:
    """A card's chance of starting, whose number it is, and what the site says is wrong with him when it says anything."""
    if forecast.p_start is None or forecast.start_source is None:
        return {}
    out: dict[str, Any] = {"pStart": round(forecast.p_start, 3), "startSource": forecast.start_source}
    kind = ((forecast.per_game[0].info.get("ffStatus") or {}).get("kind")) if forecast.per_game else None
    if kind in ("out", "doubt", "suspended"):
        out["ffKind"] = kind
    return out


def card_payload(
    card: Card,
    comp: Competition,
    forecast: Forecast,
    games: dict[str, list[dict[str, Any]]],
    extra: dict[str, Any] | None = None,
) -> dict[str, Any]:
    game = min(games.get(card.player) or [{}], key=lambda g: g.get("kickoff") or "")  # his first game, by kickoff
    out: dict[str, Any] = {
        "slug": card.slug,
        "player": card.player,
        "name": card.name,
        "pos": card.positions[0],
        "rarity": card.rarity,
        "inSeason": card.in_season,
        "level": card.level,
        "pic": card.picture,
        "avatar": card.avatar,
        "club": card.club_name,
        "crest": card.club_crest,
        "mult": round(comp.multiplier(card), 3),
        "p": round(forecast.p_play, 3),
        **_start_of(forecast),
        **({"role": forecast.role} if forecast.role else {}),
        "mu": round(forecast.mu, 1),
        "x": round(forecast.p_play * forecast.mu, 1),
        "by": forecast.score_source,
        **({"waiting": "board"} if forecast.waiting else {}),
        **({"xd": round(forecast.xd, 2)} if forecast.xd is not None else {}),
        **({"sorare": round(forecast.sorare, 1)} if forecast.sorare is not None else {}),
        **({"start": forecast.start} if forecast.start is not None else {}),
        **({"on": forecast.on} if forecast.on is not None else {}),
        "average": card.average,
        "actual": forecast.actual,
        "fixture": {
            "team": game.get("team"),
            "teamCrest": game.get("teamCrest"),
            "opponent": game.get("opponent"),
            "opponentCrest": game.get("opponentCrest"),
            "venue": game.get("venue"),
            "kickoff": game.get("kickoff"),
            "games": len(games.get(card.player) or []),
        }
        if game
        else None,
    }
    if extra:
        out.update(extra)
    return out


def lineup_xd(starters: list[Card], forecasts: dict[str, Forecast]) -> float | None:
    """The starters expected to bring a decisive action, counted across the lineup: each one's own xD (`Forecast.xd`). None when a
    starter has none: a sum over some of them would read as a low number, not a missing one."""
    each = [forecasts[card.player].xd for card in starters]
    return round(sum(x for x in each if x is not None), 1) if each and None not in each else None


def lineup_payload(
    lineup: Lineup,
    forecasts: dict[str, Forecast],
    games: dict[str, list[dict[str, Any]]],
    actual_reference: dict[int, float] | None = None,
    twin: Competition | None = None,
) -> dict[str, Any]:
    comp = lineup.comp
    came_in = {starter: sub for sub, starter in lineup.came_in}
    entered = {sub for sub, _ in lineup.came_in}
    starters = [
        card_payload(
            card,
            comp,
            forecasts[card.player],
            games,
            {
                "slot": "EXT" if len(comp.starters[i]) > 1 else comp.starters[i][0],
                "captain": i == lineup.captain,
                "subbedBy": came_in.get(card.slug),
            },
        )
        for i, card in enumerate(lineup.starters)
    ]
    subs = [
        card_payload(
            card,
            comp,
            forecasts[card.player],
            games,
            {"slot": "GK" if comp.subs[slot] == ("GK",) else "OUT", "cameIn": card.slug in entered},
        )
        for slot, card in enumerate(lineup.subs)
        if card is not None
    ]
    paying = comp.paying_tiers
    need = score_at_rank(comp.reference, paying[-1].hi) if paying and not comp.is_room else None
    if comp.is_room and comp.reference_rooms:
        third = sorted(comp.reference_rooms, reverse=True)
        need = float(np.percentile(comp.reference_rooms, 100 * (1 - 3 / max(comp.room_size, 4)))) if third else None
    tiers: list[dict[str, Any]] = []
    for tier, chance in zip(comp.rewarding_tiers, lineup.tier_probs, strict=False):
        row: dict[str, Any] = {"cash": tier.cash, "essence": tier.essence, "card": tier.card, "p": round(chance, 4)}
        if tier.xp:
            row["xp"] = tier.xp
        if comp.is_room:
            row["label"] = _place(tier.lo)
        else:
            score = score_at_rank(comp.reference, tier.hi)  # what reaching this tier took in the reference week
            row.update({"lo": tier.lo, "hi": tier.hi, "need": round(score) if score else None})
        tiers.append(row)
    payload = {
        "comp": comp.name,
        "key": comp.key,
        "board": comp.slug,  # Sorare reaches a leaderboard by slug, and enters one by id: Apply needs both
        "boardId": comp.board_id,
        "group": comp.group,
        "fee": comp.fee,
        "rarity": comp.rarity,
        "size": comp.size,
        "subSlots": len(comp.subs),
        "minInSeason": comp.min_in_season,
        "cap": comp.cap,
        "captainBonus": comp.captain_bonus,
        # a card's own bonuses here, so the app can price a card you entered that the plan did not pick (Pro sends no rules)
        "bonuses": {"season": comp.season_bonus, "grade": comp.level_bonus, "scarcity": comp.scarcity_bonus},
        # the two lineup bonuses as Sorare sets them for this competition: (most cards from one club, bonus), (cap on the averages, bonus)
        "clubBonus": list(comp.club_bonus) if comp.club_bonus else None,
        "averageBonus": list(comp.average_bonus) if comp.average_bonus else None,
        "entries": comp.entries,
        "x": round(lineup.expected),
        "lo": round(lineup.low),
        "hi": round(lineup.high),
        "xd": lineup_xd(lineup.starters, forecasts),
        "pReturn": round(lineup.p_return, 4),
        "pCash": round(lineup.p_cash, 4),
        "pEss": round(lineup.p_essence, 4),
        "pXp": round(lineup.p_xp, 4),
        "kind": comp.essence_kind,
        "eEss": round(lineup.e_essence),
        "eCash": round(lineup.e_cash, 2),
        "pCard": round(lineup.p_card, 4),
        "need": round(need) if need else None,
        "needFrom": comp.reference_from,
        "tiers": tiers,
        "starters": starters,
        "subs": subs,
        "average": round(sum(c.average for c in lineup.starters)),
        "worth": round(worth(lineup)),
        **_expected_flags(comp),
    }
    if comp.pro_steps:
        # how far up the board this lineup's score reaches: its chance of each target still ahead (only the first is played for)
        # It is entered once the teamsheets are out, and only if all five start: the chance they do, then each target's chance if so.
        starting = {c.player: pro.starting(forecasts[c.player]) for c in lineup.starters}
        scores = simulate(lineup, {**forecasts, **starting}, np.random.default_rng(zlib.crc32(comp.key.encode())))
        times = sorted(t for c in lineup.starters if (t := pro.kickoff(c, comp, games)) is not None)
        payload["pro"] = {
            "level": comp.pro_steps[0][0],
            "target": comp.pro_steps[0][1],
            "boost": round(boost(lineup), 2),
            "allStart": round(math.prod(pro.starts(forecasts[c.player]) for c in lineup.starters), 4),
            "from": times[0].isoformat() if times else None,
            "to": times[-1].isoformat() if times else None,
            "ladder": [
                {"level": lv, "target": t, "cash": c, "essence": e, "p": round(float((scores >= t).mean()), 4)}
                for lv, t, c, e in comp.pro_steps
            ],
        }
    if twin is not None and all(twin.allows(c) for c in lineup.starters):
        # the same five cards in the other mode (Pro against the league's Arena), so each lineup says where it is worth more
        other = evaluate(Lineup(twin, list(lineup.starters), [None] * len(twin.subs), lineup.captain), forecasts)
        payload["versus"] = {
            "comp": twin.name,
            "pReturn": round(other.p_return, 4),
            "eEss": round(other.e_essence),
            "eCash": round(other.e_cash, 2),
            "worth": round(worth(other)),
        }
    if lineup.actual is not None:
        actual_need = score_at_rank(actual_reference or {}, paying[-1].hi) if paying and actual_reference else None
        payload["actual"] = {
            "total": round(lineup.actual),
            "cash": lineup.actual_cash,
            "essence": round(lineup.actual_essence),
            "card": lineup.actual_card,
            "xp": lineup.actual_xp,
            "need": round(actual_need) if actual_need else None,
            "bonusLost": lineup.bonus_lost,
            "cameIn": [{"sub": sub, "for": starter} for sub, starter in lineup.came_in],
        }
    return payload


def pro_board_payload(
    comp: Competition, found: list[pro.Window], forecasts: dict[str, Forecast], games: dict[str, list[dict[str, Any]]]
) -> dict[str, Any]:
    return {
        "comp": comp.name,
        "key": comp.key,
        "steps": [{"level": lv, "target": t, "cash": c, "essence": e} for lv, t, c, e in comp.pro_steps],
        "windows": [
            {
                "from": w.start.isoformat(),
                "to": w.end.isoformat(),
                "x": round(w.expected),
                "boost": round(boost(w.lineup), 2),
                "allStart": round(w.all_start, 4),
                "ifStart": w.if_start,
                "wait": w.wait,
                "starters": [
                    card_payload(
                        card,
                        comp,
                        forecasts[card.player],
                        games,
                        {
                            "slot": "EXT" if len(comp.starters[i]) > 1 else comp.starters[i][0],
                            "captain": i == w.lineup.captain,
                        },
                    )
                    for i, card in enumerate(w.lineup.starters)
                ],
            }
            for w in found
        ],
    }


PRO_KEY = "sorare_pro"
"""The Pro page's block (plans/pro-page.md): each Pro board's week plan, kept out of `sorare` so Play's payload does not grow."""
PRO_SUBS = 2


def _pro_card(
    card: Card,
    comp: Competition,
    forecasts: Mapping[str, Forecast],
    games: dict[str, list[dict[str, Any]]],
    history: Mapping[str, list[dict[str, Any]]],
) -> dict[str, Any]:
    """A card as the Pro page draws it: its art, start chance, Sofix's xS, the game that counts on this board and its last five."""
    f = forecasts.get(card.player, Forecast(0, 0))
    game = next(
        (
            g
            for g in sorted(games.get(card.player) or [], key=lambda g: g.get("kickoff") or "")
            if comp.leagues is None or g.get("competition") in comp.leagues
        ),
        None,
    )
    played = [h for h in history.get(card.player, []) if h.get("status") != "PENDING" and h.get("score") is not None]
    last = sorted(played, key=lambda h: h.get("date") or "")[-5:]
    return {
        "slug": card.slug,
        "player": card.player,
        "name": card.name,
        "pos": card.positions[0],
        "pic": card.picture,
        "inSeason": card.in_season,
        "mult": round(comp.multiplier(card), 3),
        "start": round(pro.starts(f), 3),
        "x": round(f.p_play * f.mu, 1),
        "club": card.club_name,
        "crest": card.club_crest,
        "fixture": {
            "id": game.get("id"),
            "opponent": game.get("opponent"),
            "opponentCrest": game.get("opponentCrest"),
            "venue": game.get("venue"),
            "kickoff": game.get("kickoff"),
            "bucket": (game.get("odds") or {}).get("bucket"),
        }
        if game
        else None,
        "l5": [[round(float(h["score"])), int(h.get("mins") or 0)] for h in last],
    }


def _pro_subs(
    planned: pro.Planned,
    i: int,
    cards: list[Card],
    used: set[str],
    forecasts: Mapping[str, Forecast],
    games: dict[str, list[dict[str, Any]]],
) -> list[Card]:
    """Who takes slot `i` if its player is benched: a card of the same batch, in the slot's positions, in no lineup of the plan,
    keeping the five legal (in-season count), the likeliest starters first. A player entered blind has none: he is not known yet."""
    lineup, comp = planned.lineup, planned.lineup.comp
    starter = lineup.starters[i]
    if starter.player in planned.late:
        return []
    batch_end = planned.start + pro.WINDOW
    seasons = sum(1 for c in lineup.starters if c.in_season) - starter.in_season
    options = [
        c
        for c in cards
        if c.player not in used
        and comp.allows(c)
        and set(c.positions) & set(comp.starters[i])
        and (t := pro.kickoff(c, comp, games)) is not None
        and planned.start <= t <= batch_end
        and (f := forecasts.get(c.player)) is not None
        and pro.starts(f) > 0
        and seasons + c.in_season >= comp.min_in_season
    ]
    return sorted(options, key=lambda c: -pro.starts(forecasts[c.player]))[:PRO_SUBS]


def pro_plan_payload(
    comp: Competition,
    cards: list[Card],
    forecasts: Mapping[str, Forecast],
    games: dict[str, list[dict[str, Any]]],
    history: Mapping[str, list[dict[str, Any]]],
) -> dict[str, Any] | None:
    """One Pro board's week for the Pro page: its steps, every batch of your games on it, and the two plans (by batch, best five)."""
    timed = [(t, c) for c in cards if comp.allows(c) and (t := pro.kickoff(c, comp, games))]
    if not timed:
        return None
    plans_out: dict[str, list[dict[str, Any]]] = {}
    for mode, any_time in (("byBatch", False), ("bestFive", True)):
        found = pro.week_plan(comp, cards, forecasts, games, any_time=any_time)
        used = {c.player for p in found for c in p.lineup.starters}
        plans_out[mode] = [
            {
                "start": p.start.isoformat(),
                "span": p.span,
                "reach": p.reach,
                "x": round(p.expected),
                "starters": [
                    {
                        **_pro_card(card, comp, forecasts, games, history),
                        "slot": "EXT" if len(comp.starters[i]) > 1 else comp.starters[i][0],
                        "captain": i == p.lineup.captain,
                        "late": p.late[card.player].isoformat() if card.player in p.late else None,
                        "subs": [
                            _pro_card(s, comp, forecasts, games, history)
                            for s in _pro_subs(p, i, cards, used, forecasts, games)
                        ],
                    }
                    for i, card in enumerate(p.lineup.starters)
                ],
            }
            for p in found
        ]
    return {
        "key": comp.key,
        "name": comp.name,
        "slug": comp.slug,
        "minInSeason": comp.min_in_season,
        "steps": [{"level": lv, "target": t, "cash": c, "essence": e} for lv, t, c, e in comp.pro_steps],
        "batches": [
            {
                "from": first.isoformat(),
                "to": last.isoformat(),
                "cards": [
                    _pro_card(c, comp, forecasts, games, history)
                    for c in {
                        c.player: c
                        for t, c in sorted(
                            timed, key=lambda tc: (tc[0], tc[1].in_season)
                        )  # an in-season card over a classic one
                        if first <= t <= last and pro.starts(forecasts.get(c.player, Forecast(0, 0))) > 0
                    }.values()
                ],
            }
            for first, last in pro.batches_of([t for t, _ in timed])
        ],
        **plans_out,
    }


def pro_spare(week: dict[str, Any]) -> dict[str, list[dict[str, Any]]]:
    """The Pro page's two other views, from the week's first Sorare plan (the one its page recommends): `leftovers`, your cards with
    a game this week not in its LaLiga in-season lineups (the owner, 25 Nov 2026: "what cards are still to be assigned after the
    laliga in season lineups"), and `notPlaced`, those in none of its lineups. One entry per player, with how many of his cards are
    free, best expected score first."""
    lineups = ((week.get("plans") or [{}])[0] or {}).get("lineups") or []

    def used(keep: Callable[[dict[str, Any]], bool]) -> Counter[str]:
        return Counter(
            c["player"] for lu in lineups if keep(lu) for c in [*lu.get("starters", []), *lu.get("subs", [])] if c
        )

    laliga = used(lambda lu: str(lu.get("key", "")).startswith("LALIGA EA SPORTS") and lu.get("group") == "In-season")
    every = used(lambda lu: True)

    def free(taken: Counter[str]) -> list[dict[str, Any]]:
        rows = []
        for p in (week.get("playing") or {}).get("players") or []:
            spare = int(p.get("cards") or 1) - taken[p["player"]]
            if spare <= 0:
                continue
            rows.append(
                {
                    "player": p["player"],
                    "name": p["name"],
                    "pos": p["pos"],
                    "pic": p.get("pic"),
                    "crest": p.get("crest"),
                    "inSeason": bool(p.get("inSeason")),
                    "free": spare,
                    "start": round(float(p["pStart"] if p.get("pStart") is not None else p.get("p") or 0), 3),
                    "x": p.get("x") or 0,
                }
            )
        return sorted(rows, key=lambda r: (-r["x"], r["name"]))

    return {"leftovers": free(laliga), "notPlaced": free(every)}


def live_pro_weeks(
    snapshot: dict[str, Any],
    cards: list[Card],
    now: datetime,
    *,
    board: Board | None = None,
    ff: Callable[[str, list[dict[str, Any]]], list[GameStart]] | None = None,
    scores: ScoresOf | None = None,
) -> list[dict[str, Any]]:
    """The Pro page's plan of the gameweek being played. Sorare locks it for Arena at its first game, but a Pro lineup locks only at
    its own first kickoff, so a midweek European board is still playable on the games not started yet (owner, 26 Nov 2026)."""
    comps = [c for c in pro.competitions(snapshot.get("pro")) if c.pro_steps]
    out = []
    for i, week in enumerate(snapshot.get("liveGameweeks") or []):
        later = {
            player: kept
            for player, listed in with_board(card_games(snapshot["cards"], f"live{i}"), board).items()
            if (kept := [g for g in listed if g.get("kickoff") and _dt(g["kickoff"]) > now])
        }
        if not later or not comps:
            continue
        forecasts = build_forecasts(
            player_weeks(
                snapshot["cards"], later, snapshot["history"], now, None, use_sorare=False, ff=ff, scores=scores
            )
        )
        history = snapshot.get("history") or {}
        # a European board takes a LaLiga card only through its games in that competition
        playing = in_week(cards, later)
        boards, extra = pro_week(comps, playing, forecasts, later, history, snapshot.get("proSheets") or {})
        if boards:
            out.append(
                {
                    "slug": week["slug"],
                    "number": week["number"],
                    "start": week["start"],
                    "end": week["end"],
                    "boards": boards,
                    **extra,
                }
            )
    return out


def pro_week(
    comps: list[Competition],
    cards: list[Card],
    forecasts: Mapping[str, Forecast],
    games: dict[str, list[dict[str, Any]]],
    history: Mapping[str, list[dict[str, Any]]],
    sheets: Mapping[str, pro_sheets.Sheet],
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """A Pro week's boards on the announced elevens (`pro_sheets.apply`), with the sheets the page shows and what the teamsheet job
    plans the week again on (`_inputs`, which the job moves to its own block)."""
    comps = [c for c in comps if c.pro_steps]
    sheeted = pro_sheets.apply(forecasts, games, sheets)
    boards = [b for comp in comps if (b := pro_plan_payload(comp, cards, sheeted, games, history)) is not None]
    extra = {
        "sheets": pro_sheets.of_week(sheets, games),
        "_inputs": pro_sheets.inputs(comps, cards, forecasts, games, history),
    }
    return boards, extra


def _place(place: int) -> str:
    return f"{place}{ {1: 'st', 2: 'nd', 3: 'rd'}.get(place if place < 20 else place % 10, 'th') }"


SWAP_OPTIONS = 5


def swap_options(
    lineup: Lineup,
    lineups: list[Lineup],
    cards: list[Card],
    forecasts: Mapping[str, Forecast],
    rule: Callable[[list[Card | None]], bool] | None = None,
) -> list[list[str]]:
    """For each starter, the players of yours who could take his slot in this lineup on Sorare, best expected score first: a card the
    competition allows, in that slot's positions, in no lineup of the plan, and the lineup still keeping its rules (in-season cards,
    cap, a Pro lineup's games within the hour). The dock's alarm picks among them the likeliest to start; it never guesses its own."""
    comp = lineup.comp
    used = {c.slug for lu in lineups for c in [*lu.starters, *lu.subs] if c is not None}
    here = {c.player for c in lineup.starters}
    out: list[list[str]] = []
    for i in range(len(lineup.starters)):
        ranked: list[tuple[float, str]] = []
        for card in cards:
            f = forecasts.get(card.player)
            if (
                card.slug in used
                or card.player in here
                or not f
                or f.p_play <= 0
                or card.positions[0] not in comp.starters[i]
            ):
                continue
            picked: list[Card | None] = [*lineup.starters[:i], card, *lineup.starters[i + 1 :]]
            if not comp.allows(card) or (
                comp.min_in_season and sum(1 for c in picked if c and c.in_season) < comp.min_in_season
            ):
                continue
            if (comp.cap is not None and sum(c.average for c in picked if c) > comp.cap) or (
                rule is not None and not rule(picked)
            ):
                continue
            ranked.append((f.p_play * f.mu * comp.multiplier(card), card.player))
        players = list(dict.fromkeys(player for _, player in sorted(ranked, reverse=True)))
        out.append(players[:SWAP_OPTIONS])
    return out


def plan_payload(
    plan: Plan,
    rank: int,
    forecasts: dict[str, Forecast],
    games: dict[str, list[dict[str, Any]]],
    usable: int,
    actual_references: dict[str, dict[int, float]] | None = None,
    twins: Mapping[str, Competition] | None = None,
    cards: list[Card] | None = None,
    rule_for: Callable[[Competition], Callable[[list[Card | None]], bool] | None] | None = None,
) -> dict[str, Any]:
    order = {"In-season": 0, "Classic": 1, "Room": 2}
    lineups = sorted(plan.lineups, key=lambda lu: (order[lu.comp.group], -lu.p_return))
    out = plan.outcomes
    payload = {
        "rank": rank,
        "essence": round(plan.essence),
        "value": round(sum(weighted_worth(lu) for lu in plan.lineups)),
        "cash": round(plan.cash, 2),
        "fees": plan.fees,
        "pAny": round(plan.chance_of_any(), 4),
        **(
            {
                "pCash": round(out.p_cash, 4),
                "pEss": round(out.p_essence, 4),
                "pCard": round(out.p_card, 4),
                "pXp": round(out.p_xp, 4),
                "byKind": {kind: round(p, 4) for kind, p in out.by_kind.items()},
                "likely": {**{k: round(v, 2) for k, v in out.likely.items()}, "p": round(out.p_likely, 4)},
            }
            if out
            else {}
        ),
        "rewards": round(plan.rewards_expected, 2),
        "cardsUsed": plan.cards_used,
        "cardsAvailable": usable,
        "lineups": [
            {
                **lineup_payload(
                    lu, forecasts, games, (actual_references or {}).get(lu.comp.key), (twins or {}).get(lu.comp.key)
                ),
                # who could replace each starter, within the competition's rules (the dock's alarm), when the cards are known
                **(
                    {"alts": swap_options(lu, plan.lineups, cards, forecasts, rule_for(lu.comp) if rule_for else None)}
                    if cards is not None
                    else {}
                ),
            }
            for lu in lineups
        ],
    }
    if any(lu.actual is not None for lu in plan.lineups):
        payload["actual"] = {
            "essence": round(sum(lu.actual_essence for lu in plan.lineups)),
            "cash": round(sum(lu.actual_cash for lu in plan.lineups), 2),
            "cards": sum(1 for lu in plan.lineups if lu.actual_card),
            "paid": sum(1 for lu in plan.lineups if lu.actual_essence > 0 or lu.actual_cash or lu.actual_card),
            "inRange": sum(1 for lu in plan.lineups if lu.actual is not None and lu.low <= lu.actual <= lu.high),
        }
    return payload


def hindsight_forecasts(forecasts: dict[str, Forecast]) -> dict[str, Forecast]:
    """What the planner would have known with the results in: who played, and exactly what each scored.

    A player who did not play cannot be picked, and one who did scores what he scored, with no spread left to
    guess. Feeding these to the planner gives the best lineups of a week that is already over.
    """
    return {
        player: Forecast(
            p_play=1.0 if f.actual is not None else 0.0,
            mu=f.actual if f.actual is not None else 0.0,
            games=f.games,
            source="hindsight",
            actual=f.actual,
            sd=0.0,
        )
        for player, f in forecasts.items()
    }


def hindsight_plan(
    comps: list[Competition],
    cards: list[Card],
    forecasts: dict[str, Forecast],
    games: dict[str, list[dict[str, Any]]],
    actual_references: dict[str, dict[int, float]],
    *,
    runs: int,
    seed: int = 11,
) -> dict[str, Any] | None:
    """The best way to spread your cards over a finished week's competitions, knowing every score.

    Competitions are priced by the scores that really paid that week, and a Room is left out: what it pays depends on
    nine other managers' lineups, which is not known here. None when no lineup can be filled.
    """
    oracle = hindsight_forecasts(forecasts)
    ready = [c for c in comps if not c.is_room and c.reference and lineups_possible(c, cards, oracle)]
    found = plans(ready, cards, oracle, count=1, runs=runs, seed=seed, draws=4) if ready else []
    if not found:
        return None
    for lineup in found[0].lineups:
        replay_rewards(lineup, oracle, actual_references.get(lineup.comp.key, {}))
    payload = plan_payload(found[0], 1, oracle, games, len(cards), actual_references)
    payload["hindsight"] = True
    return payload


def gameweek_payload(
    snapshot: dict[str, Any],
    week: dict[str, Any],
    comps: list[Competition],
    cards: list[Card],
    forecasts: dict[str, Forecast],
    games: dict[str, list[dict[str, Any]]],
    *,
    played: bool,
    xg_rates: dict[str, dict[str, Any]] | None = None,
    actual_references: dict[str, dict[int, float]] | None = None,
    hindsight_comps: list[Competition] | None = None,
    count: int = 5,
    runs: int = 30,
    draws: int = DRAWS,
    seed: int = 11,
    order: tuple[str, ...] = ESSENCE_ORDER,
    pro_plan: bool = False,
) -> dict[str, Any]:
    """One gameweek: who plays, what can be entered, and the plans (replayed when it is already played).

    `pro_plan` adds `proPlan`, the Pro page's week plan of every Pro board (`pro_week`); the job moves it to its own
    block (`PRO_KEY`) before the page is saved."""
    rng = np.random.default_rng(seed)
    # Players of one game score together (links.py): the planner needs to know who plays whom.
    forecasts = {
        slug: replace(f, links=tuple((g["id"], g["venue"]) for g in games.get(slug, []) if g.get("venue")))
        for slug, f in forecasts.items()
    }
    cards = in_week(cards, games)
    with_reference = [c for c in comps if c.reference or c.reference_rooms]
    playable: list[dict[str, Any]] = []
    blocked: list[dict[str, Any]] = []
    ready: list[Competition] = []
    for comp in comps:
        possible = lineups_possible(comp, cards, forecasts)
        if possible:
            playable.append(
                {
                    "name": comp.name,
                    "key": comp.key,
                    "group": comp.group,
                    "rarity": comp.rarity,
                    "fee": comp.fee,
                    "kind": comp.essence_kind,
                    "size": comp.size,
                    "subs": len(comp.subs),
                    "cap": comp.cap,
                    "max": possible,
                    "entries": comp.entries,
                    "tiers": [
                        {"lo": t.lo, "hi": t.hi, "cash": t.cash, "essence": t.essence, "card": t.card, "xp": t.xp}
                        for t in comp.rewarding_tiers
                    ],
                    **_expected_flags(comp),
                }
            )
            if comp in with_reference:
                ready.append(comp)
        elif any(comp.allows(c) and forecasts.get(c.player, Forecast(0, 0)).p_play > 0 for c in cards):
            blocked.append(
                {
                    "name": comp.name,
                    "rarity": comp.rarity,
                    "group": comp.group,
                    "why": why_not(comp, cards, forecasts),
                    **_expected_flags(comp),
                }
            )

    rule_for = pro.rules_for(games)  # a Pro lineup's games start within an hour of each other
    found = (
        plans(ready, cards, forecasts, count=count, runs=runs, seed=seed, draws=draws, order=order, rule_for=rule_for)
        if ready
        else []
    )
    if played:
        for plan in found:
            for lineup in plan.lineups:
                replay_rewards(lineup, forecasts, (actual_references or {}).get(lineup.comp.key, {}))

    in_plans = {lu.comp.key for plan in found for lu in plan.lineups}
    not_worth = []
    for comp in ready:
        if comp.key in in_plans:
            continue
        best = build(comp, cards, forecasts, rng, keep=1, draws=draws, rule=rule_for(comp))
        if best:
            lineup = best[0]
            not_worth.append(
                {
                    "name": comp.name,
                    "group": comp.group,
                    "fee": comp.fee,
                    "eEss": round(lineup.net_essence),
                    "eCash": round(lineup.e_cash, 2),
                    "pReturn": round(lineup.p_return, 4),
                    "x": round(lineup.expected),
                }
            )
    # Each Pro board played on the teamsheets: its best groups of games, and what waiting for their teams can win (Play's Pro)
    pro_boards = [
        pro_board_payload(comp, found_windows, forecasts, games)
        for comp in ([] if played else ready)
        if comp.pro_steps and (found_windows := pro.windows(comp, cards, forecasts, games))
    ]

    # Every player of yours with a game this week. In a week LaLiga is away, this is the whole board: the
    # app has nothing else to show, so the card, the chance he plays and what he is expected to score go with it.
    rates = xg_rates or {}
    players = [
        {
            "player": card.player,
            "name": card.name,
            "pos": card.positions[0],
            "avatar": card.avatar,
            "pic": card.picture,
            "club": card.club_name,
            "crest": card.club_crest,
            "rarity": card.rarity,
            "inSeason": card.in_season,
            "cards": sum(1 for c in cards if c.player == card.player),
            "p": round(forecasts.get(card.player, Forecast(0, 0)).p_play, 3),
            "x": round(_expected(forecasts.get(card.player)), 1),
            # his score if he plays and its spread: what the builder's team gauge simulates, as the planner does
            "mu": round(forecasts.get(card.player, Forecast(0, 0)).mu, 1),
            **({"sd": round(sd, 1)} if (sd := forecasts.get(card.player, Forecast(0, 0)).sd) else {}),
            "by": forecasts.get(card.player, Forecast(0, 0)).score_source,
            **({"waiting": "board"} if forecasts.get(card.player, Forecast(0, 0)).waiting else {}),
            **({"xd": round(xd, 2)} if (xd := forecasts.get(card.player, Forecast(0, 0)).xd) is not None else {}),
            **(
                {"sorare": round(number, 1)}
                if (number := forecasts.get(card.player, Forecast(0, 0)).sorare) is not None
                else {}
            ),
            **({"role": role} if (role := forecasts.get(card.player, Forecast(0, 0)).role) else {}),
            "average": card.average,
            "games": _with_chances(games.get(card.player) or [], forecasts.get(card.player)),
            **_split_out(forecasts.get(card.player)),
            **({"xg": rates[card.player]} if card.player in rates else {}),
        }
        for card in {c.player: c for c in cards if games.get(c.player)}.values()
    ]
    lines = ["GK", "DEF", "MID", "FWD"]
    players.sort(key=lambda p: (lines.index(str(p["pos"])), str(p["name"])))
    projections = next(
        (c.get("projectionsAt") for c in snapshot["competitions"].get(week["slug"], []) if c.get("projectionsAt")),
        None,
    )
    source = "sorare" if any(f.source == "sorare" for f in forecasts.values()) else "form"
    state = "none" if not players else ("ready" if found else "waiting")
    out: dict[str, Any] = {
        "gameweek": {
            "id": str(week.get("id", week["number"])),
            "slug": week["slug"],
            "number": week["number"],
            "name": week["name"],
            "start": week["start"],
            "end": week["end"],
            "lock": week["lock"],
        },
        "state": state,
        "played": played,
        "projectionsAt": projections,
        "source": source,
        "playing": {"cards": sum(1 for c in cards if games.get(c.player)), "players": players},
        "playable": sorted(playable, key=lambda o: (o["group"] != "In-season", o["group"] != "Classic", o["name"])),
        # Each leaderboard's leagues, so a page about one (Sorare's lineup builder) shows each card's game that counts there
        "boards": {comp.slug: sorted(comp.leagues) for comp in comps if comp.slug and comp.leagues},
        # the Pro leaderboards: a card there plays one game, so its number is that game's
        "perGame": sorted(comp.slug for comp in comps if comp.slug and comp.pro_steps),
        "blocked": blocked,
        "notWorth": not_worth,
        "plans": [
            plan_payload(
                plan,
                i + 1,
                forecasts,
                games,
                len(cards),
                actual_references if played else None,
                pro.twins(comps),
                None if played else cards,
                rule_for,
            )
            for i, plan in enumerate(found)
        ],
        **({"pro": pro_boards} if pro_boards else {}),
    }
    if pro_plan and not played:
        history = snapshot.get("history") or {}
        boards, extra = pro_week(comps, cards, forecasts, games, history, snapshot.get("proSheets") or {})
        out["proPlan"] = {"boards": boards, **extra}
    if played and hindsight_comps is not None:
        hindsight = hindsight_plan(
            hindsight_comps, cards, forecasts, games, actual_references or {}, runs=max(4, runs // 2), seed=seed
        )
        if hindsight:
            out["hindsight"] = hindsight
    return out


def settled_replay(previous: dict[str, Any] | None) -> dict[str, Any] | None:
    """The replay of the gameweek last played in the page the app is showing, when it is final and can be kept.

    Final means the page was built by this same version, at least SETTLE after that gameweek ended (before that some of
    its scores can still move), from everything Sorare was asked (`is_final`). Anything else is rebuilt from the snapshot.
    """
    if not previous or previous.get("version") != PAYLOAD_VERSION:
        return None
    last = week_of(previous, "last")
    if not last or not last.get("played"):
        return None
    return last if is_final(last, _dt(previous["generatedAt"])) else None


def kept_replay(previous: dict[str, Any] | None, past_week: dict[str, Any] | None) -> dict[str, Any] | None:
    """That replay, if it is for the gameweek this run treats as the one just played."""
    last = settled_replay(previous)
    return last if last and past_week and last["gameweek"]["slug"] == past_week["slug"] else None


def archive_of(payload: dict[str, Any]) -> tuple[str, dict[str, Any]] | None:
    """The gameweek just played, with the key it is kept under, once its scores are final. None before that."""
    last = week_of(payload, "last")
    if not last or not is_final(last, _dt(payload["generatedAt"])):
        return None
    return f"{ARCHIVE_PREFIX}{last['gameweek']['slug']}", last


def projected_weeks(
    snapshot: dict[str, Any],
    rounds: list[projection.Round],
    *,
    runs: int = 30,
    draws: int = EARLY_DRAWS,
    ff: Callable[[str, list[dict[str, Any]]], list[GameStart]] | None = None,
    scores: ScoresOf | None = None,
) -> list[dict[str, Any]]:
    """An early plan for each LaLiga round Sorare has not opened a gameweek for.

    Which cards play comes from the LaLiga calendar; the competitions are the LaLiga ones Sorare is going to open for a round
    of that size, copied from the latest finished gameweek of its kind (`expected`), with that week's rewards and cut-offs; the
    forecasts stand on form, since Sorare projects only a player's next game.
    The one exception is `ff`, Futbol Fantasy's chance game by game: it has each club's next game, so it speaks for the
    round about to be played and for no round after it. A player it has out or suspended is in no lineup.
    One plan is enough this far out: the numbers will move before the week opens, and Sorare's own replace all of it.
    """
    cards, _ = read_cards(snapshot["cards"])
    out = []
    for round_ in rounds:
        start, end, lock = projection.window(round_.first)
        games = projection.games_for(cards, round_)
        comps = expected_competitions(snapshot, len(round_.matches))
        forecasts = build_forecasts(
            player_weeks(
                snapshot["cards"], games, snapshot["history"], lock, None, use_sorare=False, ff=ff, scores=scores
            )
        )
        week = {
            "id": f"md{round_.number}",
            "number": 0,
            "slug": f"projected-md{round_.number}",
            "name": f"LaLiga GW{round_.number}",
            "start": start.isoformat(),
            "end": end.isoformat(),
            "lock": lock.isoformat(),
        }
        early = gameweek_payload(
            snapshot,
            week,
            comps if games else [],
            cards,
            forecasts,
            games,
            played=False,
            count=1,
            runs=max(4, runs // 4),
            draws=draws,
        )
        early["projected"] = {
            "round": round_.number,
            "basedOn": comps[0].expected_from if comps else "",
            "expected": bool(comps),
        }
        out.append(early)
    return out


def projected_heads(weeks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """What the main page says about each early week: enough for the week picker, never the whole week."""
    return [
        {
            "round": week["projected"]["round"],
            "id": week["gameweek"]["id"],
            "from": week["gameweek"]["start"],
            "to": week["gameweek"]["end"],
            "cards": week["playing"]["cards"],
            "plans": len(week["plans"]),
            "expected": bool(week["projected"].get("expected")),
        }
        for week in weeks
    ]


def build_payload(
    snapshot: dict[str, Any],
    *,
    runs: int = 30,
    draws: int = DRAWS,
    previous: dict[str, Any] | None = None,
    projected: list[dict[str, Any]] | None = None,
    ff: Callable[[str, list[dict[str, Any]]], list[GameStart]] | None = None,
    scores: ScoresOf | None = None,
    order: tuple[str, ...] = ESSENCE_ORDER,
    league_ff: Callable[[str, list[dict[str, Any]]], list[GameStart]] | None = None,
    contenders: tuple[str, ...] | None = None,
    score_fix: ScoreFix | None = None,
    board: Board | None = None,
) -> dict[str, Any]:
    """The whole `sorare` read model, from one snapshot.

    `board` is the board's own read of a game it rates (`with_board`); the games keep Sorare's odds without it.

    `contenders` are the strategies that each build a whole plan beside Sofix's own (`strategies.contenders`); the one whose plan wins
    most on average, every plan priced on Sofix's numbers, is the recommended plan (`contest`).

    `league_ff` is Futbol Fantasy's chance game by game for every LaLiga player (linked apart from the owner's cards, so the Lineups
    page still marks only his); without it the other players' start chance stands on Sorare's odds or their form.

    Two parts ride along for the job to write apart, under keys it pops before publishing: `_alt`, the week planned again on
    Sorare's own projections (`ALT_PREFIX`), and `_record`, both numbers for every LaLiga player of the week (`RECORD_PREFIX`).

    `previous` is the payload the app is already showing: when it holds the replay of the same finished
    gameweek, that part is kept as it is instead of being planned again. `ff` is Futbol Fantasy's chance game by game
    for the gameweek being planned (`ff_use.Lineups.starts`); without it the page is what it was. `scores` works each player's
    score if he starts out from his games, for the week being planned and those after it (a played week's replay keeps what was known then).
    """
    now = _dt(snapshot["fetchedAt"])
    laps = Laps()  # where the planning time goes, for the job's summary (`_laps`)
    cards, left_out = read_cards(snapshot["cards"])
    plan_week = snapshot["planGameweek"]
    past_week = snapshot.get("pastGameweek")

    plan_games = with_board(card_games(snapshot["cards"], "plan"), board)
    # Understat's numbers (when the job could read them) turned into each midfielder's and forward's xG for a game he starts
    xg_rates = xg.build(snapshot["cards"], snapshot["history"], snapshot.get("understat") or {})
    reference_for = snapshot.get("referenceFor") or {}
    references = snapshot.get("references") or {}
    # the season's comparable weeks (`season_reference`); a competition they never held (a European week's own) keeps the latest week's
    plan_reference = {
        **references.get(reference_for.get("plan", ""), {}),
        **season_reference(references, reference_for.get("planWeeks") or []),
    }
    plan_comps = with_expected(
        snapshot, read_competitions(snapshot["competitions"].get(plan_week["slug"], []), plan_reference), plan_week
    )
    plan_comps += pro.competitions(snapshot.get("pro"))
    plan_weeks = player_weeks(
        snapshot["cards"],
        plan_games,
        snapshot["history"],
        _dt(plan_week["lock"]),
        None,
        use_sorare=True,
        ff=ff,
        scores=scores,
        projections=snapshot.get("projections"),
        seen=snapshot.get("sorareStarts"),
    )
    usual_roles = snapshot.get("usualRoles") or {}  # `player_roles`, read by the job (player_desk.py)
    plan_forecasts = with_roles(build_forecasts(plan_weeks), usual_roles)
    # Every LaLiga player, not only yours (S5): the same start chance and xScore, from the squad index the job reads each run. Form
    # stands on the history the job reads for your players; anyone else's rests on Sorare's odds and projection, Futbol Fantasy
    # and his games, with the priors for the rest. Yours keep exactly the plan's numbers.
    from app.sorare.foreign_coverage import rows as indexed_players

    foreign_rows = {code: indexed_players(index) for code, index in (snapshot.get("foreign") or {}).items()}
    league_rows = [
        {"player": row["player"]}
        for row in [*(snapshot.get("market") or []), *(p for players in foreign_rows.values() for p in players)]
        if row.get("player")
    ]
    league_games = with_board(card_games(league_rows, "plan"), board)
    # Past games: what the job has built up for every LaLiga player (`sorare_sync.league_history`), yours read in full this run
    league_history = {slug: entry.get("games") or [] for slug, entry in (snapshot.get("leagueHistory") or {}).items()}
    league_weeks = player_weeks(
        league_rows,
        league_games,
        {**league_history, **snapshot["history"]},
        _dt(plan_week["lock"]),
        None,
        use_sorare=True,
        ff=league_ff or ff,
        scores=scores,
        projections=snapshot.get("projections"),
        seen=snapshot.get("sorareStarts"),
    )
    league_forecasts = with_roles(build_forecasts(league_weeks), usual_roles)
    # The week after, for every league player too, so each card has its next game when the week planned holds none for him (an
    # Arcade common of the next round; plans/overlay-v2.md step 1). Planned like the cards' weeks ahead: Sorare's odds and projection
    # are for his next game only, so they are left out.
    ahead_weeks = snapshot.get("aheadGameweeks") or []
    league_next_games = with_board(card_games(league_rows, "a0"), board) if ahead_weeks else {}
    league_next = (
        build_forecasts(
            player_weeks(
                league_rows,
                league_next_games,
                {**league_history, **snapshot["history"]},
                _dt(ahead_weeks[0]["lock"]),
                None,
                use_sorare=False,
                ff=league_ff or ff,
                scores=scores,
            )
        )
        if league_next_games
        else {}
    )
    laps("league next week")
    record = score_record(
        plan_week,
        {**league_weeks, **plan_weeks},
        league_forecasts | plan_forecasts,
        {**league_games, **plan_games},
        snapshot,
    )
    league_forecasts.update(plan_forecasts)
    league_games.update(plan_games)
    # What the record says Sofix's number should be (`score_fixes`), for planning only: the record and the Lineups page keep the
    # number as Sofix gave it, so the next measurement is of Sofix's own number again.
    planning = {k: planning_forecast(f, score_fix) for k, f in plan_forecasts.items()}
    laps("forecasts")

    next_gw = gameweek_payload(
        snapshot,
        plan_week,
        plan_comps,
        cards,
        planning,
        plan_games,
        played=False,
        xg_rates=xg_rates,
        runs=runs,
        draws=draws,
        order=order,
        pro_plan=True,
    )
    laps("plan")
    alt = sorare_plans(
        snapshot, plan_week, plan_comps, cards, plan_weeks, plan_games, order=order, runs=runs, draws=draws
    )
    laps("sorare plans")
    projected_enough = alt["projected"] * 2 >= alt["players"]
    try:
        lab: dict[str, Any] | None = strategy_plans(
            plan_week,
            snapshot,
            plan_comps,
            cards,
            planning,
            plan_games,
            stripped_forecasts(plan_weeks) if projected_enough else None,
        )
    except Exception:  # the lab is a side record: a failure in it must never cost the page its plans
        logger.exception("strategy lab failed")
        lab = None
    laps("strategy lab")
    if lab is not None:
        try:
            tested = cutoff_tests(
                plan_week, plan_comps, cards, planning, plan_games, references, order=order, runs=runs, draws=draws
            )
            lab = {**lab, "cutoffTests": tested["tests"], "games": {**lab["games"], **tested["games"]}}
        except Exception:  # a side record, like the lab: it must never cost the page its plans
            logger.exception("cutoff tests failed")
        try:
            lab = {
                **lab,
                "_inputs": plan_inputs.dump(
                    plan_week, plan_comps, cards, planning, plan_games, built_at=snapshot["fetchedAt"]
                ),
            }
        except Exception:  # the same
            logger.exception("plan inputs failed")
    laps("cutoff tests")
    try:
        lenses: dict[str, dict[str, Any]] | None = lens_plans(
            plan_week,
            snapshot,
            plan_comps,
            cards,
            planning,
            plan_games,
            order=order,
            runs=runs,
            draws=draws,
            keys=contenders or LENSES,
        )
    except Exception:  # the same: a strategy plan is a second look and may not cost the page its own
        logger.exception("strategy plans failed")
        lenses = None
    if lenses and not next_gw.get("projected"):
        contest(next_gw, lenses)
    laps("strategy plans")

    last_gw = kept_replay(previous, past_week)
    if past_week and not last_gw:
        past_games = card_games(snapshot["cards"], "past")
        # a replay may only use the gameweek before it, and is scored against that gameweek's own results
        past_comps = read_competitions(
            snapshot["competitions"].get(past_week["slug"], []), references.get(reference_for.get("pastBefore", ""), {})
        )
        actual_reference = {
            key: {int(r): float(v) for r, v in (entry.get("cuts") or {}).items()}
            for key, entry in (references.get(reference_for.get("pastActual", "")) or {}).items()
        }
        # the same competitions priced by what really paid that week, for the best lineups in hindsight
        hindsight_comps = read_competitions(
            snapshot["competitions"].get(past_week["slug"], []), references.get(reference_for.get("pastActual", ""), {})
        )
        past_forecasts = build_forecasts(
            player_weeks(
                snapshot["cards"],
                past_games,
                snapshot["history"],
                _dt(past_week["lock"]),
                (_dt(past_week["start"]), _dt(past_week["end"])),
                use_sorare=False,  # a replay may only know what was known before the lock
            )
        )
        last_gw = gameweek_payload(
            snapshot,
            past_week,
            past_comps,
            cards,
            past_forecasts,
            past_games,
            played=True,
            xg_rates=xg_rates,
            actual_references=actual_reference,
            hindsight_comps=hindsight_comps,
            runs=runs,
            draws=draws,
        )
        # Whether Sorare answered everything this week was built from; if not, it is rebuilt next run, not kept as final.
        last_gw["complete"] = not snapshot.get("pastGaps")
    laps("replay")

    # The gameweeks after the next one: Sorare has opened them and the cards are known, but it publishes a
    # projection only for a player's next fixture, so these stand on form and the payload says so.
    ahead: list[dict[str, Any]] = []
    for i, week in enumerate(snapshot.get("aheadGameweeks") or []):
        comps = with_expected(
            snapshot,
            read_competitions(
                snapshot["competitions"].get(week["slug"], []), reference_of_week(snapshot, week, plan_reference)
            ),
            week,
        )
        games = with_board(card_games(snapshot["cards"], f"a{i}"), board)
        # Futbol Fantasy has each club's next game, which can sit in a week Sorare has opened but is not planning yet (the weekend
        # round during an international break): it speaks for those games and for no other.
        forecasts = build_forecasts(
            player_weeks(
                snapshot["cards"],
                games,
                snapshot["history"],
                _dt(week["lock"]),
                None,
                use_sorare=False,
                ff=ff,
                scores=scores,
            )
        )
        ahead.append(
            gameweek_payload(
                snapshot,
                week,
                comps if games else [],
                cards,
                forecasts,
                games,
                played=False,
                xg_rates=xg_rates,
                count=1,  # one plan is enough this far out: the numbers will change before it locks
                runs=max(4, runs // 4),
                draws=draws,
                pro_plan=True,  # the Pro page plans each gameweek Sorare has opened, picked in the top bar
            )
        )

    laps("weeks ahead")
    pro_live = live_pro_weeks(snapshot, cards, now, board=board, ff=ff, scores=scores)
    laps("pro live")
    timeline = []
    keep = {
        plan_week["slug"],
        (past_week or {}).get("slug"),
        *[w["slug"] for w in (snapshot.get("aheadGameweeks") or [])],
    }
    # What the page before said about the weeks it kept apart: the picker still needs their headline once they are
    # no longer the week just played, and reading them back from the archive would be a whole page each. The week planned
    # before its lock keeps its `playing` while it is played: off the page, it says the week is yours to follow.
    carried = {
        entry["slug"]: entry
        for entry in (previous or {}).get("timeline") or []
        if "slug" in entry and (entry.get("kept") or entry.get("status") in ("next", "live"))
    }
    for week in snapshot["gameweeks"]:
        # Every week of the season so far stays: a finished week is still a week you can open. Only the far future
        # is left out, until Sorare has opened it.
        if _dt(week["start"]) > now + _week_window(days=24) and week["slug"] not in keep:
            continue
        status = "done" if _dt(week["end"]) < now else "live" if _dt(week["lock"]) <= now else "later"
        if week["slug"] == plan_week["slug"]:
            status = "next"
        item: dict[str, Any] = {
            "id": str(week["number"]),
            "slug": week["slug"],
            "number": week["number"],
            "start": week["start"],
            "end": week["end"],
            "lock": week["lock"],
            "status": status,
        }
        before = carried.get(week["slug"])
        if before:
            item.update({key: before[key] for key in ("playing", "won", "kept") if key in before})
        if week["slug"] == plan_week["slug"]:
            item["playing"] = next_gw["playing"]["cards"]
        elif last_gw and past_week and week["slug"] == past_week["slug"]:
            item["playing"] = last_gw["playing"]["cards"]
            item["won"] = last_gw["plans"][0]["actual"]["essence"] if last_gw["plans"] else 0
            if is_final(last_gw, now):
                item["kept"] = True  # the job writes it to the archive in this run, once
        timeline.append(item)

    by_rarity: dict[str, int] = {}
    by_position: dict[str, dict[str, int]] = {}
    for card in cards:
        by_rarity[card.rarity] = by_rarity.get(card.rarity, 0) + 1
        by_position.setdefault(card.rarity, {})
        by_position[card.rarity][card.positions[0]] = by_position[card.rarity].get(card.positions[0], 0) + 1

    return {
        "version": PAYLOAD_VERSION,
        "generatedAt": snapshot["fetchedAt"],
        "user": snapshot["user"],
        "timeline": timeline,
        "weeks": [w for w in [last_gw, next_gw, *ahead] if w],
        "nextId": next_gw["gameweek"]["id"],
        "lastId": last_gw["gameweek"]["id"] if last_gw else None,
        # LaLiga rounds Sorare has not opened: each early plan is a read model of its own, this is its headline
        "projected": projected or [],
        "cards": {
            "total": len(snapshot["cards"]),
            "usable": len(cards),
            "excluded": left_out,
            "byRarity": by_rarity,
            "byPosition": by_position,
            "inSeason": sum(1 for c in cards if c.in_season),
            "rareGoalkeepers": sum(1 for c in cards if c.rarity == "rare" and c.positions[0] == "GK"),
        },
        # S5: the whole collection card by card, and the LaLiga players priced right now.
        "collection": collection_out(cards, snapshot.get("prices") or {}),
        "market": market_out(
            snapshot.get("market") or [], league_forecasts, league_games, (league_next, league_next_games)
        ),
        "essenceOrder": list(order),
        "_proLive": pro_live,
        "_foreignMarkets": {
            code: {
                "competition": code,
                "weekId": next_gw["gameweek"]["id"],
                "week": plan_week["slug"],
                "generatedAt": snapshot["fetchedAt"],
                "complete": (snapshot.get("foreign") or {})[code].get("complete", False),
                "modelVersion": (snapshot.get("scoreModels") or {}).get(code),
                "note": CONFERENCE_NOTE if code == "CONF" else None,
                # A European week's players get their next (domestic) game from their own league's rows: with it here the
                # Champions League block passed its 1.6 MB budget (3 Nov 2026) and stopped the whole Sorare step.
                "market": market_out(
                    rows,
                    league_forecasts,
                    league_games,
                    None if code in {"CL", "EL", "CONF"} else (league_next, league_next_games),
                ),
            }
            for code, rows in foreign_rows.items()
        },
        "_alt": alt,
        "_record": record,
        "_strategies": lab,
        "_lenses": lenses,
        "_laps": laps,
    }


WATCH_KEY = "plan_watch"


def plan_watch(payload: dict[str, Any]) -> dict[str, Any] | None:
    """What a refresh started by news looks at (plans/plan-algorithm-v2.md step 7): the week's recommended plan, its lock, and each
    starter's chance of starting as Sorare gave it when the plan was built (the plan's own when Sorare had none). The extension's readings
    are compared with it as they arrive (`frontend/lib/planNews.ts`). None while there is nothing to enter."""
    week = next((w for w in payload.get("weeks") or [] if w["gameweek"]["id"] == payload.get("nextId")), None)
    if not week or not week.get("plans") or week.get("projected"):
        return None
    told = {p["player"]: (p.get("sources") or {}).get("sorare") for p in week["playing"]["players"]}
    players: dict[str, float] = {}
    for lineup in week["plans"][0]["lineups"]:
        for c in lineup["starters"]:
            sorare = told.get(c["player"])
            players[c["player"]] = round(float(sorare if sorare is not None else c.get("pStart") or 0.0), 3)
    return {"lock": week["gameweek"]["lock"], "builtAt": payload.get("generatedAt"), "players": players}


RECORD_PREFIX = "score_record:"
"""Both numbers for every LaLiga player of a week, written each run until its lock and so frozen there (`score_record:<slug>`)."""


def stripped_forecasts(weeks: Mapping[str, PlayerWeek]) -> dict[str, Forecast]:
    """Every player's score as Sorare's projection (his last five games where Sorare has none): the same chances, another number."""
    return build_forecasts({slug: replace(w, game_scores=(), game_models=(), shape=None) for slug, w in weeks.items()})


def planning_forecast(f: Forecast, fix: ScoreFix | None) -> Forecast:
    """The copy of a forecast the plans use: the average of his score's whole picture where he has one (it picks better lineups than
    Sofix v1's average alone, backend/reports/experiments/plan_shapes), moved by what the record says (`score_fixes`)."""
    mu = round(f.cdf_mu, 2) if f.score_cdf is not None else f.mu
    if fix is None:
        return replace(f, mu=mu)
    return replace(f, mu=fix.apply(mu), sd=f.sd if f.sd is not None or fix.spread is None else fix.spread)


LENS_PREFIX = "sorare_lens:"
"""The week planned again with a strategy's way of picking (`sorare_lens:<slug>:<strategy>`): the Play page's strategy plans, read on demand."""
LENSES = (
    strategies.DEFAULT_CONTENDERS
)  # the strategies that build a plan beside Sofix's own until the audit has measured any


def contest(gameweek: dict[str, Any], lenses: Mapping[str, dict[str, Any]]) -> None:
    """The week's strategy contest (plans/plan-algorithm-v2.md step 6): Sofix's best plan and each contender's, all priced on Sofix's
    numbers; the one that wins most on average leads the week's plans, marked with its strategy. The best strategy can change from one
    week to the next, so the contest is run every week rather than waiting for the audit to settle on one."""
    plans_now = gameweek.get("plans") or []
    if not plans_now:
        return
    entries = [{"key": "xscore", "label": "Sofix's numbers", "value": plans_now[0].get("value", 0)}]
    for key, lens in lenses.items():
        if lens.get("plans"):
            entries.append({"key": key, "label": lens["label"], "value": lens["plans"][0].get("value", 0)})
    entries.sort(key=lambda e: -e["value"])
    winner = entries[0]
    gameweek["contest"] = entries
    if winner["key"] == "xscore":
        gameweek["plans"] = [{**plans_now[0], "strategy": winner["label"]}, *plans_now[1:]]
        return
    best = {**lenses[winner["key"]]["plans"][0], "rank": 1, "strategy": winner["label"]}
    gameweek["plans"] = [best, *({**plan, "rank": i + 2} for i, plan in enumerate(plans_now))][: max(len(plans_now), 1)]


def lens_plans(
    week: dict[str, Any],
    snapshot: dict[str, Any],
    comps: list[Competition],
    cards: list[Card],
    forecasts: dict[str, Forecast],
    games: dict[str, list[dict[str, Any]]],
    *,
    order: tuple[str, ...],
    runs: int,
    draws: int,
    keys: tuple[str, ...] | None = None,
) -> dict[str, dict[str, Any]]:
    """For each Play strategy, the week's best whole plan when its lineups are picked that strategy's way (starters chosen under its numbers
    and rule, every lineup priced on Sofix's own). One plan each and few searches: they are a second look, not the plan."""
    forecasts = {
        slug: replace(f, links=tuple((g["id"], g["venue"]) for g in games.get(slug, []) if g.get("venue")))
        for slug, f in forecasts.items()
    }
    cards = in_week(cards, games)
    ready = [c for c in comps if (c.reference or c.reference_rooms) and lineups_possible(c, cards, forecasts)]
    out: dict[str, dict[str, Any]] = {}
    for key in keys or LENSES:
        strategy = strategies.BY_KEY[key]
        view = strategy.numbers(forecasts, games)
        rule_for = pro.rules_for(games, strategy.rule_for(view))
        found = (
            plans(
                ready,
                cards,
                forecasts,
                count=1,
                runs=max(4, runs // 4),
                draws=draws,
                order=order,
                view=view,
                rule_for=rule_for,
            )
            if ready
            else []
        )
        out[key] = {
            "gameweek": {"slug": week["slug"], "number": week["number"], "lock": week["lock"], "end": week.get("end")},
            "builtAt": snapshot["fetchedAt"],
            "label": strategy.label,
            "plans": [
                plan_payload(
                    plan, i + 1, forecasts, games, len(cards), twins=pro.twins(ready), cards=cards, rule_for=rule_for
                )
                for i, plan in enumerate(found)
            ],
        }
    return out


STRATEGY_PREFIX = "strategy_plans:"
"""The strategy lab's lineups for the week being planned (`strategy_plans:<slug>`), written each run until the lock."""
KEEP_LINEUP = (
    "comp", "key", "board", "group", "rarity", "minInSeason", "captainBonus", "clubBonus", "averageBonus", "x", "lo", "hi", "xd", "pReturn", "tiers",
)  # fmt: skip
KEEP_CARD = (
    "slug",
    "player",
    "name",
    "pos",
    "slot",
    "captain",
    "inSeason",
    "level",
    "average",
    "mult",
    "club",
    "rarity",
    "mu",
    "p",
    "x",
    "xd",
)


def _kept_lineup(row: dict[str, Any], *, subs: bool = False) -> dict[str, Any]:
    """The numbers a saved lineup needs to be scored later, and no more."""
    kept = lambda c: {k: c[k] for k in KEEP_CARD if k in c}  # noqa: E731
    return {
        **{k: row[k] for k in KEEP_LINEUP if k in row},
        "starters": [kept(c) for c in row["starters"]],
        "subs": [kept(c) for c in row["subs"] if c] if subs else [],
    }


# Plans saved beside the live one and scored after the games, never shown on Play: is a reward cutoff better treated as a range, and
# from the latest weeks? (key, label, recent weeks, as a range). "cutoff-today" is the fair baseline: the same search as the two others.
CUTOFF_TESTS = (
    ("cutoff-today", "Cutoffs as today", False, False),
    ("cutoff-range", "Cutoffs as a range", False, True),
    ("cutoff-recent-range", "Recent cutoffs as a range", True, True),
)
CUTOFF_SPREAD = 0.05  # with under three finished weeks to measure a competition's own
CUTOFF_RECENT_WEEKS = 3
_MONTHS = {
    m: i for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)
}


def _week_end(slug: str) -> tuple[int, int, int] | None:
    """When a gameweek ends, from its slug ("football-30-oct-3-nov-2026"); None for any other key."""
    parts = slug.split("-")
    if len(parts) < 4 or parts[0] != "football" or parts[-2] not in _MONTHS:
        return None
    return (int(parts[-1]), _MONTHS[parts[-2]], int(parts[-3])) if parts[-1].isdigit() and parts[-3].isdigit() else None


def cutoff_versions(
    comps: list[Competition], references: dict[str, Any], week_slug: str
) -> dict[str, list[Competition]]:
    """The week's competitions as each cutoff test sees them, from the weeks finished before it only."""
    end = _week_end(week_slug)
    finished = sorted((e, s) for s in references if (e := _week_end(s)) and end and e < end)
    out: dict[str, list[Competition]] = {key: [] for key, *_ in CUTOFF_TESTS}
    for comp in comps:
        held = [s for _, s in finished if ((references[s] or {}).get(comp.key) or {}).get("cuts")]
        spread, recent = CUTOFF_SPREAD, comp.reference
        if not comp.is_room and comp.rewarding_tiers and held:
            rank = max(tier.hi for tier in comp.rewarding_tiers)
            cuts = [{int(r): float(v) for r, v in references[s][comp.key]["cuts"].items()} for s in held]
            paid = [score for c in cuts if (score := score_at_rank(c, rank))]
            if len(paid) >= 3:
                spread = stdev(paid) / mean(paid)
            last = held[-CUTOFF_RECENT_WEEKS:]
            kept = season_reference({s: {comp.key: references[s][comp.key]} for s in last}, last)
            recent = kept.get(comp.key, {}).get("cuts") or comp.reference
        for key, _, use_recent, as_range in CUTOFF_TESTS:
            out[key].append(
                replace(
                    comp, reference=recent if use_recent else comp.reference, cut_spread=spread if as_range else 0.0
                )
                if as_range and not comp.is_room
                else comp
            )
    return out


def cutoff_tests(
    week: dict[str, Any],
    comps: list[Competition],
    cards: list[Card],
    forecasts: dict[str, Forecast],
    games: dict[str, list[dict[str, Any]]],
    references: dict[str, Any],
    *,
    order: tuple[str, ...],
    runs: int,
    draws: int,
) -> dict[str, Any]:
    """One whole plan per cutoff test, on the same cards and forecasts and with the same search."""
    forecasts = {
        slug: replace(f, links=tuple((g["id"], g["venue"]) for g in games.get(slug, []) if g.get("venue")))
        for slug, f in forecasts.items()
    }
    cards = in_week(cards, games)
    ready = [
        c
        for c in comps
        if (c.reference or c.reference_rooms) and not c.pro_steps and lineups_possible(c, cards, forecasts)
    ]
    versions = cutoff_versions(ready, references, week["slug"])
    tests, used = [], set()
    for key, label, *_ in CUTOFF_TESTS:
        found = (
            plans(versions[key], cards, forecasts, count=1, runs=max(4, runs // 4), draws=draws, order=order)
            if ready
            else []
        )
        lineups = found[0].lineups if found else []
        used |= {c.player for lineup in lineups for c in lineup.cards}
        tests.append(
            {
                "key": key,
                "label": label,
                "lineups": [_kept_lineup(lineup_payload(lu, forecasts, games), subs=True) for lu in lineups],
            }
        )
    return {"tests": tests, "games": {p: [g["id"] for g in games.get(p) or [] if g.get("id")] for p in sorted(used)}}


def strategy_plans(
    week: dict[str, Any],
    snapshot: dict[str, Any],
    comps: list[Competition],
    cards: list[Card],
    forecasts: dict[str, Forecast],
    games: dict[str, list[dict[str, Any]]],
    sorare: dict[str, Forecast] | None,
) -> dict[str, Any]:
    """Each strategy's best lineup for every competition that can be entered, the numbers a lineup needs to be scored later and no
    more (no pictures, no bench): what `strategy_audit` judges once the games are played."""
    forecasts = {
        slug: replace(f, links=tuple((g["id"], g["venue"]) for g in games.get(slug, []) if g.get("venue")))
        for slug, f in forecasts.items()
    }
    cards = in_week(cards, games)
    ready = [
        c
        for c in comps
        if enterable(c) and not c.is_room and not c.pro_steps and c.reference and lineups_possible(c, cards, forecasts)
    ]
    out: dict[str, Any] = {
        "gameweek": {"slug": week["slug"], "number": week["number"], "lock": week["lock"], "end": week.get("end")},
        "builtAt": snapshot["fetchedAt"],
        "strategies": [],
    }
    used: set[str] = set()
    for strategy, lineups in strategies.week(ready, cards, forecasts, games, sorare):
        rows = []
        for lineup in lineups:
            rows.append(_kept_lineup(lineup_payload(lineup, forecasts, games)))
            used |= {c.player for c in lineup.cards}
        out["strategies"].append({"key": strategy.key, "label": strategy.label, "note": strategy.note, "lineups": rows})
    out["games"] = {p: [g["id"] for g in games.get(p) or [] if g.get("id")] for p in sorted(used)}
    return out


def sorare_plans(
    snapshot: dict[str, Any],
    week: dict[str, Any],
    comps: list[Competition],
    cards: list[Card],
    weeks: dict[str, PlayerWeek],
    games: dict[str, list[dict[str, Any]]],
    *,
    order: tuple[str, ...],
    runs: int,
    draws: int,
) -> dict[str, Any]:
    """The week being planned again with Sorare's projection as each player's score (his last five games where Sorare has none):
    the same cards, competitions and chances of starting, only the expected score changes (the owner, 6 Oct 2026). Until Sorare
    has projected most of the players with a game it says so and plans nothing: a "Sorare plan" standing mostly on form would be neither."""
    projected = sum(1 for w in weeks.values() if w.projection is not None and w.games)
    out: dict[str, Any] = {
        "gameweek": {"slug": week["slug"], "number": week["number"], "lock": week["lock"], "end": week.get("end")},
        "builtAt": snapshot["fetchedAt"],
        "projected": projected,
        "players": sum(1 for w in weeks.values() if w.games),
        "plans": [],
    }
    if projected * 2 < out["players"]:
        return out
    alt = gameweek_payload(
        snapshot,
        week,
        comps,
        cards,
        stripped_forecasts(weeks),
        games,
        played=False,
        runs=runs,
        draws=draws,
        order=order,
    )
    out["plans"] = alt["plans"]
    return out


def score_record(
    week: dict[str, Any],
    weeks: Mapping[str, PlayerWeek],
    forecasts: Mapping[str, Forecast],
    games: Mapping[str, list[dict[str, Any]]],
    snapshot: dict[str, Any],
) -> dict[str, Any]:
    """Sorare's projection and Sofix's number for every player with a game in the week, game by game, with the chances: what the
    Audit scores after the games. Written before the lock only, so what it holds is what each said in time."""
    projections = snapshot.get("projections") or {}
    owned = {row["player"]["slug"]: row for row in snapshot.get("cards") or []}
    players: dict[str, Any] = {}
    for slug, w in weeks.items():
        mine = sorted(games.get(slug) or [], key=lambda g: g.get("kickoff") or "")
        if not mine:
            continue
        f = forecasts.get(slug)
        listed: list[dict[str, Any]] = []
        for i, game in enumerate(mine):
            versioned = w.game_models[i] if i < len(w.game_models) else None
            start_score = w.game_scores[i] if i < len(w.game_scores) else None
            on_score = (f.previous_on if f.previous_on is not None else f.on) if f else None
            said = (projections.get(game.get("id")) or {}).get(slug) or {}
            told = next((one for one in w.game_starts if one.game == game.get("id")), None)
            alone = own_start(replace(w, banned=False)) if i and w.banned else own_start(w)
            sources = {"sofix": round(alone, 3)} if alone is not None else {}
            if i == 0 and w.start_odds is not None:
                sources["sorare"] = round(w.start_odds, 3)
            if told:
                sources["futbolfantasy"] = round(told.p_start if told.said is None else told.said, 3)
            info: dict[str, Any] = {k: told.info[k] for k in ("ffMatch", "ffPlayer") if k in told.info} if told else {}
            listed.append(
                {
                    "id": game.get("id"),
                    "kickoff": game.get("kickoff"),
                    "competition": game.get("competition"),
                    "team": game.get("team"),
                    "teamCrest": game.get("teamCrest"),
                    "opponent": game.get("opponent"),
                    "opponentCrest": game.get("opponentCrest"),
                    # Sorare's own club slugs: how the overlay finds a European game on its board (named the UEFA way there)
                    "teamSlug": game.get("teamSlug"),
                    "opponentSlug": game.get("opponentSlug"),
                    "venue": game.get("venue"),
                    "home": game.get("team") if game.get("venue") == "H" else game.get("opponent"),
                    "away": game.get("opponent") if game.get("venue") == "H" else game.get("team"),
                    "sources": sources,
                    **info,
                    "sorare": said.get("score", w.projection if i == 0 else None),
                    "grade": said.get("grade"),
                    # Sofix's number only for a game Sofix worked out; the game's own source says whose it is (B5)
                    "sofix": round(start_score, 1) if start_score is not None else None,
                    "scoreSource": f.game_sources[i]
                    if f and i < len(f.game_sources)
                    else (f.score_source if f else None),
                    **({"waiting": "board"} if i in w.waiting else {}),
                    # his score if he comes on: what a substitute's game is judged against (the owner, 13 Oct 2026)
                    "sofixOn": round(versioned.sub.outcome.start, 1) if versioned else on_score,
                    **(
                        {
                            "modelVersion": versioned.version,
                            "sofixPoint": versioned.point,
                            "sofixOnPoint": versioned.sub.point,
                            "previousSofix": round(versioned.previous, 1) if versioned.previous is not None else None,
                            "previousSofixOn": f.previous_on if f else None,
                            # v0's normal and decisive scores and its decisive chance, for Sofix v3's live check (research plan V3);
                            # nothing on screen reads them, and a game with no v0 on file has none
                            **(
                                {
                                    "startPlainPrev": round(before.if_plain, 1),
                                    "startDecPrev": round(before.if_decisive, 1),
                                    "pDecPrev": round(before.p_decisive, 3),
                                }
                                if (before := versioned.previous_outcome) is not None
                                else {}
                            ),
                        }
                        if versioned
                        else {}
                    ),
                }
            )
        players[slug] = {
            "pos": w.pos,
            "owned": slug in owned,
            "name": (owned.get(slug, {}).get("player") or {}).get("displayName"),
            "pic": owned.get(slug, {}).get("pictureUrl"),
            "games": listed,
            "pPlay": round(f.p_play, 3) if f else None,
            "pStart": round(f.p_start, 3) if f and f.p_start is not None else None,
            "startSource": f.start_source if f else None,
            **({"role": f.role} if f and f.role else {}),
            "mu": round(f.mu, 1) if f else None,
            "by": f.score_source if f else None,
        }
    return {
        "gameweek": {"slug": week["slug"], "number": week["number"], "lock": week["lock"], "end": week.get("end")},
        "writtenAt": snapshot["fetchedAt"],
        "scoreModels": snapshot.get("scoreModels") or {},
        "players": players,
    }


# Sorare's gameplay tier, drawn as one to five stars. Five is the top, which the page calls Icon.
_STARS = {"DNP": 1, "ROSTER": 2, "IMPACT": 3, "STAR": 4, "GOAT": 5}


def _score(value: Any) -> float | None:
    return None if value is None else round(float(value), 1)


def _started(appeared: Any, window: int) -> float | None:
    """How often he played in that window, as a percentage. `appeared` is a count out of `window` games."""
    return None if appeared is None else round(100 * float(appeared) / window, 1)


def collection_out(cards: list[Card], prices: Mapping[str, Mapping[str, Any]] | None = None) -> list[dict[str, Any]]:
    """Every usable card, in the shape the My cards page (S5) draws. The page groups and sorts them itself.

    L5 and L40 are Sorare's average scores over those windows; L10 is the last-ten-played average the rest of
    the app already uses. `started` is the share of games in that window he actually played. `stars` is his
    gameplay tier (Star, Icon, and the rest). `paid`, `value` and `since` are the Prices page's: what you paid in euros
    (None when you did not buy it), what it is worth now (the cheapest copy listed, `listed`, else Sorare's estimate), and when it
    became yours (`sync.card_prices`).
    """
    prices = prices or {}
    return [
        {
            "slug": c.slug,
            "player": c.player,
            "name": c.name,
            "pos": c.positions[0],
            "rarity": c.rarity,
            "inSeason": c.in_season,
            "level": c.level,
            "average": round(c.average, 1),
            "club": c.club_name,
            "pic": c.picture,
            "scores": [
                {"window": "L5", "score": c.l5, "started": c.started5},
                {"window": "L10", "score": round(c.average, 1) if c.average else None, "started": c.started10},
                {"window": "L40", "score": c.l40, "started": c.started40},
            ],
            "stars": c.stars,
            **({k: prices[c.slug].get(k) for k in ("paid", "value", "listed", "since")} if c.slug in prices else {}),
        }
        for c in cards
    ]


def with_card_art(market: list[dict[str, Any]], urls: Mapping[str, str]) -> list[dict[str, Any]]:
    """Each player of the price index drawn as a real Sorare card (`card_art`), where one is known; else his picture as it was.

    The market's own `pic` is Sorare's cut-out photo; the owner's rule is a card wherever possible (2 Oct 2026).
    """
    return [{**row, "pic": urls.get(row["slug"]) or row.get("pic") or ""} for row in market]


FIXTURE_KEYS = (
    "id",
    "team",
    "teamCrest",
    "competition",
    "opponent",
    "opponentCrest",
    "opponentCode",
    "opponentColor",
    "teamSlug",
    "opponentSlug",
    "venue",
    "kickoff",
)


def _fixture(game: dict[str, Any]) -> dict[str, Any]:
    return {k: game.get(k) for k in FIXTURE_KEYS}


def market_out(
    rows: list[dict[str, Any]],
    forecasts: dict[str, Forecast] | None = None,
    games: dict[str, list[dict[str, Any]]] | None = None,
    after: tuple[dict[str, Forecast], dict[str, list[dict[str, Any]]]] | None = None,
) -> list[dict[str, Any]]:
    """Every LaLiga player for the Players page (S5), keyed the app's way: his lowest price (the market value, with `est`, when no card is listed; else None), and for
    the gameweek being planned his chance of playing and of starting (with whose number it is), his score if he plays, his
    xScore and his first game. A player without a game this week has no xScore. `sources` holds every source's chance of starting
    and `ffMatch`/`ffPlayer` his Futbol Fantasy match and id, so the Lineups page can show Sofix's and Sorare's chance for anyone.

    `after` is the week after's forecasts and games: `next` is then that week's first game for him, with only what the overlay draws
    (his chance to play and to start, his score if he starts, his xScore, the game), so a card with no game this week has its next."""
    out: list[dict[str, Any]] = []
    for row in rows:
        eur = row.get("eur")
        forecast = (forecasts or {}).get(row["slug"])
        listed = (games or {}).get(row["slug"]) or []
        game = listed[0] if listed else None
        week: dict[str, Any] = {}
        if forecast and game and row.get("pos") != "UNK":
            info = forecast.per_game[0].info if forecast.per_game else {}
            # This row names the first fixture; a double's better-game xD belongs to its week, not this fixture.
            xd = forecast.xd if forecast.games <= 1 else None
            if forecast.games > 1 and forecast.shape is not None and forecast.p_start is not None:
                xd = forecast.p_start * forecast.shape.p_decisive + (forecast.p_on or 0.0) * (
                    forecast.on_shape.p_decisive if forecast.on_shape is not None else 0.0
                )
            week = {
                "p": round(forecast.p_play, 3),
                **_start_of(forecast),
                **({"role": forecast.role} if forecast.role else {}),
                "sources": forecast.by_source,
                **{k: info[k] for k in ("ffMatch", "ffPlayer") if info.get(k) is not None},
                "mu": round(forecast.mu, 1),
                **({"decisive": round(forecast.shape.p_decisive, 3)} if forecast.shape is not None else {}),
                **({"xd": round(xd, 3)} if xd is not None else {}),
                "by": forecast.score_source,
                **({"waiting": "board"} if forecast.waiting else {}),
                **({"start": round(forecast.start, 1)} if forecast.start is not None else {}),
                "x": round(_expected(forecast), 1),
                "fixture": {**_fixture(game), **_game_numbers(listed, forecast).get(game.get("id") or "", {})},
            }
        soon = after[0].get(row["slug"]) if after else None
        coming = (after[1].get(row["slug"]) or []) if after else []
        record = (forecast and forecast.bench_record) or (soon and soon.bench_record)
        if record and row.get("pos") != "UNK":
            week["benchRecord"] = record
        if soon and coming and row.get("pos") != "UNK":
            first = coming[0]
            week["next"] = {
                "p": round(soon.p_play, 3),
                **{k: v for k, v in _start_of(soon).items() if k != "ffKind"},
                **({"start": round(soon.start, 1)} if soon.start is not None else {}),
                "x": round(_expected(soon), 1),
                "fixture": {**_fixture(first), **_game_numbers(coming, soon).get(first.get("id") or "", {})},
            }
        out.append(
            {
                "slug": row["slug"],
                "name": row["name"],
                "pos": row["pos"],
                "club": row.get("club"),
                "crest": row.get("crest"),
                "average": round(float(row["average"]), 1) if row.get("average") is not None else None,
                "projection": row.get("projection"),
                "eur": round(float(eur), 2) if eur is not None else None,
                **({"est": True} if eur is not None and row.get("est") else {}),  # no card of his is listed
                "pic": row.get("pic") or "",
                **week,
            }
        )
    out.sort(key=lambda p: -(p["average"] if p["average"] is not None else -1))
    return out


GAME_LENGTH = timedelta(minutes=115)
"""A game is his game until its final whistle: the app's and the extension's rule for a game being over."""


def with_now(rows: list[dict[str, Any]], record: dict[str, Any] | None, at: datetime) -> list[dict[str, Any]]:
    """Each market row with `now`, his first game of the week being played that is still ahead, from that week's frozen record
    (`score_record:<slug>`): only what the overlay draws (his chance to play and to start, his score if he starts, his xScore, the
    game), so a card on a page naming no week shows his next game whatever the week (plans/overlay-v2.md 1.7.3). A row whose game
    this week is played, or who has none, is left as it was."""
    players = (record or {}).get("players") or {}
    out: list[dict[str, Any]] = []
    for row in rows:
        his = players.get(row.get("slug"))
        game = (
            next((g for g in his.get("games") or [] if g.get("kickoff") and _dt(g["kickoff"]) + GAME_LENGTH > at), None)
            if his and his.get("pPlay") is not None and his.get("mu") is not None
            else None
        )
        if his is None or game is None:
            out.append(row)
            continue
        now = {
            "p": his["pPlay"],
            **(
                {"pStart": his["pStart"], "startSource": his["startSource"]}
                if his.get("pStart") is not None and his.get("startSource")
                else {}
            ),
            **({"start": game["sofix"]} if game.get("sofix") is not None else {}),
            # the other xS versions the record saved for the switch (plans/xscore-versions.md): v2, then v0
            **({"startPoint": game["sofixPoint"]} if game.get("sofixPoint") is not None else {}),
            **({"startPrev": game["previousSofix"]} if game.get("previousSofix") is not None else {}),
            "x": round(his["pPlay"] * his["mu"], 1),
            # His Futbol Fantasy match, so the overlay reads it live; only for a game FF spoke about (bytes: the blocks' budgets).
            **(
                {"ffMatch": game["ffMatch"], "ffPlayer": game["ffPlayer"], "sources": game.get("sources") or {}}
                if game.get("ffMatch") and game.get("ffPlayer")
                else {}
            ),
            # The side's own crest is the row's (`crest`): left out, it keeps the Champions League block under its 1.6 MB budget.
            "fixture": {k: game[k] for k in FIXTURE_KEYS if k != "teamCrest" and game.get(k) is not None},
        }
        out.append({**row, "now": now})
    return out


def week_of(payload: dict[str, Any], which: str = "next") -> dict[str, Any] | None:
    """The gameweek being planned (`next`) or the last one played (`last`), out of the payload's `weeks`."""
    wanted = payload.get("nextId") if which == "next" else payload.get("lastId")
    return next((w for w in payload.get("weeks", []) if w["gameweek"]["id"] == wanted), None) if wanted else None


def with_status(
    payload: dict[str, Any],
    *,
    where: str,
    moved: int,
    kept: dict[str, int],
    previous: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Add how this payload came to be, so the app can say whether it is worth trusting.

    `where` is "cloud" or "pc". A run only knows who wrote *it*, so the last cloud write is carried forward from
    the payload before it: that is what makes "the scheduled job is not syncing Sorare" visible at all.
    """
    before = ((previous or {}).get("status") or {}) if previous else {}
    last_cloud = payload["generatedAt"] if where == "cloud" else before.get("lastCloudAt")
    return {
        **payload,
        "status": {
            "builtAt": payload["generatedAt"],
            "where": where,
            "lastCloudAt": last_cloud,
            "moved": moved,
            "kept": kept,
        },
    }


def _week_window(days: int = 10):
    from datetime import timedelta

    return timedelta(days=days)


def today(now: datetime | None = None) -> date:
    return (now or datetime.now(UTC)).date()


__all__ = [
    "build_payload",
    "with_status",
    "read_cards",
    "read_competitions",
    "why_not",
    "lineups_possible",
    "fill_bench",
]
