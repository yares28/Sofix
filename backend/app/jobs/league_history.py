"""Read every LaLiga player's past games once a day (the `league-history` workflow, owner's ask of 6 Oct 2026).

    python -m app.jobs.league_history

Keeps every game in `player_games`, including the owner's players outside LaLiga. The first read starts at the season's
first gameweek; later reads ask for new games and three days of corrections. Calls are paced by the Sorare client.
"""

from __future__ import annotations

import logging
import sys
from collections.abc import Mapping
from datetime import UTC, datetime
from typing import Any

from sqlalchemy.orm import Session

from app.config import settings
from app.db import SessionLocal
from app.jobs.sorare import LEAGUE_STATUS_KEY, SORARE_KEY
from app.logging_config import configure_logging
from app.models import ReadModel
from app.services import data_health, kept_blocks
from app.services.publish import notify_app, put
from app.sorare import audit, player_games, score_checks, sheets, stat_charts
from app.sorare.client import SorareClient
from app.sorare.sync import league_history

logger = logging.getLogger(__name__)


FOREIGN = ("PL", "BL1", "FL1")
BACKFILL = 150  # a night's share of them, so LaLiga's daily reads still fit the job's 20 minutes (about six nights)


def backfill(indexes: Mapping[str, Any], covered: Mapping[str, str], now: datetime) -> dict[str, datetime]:
    """The Premier League, Bundesliga and Ligue 1 squad players not yet read back to last season's start (Squads' start of
    season picks from last season; the owner's go of 25 Nov 2026). Each is read once; the refresh keeps their season after."""
    last = player_games.season_start(now)
    last = last.replace(year=last.year - 1)
    slugs = {
        row["slug"]
        for index in indexes.values()
        for rows in ((index or {}).get("clubs") or {}).values()
        for row in rows
        if row.get("slug")
    }
    due = [s for s in sorted(slugs) if s not in covered or datetime.fromisoformat(covered[s]) > last]
    return dict.fromkeys(due[:BACKFILL], last)


def run(db: Session, client: SorareClient, now: datetime) -> dict[str, Any]:
    row = db.get(ReadModel, SORARE_KEY)
    payload = row.payload if row and isinstance(row.payload, dict) else {}
    slugs = {entry["slug"] for entry in payload.get("market") or [] if entry.get("slug")} | {
        entry["player"] for entry in payload.get("collection") or [] if entry.get("player")
    }
    kept = player_games.known(db)
    states = {(slug, g["gameId"]): g.get("status") for slug, entry in kept.items() for g in entry["games"]}
    # Historical owner identity survives selling a card. Stop these extra reads once its recorded games are final.
    for record in score_checks.catalog(db):
        for slug, entry in record["players"].items():
            if any(
                states.get((slug, game.get("id"))) not in ("FINAL", "DID_NOT_PLAY")
                and ((at := score_checks.moment(game.get("kickoff"))) is None or at <= now)
                for game in entry.get("games") or []
            ):
                slugs.add(slug)
    if not slugs:
        return {"players": 0, "read": 0, "at": now.isoformat()}
    pool_row = db.get(ReadModel, "missions_pool")
    forms = ((pool_row.payload if pool_row else {}).get("sheets") or {}).get("players", {})
    previous_status = db.get(ReadModel, LEAGUE_STATUS_KEY)
    covered = dict((previous_status.payload if previous_status else {}).get("covered") or {})
    weeks = payload.get("timeline") or []
    since = min(
        (datetime.fromisoformat(w["start"]) for w in weeks if w.get("start")), default=player_games.season_start(now)
    )
    season_starts = {
        slug: min(since, datetime.fromisoformat(form["seasonFrom"]))
        for slug, sheet in forms.items()
        if (form := sheet.get("form") or {}).get("seasonFrom")
    }
    wide = backfill(
        {c: (r.payload if (r := kept_blocks.read(db, f"league_squads:{c}")) else None) for c in FOREIGN}, covered, now
    )
    slugs |= set(wide)
    season_starts.update(wide)
    status: dict[str, Any] = {"players": len(slugs), "read": 0, "at": now.isoformat(), "backfill": len(wide)}

    def save_batch(out: dict[str, Any]) -> None:
        player_games.save(db, {slug: entry["games"] for slug, entry in out.items()}, now)
        put(db, LEAGUE_STATUS_KEY, {**status, "covered": dict(covered)}, now)

    db.rollback()  # do not hold a Neon connection while Sorare is being read
    league = league_history(
        client,
        sorted(slugs),
        kept,
        now,
        save_batch,
        since=season_starts,
        covered=covered,
    )
    status = {
        "players": len(slugs),
        "read": sum(1 for e in league.values() if e.get("at") == now.isoformat()),
        "at": now.isoformat(),
    }
    put(db, LEAGUE_STATUS_KEY, {**status, "covered": covered}, now)
    games = sheets.kept_games(db)
    put(db, sheets.KEY, sheets.sheets_from_games(games), now)
    market = {entry["slug"] for entry in payload.get("market") or [] if entry.get("slug")}
    put(db, sheets.TOTALS_KEY, sheets.totals_from_games(games, market), now)
    try:  # the Stats page's charts; a run that cannot describe the players keeps yesterday's
        stat_charts.publish(db, client, games, now)
    except Exception:  # noqa: BLE001 - the history and the sheets above are saved either way
        db.rollback()
        logger.exception("league history: stat charts not published")
    audit.publish(db, now)
    data_health.publish(db, now)
    return status


def main(argv: list[str] | None = None) -> int:
    configure_logging()
    with SessionLocal() as db, SorareClient() as client:
        status = run(db, client, datetime.now(UTC))
        if status["players"]:
            notify_app(settings.app_url, settings.revalidate_secret, settings.vercel_bypass_secret)
    logger.info("league history: %(read)s of %(players)s players read", status)
    # Nobody read although there were players to read: Sorare refused the run, worth GitHub's failure email.
    return 1 if status["players"] and not status["read"] else 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main(sys.argv[1:]))
