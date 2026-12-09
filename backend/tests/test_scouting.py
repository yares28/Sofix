from datetime import UTC, datetime
from typing import Any

from app.sorare import scouting, squads

NOW = datetime(2026, 12, 9, tzinfo=UTC)
GET, SEV = "getafe-getafe-madrid", "sevilla-sevilla-1890"


def _season(players: dict[str, list[tuple[bool, float] | None]], rounds: int) -> dict[str, dict[str, Any]]:
    """`rounds` Getafe-Sevilla league games; each Getafe player's appearance per game: (started, score), or None when he did not
    play. A start is 90 minutes, a bench game 20; no goals or assists, so his all-around points are his score less 35."""
    rows = {}
    for n in range(rounds):
        kept: dict[str, Any] = {}
        for slug, apps in players.items():
            app = apps[n]
            if app is not None:
                kept[slug] = _app(GET, app[0], app[1])
        for k in range(3):
            kept[f"sev-{k}"] = _app(SEV, True, 50.0)
        rows[f"g{n}"] = {
            "id": f"g{n}",
            "date": f"2026-10-{n + 1:02d}T18:00:00Z",
            "comp": "laliga-es",
            "home": {"slug": GET},
            "away": {"slug": SEV},
            "players": kept,
        }
    return rows


def _app(team: str, started: bool, score: float) -> dict[str, Any]:
    gained = {"stat": "won_tackle", "statValue": 1.0, "points": 3.0, "totalScore": score - 35}
    timeline = [{"minute": 0, "statChanges": [{"stat": "level_score", "points": 0.0, "totalScore": 35.0}, gained]}]
    return {
        "team": team,
        "pos": "MID",
        "started": started,
        "mins": 90 if started else 20,
        "score": score,
        "tl": timeline,
    }


def test_a_player_whose_minutes_off_the_bench_score_like_a_starter_is_a_gem_and_a_regular_at_his_level_is_not() -> None:
    bench = [(False, 41.0)] * 8 + [(True, 55.0), (True, 57.0)]  # 6 a 20-minute game: 27 a 90, his L10 is low
    regular = [(True, 50.0)] * 10
    rows = _season({"bench": bench, "regular": regular}, 10)
    out = scouting.build(rows, {"bench": 44.0, "regular": 50.0}, NOW)
    (gem,) = out["gems"]
    assert gem["slug"] == "bench" and gem["cost"] == 44.0  # Sorare's L10, as the cap counts it
    assert gem["gap"] >= scouting.GEM_GAP and gem["level"] > 50  # above a usual starter (Sevilla's 50s)
    assert [k for k, *_ in gem["last"]].count("B") == 8


def test_all_around_counts_each_window_total_and_leaves_out_what_moved_his_level() -> None:
    timeline = [
        {"statChanges": [{"stat": "level_score", "points": 0.0, "totalScore": 35.0}]},
        {"statChanges": [{"stat": "duel_lost", "statValue": 2.0, "points": -1.0, "totalScore": -2.0}]},
        {
            "statChanges": [
                {"stat": "goal_assist", "points": 0.0, "totalScore": 25.0},
                {"stat": "won_tackle", "points": 3.0, "totalScore": 6.0},
            ]
        },
    ]
    assert scouting.all_around(timeline) == 4.0 and scouting.all_around([]) is None


def test_a_low_l10_alone_is_no_gem_when_he_would_score_below_a_usual_starter() -> None:
    poor = [(False, 36.0)] * 8 + [(True, 40.0), (True, 42.0)]  # far above a 30 L10, but a 40s starter
    rows = _season({"poor": poor}, 10)
    assert scouting.build(rows, {"poor": 30.0}, NOW)["gems"] == []


def test_the_page_keeps_gems_under_five_euros_by_their_cheapest_listing_or_their_value_when_none_is_listed(
    monkeypatch: Any,
) -> None:
    found = [{"slug": s, "gap": 9.0} for s in ("listed", "dear", "unlisted", "unpriced")]
    prices = {"listed": {"in": 1.5, "inEst": 9.0}, "dear": {"in": 12.0}, "unlisted": {"in": None, "inEst": 3.3}}
    monkeypatch.setattr(squads, "prices", lambda client, slugs: prices)
    kept = scouting.cheap(object(), found)
    assert [(g["slug"], g["eur"], g["listed"]) for g in kept] == [("listed", 1.5, True), ("unlisted", 3.3, False)]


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
