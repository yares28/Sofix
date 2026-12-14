"""Stat sheets from saved starts: published daily as player_sheets, shared by player pages and missions.

The original export calculation remains reusable for overlap checks and the local export tool. Missing stats or game
context never become zero-action starts. The whole saved history and the last ten complete starts each have their window.
Sheets are over starts only; the Stats list reads `stat_totals` instead, which counts every minute, off the bench too.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Collection, Sequence
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import PlayerGame
from app.services import team_registry
from app.services.timeutil import as_utc

LAST = 10  # starts the "last ten" window holds
MIN_STARTS = 3  # fewer starts and there is no sheet worth drawing
DECISIVE = 60.0
BASE_LEVEL = 35.0  # the decisive level every start begins at
MISSION_ACTIONS = (
    "interception_won",
    "goal_assist",
    "goals",
)  # counted per start in the last ten, for the daily missions
KEEP = 0.02  # an action he does less often than this per start is left out of the sheet
KEY = "player_sheets"
TOTALS_KEY = "stat_totals"


def from_kept(db: Session) -> dict[str, Any]:
    """Reuse the export calculation on saved, final starts with known stats and game context."""
    return sheets_from_games(kept_games(db))


def kept_games(db: Session) -> list[dict[str, Any]]:
    """Saved, final games he played (from the start or off the bench) with known stats and game context, in the export's
    game shape (one player each)."""
    games = []
    for row in db.scalars(
        select(PlayerGame).where(
            PlayerGame.started.is_not(None),
            PlayerGame.played.is_(True),
            PlayerGame.score.is_not(None),
            PlayerGame.status == "FINAL",
        )
    ):
        context = next((stat for stat in row.stats or [] if stat.get("stat") == "_context"), {})
        if (
            not row.stats
            or context.get("pos") not in {"GK", "DEF", "MID", "FWD"}
            or context.get("venue") not in {"H", "A"}
            or not context.get("team")
            or context.get("level") is None
        ):
            continue
        home = context["venue"] == "H"
        stats = {
            s["stat"]: [s["statValue"], s["totalScore"]]
            for s in row.stats
            if s.get("stat") not in {"_context", "level_score", "mins_played"}
            and s.get("statValue") is not None
            and s.get("totalScore") is not None
        }
        # A missing points field is not a zero-point action. Wait for a complete reading.
        if any(
            s.get("stat") not in {"_context", "level_score", "mins_played"}
            and s.get("statValue")
            and s.get("totalScore") is None
            for s in row.stats
        ):
            continue
        games.append(
            {
                "date": as_utc(row.date).isoformat(),
                "home": {"slug": context["team"] if home else "", "name": row.home},
                "away": {"slug": "" if home else context["team"], "name": row.away},
                "players": {
                    row.player: {
                        "pos": context["pos"],
                        "team": context["team"],
                        "played": True,
                        "started": bool(row.started),
                        "score": row.score,
                        "level": context["level"],
                        "mins": row.mins,
                        "stats": stats,
                    }
                },
            }
        )
    return games


# Two names Sorare writes that the registry does not know.
ALIASES = {"D. Alavés": "ALA", "Real Club Deportivo de La Coruña": "DEP"}


def _code(game: dict[str, Any], side: str) -> str:
    name = game[side].get("name") or ""
    found = team_registry.by_odds_name(name)
    return found.code if found else ALIASES.get(name) or name.replace(".", "").replace(" ", "")[:3].upper() or "?"


def _average(starts: Sequence[dict[str, Any]]) -> dict[str, list[float]]:
    """The mean count and the mean points of each action per start; an action missing from a start counts as none."""
    total: dict[str, list[float]] = defaultdict(lambda: [0.0, 0.0])
    for row in starts:
        for key, (count, points) in row["stats"].items():
            total[key][0] += count
            total[key][1] += points
    n = len(starts) or 1
    return {key: [round(v[0] / n, 2), round(v[1] / n, 2)] for key, v in sorted(total.items()) if abs(v[0]) / n >= KEEP}


def _per90(starts: Sequence[dict[str, Any]]) -> dict[str, Any]:
    """Totals over the games whose minutes are known, for points per 90 on Stats (plans/score-timelines.md Feature D): his
    score, its all-around part (score minus the decisive level) and its decisive part (the level above the 35 every start has)."""
    timed = [s for s in starts if s.get("mins") and s.get("level") is not None]
    return {
        "n": len(timed),
        "mins": sum(int(s["mins"]) for s in timed),
        "score": round(sum(float(s["score"]) for s in timed), 1),
        "aa": round(sum(float(s["score"]) - float(s["level"]) for s in timed), 1),
        "dec": round(sum(float(s["level"]) - BASE_LEVEL for s in timed), 1),
    }


def played_by_player(games: Sequence[dict[str, Any]]) -> dict[str, list[dict[str, Any]]]:
    """Each player's games with a score, started or not, oldest first, from the export's games (any order)."""
    by_player: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for game in sorted(games, key=lambda g: g["date"]):
        for slug, row in game["players"].items():
            if row.get("played") and row.get("score") is not None:
                home = row["team"] == game["home"]["slug"]
                by_player[slug].append(
                    {
                        **row,
                        "date": game["date"][:10],
                        "opp": _code(game, "away" if home else "home"),
                        "venue": "H" if home else "A",
                    }
                )
    return by_player


def starts_by_player(games: Sequence[dict[str, Any]]) -> dict[str, list[dict[str, Any]]]:
    """Each player's starts with a score, oldest first; a player who never started is left out."""
    starts = {slug: [r for r in rows if r.get("started")] for slug, rows in played_by_player(games).items()}
    return {slug: rows for slug, rows in starts.items() if rows}


def totals_from_games(games: Sequence[dict[str, Any]], slugs: Collection[str]) -> dict[str, Any]:
    """What each of these players did in total, his starts and his spells off the bench apart, for the Stats list's numbers per
    90. Each half holds `_per90`'s sums and `v`, his count of every action in the order of `keys`; None when he has no minutes
    there. A game whose minutes are not known is left out of both the counts and the minutes."""
    played = {
        slug: timed
        for slug, rows in played_by_player(games).items()
        if slug in slugs and (timed := [r for r in rows if r.get("mins") and r.get("level") is not None])
    }
    keys = sorted({key for rows in played.values() for r in rows for key in r["stats"]})

    def half(rows: Sequence[dict[str, Any]]) -> dict[str, Any] | None:
        if not rows:
            return None
        counts = [round(sum(r["stats"].get(key, (0, 0))[0] for r in rows), 1) for key in keys]
        return {**_per90(rows), "v": [int(c) if c == int(c) else c for c in counts]}

    return {
        "asOf": max((game["date"][:10] for game in games), default=""),
        "keys": keys,
        "players": {
            slug: {
                "pos": rows[-1]["pos"],
                "start": half([r for r in rows if r.get("started")]),
                "bench": half([r for r in rows if not r.get("started")]),
            }
            for slug, rows in sorted(played.items())
        },
    }


def sheets_from_games(games: Sequence[dict[str, Any]]) -> dict[str, Any]:
    """Every player with enough starts, from the export's games (any order)."""
    by_player = starts_by_player(games)
    newest = max((game["date"][:10] for game in games), default="")
    out: dict[str, Any] = {}
    for slug, starts in by_player.items():
        if len(starts) < MIN_STARTS:
            continue
        season = starts  # every start in the export: 2025/26 and 2026/27 so far (the page says "two seasons")
        last = starts[-LAST:]
        out[slug] = {
            "pos": starts[-1]["pos"],
            "team": starts[-1]["team"],
            "starts": len(starts),
            "season": _average(season),
            "seasonStarts": len(season),
            "p90": _per90(season),
            "l10": _average(last),
            "last": [
                [
                    round(s["score"]),
                    s["opp"],
                    1 if float(s.get("level") or 0.0) >= DECISIVE else 0,
                    s["venue"],
                    *(int((s["stats"].get(key) or [0])[0]) for key in MISSION_ACTIONS),
                ]
                for s in last
            ],
            "decAll": round(sum(1 for s in starts if float(s.get("level") or 0.0) >= DECISIVE) / len(starts), 3),
            "cs": sum(1 for s in season if (s["stats"].get("clean_sheet_60") or [0])[0] > 0),
            "pens": int(sum((s["stats"].get("penalty_save") or [0])[0] for s in season)),
        }
    return {"asOf": newest, "players": out}
