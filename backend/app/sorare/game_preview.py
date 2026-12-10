"""The game dialog's people (plans/score-timelines.md Feature M): for each LaLiga game of the next `DAYS` days, per side, the three
regulars the game suits most (Sofix's xS if he starts, for that game), the penalty taker and the regulars usually taken off early.

The minute-by-minute chances, the likeliest scores and the result come from the board's own forecast on the page; this block adds
what only the kept games know (`team_dynamics:<CODE>`, coach_sheet.py). A regular has `REGULAR`+ starts in the kept games; usually
off early is taken off in more than half his starts, at a median minute before `EARLY`. The penalty taker is the club's taker with
the most penalties, none when nobody took one.

Published R2-only as `game_previews`: {at, games: {"HOME-AWAY": {kickoff, sides: {CODE: {suits, pen, early}}}}}.
"""

from __future__ import annotations

from collections.abc import Callable, Iterable, Mapping
from datetime import datetime, timedelta
from typing import Any

from app.services import r2
from app.sorare.coach_sheet import PREFIX

KEY = "game_previews"
DAYS = 14
REGULAR = 6
EARLY = 75
SUITS = 3


def _cell(value: Any) -> Mapping[str, Any]:
    return value[0] if isinstance(value, list) else value


def games(grid: Mapping[str, Any], now: datetime) -> list[tuple[str, str, str]]:
    """(home code, away code, kick-off) of every LaLiga game still to play in the next DAYS days."""
    until = (now + timedelta(days=DAYS)).isoformat()
    out = []
    for team in grid.get("teams") or []:
        for raw in team.get("cells") or []:
            cell = _cell(raw)
            kickoff = str(cell.get("kickoff_utc") or "")
            if cell.get("venue") == "H" and cell.get("status") != "finished" and now.isoformat() < kickoff < until:
                out.append((team["code"], cell["opponent_code"], kickoff))
    return sorted(out, key=lambda g: g[2])


def side(
    block: Mapping[str, Any], kickoff: str, ahead: Mapping[str, list[list[Any]]], card: Callable[[str], dict[str, Any]]
) -> dict[str, Any]:
    regulars = [p for p in (block.get("coach") or {}).get("players") or [] if (p.get("starts") or 0) >= REGULAR]
    suits = []
    for p in regulars:
        row = next(
            (r for r in ahead.get(p["slug"]) or [] if r[1] == "laliga-es" and str(r[0])[:10] == kickoff[:10]), None
        )
        if row:
            suits.append((float(row[4]), {**card(p["slug"]), "role": p.get("role"), "xs": round(float(row[4]))}))
    suits.sort(key=lambda s: -s[0])
    takers = (((block.get("page") or {}).get("comps") or {}).get("L") or {}).get("setPieces", {}).get("takers") or []
    taker = max(takers, key=lambda t: t.get("pens") or 0, default=None)
    early = [
        {**card(p["slug"]), "off": p["off"]["median"], "of": p["off"]["n"], "starts": p["starts"]}
        for p in regulars
        if p.get("off") and p["off"]["n"] * 2 > p["starts"] and p["off"]["median"] < EARLY
    ]
    return {
        "suits": [s for _, s in suits[:SUITS]],
        "pen": {**card(taker["slug"]), "pens": taker["pens"], "scored": taker.get("pensIn") or 0}
        if taker and taker.get("pens")
        else None,
        "early": sorted(early, key=lambda p: p["off"])[:SUITS],
    }


def build(
    fixtures: Iterable[tuple[str, str, str]],
    blocks: Mapping[str, Mapping[str, Any]],
    ahead: Mapping[str, list[list[Any]]],
    market: Iterable[Mapping[str, Any]],
    now: datetime,
) -> dict[str, Any]:
    cards = {m["slug"]: m for m in market if m.get("slug")}

    def card_of(block: Mapping[str, Any]) -> Callable[[str], dict[str, Any]]:
        people = (block.get("page") or {}).get("people") or {}
        named = {p["slug"]: p for p in (block.get("coach") or {}).get("players") or []}

        def card(slug: str) -> dict[str, Any]:
            m, me, kept = cards.get(slug) or {}, people.get(slug) or {}, named.get(slug) or {}
            return {
                "slug": slug,
                "name": m.get("name") or me.get("name") or kept.get("name") or slug,
                "pic": m.get("pic") or me.get("pic") or kept.get("pic"),
            }

        return card

    out: dict[str, Any] = {}
    for home, away, kickoff in fixtures:
        sides = {
            code: side(blocks[code], kickoff, ahead, card_of(blocks[code])) for code in (home, away) if code in blocks
        }
        out[f"{home}-{away}"] = {"kickoff": kickoff, "sides": sides}
    return {"at": now.isoformat(), "games": out}


def run(market: Iterable[Mapping[str, Any]], now: datetime) -> dict[str, Any]:
    """Read the grid, xS ahead and each club's block from R2, build and publish; R2 not set: nothing to write."""
    if not r2.configured():
        return {"published": False}
    grid = (r2.read("grid") or {}).get("data") or {}
    fixtures = games(grid, now)
    codes = {c for g in fixtures for c in g[:2]}
    blocks = {c: b for c in codes if isinstance(b := r2.read(f"{PREFIX}{c}"), dict)}
    ahead = (r2.read("xs_ahead:LL") or {}).get("players") or {}
    payload = build(fixtures, blocks, ahead, market, now)
    return {"published": r2.put_block(KEY, payload, now), "games": len(payload["games"])}
