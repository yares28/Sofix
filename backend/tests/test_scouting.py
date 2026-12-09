from datetime import UTC, datetime
from typing import Any

from app.sorare import scouting

NOW = datetime(2026, 12, 9, tzinfo=UTC)
GET, SEV = "getafe-getafe-madrid", "sevilla-sevilla-1890"


def _season(players: dict[str, list[tuple[bool, float] | None]], rounds: int) -> dict[str, dict[str, Any]]:
    """`rounds` Getafe-Sevilla league games; each Getafe player's appearance per game: (started, score), or None when he did not play."""
    rows = {}
    for n in range(rounds):
        kept: dict[str, Any] = {}
        for slug, apps in players.items():
            app = apps[n]
            if app is not None:
                kept[slug] = {
                    "team": GET,
                    "pos": "MID",
                    "started": app[0],
                    "mins": 90 if app[0] else 20,
                    "score": app[1],
                }
        kept[f"sev-{n}"] = {"team": SEV, "pos": "MID", "started": True, "mins": 90, "score": 50.0}
        rows[f"g{n}"] = {
            "id": f"g{n}",
            "date": f"2026-10-{n + 1:02d}T18:00:00Z",
            "comp": "laliga-es",
            "home": {"slug": GET},
            "away": {"slug": SEV},
            "players": kept,
        }
    return rows


def test_a_substitute_who_scores_like_a_starter_when_he_starts_is_a_gem_and_a_regular_is_not() -> None:
    bench = [(False, 30.0)] * 8 + [(True, 55.0), (True, 57.0)]  # 8 of his last 10 off the bench, his L10 is low
    regular = [(True, 50.0)] * 10
    rows = _season({"bench": bench, "regular": regular}, 10)
    out = scouting.build(rows, {"bench": 35.0, "regular": 50.0}, NOW)
    (gem,) = out["gems"]
    assert gem["slug"] == "bench" and gem["cost"] == 35.0  # Sorare's L10, as the cap counts it
    assert gem["gap"] >= scouting.GEM_GAP and [k for k, _ in gem["last"]].count("B") == 8


def test_a_regular_back_from_four_missed_games_shows_his_share_of_his_old_level_and_one_still_out_shows_no_share() -> (
    None
):
    back = [(True, 60.0)] * 6 + [None] * 4 + [(True, 45.0), (True, 54.0)]
    out_now = [(True, 50.0)] * 7 + [None] * 5
    rows = _season({"back": back, "out": out_now}, 12)
    found = {c["slug"]: c for c in scouting.build(rows, {}, NOW)["comebacks"]}
    assert found["back"]["missed"] == 4 and found["back"]["since"] == [45, 54] and found["back"]["share"] == 82
    assert found["out"]["back"] is None and found["out"]["share"] is None and found["out"]["missed"] == 5


def test_a_one_game_rest_after_the_return_does_not_hide_the_comeback() -> None:
    back = [(True, 60.0)] * 6 + [None] * 4 + [(True, 60.0), None, (True, 60.0)]
    rows = _season({"back": back}, 13)
    (found,) = scouting.build(rows, {}, NOW)["comebacks"]
    assert found["missed"] == 4 and found["since"] == [60, 60]
