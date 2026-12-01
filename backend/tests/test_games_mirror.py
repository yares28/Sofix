"""The jobs' local copy of `player_games` fetches only changed games and drops removed ones (Neon sends 5 GB a month)."""

import gc
from datetime import UTC, datetime

from sqlalchemy import bindparam, create_engine, text
from sqlalchemy.orm import Session

from app.db import Base
from app.models import PlayerGame
from app.sorare import games_mirror

DAY = datetime(2026, 10, 18, tzinfo=UTC)


def game(player, game_id, score):
    return PlayerGame(player=player, game_id=game_id, date=DAY, competition="laliga-es", score=score, stats=[{"a": 1}])


ROW = "game_id || ':' || coalesce(score, '')"
PLAYER_PRINTS = f"SELECT player, group_concat({ROW}, '|') AS h FROM player_games GROUP BY player"


def sqlite_prints(monkeypatch):
    # SQLite has no md5 or row-to-text: the same fingerprints, spelled for SQLite.
    monkeypatch.setattr(games_mirror, "_PLAYER_PRINTS", text(PLAYER_PRINTS))
    monkeypatch.setattr(
        games_mirror,
        "_TOTAL_PRINT",
        text(f"SELECT group_concat(player || '=' || h, ',') FROM ({PLAYER_PRINTS} ORDER BY player)"),
    )
    monkeypatch.setattr(
        games_mirror,
        "_GAME_PRINTS",
        text(f"SELECT player, game_id, {ROW} FROM player_games WHERE player IN :players").bindparams(
            bindparam("players", expanding=True)
        ),
    )


def test_only_changed_games_are_fetched_again_and_removed_ones_go(tmp_path, monkeypatch):
    sqlite_prints(monkeypatch)
    remote_engine = create_engine("sqlite://")
    Base.metadata.create_all(remote_engine)
    remote = Session(remote_engine)
    remote.add_all([game("a", "g1", 50), game("a", "g3", 20), game("b", "g1", 40), game("c", "g2", 30)])
    remote.commit()
    local = Session(games_mirror._engine(str(tmp_path / "copy.sqlite")))

    assert games_mirror.sync(remote, local) == 4
    assert games_mirror.sync(remote, local) == 0  # nothing changed: nothing fetched

    remote.get(PlayerGame, ("a", "g3")).score = 25
    remote.delete(remote.get(PlayerGame, ("c", "g2")))
    remote.delete(remote.get(PlayerGame, ("b", "g1")))
    remote.add(game("b", "g4", 60))
    remote.commit()
    assert games_mirror.sync(remote, local) == 2  # a's g3 and b's new g4; a's g1 stays as it was
    rows = {(r.player, r.game_id, r.score) for r in local.query(PlayerGame)}
    assert rows == {("a", "g1", 50), ("a", "g3", 25), ("b", "g4", 60)}
    assert local.get(PlayerGame, ("a", "g1")).stats == [{"a": 1}]


def test_fingerprints_see_the_read_time_only_to_the_day():
    # Every refresh stamps each re-read game with its time (plans/multi-competition-review.md L1): a fingerprint over the
    # exact time re-fetched ~1,700 players' rows every run. Every other column still counts as stored.
    for sql in (games_mirror._PLAYER_PRINTS, games_mirror._GAME_PRINTS):
        spelled = str(sql)
        assert "date_trunc('day', t.read_at)" in spelled
        assert "t::text" not in spelled
        for column in games_mirror._COLUMNS:
            assert f"t.{column}" in spelled


def test_an_unchanged_table_costs_one_hash_not_a_print_per_player(tmp_path, monkeypatch):
    # A job asks for the copy a dozen times; each per-player read was ~0.3 MB from Neon for 5,393 players (1 Dec 2026),
    # so idle half-hourly score checks alone spent ~4.5 MB a run. One hash of the whole table answers "nothing changed".
    sqlite_prints(monkeypatch)
    remote_engine = create_engine("sqlite://")
    Base.metadata.create_all(remote_engine)
    remote = Session(remote_engine)
    remote.add_all([game("a", "g1", 50), game("b", "g2", 40)])
    remote.commit()
    local = Session(games_mirror._engine(str(tmp_path / "copy.sqlite")))
    assert games_mirror.sync(remote, local) == 2

    monkeypatch.setattr(games_mirror, "_PLAYER_PRINTS", text("SELECT no_such_column FROM player_games"))
    assert games_mirror.sync(remote, local) == 0  # the per-player prints were never asked for

    monkeypatch.setattr(games_mirror, "_PLAYER_PRINTS", text(PLAYER_PRINTS))
    remote.get(PlayerGame, ("b", "g2")).score = 45
    remote.commit()
    assert games_mirror.sync(remote, local) == 1  # a change still shows
    assert local.get(PlayerGame, ("b", "g2")).score == 45


def test_the_total_hash_covers_the_same_columns_as_the_player_prints():
    spelled = str(games_mirror._TOTAL_PRINT)
    assert str(games_mirror._PLAYER_PRINTS).removeprefix("SELECT ") in spelled


def test_asking_for_the_copy_many_times_reuses_one_local_connection(tmp_path, monkeypatch):
    # 1 Dec 2026: the Audit asked for the copy 19 times in one score check; each call opened a session on the copy and never
    # closed it, so the 16th waited 30 s for the pool (5 + 10 overflow) and the job failed with QueuePool limit reached.
    from types import SimpleNamespace

    monkeypatch.setenv("PLAYER_GAMES_MIRROR", str(tmp_path / "copy.sqlite"))
    monkeypatch.setattr(games_mirror, "sync", lambda db, local: local.execute(text("SELECT 1")).all())
    neon = SimpleNamespace(get_bind=lambda: SimpleNamespace(dialect=SimpleNamespace(name="postgresql")))
    local = Session(games_mirror._engine(str(tmp_path / "copy.sqlite")))
    local.add(game("a", "g1", 50))
    local.commit()
    kept = []  # the Audit keeps each week's loaded rows while it reads the next week
    gc.disable()  # an unused session sits in a reference cycle: in a big job only a rare full collection frees it
    try:
        for _ in range(30):
            kept.extend(games_mirror.view(neon).query(PlayerGame).all())
    finally:
        gc.enable()
    assert len(kept) == 30
