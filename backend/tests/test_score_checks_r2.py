"""Score checks read their inputs from R2 and the jobs' cache, not Neon, when R2 is set (one-database budget, 1 Dec 2026)."""

from datetime import UTC, datetime
from types import SimpleNamespace

from app.services import kept_blocks, r2
from app.sorare import score_checks, versus

AT = datetime(2026, 12, 1, tzinfo=UTC)


class Neon:
    def get_bind(self):
        return SimpleNamespace(dialect=SimpleNamespace(name="postgresql"))

    def execute(self, *_args, **_kwargs):
        raise AssertionError("asked Neon for a payload")

    def get(self, *_args, **_kwargs):
        raise AssertionError("asked Neon for a payload")


def test_inputs_come_through_kept_blocks_when_r2_is_set(monkeypatch):
    blocks = {
        "sorare": {"collection": [{"player": "a"}], "weeks": []},
        score_checks.KEY: {"games": {"g1": {"kickoff": "x"}}},
    }
    monkeypatch.setattr(r2, "configured", lambda: True)
    monkeypatch.setattr(
        kept_blocks, "read", lambda db, key: kept_blocks.Row(key, blocks[key], AT) if key in blocks else None
    )
    monkeypatch.setattr(versus, "records", lambda db: [("score_record:w", {"gameweek": {"slug": "w"}, "players": {}})])
    assert score_checks._page(Neon()) == blocks["sorare"]
    assert score_checks.kept(Neon()) == {"g1": {"kickoff": "x"}}
    assert score_checks._records(Neon(), {}) == [{"gameweek": {"slug": "w"}, "players": {}}]
