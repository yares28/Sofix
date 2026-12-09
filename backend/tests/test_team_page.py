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


def _steady(team: str, pos: str, total: float) -> dict[str, Any]:
    """A starter whose all-around points come at the same rate all game (one checkpoint at 0, one at 90)."""
    end = _point(90, 2)
    end["statChanges"][0]["totalScore"] = total
    return _player(team, pos, True, 90, _point(0, 1), end)


def _all_steady(game: dict[str, Any]) -> dict[str, Any]:
    """Every player but the scorers earns 9 all-around points a 90, evenly."""
    for slug, p in game["players"].items():
        if slug not in ("g-9", "s-9"):
            game["players"][slug] = _steady(p["team"], p["pos"], 9.0)
    return game


def test_minutes_after_a_goal_are_labelled_for_both_sides_and_a_steady_rate_is_no_change() -> None:
    game = _all_steady(_goal_game("2026-10-01", [30], []))
    sides = team_page.windows(game)
    assert sides is not None
    minutes = {
        team: {
            k: sum(m for (s, _, kind, _), (_, m) in side.items() if s.endswith("-1") and kind == k)
            for k in ("scored", "conceded")
        }
        for team, side in sides.items()
    }
    # minutes 30 to 44 follow Getafe's goal: Getafe's after scoring, Sevilla's after conceding
    assert minutes[HOME] == {"scored": 15, "conceded": 0} and minutes[AWAY] == {"scored": 0, "conceded": 15}

    quiet = _all_steady(
        _goal_game("2026-10-02", [], [])
    )  # the usual rate at 30-44 comes from a game without a goal then
    page = team_page.after_goal([game], team_page.League([game, quiet]), HOME, ["g-1"])
    defenders = page["team"][2]
    assert defenders["group"] == "DEF" and defenders["scored"]["d"] == 0.0 and defenders["scored"]["base"] == 9.0
    assert defenders["conceded"] is None and not defenders["scored"]["clear"]  # nothing conceded; no change is no news
    assert page["goals"] == [1, 0] and page["players"][0]["group"] == "g-1"


def test_a_game_whose_goals_do_not_add_up_is_left_out() -> None:
    game = _goal_game("2026-10-01", [30], [])
    game["homeGoals"] = 2  # a goal the timelines do not show
    assert team_page.windows(game) is None
    assert team_page.after_goal([game], team_page.League([game]), HOME, [])["games"] == 0


def test_replies_and_second_goals_count_within_20_minutes_of_conceding_by_75() -> None:
    goals = {HOME: [30, 40], AWAY: [20, 80]}
    assert team_page.replies(goals, HOME) == (1, 1, 0)  # conceded at 20, replied at 30; 80' is too late to count
    assert team_page.replies(goals, AWAY) == (2, 0, 1)  # conceded at 30 and 40: no reply, and 40 came within 20 of 30


def test_the_pulse_bins_minutes_around_each_goal_and_a_burst_after_it_shows_after() -> None:
    game = _all_steady(_goal_game("2026-10-01", [30], []))
    burst = _point(45, 1)
    burst["statChanges"][0]["totalScore"] = 15.0  # 15 points between 30' and 45': one a minute, after the goal
    game["players"]["g-1"] = _player(HOME, "DEF", True, 90, _point(0, 1), _point(30, 1), burst, _point(90, 2))
    goals = {HOME: [30], AWAY: []}
    bins = team_page.pulse(game, goals)
    after = team_page.pulse_sum([bins[HOME]])["scored"]
    assert after[0] == after[1] == after[2]  # 15' to 30' before: steady
    assert after[3] > after[0] and after[3] == after[4] == after[5]
    assert team_page.pulse_sum([bins[AWAY]])["conceded"] == [9.0] * 6  # Sevilla steady all game
    assert team_page.pulse_sum([bins[HOME]])["conceded"] == [None] * 6
