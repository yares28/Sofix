"""The team goals each LaLiga player is part of, for Stats (plans/score-timelines.md Feature D, part 2).

From this season's kept LaLiga games (app/jobs/timelines.py): the minutes he was on the pitch (a starter from the kick-off to the
minute he went off, a substitute from his first checkpoint to the end), his team's goals in those minutes (`coach_sheet._goals`, the
scorers' checkpoints, a game whose goals do not add up to its result left out) and the ones he scored or set up (a goal, an assist
or a penalty won that was scored, at its checkpoint). It is the Oyarzabal signal the owner asked for: good all-around points, a team
that scores while he is on, and a part in its goals, so the decisives are likely to come. A game without his timeline is not
recorded, never nought. Published R2-only as `goal_share`: {slug: [games, minutes, team goals, his part]}.
"""

from __future__ import annotations

from collections.abc import Mapping
from datetime import datetime
from typing import Any

from app.services import r2
from app.sorare.coach_sheet import _came_on, _events, _goals

KEY = "goal_share"
LEAGUE = "laliga-es"
PART = ("goals", "goal_assist", "assist_penalty_won")


def season_start(now: datetime) -> str:
    return f"{now.year if now.month >= 7 else now.year - 1}-07-01"


def on_pitch(player: Mapping[str, Any], end: int) -> tuple[int, int] | None:
    """The minutes he was on: (from, to); None when he did not play or has no timeline."""
    mins = int(player.get("mins") or 0)
    if not mins or not player.get("tl"):
        return None
    if player.get("started"):
        return 0, (mins if mins < end - 1 else end + 30)  # a full game keeps its stoppage-time goals
    came = _came_on(player)
    return (came, end + 30) if came is not None else None


def build(rows: Mapping[str, Mapping[str, Any]], now: datetime) -> dict[str, list[int]]:
    first = season_start(now)
    out: dict[str, list[int]] = {}
    for game in rows.values():
        if game.get("comp") != LEAGUE or str(game.get("date") or "") < first:
            continue
        goals = _goals(game)
        players = game.get("players") or {}
        if goals is None or not players:
            continue
        end = max((int(p["tl"][-1]["minute"]) for p in players.values() if p.get("tl")), default=90)
        end = max(end, 90)
        for slug, player in players.items():
            span = on_pitch(player, end)
            team = player.get("team")
            if span is None or team not in goals:
                continue
            on, off = span
            scored = sum(1 for m in goals[team] if on <= m <= off)
            part = sum(count for stat in PART for minute, _, count in _events(player, stat) if on <= minute <= off)
            row = out.setdefault(slug, [0, 0, 0, 0])
            row[0] += 1
            row[1] += min(off, end) - on
            row[2] += scored
            row[3] += min(part, scored)
    return out


def run(rows: Mapping[str, Mapping[str, Any]], now: datetime) -> dict[str, Any]:
    """Build and publish the block Stats reads; R2 not set: nothing to write."""
    if not r2.configured():
        return {"published": False}
    payload = build(rows, now)
    return {"published": True, "players": len(payload), "written": r2.put_block(KEY, payload, now)}
