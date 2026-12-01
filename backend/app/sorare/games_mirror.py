"""A local SQLite copy of `player_games` for the GitHub jobs, kept between runs in GitHub's cache (owner's ask, 20 Oct 2026).

Neon's free plan sends 5 GB a month and each refresh read ~28 MB of game history. With PLAYER_GAMES_MIRROR set (the
workflows point it at a cached file), every history read first asks Neon for one fingerprint per player (~55 kB); for the
players that changed, one per game; then it fetches only the games that changed and reads the copy. A missing or broken
file is rebuilt from Neon in full. Unset (local runs, tests), reads go to the database as before.
"""

from __future__ import annotations

import logging
import os
from functools import cache

from sqlalchemy import bindparam, create_engine, delete, select, text, tuple_
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from app.models import PlayerGame

logger = logging.getLogger(__name__)

_TABLE = PlayerGame.metadata.tables["player_games"]
_COLUMNS = [c.name for c in _TABLE.columns]
# md5s over the rows as stored (every column), so any change to any game shows: per player, then per game. The read time
# counts only to the day: every refresh stamps each re-read game with its time, which re-fetched ~1,700 players' rows a
# run for nothing (plans/multi-competition-review.md L1). Neon keeps the exact time; the copy's is at most a day behind.
_ROW = "row(" + ", ".join("date_trunc('day', t.read_at)" if c == "read_at" else f"t.{c}" for c in _COLUMNS) + ")::text"
_PRINTS = f"SELECT player, md5(string_agg({_ROW}, '|' ORDER BY game_id)) AS h FROM player_games AS t GROUP BY player"
_PLAYER_PRINTS = text(_PRINTS)
# One hash of every player's print: 32 bytes from Neon where the per-player prints are ~0.3 MB (5,393 players, 1 Dec 2026),
# and a job asks for the copy a dozen times. Only when it moved are the per-player prints read.
_TOTAL_PRINT = text(f"SELECT md5(string_agg(s.player || '=' || s.h, ',' ORDER BY s.player)) FROM ({_PRINTS}) AS s")
_GAME_PRINTS = text(f"SELECT player, game_id, md5({_ROW}) FROM player_games AS t WHERE player IN :players").bindparams(
    bindparam("players", expanding=True)
)
_KEY = tuple_(PlayerGame.player, PlayerGame.game_id)


@cache
def _engine(path: str) -> Engine:
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    engine = create_engine(f"sqlite:///{path}")
    try:
        _TABLE.create(engine, checkfirst=True)
        with engine.begin() as conn:
            conn.execute(text("CREATE TABLE IF NOT EXISTS fingerprints (player TEXT PRIMARY KEY, hash TEXT NOT NULL)"))
            conn.execute(text("CREATE TABLE IF NOT EXISTS total_print (hash TEXT NOT NULL)"))
            conn.execute(
                text(
                    "CREATE TABLE IF NOT EXISTS game_prints"
                    " (player TEXT, game_id TEXT, hash TEXT NOT NULL, PRIMARY KEY (player, game_id))"
                )
            )
            # Page blocks the jobs re-read (app/services/kept_blocks.py), in the same cached file.
            conn.execute(
                text("CREATE TABLE IF NOT EXISTS kept_blocks (key TEXT PRIMARY KEY, stamp TEXT, payload TEXT)")
            )
            conn.execute(text("SELECT count(*) FROM player_games")).scalar()
    except Exception:  # a broken cached file: start again from an empty one
        logger.warning("games mirror unreadable, rebuilding it from Neon")
        engine.dispose()
        os.remove(path)
        return _engine.__wrapped__(path)
    return engine


def view(db: Session) -> Session:
    """`db` itself, or with PLAYER_GAMES_MIRROR on Postgres a session on the local copy, first brought up to date."""
    path = os.environ.get("PLAYER_GAMES_MIRROR", "")
    if not path or db.get_bind().dialect.name != "postgresql":
        return db
    local = _local(path)
    sync(db, local)
    return local


@cache
def _local(path: str) -> Session:
    """One session on the copy for the whole job. A new one per call was never closed and sits in a reference cycle that
    only a rare full garbage collection frees: the Audit asked 19 times and the 16th waited out the pool (1 Dec 2026)."""
    return Session(_engine(path))


def _drop(local: Session, keys: list[tuple[str, str]]) -> None:
    for offset in range(0, len(keys), 300):
        chunk = keys[offset : offset + 300]
        local.execute(delete(PlayerGame).where(_KEY.in_(chunk)))
        local.execute(
            text("DELETE FROM game_prints WHERE player = :p AND game_id = :g"), [{"p": p, "g": g} for p, g in chunk]
        )


def sync(db: Session, local: Session) -> int:
    """Bring the copy level with Neon; returns how many games were fetched again."""
    total = db.execute(_TOTAL_PRINT).scalar()
    if total is not None and total == local.execute(text("SELECT hash FROM total_print")).scalar():
        return 0
    remote = dict(db.execute(_PLAYER_PRINTS).tuples().all())
    kept = dict(local.execute(text("SELECT player, hash FROM fingerprints")).tuples().all())
    changed = [p for p, h in remote.items() if kept.get(p) != h]
    gone = [p for p in kept if p not in remote]
    fetched = 0
    for offset in range(0, len(changed), 500):
        players = changed[offset : offset + 500]
        theirs = {(p, g): h for p, g, h in db.execute(_GAME_PRINTS, {"players": players}).tuples()}
        ours = {
            (p, g): h
            for p, g, h in local.execute(
                text("SELECT player, game_id, hash FROM game_prints WHERE player IN :players").bindparams(
                    bindparam("players", expanding=True)
                ),
                {"players": players},
            ).tuples()
        }
        stale = [k for k, h in theirs.items() if ours.get(k) != h]
        _drop(local, stale + [k for k in ours if k not in theirs])
        for start in range(0, len(stale), 300):
            chunk = stale[start : start + 300]
            rows = db.execute(select(*_TABLE.columns).where(_KEY.in_(chunk))).mappings().all()
            if rows:
                local.execute(_TABLE.insert(), [{c: row[c] for c in _COLUMNS} for row in rows])
            local.execute(
                text("INSERT INTO game_prints (player, game_id, hash) VALUES (:p, :g, :h)"),
                [{"p": p, "g": g, "h": theirs[p, g]} for p, g in chunk],
            )
            fetched += len(rows)
    if changed or gone:
        local.execute(delete(PlayerGame).where(PlayerGame.player.in_(gone)))
        local.execute(
            text("DELETE FROM game_prints WHERE player IN :players").bindparams(bindparam("players", expanding=True)),
            {"players": gone},
        )
        local.execute(text("DELETE FROM fingerprints"))
        local.execute(
            text("INSERT INTO fingerprints (player, hash) VALUES (:player, :hash)"),
            [{"player": p, "hash": h} for p, h in remote.items()],
        )
    # Taken before the per-player prints: a write in between leaves an old total, so the next sync looks again.
    local.execute(text("DELETE FROM total_print"))
    if total is not None:
        local.execute(text("INSERT INTO total_print (hash) VALUES (:hash)"), {"hash": total})
    local.commit()
    logger.info(
        "games mirror: %d players changed, %d games fetched, %d players removed", len(changed), fetched, len(gone)
    )
    return fetched
