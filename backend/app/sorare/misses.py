"""Why xS missed (plans/score-timelines.md Feature L): every played game where a version's xS, saved before the lock, was more than
10 points off his final score gets one cause, read from the kept score timeline of that game (app/jobs/timelines.py). Each
version's causes are totalled per Sorare gameweek, so a version built against a cause shows whether that cause shrank.

The causes, the first that applies:
- **came on:** a substitute whose start chance before the lock was over half, judged against the start number Sofix bet on;
- **subbed off:** started, left before the 60th minute (Sorare's clean-sheet line), xS too high;
- **decisive:** his decisive level rose (a goal, an assist, a clean sheet ...) and xS was too low;
- **mistake:** his decisive level fell (a red card, an own goal, an error to a goal ...) and xS was too high;
- **unmade:** xS too high, a decisive chance of more than half saved before the lock (v3's), and no decisive action;
- **role:** he started in another role than his usual one (app/sorare/roles.py);
- **flow:** his side lost by two goals or more (xS too high) or won by two or more (xS too low);
- **none:** none of these.

Only games in both the score records (pre-lock, `writtenAt` before the lock) and the kept timelines count; a game not kept yet waits.
Published R2-only as `xs_misses`.
"""

from __future__ import annotations

import logging
from collections.abc import Iterable, Mapping
from datetime import datetime
from typing import Any

import httpx

from app.services import r2
from app.sorare import card_art, roles, versus

logger = logging.getLogger(__name__)

KEY = "xs_misses"
LIMIT = 10.0  # "off by more than 10" (the plan's measure of a miss)
EARLY = 60  # minutes: Sorare counts a clean sheet only past the hour
CAUSES = ("came-on", "subbed-off", "decisive", "mistake", "unmade", "role", "flow", "none")
EXAMPLES = 6  # per cause and version: the largest misses of the newest gameweeks


def _named(slug: str) -> str:
    """Sorare's slug as a name, its birth date dropped ("souleymane-sidibe-1999-04-02": "Souleymane Sidibe")."""
    return " ".join(word.capitalize() for word in slug.split("-") if not word.isdigit())


def _dt(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def cause(
    *,
    over: bool,
    started: bool,
    mins: float,
    level: float,
    p_dec: float | None,
    role: str | None,
    usual: str | None,
    margin: int,
    bet_start: bool,
) -> str:
    """The first cause that explains a miss (`over`: xS was too high); `margin` is his side's final goal difference."""
    if not started and bet_start:
        return "came-on"
    if started and over and mins < EARLY:
        return "subbed-off"
    if level > 35 + 1e-9 and not over:
        return "decisive"
    if level < 35 - 1e-9 and over:
        return "mistake"
    if over and abs(level - 35) <= 1e-9 and p_dec is not None and p_dec > 0.5:
        return "unmade"
    if started and role and usual and role != usual:
        return "role"
    if (over and margin <= -2) or (not over and margin >= 2):
        return "flow"
    return "none"


def _sides(game: Mapping[str, Any]) -> dict[str, tuple[str, int]]:
    """Each side's club slug -> ("home"/"away", its final goal difference)."""
    home, away = game.get("homeGoals"), game.get("awayGoals")
    if home is None or away is None:
        return {}
    return {
        (game.get("home") or {}).get("slug", ""): ("home", int(home) - int(away)),
        (game.get("away") or {}).get("slug", ""): ("away", int(away) - int(home)),
    }


def _roles(game: Mapping[str, Any]) -> dict[str, str]:
    out: dict[str, str] = {}
    for side in ("home", "away"):
        xi = (game.get("xi") or {}).get(side) or {}
        if xi.get("available"):
            out.update(roles.roles_of(xi.get("start") or []))
    return out


def build(
    records: Iterable[Mapping[str, Any]],
    rows: Mapping[str, Mapping[str, Any]],
    art: Mapping[str, Mapping[str, Any]] | None = None,
) -> dict[str, Any]:
    """{limit, versions: {v: {cases, missed, causes: {cause: [misses, points, too high]}, weeks: [...]}}, examples: {v: {cause: [...]}}}."""
    usual = {slug: roles.usual(by) for slug, by in roles.gather(rows.values()).items()}
    game_roles: dict[str, dict[str, str]] = {}
    versions: dict[str, dict[str, Any]] = {}
    found: dict[str, dict[str, list[list[Any]]]] = {}
    for record in sorted(records, key=lambda r: str((r.get("gameweek") or {}).get("lock") or "")):
        week = record.get("gameweek") or {}
        lock, written = week.get("lock"), record.get("writtenAt")
        if not lock or not written or _dt(written) >= _dt(lock):
            continue
        for slug, entry in (record.get("players") or {}).items():
            for i, game in enumerate(entry.get("games") or []):
                row = rows.get(game.get("id") or "")
                player = ((row or {}).get("players") or {}).get(slug)
                if not row or not player or player.get("score") is None or not player.get("mins"):
                    continue
                side = _sides(row).get(player.get("team") or "")
                if side is None:
                    continue
                started = bool(player.get("started"))
                # the number Sofix bet on: his start's when he started or was more likely to start than not (first game only:
                # the record keeps one start chance, the next game's)
                p_start = entry.get("pStart") if i == 0 else None
                bet_start = started or (isinstance(p_start, (int, float)) and p_start > 0.5)
                if row["id"] not in game_roles:
                    game_roles[row["id"]] = _roles(row)
                level = roles.level_of(player.get("tl") or [])
                for version in versus.VERSIONS:
                    number = versus._number(game, bet_start, version)
                    if number is None:
                        continue
                    totals = versions.setdefault(version, {"cases": 0, "missed": 0, "causes": {}, "weeks": {}})
                    weekly = totals["weeks"].setdefault(
                        week.get("slug") or str(lock),
                        {"week": week.get("number"), "lock": lock, "cases": 0, "causes": {}},
                    )
                    totals["cases"] += 1
                    weekly["cases"] += 1
                    off = float(number) - float(player["score"])
                    if abs(off) <= LIMIT:
                        continue
                    why = cause(
                        over=off > 0,
                        started=started,
                        mins=float(player["mins"]),
                        level=level,
                        p_dec=game.get("pDecPrev") if version == "v3" else None,
                        role=game_roles[row["id"]].get(slug),
                        usual=usual.get(slug),
                        margin=side[1],
                        bet_start=bet_start,
                    )
                    totals["missed"] += 1
                    tally = totals["causes"].setdefault(why, [0, 0.0, 0])
                    tally[0] += 1
                    tally[1] += abs(off)
                    tally[2] += off > 0
                    weekly["causes"][why] = weekly["causes"].get(why, 0) + 1
                    found.setdefault(version, {}).setdefault(why, []).append(
                        [
                            lock,
                            abs(off),
                            {
                                "slug": slug,
                                "name": entry.get("name") or (art or {}).get(slug, {}).get("name") or _named(slug),
                                # his own card, else a real card of his from Sorare's public listing (card_art)
                                "pic": entry.get("pic") or (art or {}).get(slug, {}).get("url"),
                                "pos": entry.get("pos"),
                                "team": game.get("team"),
                                "teamCrest": game.get("teamCrest"),
                                "opponent": game.get("opponent"),
                                "opponentCrest": game.get("opponentCrest"),
                                "kickoff": game.get("kickoff"),
                                "xs": round(float(number), 1),
                                "score": round(float(player["score"]), 1),
                                "mins": player.get("mins"),
                                "role": game_roles[row["id"]].get(slug),
                                "usual": usual.get(slug),
                            },
                        ]
                    )
    for totals in versions.values():
        for tally in totals["causes"].values():
            tally[1] = round(tally[1], 1)
        totals["weeks"] = list(totals["weeks"].values())
    examples = {
        version: {
            why: [one for _, _, one in sorted(rows_, key=lambda r: (r[0], r[1]), reverse=True)[:EXAMPLES]]
            for why, rows_ in by_cause.items()
        }
        for version, by_cause in found.items()
    }
    return {"limit": LIMIT, "early": EARLY, "versions": versions, "examples": examples}


def run(rows: Mapping[str, Mapping[str, Any]], now: datetime) -> dict[str, Any]:
    """Read every week's score record from R2, work out the causes and publish them; R2 not set: nothing to read or write."""
    if not r2.configured():
        return {"published": False}
    try:
        records = [r2.read(key) for key in r2.list_blocks(versus.PREFIX)]
    except httpx.HTTPError as error:
        logger.warning("xs misses: R2 listing failed (%s); the block waits for the next run", type(error).__name__)
        return {"published": False}
    art = (r2.read(card_art.ART_KEY) or {}).get("players") or {}
    payload = build([r for r in records if isinstance(r, dict)], rows, art)
    published = r2.put_block(KEY, payload, now)
    counts = {v: [t["cases"], t["missed"]] for v, t in payload["versions"].items()}
    logger.info("xs misses: %s", counts)
    return {"published": published, "versions": counts}
