"""Keep every player's score timeline in the competitions Sofix models (plans/score-timelines.md Step 0).

    python -m app.jobs.timelines [--dir backend/.cache/timelines] [--seconds 1500]

Sorare gives each player's score at checkpoints through a game (`scoreTimeline`: every 15 minutes, plus the minute of each decisive
action and of his substitution) and deletes it three months after the game, so what is not kept is lost. A game is read once it is
final and 26 hours old (Sorare's score fixes settle by then), and once more a week after it only if its scores changed. The oldest
games go first, so the ones about to expire are saved before the newer ones.

Two questions a game, with the key (`SORARE_API_KEY`, which lifts the complexity cap from 500 to 30,000): the roster (who played, for
which side, his position, start, minutes and final score, and both elevens line by line) and one aliased question for every timeline
(a timeline cannot be asked for inside a list). A player whose timeline is empty is kept as empty ("not recorded"), never as zero.

Kept as one JSON-lines file per competition and month (`<dir>/<competition>/<yyyy-mm>.jsonl`), in GitHub's Actions cache between runs
and on R2 as `timelines/<competition>/<yyyy-mm>.jsonl.gz`; never in Neon. A cold cache is filled back from R2. The block
`timelines_index` (R2 only) says how much is kept, for `node scripts/check.mjs --live`.

Then the player desk (`app/sorare/player_desk.py`) publishes each player's roles, profile and card positions from the kept games,
`app/sorare/misses.py` why each saved xS missed, and `app/sorare/coach_sheet.py` each LaLiga club's coach sheet.
"""

from __future__ import annotations

import argparse
import gzip
import json
import logging
import sys
import time
from collections.abc import Callable, Iterable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from app.jobs.export_games import _formation, refresh_list
from app.jobs.export_history import RateLimited, _Patient
from app.logging_config import configure_logging
from app.services import r2
from app.sorare import coach_sheet, goal_share, misses, player_desk, role_points, scouting
from app.sorare.client import SorareClient, SorareError
from app.sorare.model import SORARE_POSITION

logger = logging.getLogger(__name__)

# The competitions Sofix models: LaLiga, the Premier League, the Bundesliga, Ligue 1 and the three European cups.
COMPETITIONS = (
    "laliga-es",
    "premier-league-gb-eng",
    "bundesliga-de",
    "ligue-1-fr",
    "uefa-champions-league",
    "uefa-europa-league",
    "uefa-europa-conference-league",
)
SINCE = datetime(2026, 9, 7, tzinfo=UTC)  # Sorare keeps three months: the oldest it still served when the store began
SETTLE = timedelta(hours=26)  # as score_checks.RECHECK: Sorare's score fixes are in by then
RECHECK = timedelta(days=7)
CHUNK = 40  # timelines per question: ~340 complexity each, under the key's 30,000
COOL_DOWN = 75.0
DEFAULT_DIR = Path(__file__).resolve().parents[2] / ".cache" / "timelines"
INDEX_KEY = "timelines_index"

ROSTER_QUERY = """
query($id:ID!){ anyGame(id:$id){ ... on Game {
  homeFormation { startingLineupAvailable startingLineup { slug } bench { slug } }
  awayFormation { startingLineupAvailable startingLineup { slug } bench { slug } }
  playerGameScores { score scoringVersion positionTyped anyPlayer { slug }
    anyPlayerGameStats { playedInGame ... on PlayerGameStats { gameStarted minsPlayed anyTeam { slug }
      cornerTaken setPieceTaken attFreekickTotal penaltyTaken attPenGoal } } } } } }
"""

# Each player's set pieces of the game (the Team page's takers): corners, all set pieces, direct free kicks at goal, penalties
# taken and scored. Kept only when not all zero; a game read before they were asked for has no `sp` flag (fill_set_pieces).
SET_PIECES = {
    "cornerTaken": "corners",
    "setPieceTaken": "setPieces",
    "attFreekickTotal": "freeKickShots",
    "penaltyTaken": "pens",
    "attPenGoal": "pensIn",
}
SET_PIECE_SECONDS = 420.0

CHECKPOINT = "scoreTimeline { minute periodNumber score statChanges { stat statValue points totalScore } }"


def timeline_query(players: int) -> str:
    """One question for `players` timelines of a game, each player a variable ($p0, $p1 ...) under the same alias."""
    params = "".join(f",$p{i}:String!" for i in range(players))
    fields = " ".join(f"p{i}: playerGameScore(playerSlug:$p{i}) {{ {CHECKPOINT} }}" for i in range(players))
    return f"query($id:ID!{params}){{ anyGame(id:$id){{ ... on Game {{ {fields} }} }} }}"


def _roster(client: Any, game_id: str) -> tuple[dict[str, Any], dict[str, dict[str, Any]]]:
    """Both elevens, and every player who played: side, position, start, minutes, final score and scoring version."""
    node = client.query(ROSTER_QUERY, {"id": game_id})["anyGame"] or {}
    players: dict[str, dict[str, Any]] = {}
    for score in node.get("playerGameScores") or []:
        stats = score.get("anyPlayerGameStats") or {}
        if not stats.get("minsPlayed"):
            continue
        players[score["anyPlayer"]["slug"]] = {
            "team": (stats.get("anyTeam") or {}).get("slug"),
            "pos": SORARE_POSITION.get(score.get("positionTyped") or ""),
            "started": bool(stats.get("gameStarted")),
            "mins": stats["minsPlayed"],
            "score": score.get("score"),
            "ver": score.get("scoringVersion"),
        }
        taken = {name: int(stats.get(field) or 0) for field, name in SET_PIECES.items() if stats.get(field)}
        if taken:
            players[score["anyPlayer"]["slug"]]["sp"] = taken
    xi = {"home": _formation(node.get("homeFormation")), "away": _formation(node.get("awayFormation"))}
    return xi, players


def _timelines(client: Any, game_id: str, slugs: list[str]) -> dict[str, list[dict[str, Any]]]:
    found: dict[str, list[dict[str, Any]]] = {}
    for start in range(0, len(slugs), CHUNK):
        chunk = slugs[start : start + CHUNK]
        answer = (
            client.query(
                timeline_query(len(chunk)), {"id": game_id, **{f"p{i}": slug for i, slug in enumerate(chunk)}}
            )["anyGame"]
            or {}
        )
        for i, slug in enumerate(chunk):
            found[slug] = (answer.get(f"p{i}") or {}).get("scoreTimeline") or []
    return found


def _stamp(moment: datetime) -> str:
    return moment.astimezone(UTC).isoformat().replace("+00:00", "Z")


def _when(text: str) -> datetime:
    return datetime.fromisoformat(text.replace("Z", "+00:00"))


def read_game(client: Any, game: dict[str, Any], competition: str, now: datetime) -> dict[str, Any]:
    """One game as kept: the listed game, both elevens, and each player who played with his checkpoints as Sorare gives them."""
    xi, players = _roster(client, game["id"])
    lines = _timelines(client, game["id"], list(players))
    return {
        **game,
        "comp": competition,
        "xi": xi,
        "players": {slug: {**row, "tl": lines[slug]} for slug, row in players.items()},
        "readAt": _stamp(now),
        "sp": True,
        # A game first read after its settling week needs no second look.
        "rechecked": _when(game["date"]) <= now - RECHECK,
    }


def recheck(client: Any, row: dict[str, Any], now: datetime) -> dict[str, Any]:
    """A week on: the roster again, and the timelines again only if a score changed since the first read."""
    xi, players = _roster(client, row["id"])
    before = {slug: player["score"] for slug, player in row["players"].items()}
    if {slug: player["score"] for slug, player in players.items()} == before:
        return {**row, "players": _with_set_pieces(row["players"], players), "sp": True, "rechecked": True}
    lines = _timelines(client, row["id"], list(players))
    return {
        **row,
        "xi": xi,
        "players": {slug: {**player, "tl": lines[slug]} for slug, player in players.items()},
        "readAt": _stamp(now),
        "sp": True,
        "rechecked": True,
    }


def _with_set_pieces(kept: dict[str, dict[str, Any]], read: dict[str, dict[str, Any]]) -> dict[str, dict[str, Any]]:
    """The kept players, each with the set pieces of the roster just read (none: no `sp`)."""
    out = {}
    for slug, player in kept.items():
        rest = {k: v for k, v in player.items() if k != "sp"}
        taken = (read.get(slug) or {}).get("sp")
        out[slug] = {**rest, "sp": taken} if taken else rest
    return out


def fill_set_pieces(
    client: Any,
    folder: Path,
    rows: dict[str, dict[str, Any]],
    clubs: set[str],
    *,
    seconds: float = SET_PIECE_SECONDS,
    clock: Callable[[], float] = time.monotonic,
) -> set[str]:
    """Games kept before set pieces were asked for, of these clubs, newest first: the roster again, its set pieces merged in.

    One question a game; what the time does not cover waits for the next run. Returns the months rewritten."""
    months: set[str] = set()
    started = clock()
    todo = sorted(
        (
            row
            for row in rows.values()
            if not row.get("sp") and {(row.get("home") or {}).get("slug"), (row.get("away") or {}).get("slug")} & clubs
        ),
        key=lambda row: row["date"],
        reverse=True,
    )
    for row in todo:
        if clock() - started >= seconds:
            break
        try:
            _, read = _roster(client, row["id"])
        except (RateLimited, SorareError) as exc:
            logger.warning("timelines: set pieces of %s wait for the next run (%s)", row["id"], str(exc)[:120])
            break
        rows[row["id"]] = {**row, "players": _with_set_pieces(row["players"], read), "sp": True}
        _save(folder, rows, month_of(row))
        months.add(month_of(row))
    return months


def due(
    games: Iterable[tuple[str, dict[str, Any]]], stored: dict[str, dict[str, Any]], now: datetime
) -> list[tuple[str, dict[str, Any], str]]:
    """The games to read now, oldest first: settled and not kept yet ("new"), or kept and a week old ("recheck")."""
    out: list[tuple[str, dict[str, Any], str]] = []
    for competition, game in games:
        played = _when(game["date"])
        kept = stored.get(game["id"])
        if kept is None and played <= now - SETTLE:
            out.append((competition, game, "new"))
        elif kept is not None and not kept.get("rechecked") and played <= now - RECHECK:
            out.append((competition, game, "recheck"))
    return sorted(out, key=lambda item: item[1]["date"])


def month_of(row: dict[str, Any]) -> str:
    return f"{row['comp']}/{row['date'][:7]}"


def load(folder: Path) -> dict[str, dict[str, Any]]:
    """Every kept game by id. A line cut in half by a stopped run is skipped (its month file is rewritten whole on the next save)."""
    rows: dict[str, dict[str, Any]] = {}
    for path in sorted(folder.glob("*/*.jsonl")):
        for line in path.read_text("utf-8").splitlines():
            try:
                row = json.loads(line)
            except ValueError:
                continue
            if isinstance(row, dict) and "id" in row:
                rows[row["id"]] = row
    return rows


def _save(folder: Path, rows: dict[str, dict[str, Any]], month: str) -> None:
    path = folder / f"{month}.jsonl"
    path.parent.mkdir(parents=True, exist_ok=True)
    lines = sorted((row for row in rows.values() if month_of(row) == month), key=lambda row: (row["date"], row["id"]))
    temp = path.with_suffix(".tmp")
    temp.write_text("".join(json.dumps(row, separators=(",", ":")) + "\n" for row in lines), "utf-8")
    temp.replace(path)


def run(
    client: Any,
    games: Iterable[tuple[str, dict[str, Any]]],
    folder: Path,
    now: datetime,
    *,
    seconds: float | None = None,
    clock: Callable[[], float] = time.monotonic,
) -> dict[str, Any]:
    """Read the due games, saving each one's month file at once so a stopped run loses nothing."""
    rows = load(folder)
    result: dict[str, Any] = {"read": 0, "rechecked": 0, "failed": [], "months": set()}
    started = clock()
    for competition, game, kind in due(games, rows, now):
        if seconds is not None and clock() - started >= seconds:
            result["budget"] = True
            break
        try:
            row = (
                recheck(client, rows[game["id"]], now)
                if kind == "recheck"
                else read_game(client, game, competition, now)
            )
        except RateLimited:
            logger.warning("timelines: stopped at %s, Sorare is still refusing; the next run goes on", game["id"])
            result["stoppedAt"] = game["id"]
            break
        except SorareError as exc:
            logger.warning("timelines: %s left for the next run (%s)", game["id"], str(exc)[:160])
            result["failed"].append(game["id"])
            continue
        rows[row["id"]] = row
        _save(folder, rows, month_of(row))
        result["months"].add(month_of(row))
        result["rechecked" if kind == "recheck" else "read"] += 1
    return result


def index(rows: dict[str, dict[str, Any]]) -> dict[str, Any]:
    """How much is kept, per competition: games, the newest game's kick-off, players kept and players with a recorded timeline."""
    competitions: dict[str, dict[str, Any]] = {}
    for row in rows.values():
        entry = competitions.setdefault(row["comp"], {"games": 0, "newest": "", "players": 0, "recorded": 0})
        entry["games"] += 1
        entry["newest"] = max(entry["newest"], row["date"])
        entry["players"] += len(row["players"])
        entry["recorded"] += sum(1 for player in row["players"].values() if player["tl"])
    return {
        "games": len(rows),
        "newest": max((row["date"] for row in rows.values()), default=None),
        "competitions": competitions,
    }


def object_name(month: str) -> str:
    return f"timelines/{month}.jsonl.gz"


def upload(folder: Path, months: Iterable[str]) -> int:
    """Each changed month to R2, gzipped. A failed upload is retried with the month's next change (the cache keeps it meanwhile)."""
    done = 0
    for month in sorted(months):
        body = gzip.compress((folder / f"{month}.jsonl").read_bytes(), mtime=0)
        response = r2.request("PUT", object_name(month), body)
        if response.status_code == 200:
            done += 1
        else:
            logger.warning("timelines: R2 upload of %s answered HTTP %d", month, response.status_code)
    return done


def restore(folder: Path, now: datetime) -> int:
    """A cold cache is filled back from R2, month by month since the store began."""
    found = 0
    for competition in COMPETITIONS:
        month = SINCE.replace(day=1)
        while month <= now:
            name = f"{competition}/{month:%Y-%m}"
            response = r2.request("GET", object_name(name))
            if response.status_code == 200:
                path = folder / f"{name}.jsonl"
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(gzip.decompress(response.content))
                found += 1
            month = (month + timedelta(days=32)).replace(day=1)
    return found


def main(argv: list[str] | None = None) -> int:
    configure_logging()
    parser = argparse.ArgumentParser(description="Keep every player's score timeline in the competitions Sofix models.")
    parser.add_argument("--dir", type=Path, default=DEFAULT_DIR)
    parser.add_argument("--seconds", type=float, default=None, help="stop between two games after this long")
    parser.add_argument(
        "--desk-seconds", type=float, default=600.0, help="time for the player desk's per-position scores"
    )
    args = parser.parse_args(argv)
    now = datetime.now(UTC)
    if r2.configured() and not any(args.dir.glob("*/*.jsonl")):
        print(f"cold cache: {restore(args.dir, now)} month files back from R2")
    games: list[tuple[str, dict[str, Any]]] = []
    with SorareClient() as client:
        patient = _Patient(client, COOL_DOWN)
        try:
            for competition in COMPETITIONS:
                listed = refresh_list(patient, args.dir / f"{competition}_list.json", SINCE, competition)
                games += [(competition, game) for game in listed]
        except RateLimited:
            print("Sorare is refusing the list of games; try again later.", file=sys.stderr)
            return 1
        result = run(patient, games, args.dir, now, seconds=args.seconds)
        rows = load(args.dir)
        if not result.get("stoppedAt"):
            # the player page's first section and the role under each card (app/sorare/player_desk.py)
            try:
                result["desk"] = player_desk.run(patient, args.dir, rows, now, seconds=args.desk_seconds)
            except RateLimited:
                logger.warning("player desk: Sorare is still refusing; the blocks wait for the next run")
            # why each saved xS missed, from the same kept games (app/sorare/misses.py)
            result["misses"] = misses.run(rows, now)
            # set pieces of the games kept before they were asked for, LaLiga clubs' games first in need (the Team page)
            filled = fill_set_pieces(patient, args.dir, rows, set(coach_sheet.league_clubs(rows)))
            result["months"] |= filled
            result["setPieces"] = len(filled)
            # each LaLiga club's coach sheet and Team page (app/sorare/coach_sheet.py, app/sorare/team_page.py)
            result["coach"] = coach_sheet.run(rows, now, player_desk.load_cache(args.dir))
            # the points each club gives away to each role, for the difficulty board's Points lens (app/sorare/role_points.py)
            result["rolePoints"] = role_points.run(rows, now)
            # the team goals each LaLiga player is part of while on the pitch, for Stats (app/sorare/goal_share.py)
            result["goalShare"] = goal_share.run(rows, now)
            # cap gems and comebacks, the Stats page's scouting views (app/sorare/scouting.py)
            kept = player_desk.load_cache(args.dir)["profiles"]
            result["scouting"] = scouting.run(
                rows, {s: p["l10"] for s, p in kept.items() if p.get("l10")}, now, patient
            )
    summary = index(rows)
    if r2.configured():
        result["uploaded"] = upload(args.dir, result["months"])
        r2.put_block(INDEX_KEY, summary, now)
    result["months"] = sorted(result["months"])
    print(json.dumps({**result, "kept": summary["games"], "newest": summary["newest"]}))
    return 1 if result.get("stoppedAt") else 0


if __name__ == "__main__":
    sys.exit(main())
