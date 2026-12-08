"""Roles from Sorare's formation lines and Futbol Fantasy's pitch (plans/score-timelines.md Feature F)."""

from __future__ import annotations

import pytest

from app.sorare import roles


def lines(*sizes: int) -> list[list[str]]:
    """A keeper line, then lines of these sizes, players named by line and place ("d0" is the back line's right end)."""
    names = "dmnoa"
    out = [["gk"]]
    for k, size in enumerate(sizes):
        out.append([f"{names[k]}{i}" for i in range(size)])
    return out


@pytest.mark.parametrize(
    ("sizes", "want"),
    [
        (
            (4, 2, 3, 1),
            {"d0": "RB", "d1": "CB", "d3": "LB", "m0": "DM", "n0": "RW", "n1": "AM", "n2": "LW", "o0": "ST"},
        ),
        ((4, 3, 3), {"d0": "RB", "m0": "CM", "m1": "CM", "n0": "RW", "n1": "ST", "n2": "LW"}),
        ((4, 4, 2), {"d0": "RB", "d3": "LB", "m0": "RM", "m1": "CM", "m3": "LM", "n0": "ST", "n1": "ST"}),
        ((3, 4, 3), {"d0": "CB", "d2": "CB", "m0": "RWB", "m1": "CM", "m3": "LWB", "n0": "RW", "n2": "LW"}),
        ((3, 4, 2, 1), {"d0": "CB", "m0": "RWB", "m1": "DM", "m3": "LWB", "n0": "AM", "n1": "AM", "o0": "ST"}),
        ((3, 5, 2), {"m0": "RWB", "m1": "CM", "m4": "LWB", "n0": "ST"}),
        ((5, 3, 2), {"d0": "RWB", "d2": "CB", "d4": "LWB", "m0": "CM", "n0": "ST"}),
        ((5, 4, 1), {"d0": "RWB", "d4": "LWB", "m0": "RM", "m3": "LM", "n0": "ST"}),
        ((4, 1, 4, 1), {"m0": "DM", "n0": "RM", "n1": "AM", "n3": "LM", "o0": "ST"}),
        ((4, 1, 2, 1, 2), {"m0": "DM", "n0": "CM", "o0": "AM", "a0": "ST"}),
    ],
)
def test_every_shape_seen_in_the_store_names_its_roles(sizes: tuple[int, ...], want: dict[str, str]) -> None:
    named = roles.roles_of(lines(*sizes))
    assert named["gk"] == "GK"
    assert len(named) == 1 + sum(sizes)
    assert {slug: named[slug] for slug in want} == want
    assert roles.formation_of(lines(*sizes)) == "-".join(map(str, sizes))


def test_a_back_five_is_never_read_as_a_five_man_midfield() -> None:
    assert roles.roles_of(lines(5, 3, 2))["d0"] == "RWB"
    assert roles.roles_of(lines(3, 5, 2))["d0"] == "CB"


def test_futbol_fantasy_rows_are_read_right_to_left_like_sorare() -> None:
    # ff_lineups.pitch: attack first, each row left to right (x 11 is the left-back), the keeper's row last
    rows = [
        ("FWD", [{"id": "st"}]),
        ("MID", [{"id": "lw"}, {"id": "am"}, {"id": "rw"}]),
        ("MID", [{"id": "dm1"}, {"id": "dm2"}]),
        ("DEF", [{"id": "lb"}, {"id": "cb1"}, {"id": "cb2"}, {"id": "rb"}]),
        ("GK", [{"id": "gk"}]),
    ]
    named = roles.roles_of(roles.ff_lines(rows))
    assert named["rb"] == "RB" and named["lb"] == "LB" and named["rw"] == "RW" and named["lw"] == "LW"
    assert named["gk"] == "GK" and named["st"] == "ST"


def _game(date: str, start: list[list[str]], scores: dict[str, tuple[float, int, float]]) -> dict:
    """A kept game: one side's eleven and each player's (score, minutes, decisive points above 35)."""
    return {
        "id": date,
        "date": date,
        "xi": {"home": {"available": True, "start": start}, "away": {"available": False, "start": []}},
        "players": {
            slug: {
                "score": score,
                "mins": mins,
                "tl": [
                    {
                        "statChanges": [
                            {"stat": "level_score", "statValue": 0.0, "points": 0.0, "totalScore": 35.0},
                            {"stat": "goals", "statValue": 1.0 if level else 0.0, "points": 0.0, "totalScore": level},
                        ]
                    }
                ]
                if mins
                else [],
            }
            for slug, (score, mins, level) in scores.items()
        },
    }


def test_gather_counts_starts_by_role_and_leaves_an_unrecorded_timeline_out() -> None:
    eleven = lines(4, 4, 2)
    games = [
        _game("2026-10-01", eleven, {"d0": (60.0, 90, 0.0), "d3": (40.0, 90, 10.0)}),
        _game("2026-10-08", eleven, {"d0": (50.0, 45, 0.0)}),
    ]
    games[1]["players"]["d0"]["tl"] = []  # not recorded: never counted as zero
    by = roles.gather(games)
    assert by["d0"]["RB"].starts == 1 and by["d0"]["RB"].aa == pytest.approx(25.0)
    assert by["d3"]["LB"].aa == pytest.approx(-5.0)  # 40 minus a level of 45
    assert "m0" not in by  # no minutes in the kept row: not a start that counts


def test_table_pulls_a_role_with_few_starts_towards_its_average() -> None:
    record = roles.RoleRecord(starts=1, mins=90, aa=30.0)
    many = roles.RoleRecord(starts=40, mins=3600, aa=1200.0)
    norm = {"CM": 17.0, "RB": 16.0}
    few, lots = roles.table({"CM": record}, norm, 10.0)[0], roles.table({"RB": many}, norm, 10.0)[0]
    assert few[2] == 30.0 and 17.0 < few[3] < 19.0  # one start: mostly the role's average
    assert lots[2] == 30.0 and lots[3] > 26.0  # forty: mostly his own


def test_usual_takes_most_starts_and_the_latest_on_a_tie() -> None:
    assert roles.usual({"LB": roles.RoleRecord(starts=6, last="2026-11-01"), "RB": roles.RoleRecord(starts=5)}) == "LB"
    tie = {"LB": roles.RoleRecord(starts=3, last="2026-10-01"), "RB": roles.RoleRecord(starts=3, last="2026-11-01")}
    assert roles.usual(tie) == "RB"
    assert roles.usual({}) is None


def test_predicted_names_futbol_fantasy_players_by_their_site_id() -> None:
    from types import SimpleNamespace as P

    rows = [
        ("FWD", [P(ff_id="9")]),
        ("MID", [P(ff_id="lm"), P(ff_id="c1"), P(ff_id="c2"), P(ff_id="rm")]),
        ("DEF", [P(ff_id="lb"), P(ff_id="cb1"), P(ff_id="cb2"), P(ff_id="rb")]),
        ("GK", [P(ff_id="1")]),
    ]
    named = roles.predicted(rows)
    assert named["rb"] == "RB" and named["lm"] == "LM" and named["9"] == "ST" and named["1"] == "GK"


def test_level_of_reads_the_level_each_decisive_action_moves_not_its_all_around_points() -> None:
    timeline = [
        {"minute": 0, "statChanges": [{"stat": "level_score", "statValue": 0.0, "points": 0.0, "totalScore": 35.0}]},
        {"minute": 30, "statChanges": [{"stat": "accurate_pass", "statValue": 2.0, "points": 0.1, "totalScore": 0.2}]},
        {"minute": 64, "statChanges": [{"stat": "goals", "statValue": 1.0, "points": 0.0, "totalScore": 25.0}]},
        {
            "minute": 60,
            "statChanges": [{"stat": "clean_sheet_60", "statValue": 1.0, "points": 10.0, "totalScore": 10.0}],
        },
        {"minute": 80, "statChanges": [{"stat": "red_card", "statValue": 1.0, "points": 0.0, "totalScore": -20.0}]},
    ]
    assert (
        roles.level_of(timeline) == 40.0
    )  # 35 + 25 for the goal - 20 for the red card; passes and a defender's clean sheet are all-around
    assert roles.level_of([]) == 35.0
