from datetime import UTC, datetime
from typing import Any

from app.sorare import goal_share

NOW = datetime(2026, 12, 9, tzinfo=UTC)


def _player(
    team: str, mins: int, events: dict[int, list[str]], *, started: bool = True, first: int = 0
) -> dict[str, Any]:
    timeline = [{"minute": first, "statChanges": []}]
    timeline += [
        {"minute": m, "statChanges": [{"stat": s, "statValue": 1} for s in stats]}
        for m, stats in sorted(events.items())
    ]
    timeline.append({"minute": 90 if not started or mins >= 89 else mins, "statChanges": []})
    return {"team": team, "started": started, "mins": mins, "tl": timeline}


def _game(
    players: dict[str, dict[str, Any]], home_goals: int, away_goals: int, *, comp: str = "laliga-es"
) -> dict[str, Any]:
    return {
        "comp": comp,
        "date": "2026-11-01T20:00:00Z",
        "home": {"slug": "h"},
        "away": {"slug": "a"},
        "homeGoals": home_goals,
        "awayGoals": away_goals,
        "players": players,
    }


def test_a_player_is_counted_for_the_team_goals_while_he_was_on_and_the_ones_he_scored_or_set_up():
    game = _game(
        {
            "striker": _player("h", 90, {20: ["goals"]}),
            "playmaker": _player("h", 60, {20: ["goal_assist"]}),  # off at 60: the 70th-minute goal is not his
            "sub": _player("h", 25, {70: ["goals"]}, started=False, first=65),
            "bench": {"team": "h", "started": False, "mins": 0, "tl": []},
            "unrecorded": {"team": "h", "started": True, "mins": 90, "tl": []},  # no timeline: not recorded, not nought
            "rival": _player("a", 90, {50: ["goals"]}),
        },
        2,
        1,
    )
    shares = goal_share.build({"g": game}, NOW)
    assert shares["striker"] == [1, 90, 2, 1]
    assert shares["playmaker"] == [1, 60, 1, 1]
    assert shares["sub"] == [1, 25, 1, 1]
    assert shares["rival"] == [1, 90, 1, 1]
    assert "bench" not in shares and "unrecorded" not in shares


def test_a_game_whose_goals_do_not_add_up_and_other_competitions_are_left_out():
    short = _game({"striker": _player("h", 90, {20: ["goals"]})}, 2, 0)  # two goals, one checkpoint: not guessed
    cup = _game({"striker": _player("h", 90, {20: ["goals"]})}, 1, 0, comp="uefa-champions-league")
    assert goal_share.build({"g": short, "c": cup}, NOW) == {}


def test_the_team_page_goal_web_lists_each_goal_with_its_scorer_its_assist_and_who_was_on():
    game = _game(
        {
            "striker": _player("h", 90, {20: ["goals"], 70: ["goals"]}),
            "playmaker": _player("h", 60, {20: ["goal_assist"]}),  # off at 60: not on for the 70th-minute goal
            "sub": _player("h", 25, {70: ["goal_assist"]}, started=False, first=65),
            "rival": _player("a", 90, {50: ["goals"]}),
        },
        2,
        1,
    )
    game["away"]["name"] = "Sevilla"
    short = _game({"striker": _player("h", 90, {20: ["goals"]})}, 2, 0)  # goals do not add up: left out
    web = goal_share.web({"g": game, "s": short}, "h", NOW, {"a": "crest.png"})
    assert web["games"] == [
        {
            "date": "2026-11-01",
            "vs": "Sevilla",
            "crest": "crest.png",
            "home": True,
            "for": 2,
            "against": 1,
            "goals": [
                [20, "striker", "playmaker", ["playmaker", "striker"]],
                [70, "striker", "sub", ["striker", "sub"]],
            ],
        }
    ]
    assert web["players"] == {"striker": [1, 90, 2, 2], "playmaker": [1, 60, 1, 1], "sub": [1, 25, 1, 1]}
