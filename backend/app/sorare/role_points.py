"""The points each LaLiga club gives away to each role, for the difficulty board's Points lens (plans/score-timelines.md K).

From this season's kept games (app/jobs/timelines.py) whose two lineups Sorare published: every start of an hour or more, the
starter's role from his side's lines (`roles.roles_of`), and his all-around points (every stat's points from his timeline, the
decisive level, goals conceded and the clean sheet left out, as on the Team page) scaled to 90 minutes. A club's figure for a
role is the mean of the starts against it, pulled towards the league's mean for that role (`PULL` starts' worth), so a club
with few games stays near the norm.

How steady it is (split halves over three seasons, reports/experiments/score_timelines/k_check.py): the back line's figures
repeat (full-backs 0.41-0.74), attackers' and midfielders' are mostly noise; the owner asked for every role (9 Dec 2026).
"""

from __future__ import annotations

import logging
from collections import defaultdict
from collections.abc import Iterable, Mapping
from datetime import datetime
from typing import Any

from app.services import r2
from app.services.team_registry import by_odds_name
from app.sorare import roles

logger = logging.getLogger(__name__)

KEY = "role_points"
LEAGUE = "laliga-es"
# The board's role picker, in its order: each group's roles from `roles.roles_of`.
GROUPS: dict[str, tuple[str, ...]] = {
    "st": ("ST",),
    "w": ("RW", "LW", "RM", "LM"),
    "am": ("AM",),
    "cm": ("CM",),
    "dm": ("DM",),
    "wb": ("RWB", "LWB"),
    "fb": ("RB", "LB"),
    "cb": ("CB",),
    "gk": ("GK",),
}
GROUP_OF = {role: group for group, members in GROUPS.items() for role in members}
HOUR = 60
PULL = 8.0
LEFT_OUT = frozenset({"level_score", "goals_conceded", "clean_sheet_60"})


def season_start(now: datetime) -> str:
    return f"{now.year if now.month >= 7 else now.year - 1}-07-01"


def all_around(player: Mapping[str, Any]) -> float:
    return sum(
        float(change.get("totalScore") or 0)
        for point in player.get("tl") or []
        for change in point.get("statChanges") or []
        if change.get("stat") not in LEFT_OUT
    )


def starts(game: Mapping[str, Any]) -> Iterable[tuple[str, str, float]]:
    """(the club that faced him, his role group, his all-around points a 90) for every start of an hour or more."""
    sides: dict[str, dict[str, str]] = {}
    names: dict[str, str] = {}
    for side in ("home", "away"):
        xi = (game.get("xi") or {}).get(side) or {}
        club = (game.get(side) or {}).get("slug")
        if not club or not xi.get("available"):
            return
        sides[club] = roles.roles_of(xi.get("start") or [])
        names[club] = (game.get(side) or {}).get("name") or club
    home, away = (game["home"]["slug"], game["away"]["slug"])
    for slug, player in (game.get("players") or {}).items():
        team, mins = player.get("team"), player.get("mins") or 0
        group = GROUP_OF.get(sides.get(team, {}).get(slug, ""))
        if not player.get("started") or mins < HOUR or group is None:
            continue
        yield names[away if team == home else home], group, all_around(player) * 90 / mins


def build(rows: Mapping[str, Mapping[str, Any]], now: datetime) -> dict[str, Any]:
    first = season_start(now)
    against: dict[str, dict[str, list[float]]] = {g: defaultdict(list) for g in GROUPS}
    games = 0
    for game in rows.values():
        if game.get("comp") != LEAGUE or str(game.get("date") or "") < first:
            continue
        found = list(starts(game))
        games += bool(found)
        for name, group, value in found:
            against[group][name].append(value)
    out: dict[str, Any] = {}
    for group, clubs in against.items():
        values = [v for vs in clubs.values() for v in vs]
        norm = sum(values) / len(values) if values else 0.0
        figures = {}
        for name, vs in clubs.items():
            info = by_odds_name(name)
            if info is None:
                logger.warning("role points: %s is not in the team registry", name)
                continue
            figures[info.code] = [round((sum(vs) + PULL * norm) / (len(vs) + PULL), 1), len(vs)]
        out[group] = {"norm": round(norm, 1), "clubs": figures}
    return {"season": first, "games": games, "roles": out}


def run(rows: Mapping[str, Mapping[str, Any]], now: datetime) -> dict[str, Any]:
    """Build and publish the block the refresh puts on the board; R2 not set: nothing to write."""
    if not r2.configured():
        return {"published": False}
    payload = build(rows, now)
    return {"published": True, "games": payload["games"], "written": r2.put_block(KEY, payload, now)}


def load() -> dict[str, dict[str, Any]]:
    """Each role group's {"norm", "clubs": {code: [figure, starts]}}, from R2; empty when it is not there."""
    payload = r2.read(KEY) or {}
    return payload.get("roles") or {}
