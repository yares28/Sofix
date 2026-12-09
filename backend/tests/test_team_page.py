from typing import Any

from app.sorare import team_page
from tests.test_coach_sheet import AWAY, HOME, _eleven, _game, _player, _point


def _goal_game(date: str, home: list[int], away: list[int], **extra: dict[str, Any]) -> dict[str, Any]:
    """A game whose goals are scored by g-9 (home) and s-9 (away) at these minutes."""
    players = {**_eleven(HOME, "g"), **_eleven(AWAY, "s"), **extra}
    players["g-9"] = _player(
        HOME, "FWD", True, 90, _point(0, 1), *(_point(m, 1 if m <= 45 else 2, "goals") for m in home)
    )
    players["s-9"] = _player(
        AWAY, "FWD", True, 90, _point(0, 1), *(_point(m, 1 if m <= 45 else 2, "goals") for m in away)
    )
    return _game(players, date=date, goals=(len(home), len(away)))


def test_tiers_follow_the_share_of_minutes_and_a_roster_player_without_minutes_is_a_reserve() -> None:
    games = [_goal_game(f"2026-10-0{d}", [], []) for d in range(1, 7)]
    for i, game in enumerate(games):  # g-10 plays half of every game, g-8 only the first one
        game["players"]["g-10"] = _player(HOME, "FWD", True, 45, _point(0, 1), _point(45, 1))
        if i >= 1:
            del game["players"]["g-8"]
    page = team_page.club_comp(games, HOME, ["reserve"], {"reserve": "GK"}, {})
    by = {p["slug"]: p for p in page["squad"]}
    assert (by["g-0"]["tier"], by["g-10"]["tier"], by["g-8"]["tier"], by["reserve"]["tier"]) == (
        "Star",
        "Important",
        "Fringe",
        "Reserves",
    )
    assert by["reserve"]["pos"] == "GK" and by["reserve"]["move"] is None
    # g-8 played only before the last five: he drops places
    assert by["g-8"]["move"] < 0 and by["g-0"]["move"] == 0


def test_with_and_without_needs_270_minutes_on_and_180_off_and_counts_goals_while_on() -> None:
    games = []
    for d in range(1, 7):
        extra = {}
        if d <= 4:  # g-1 plays the first four games, all won 2-0; the last two are lost 0-1 without him
            game = _goal_game(f"2026-10-0{d}", [20, 70], [])
        else:
            game = _goal_game(f"2026-10-0{d}", [], [50])
            extra = {"g-1": _player(HOME, "DEF", False, 0)}
        game["players"].update(extra)
        games.append(game)
    rows = {r["slug"]: r for r in team_page.club_comp(games, HOME, [], {}, {})["withWithout"]}
    assert rows["g-1"]["on"] == 2.0 and rows["g-1"]["off"] == -1.0 and rows["g-1"]["diff"] == 3.0
    assert "g-0" not in rows  # never off the pitch


def test_kept_counts_scored_first_points_from_behind_and_dropped() -> None:
    games = [
        _goal_game("2026-10-01", [80, 85], [10]),  # behind, then won: 3 points from behind, conceded first
        _goal_game("2026-10-02", [5], [60]),  # ahead, then drew: 2 dropped, scored first
    ]
    counts = team_page.kept_counts(games)[HOME]
    assert (counts["first"], counts["conceded_first"], counts["from_behind"], counts["dropped"]) == (1, 1, 3, 2)
    assert counts["late_for"] == 2 and counts["for5"] == 2 and counts["against0"] == 1


def test_a_goal_is_set_up_when_an_assist_lands_within_a_minute_and_a_penalty_wins_over_it() -> None:
    game = _goal_game("2026-10-01", [30, 60], [])
    game["players"]["g-8"] = _player(HOME, "MID", True, 90, _point(0, 1), _point(30, 1, "goal_assist"))
    game["players"]["s-2"] = _player(AWAY, "DEF", True, 90, _point(0, 1), _point(59, 2, "penalty_conceded"))
    kinds = sorted((k["kind"], k["assist"]) for k in team_page.goal_kinds(game, HOME))
    assert kinds == [("assisted", "g-8"), ("pen", None)]


def test_ranks_share_a_tie_and_low_is_better_when_asked() -> None:
    table = {"a": 3.0, "b": 3.0, "c": 1.0}
    assert team_page.rank(table, "b", True) == 1 and team_page.rank(table, "c", True) == 3
    assert team_page.rank(table, "c", False) == 1


def test_card_picks_rank_points_for_each_euro_and_count_the_priced() -> None:
    games = [_goal_game("2026-10-01", [], [])]
    prices = {"g-1": {"eurIn": 2.0}, "g-2": {"eurIn": 4.0}, "g-3": {}}
    picks = team_page.club_comp(games, HOME, [], {}, prices)["picks"]
    assert [r["slug"] for r in picks["rows"]] == ["g-1", "g-2"] and picks["rows"][0]["ppe"] == 20.0
    assert (picks["priced"], picks["of"]) == (2, 11)
