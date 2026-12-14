"""The Stats page's chart model: windows, missing versus zero, who is who, and when Sorare is asked again."""

from __future__ import annotations

import re
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy.orm import Session

from app.models import ReadModel
from app.sorare import stat_charts
from app.sorare.client import SorareError
from tests.test_pipeline import db  # noqa: F401  (fixture)

NOW = datetime(2026, 10, 26, 12, tzinfo=UTC)
PEOPLE = {
    "fwd": {
        "name": "Forward",
        "club": "Getafe",
        "crest": None,
        "league": "laliga-es",
        "card": "https://assets.sorare.com/card/f.png",
    },
    "mid": {"name": "Midfielder", "club": "Arsenal", "crest": None, "league": "premier-league-gb-eng", "card": None},
}


def start(
    slug: str, day: str, pos: str, score: float, stats: dict[str, float], mins: int = 90, started: bool = True
) -> dict[str, Any]:
    return {
        "date": f"{day}T19:00:00Z",
        "home": {"slug": "getafe", "name": "Getafe CF"},
        "away": {"slug": "", "name": "Real Betis"},
        "players": {
            slug: {
                "pos": pos,
                "team": "getafe",
                "played": True,
                "started": started,
                "score": score,
                "mins": mins,
                "level": 30.0,
                "stats": {k: [v, 1.0] for k, v in stats.items()},
            }
        },
    }


def history() -> list[dict[str, Any]]:
    """A forward with 45 starts (5 this season, scoring 1 goal each), a midfielder with 6, a defender with 4."""
    games = []
    first = datetime(2025, 8, 1)
    for i in range(40):  # last season: no goals, 2 dribbles a start
        games.append(
            start("fwd", (first + timedelta(days=7 * i)).date().isoformat(), "FWD", 40.0, {"won_contest": 2.0})
        )
    for i in range(5):  # this season: a goal a start
        day = (datetime(2026, 8, 20) + timedelta(days=7 * i)).date().isoformat()
        games.append(start("fwd", day, "FWD", 60.0, {"goals": 1.0, "won_contest": 2.0}))
    for i in range(6):
        day = (datetime(2026, 8, 20) + timedelta(days=7 * i)).date().isoformat()
        games.append(start("mid", day, "MID", 50.0, {"poss_won": 4.0, "accurate_pass": 40.0}))
    for i in range(4):
        games.append(start("def", f"2026-09-0{i + 1}", "DEF", 45.0, {"won_tackle": 3.0}))
    return games


def test_windows_hold_this_season_and_the_last_5_10_40_games() -> None:
    model = stat_charts.build(history(), PEOPLE, NOW)
    fwd = next(p for p in model["players"] if p["slug"] == "fwd")
    goals = model["keys"].index("goals")
    w = fwd["windows"]
    assert (w["cur"]["starts"], w["cur"]["bench"], w["cur"]["mins"]) == (5, 0, 450)
    assert (w["cur"]["avg"], w["cur"]["values"][goals]) == (60.0, 1.0)
    assert (w["l5"]["starts"], w["l5"]["values"][goals]) == (5, 1.0)
    assert (w["l10"]["starts"], w["l10"]["avg"], w["l10"]["values"][goals]) == (10, 50.0, 0.5)
    assert (w["l40"]["starts"], w["l40"]["values"][goals]) == (40, 0.12)


def test_a_substitute_is_charted_per_90_over_every_minute_he_played() -> None:
    games = history()
    for i in range(20):  # 20 spells of 30 minutes, one duel each: 3 a 90, and no start
        day = (datetime(2026, 8, 20) + timedelta(days=2 * i)).date().isoformat()
        games.append(start("sub", day, "MID", 41.0, {"duel_won": 1.0}, mins=30, started=False))
    people = {**PEOPLE, "sub": {**PEOPLE["fwd"], "name": "Substitute"}}
    assert "sub" in stat_charts.wanted(games)
    model = stat_charts.build(games, people, NOW)
    w = next(p for p in model["players"] if p["slug"] == "sub")["windows"]
    assert (w["cur"]["starts"], w["cur"]["bench"], w["cur"]["mins"], w["cur"]["avg"]) == (0, 20, 600, 41.0)
    assert w["cur"]["values"][model["keys"].index("duel_won")] == 3.0
    assert w["l5"] is None  # 150 of 450 minutes: under half says too little
    assert w["l40"]["mins"] == 600


def test_a_clean_sheet_is_counted_per_start_never_per_90() -> None:
    games = [
        start("gk", f"2026-09-{i + 1:02d}", "GK", 50.0, {"clean_sheet_60": float(i % 2)}, mins=75) for i in range(6)
    ]
    games.append(start("gk", "2026-09-08", "GK", 35.0, {"saves": 1.0}, mins=20, started=False))
    model = stat_charts.build(games, {"gk": PEOPLE["fwd"]}, NOW)
    assert model["players"][0]["windows"]["cur"]["values"][model["keys"].index("clean_sheet_60")] == 0.5


def test_an_action_off_a_positions_sheet_is_missing_not_zero() -> None:
    model = stat_charts.build(history(), PEOPLE, NOW)
    fwd = next(p for p in model["players"] if p["slug"] == "fwd")
    mid = next(p for p in model["players"] if p["slug"] == "mid")
    keys = model["keys"]
    assert fwd["windows"]["l10"]["values"][keys.index("poss_won")] is None  # no forward has it
    assert mid["windows"]["l10"]["values"][keys.index("poss_won")] == 4.0
    assert mid["windows"]["l10"]["values"][keys.index("goals")] is None  # no midfielder scored here
    assert "poss_won" in model["onSheet"]["MID"] and "poss_won" not in model["onSheet"]["FWD"]


def test_too_few_minutes_or_unknown_people_are_left_out() -> None:
    model = stat_charts.build(history(), PEOPLE, NOW)
    assert {p["slug"] for p in model["players"]} == {"fwd", "mid"}  # def has 360 minutes
    assert stat_charts.wanted(history()) == ["fwd", "mid"]
    no_league = stat_charts.build(history(), {"fwd": {**PEOPLE["fwd"], "league": "saudi-pro-league"}}, NOW)
    assert no_league["players"] == []


def test_season_window_needs_three_full_games_this_season() -> None:
    games = [g for g in history() if not (g["date"] >= "2026-07" and "fwd" in g["players"])]
    games += [start("fwd", "2026-09-01", "FWD", 70.0, {"goals": 2.0}), start("fwd", "2026-09-08", "FWD", 70.0, {})]
    fwd = next(p for p in stat_charts.build(games, PEOPLE, NOW)["players"] if p["slug"] == "fwd")
    assert fwd["windows"]["cur"] is None
    assert fwd["windows"]["l5"]["starts"] == 5


def test_people_query_checks_slugs_and_reads_the_answer() -> None:
    query = stat_charts.people_query(["bukayo-saka"], 2026)
    assert 'players(slugs: ["bukayo-saka"])' in query and "seasonStartYears: [2026]" in query
    with pytest.raises(ValueError):
        stat_charts.people_query(['x") { id } evil: anyPlayer(slug: "y'], 2026)
    answer = {
        "players": [
            {
                "slug": "bukayo-saka",
                "displayName": "Bukayo Saka",
                "activeClub": {
                    "name": "Arsenal FC",
                    "shortName": "Arsenal",
                    "pictureUrl": "https://assets.sorare.com/team/a.png",
                    "domesticLeague": {"slug": "premier-league-gb-eng"},
                },
            },
            None,
        ],
        "football": {"c0": {"nodes": [{"pictureUrl": "https://evil.example/x.png"}]}, "c1": {"nodes": []}},
    }
    people = stat_charts.read_people(answer, ["bukayo-saka", "nobody"])
    assert people == {
        "bukayo-saka": {
            "name": "Bukayo Saka",
            "club": "Arsenal",
            "crest": "https://assets.sorare.com/team/a.png",
            "league": "premier-league-gb-eng",
            "card": None,
        }
    }


def test_people_query_has_no_repeated_root_field() -> None:
    """Sorare refuses a root field asked twice ("Duplicated root field: anyPlayer", 10 Nov 2026): the chart went empty."""
    query = stat_charts.people_query(["a-b", "c-d", "e-f"], 2026)
    roots = re.findall(r"(?:^query \{ |\} )(\w+)\(", query)
    assert query.count("players(slugs:") == 1 and "anyPlayer(" not in query, roots


class FakeClient:
    """Answers as Sorare does, including its refusal of a root field asked twice."""

    def __init__(self, fail: bool = False) -> None:
        self.asked: list[str] = []
        self.fail = fail

    def query(self, query: str, variables: dict[str, Any] | None = None) -> dict[str, Any]:
        self.asked.append(query)
        if self.fail or query.count("anyPlayer(") > 1:
            raise SorareError("Duplicated root field: anyPlayer")
        slugs = re.findall(r'"([a-z0-9-]+)"', query[query.index("players(slugs:") : query.index("])")])
        card = [] if "[2026]" in query else [{"pictureUrl": "https://assets.sorare.com/card/old.png"}]
        club = {"shortName": "Getafe", "domesticLeague": {"slug": "laliga-es"}}
        return {
            "players": [{"slug": s, "displayName": "Someone", "activeClub": club} for s in reversed(slugs)],
            "football": {f"c{i}": {"nodes": card} for i in range(len(slugs))},
        }


def test_people_are_asked_once_a_week_and_fall_back_to_last_seasons_card(db: Session) -> None:  # noqa: F811
    client = FakeClient()
    people = stat_charts.refresh_people(db, client, NOW, ["fwd"])  # type: ignore[arg-type]
    assert people["fwd"]["card"] == "https://assets.sorare.com/card/old.png"
    assert len(client.asked) == 2  # this season's card, then last season's
    stat_charts.refresh_people(db, client, NOW + timedelta(days=6), ["fwd"])  # type: ignore[arg-type]
    assert len(client.asked) == 2
    stat_charts.refresh_people(db, client, NOW + timedelta(days=8), ["fwd"])  # type: ignore[arg-type]
    assert len(client.asked) == 4


def test_publish_writes_the_chart_model(db: Session) -> None:  # noqa: F811
    model = stat_charts.publish(db, FakeClient(), history(), NOW)  # type: ignore[arg-type]
    db.commit()
    row = db.get(ReadModel, stat_charts.KEY)
    assert row is not None and row.payload == model
    assert [p["slug"] for p in model["players"]] == ["fwd", "mid"]


def test_a_failed_lookup_keeps_the_last_chart(db: Session) -> None:  # noqa: F811
    """A Sorare refusal must not publish an empty chart over a good one (10 Nov 2026: "Who sticks out" showed nothing)."""
    good = stat_charts.publish(db, FakeClient(), history(), NOW)  # type: ignore[arg-type]
    db.commit()
    db.delete(db.get(ReadModel, stat_charts.PEOPLE_KEY))
    db.commit()
    stat_charts.publish(db, FakeClient(fail=True), history(), NOW + timedelta(days=8))  # type: ignore[arg-type]
    db.commit()
    row = db.get(ReadModel, stat_charts.KEY)
    assert row is not None and row.payload == good and good["players"]
