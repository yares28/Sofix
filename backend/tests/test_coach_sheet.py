from typing import Any

from app.sorare import coach_sheet

HOME, AWAY = "getafe-getafe-madrid", "sevilla-sevilla-1890"


def _point(minute: int, period: int, *stats: str) -> dict[str, Any]:
    return {
        "minute": minute,
        "periodNumber": period,
        "statChanges": [
            {"stat": s, "statValue": 1.0, "points": 0.0, "totalScore": 0.0} for s in stats or ("accurate_pass",)
        ],
    }


def _player(team: str, pos: str, started: bool, mins: int, *points: dict[str, Any]) -> dict[str, Any]:
    timeline = list(points) or ([_point(0, 1), _point(90, 2)] if started else [])
    return {"team": team, "pos": pos, "started": started, "mins": mins, "score": 40.0, "tl": timeline}


def _game(
    players: dict[str, dict[str, Any]],
    *,
    comp: str = "laliga-es",
    date: str = "2026-11-01",
    goals: tuple[int, int] = (0, 0),
) -> dict[str, Any]:
    home_xi = [[s] for s, p in players.items() if p["team"] == HOME and p["started"]]
    return {
        "date": f"{date}T13:00:00Z",
        "comp": comp,
        "home": {"slug": HOME, "name": "Getafe CF"},
        "away": {"slug": AWAY, "name": "Sevilla FC"},
        "homeGoals": goals[0],
        "awayGoals": goals[1],
        "xi": {"home": {"available": True, "start": home_xi}, "away": {"available": False}},
        "players": players,
    }


def _eleven(team: str, prefix: str, **changes: dict[str, Any]) -> dict[str, dict[str, Any]]:
    out = {
        f"{prefix}-{i}": _player(team, "GK" if i == 0 else "DEF" if i < 5 else "MID" if i < 9 else "FWD", True, 90)
        for i in range(11)
    }
    out.update(changes)
    return out


def test_changes_are_timed_from_minutes_and_first_checkpoints_and_a_red_card_is_not_a_change() -> None:
    players = _eleven(
        HOME,
        "g",
        **{
            "g-1": _player(HOME, "DEF", True, 45, _point(0, 1), _point(45, 1)),
            "g-9": _player(HOME, "FWD", True, 70, _point(0, 1), _point(70, 2)),
            "g-10": _player(HOME, "FWD", True, 30, _point(0, 1), _point(30, 1, "red_card")),
            "sub-a": _player(HOME, "DEF", False, 45, _point(46, 2), _point(90, 2)),
            "sub-b": _player(HOME, "FWD", False, 20, _point(70, 2), _point(90, 2)),
        },
    )
    sheet = coach_sheet.club_sheet([_game({**players, **_eleven(AWAY, "s")})], HOME)
    assert (sheet["games"], sheet["changes"], sheet["beforeHour"], sheet["atBreak"]) == (1, 2, 1, 1)
    assert sheet["first"] == {"n": 1, "median": 46, "lo": 46, "hi": 46}
    by = {p["slug"]: p for p in sheet["players"]}
    assert by["g-9"]["off"]["median"] == 70 and by["g-10"]["off"] is None
    assert by["sub-b"]["on"]["median"] == 70 and by["sub-b"]["starts"] == 0


def test_a_change_while_behind_bringing_a_forward_for_a_defender_leans_to_attack() -> None:
    players = _eleven(
        HOME,
        "g",
        **{
            "g-2": _player(HOME, "DEF", True, 60, _point(0, 1), _point(60, 2)),
            "sub": _player(HOME, "FWD", False, 30, _point(60, 2), _point(90, 2)),
        },
    )
    away = _eleven(
        AWAY, "s", **{"s-9": _player(AWAY, "FWD", True, 90, _point(0, 1), _point(30, 1, "goals"), _point(90, 2))}
    )
    sheet = coach_sheet.club_sheet([_game({**players, **away}, goals=(0, 1))], HOME)
    assert sheet["states"]["behind"] == {"changes": 1, "attack": 1}
    # goals that do not add up to the result leave the game's states out, never guessed
    unknown = coach_sheet.club_sheet([_game({**players, **away}, goals=(2, 1))], HOME)
    assert unknown["states"] == {"ahead": {}, "level": {}, "behind": {}}


def test_a_starter_booked_before_half_time_and_taken_off_at_the_break_is_counted_beside_the_others() -> None:
    players = _eleven(
        HOME,
        "g",
        **{
            "g-5": _player(HOME, "MID", True, 45, _point(0, 1), _point(20, 1, "yellow_card"), _point(45, 1)),
            "g-6": _player(HOME, "MID", True, 90, _point(0, 1), _point(30, 1, "yellow_card"), _point(90, 2)),
            "sub": _player(HOME, "MID", False, 45, _point(46, 2), _point(90, 2)),
        },
    )
    sheet = coach_sheet.club_sheet([_game({**players, **_eleven(AWAY, "s")})], HOME)
    assert sheet["booked"] == {"booked": [2, 1], "others": [8, 0]}


def test_rotation_counts_starters_changed_since_the_last_league_game_with_and_without_a_european_game_between() -> None:
    first = _eleven(HOME, "g")
    fresh = _eleven(HOME, "n")
    second = {
        **{k: v for k, v in first.items() if k not in {"g-9", "g-10"}},
        "n-9": fresh["n-9"],
        "n-10": fresh["n-10"],
    }
    games = [
        _game({**first, **_eleven(AWAY, "s")}, date="2026-11-01"),
        _game({**second, **_eleven(AWAY, "s")}, date="2026-11-08"),
        _game({**_eleven(HOME, "g"), **_eleven(AWAY, "s")}, comp="uefa-europa-league", date="2026-11-12"),
        _game({**first, **_eleven(AWAY, "s")}, date="2026-11-15"),
    ]
    sheet = coach_sheet.club_sheet(games, HOME)
    assert sheet["rotation"] == {"europe": {"games": 1, "changed": 2}, "rest": {"games": 1, "changed": 2}}


def test_build_keys_each_league_club_by_its_team_code_with_its_players_named_and_drawn() -> None:
    rows = {"a": _game({**_eleven(HOME, "g"), **_eleven(AWAY, "s")})}
    sheets = coach_sheet.build(rows, {"g-0": {"url": "https://assets.sorare.com/card.png", "name": "David Soria"}})
    assert set(sheets) == {"GET", "SEV"}
    keeper = next(p for p in sheets["GET"]["coach"]["players"] if p["slug"] == "g-0")
    assert (keeper["name"], keeper["pic"]) == ("David Soria", "https://assets.sorare.com/card.png")
    assert next(p for p in sheets["GET"]["coach"]["players"] if p["slug"] == "g-1")["name"] == "G"


def test_each_change_is_logged_with_who_went_off_the_score_then_and_the_opponent() -> None:
    players = _eleven(
        HOME,
        "g",
        **{
            "g-2": _player(HOME, "DEF", True, 60, _point(0, 1), _point(60, 2)),
            "sub": _player(HOME, "FWD", False, 30, _point(60, 2), _point(90, 2)),
        },
    )
    away = _eleven(
        AWAY, "s", **{"s-9": _player(AWAY, "FWD", True, 90, _point(0, 1), _point(30, 1, "goals"), _point(90, 2))}
    )
    sheet = coach_sheet.club_sheet([_game({**players, **away}, goals=(0, 1))], HOME)
    assert sheet["log"] == [
        {
            "minute": 60,
            "on": "sub",
            "off": "g-2",
            "state": "behind",
            "score": "0-1",
            "date": "2026-11-01",
            "comp": "laliga-es",
            "vs": "Sevilla FC",
            "home": True,
        }
    ]
    assert next(p for p in sheet["players"] if p["slug"] == "g-2")["offs"] == [60]


def test_the_usual_eleven_takes_the_most_used_formation_and_each_place_s_most_frequent_player() -> None:
    first = _game({**_eleven(HOME, "g"), **_eleven(AWAY, "s")}, date="2026-11-01")
    swapped = {**{k: v for k, v in _eleven(HOME, "g").items() if k != "g-3"}, "x-3": _player(HOME, "DEF", True, 90)}
    second = _game({**swapped, **_eleven(AWAY, "s")}, date="2026-11-08")
    third = _game({**_eleven(HOME, "g"), **_eleven(AWAY, "s")}, date="2026-11-15")
    xi = coach_sheet.club_sheet([first, second, third], HOME)["xi"]
    assert xi["games"] == 3 and len(xi["lines"]) == 11
    assert [slot["slug"] for line in xi["lines"] for slot in line].count("g-3") == 1
    assert next(slot for line in xi["lines"] for slot in line if slot["slug"] == "g-3")["times"] == 2


def test_the_depth_chart_names_who_started_in_his_role_when_he_was_out_and_who_came_on_for_him() -> None:
    def game(day: int, right_back: str, change: bool) -> dict[str, Any]:
        players = _eleven(HOME, "g")
        if right_back != "g-1":
            del players["g-1"]
            players[right_back] = _player(HOME, "DEF", True, 90)
        if change:  # g-1 off at 70', r-1 on
            players["g-1"] = _player(HOME, "DEF", True, 70, _point(0, 1), _point(70, 2))
            players["r-1"] = _player(HOME, "DEF", False, 20, _point(70, 2), _point(90, 2))
        out = _game(players, date=f"2026-10-0{day}")
        out["xi"]["home"]["start"] = [
            ["g-0"],
            [right_back, "g-2", "g-3", "g-4"],
            ["g-5", "g-6", "g-7", "g-8"],
            ["g-9", "g-10"],
        ]
        return out

    games = [game(1, "g-1", True), game(2, "g-1", False), game(3, "g-1", False), game(4, "x-1", False)]
    sheet = coach_sheet.club_sheet(games, HOME)
    rb = next(d for d in sheet["depth"] if d["slug"] == "g-1")
    assert (rb["role"], rb["starts"], rb["out"]) == ("RB", 3, 1)
    assert rb["stood"] == [["x-1", 1]] and rb["on"] == [["r-1", 1]]
    assert next(d for d in sheet["depth"] if d["slug"] == "g-2")["stood"] == []  # never out
