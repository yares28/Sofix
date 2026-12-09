"""The score-timeline store (plans/score-timelines.md Step 0)."""

from __future__ import annotations

import copy
import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from app.jobs import timelines

FIX = json.loads((Path(__file__).parent / "fixtures" / "timeline_bellingham.json").read_text("utf-8"))
NOW = datetime(2026, 12, 8, 12, tzinfo=UTC)  # two days after Athletic v Real Madrid


class Sorare:
    """Answers the roster and the aliased timeline question from Bellingham's real game (6 Dec 2026); Courtois's is empty."""

    def __init__(self, roster: dict[str, Any] | None = None) -> None:
        self.roster = roster or FIX["roster"]
        self.calls: list[tuple[str, dict[str, Any]]] = []

    def query(self, text: str, variables: dict[str, Any] | None = None) -> dict[str, Any]:
        variables = variables or {}
        self.calls.append((text, variables))
        if "playerGameScores" in text:
            return {"anyGame": self.roster}
        return {
            "anyGame": {
                alias: FIX["bellingham"] if slug == "jude-bellingham" else {"scoreTimeline": []}
                for alias, slug in variables.items()
                if alias != "id"
            }
        }


def game(day: str, gid: str) -> dict[str, Any]:
    return {**FIX["game"], "id": gid, "date": f"{day}T15:15:00Z"}


def test_a_game_keeps_every_checkpoint_and_an_empty_timeline_stays_empty() -> None:
    sorare = Sorare()
    row = timelines.read_game(sorare, FIX["game"], "laliga-es", NOW)

    bellingham = row["players"]["jude-bellingham"]
    assert bellingham["team"] == "real-madrid-madrid" and bellingham["started"] and bellingham["mins"] == 90
    assert bellingham["score"] == 44.4 and bellingham["pos"] == "MID"
    assert [point["minute"] for point in bellingham["tl"]] == [0, 15, 30, 45, 60, 75, 90]
    assert bellingham["tl"][3]["score"] == 39.5  # half-time, as read live on 6 Dec
    assert bellingham["tl"][0]["statChanges"][0] == {
        "stat": "level_score",
        "statValue": 0.0,
        "points": 0.0,
        "totalScore": 35.0,
    }
    assert row["players"]["thibaut-courtois"]["tl"] == []  # not recorded: kept empty, never zero points
    assert "trent-alexander-arnold" not in row["players"]  # on the bench all game
    assert row["xi"]["home"]["start"][0] == ["unai-simon-mendibil"] and row["xi"]["away"]["start"][-1] == [
        "vinicius-jose-paixao-de-oliveira-junior"
    ]
    assert row["comp"] == "laliga-es" and row["rechecked"] is False

    asked = [variables for text, variables in sorare.calls if "scoreTimeline" in text]
    assert len(asked) == 1 and set(asked[0].values()) == {FIX["game"]["id"], "jude-bellingham", "thibaut-courtois"}


def test_the_timeline_question_takes_each_player_as_a_variable() -> None:
    text = timelines.timeline_query(2)
    assert "$p0:String!" in text and "$p1:String!" in text
    assert "p1: playerGameScore(playerSlug:$p1)" in text and "points" in text


def test_due_reads_settled_games_oldest_first_and_rechecks_after_a_week() -> None:
    stored = {
        "c": {"id": "c", "date": "2026-09-20T15:15:00Z", "rechecked": False},
        "d": {"id": "d", "date": "2026-12-03T15:15:00Z", "rechecked": False},
        "e": {"id": "e", "date": "2026-09-10T15:15:00Z", "rechecked": True},
    }
    games = [
        ("laliga-es", game("2026-12-08", "fresh")),  # under 26 hours old
        ("laliga-es", game("2026-12-06", "b")),  # 44 hours old
        ("bundesliga-de", game("2026-09-07", "a")),
        ("laliga-es", game("2026-09-20", "c")),
        ("laliga-es", game("2026-12-03", "d")),
        ("laliga-es", game("2026-09-10", "e")),
    ]
    assert [(g["id"], kind) for _, g, kind in timelines.due(games, stored, NOW)] == [
        ("a", "new"),
        ("c", "recheck"),
        ("b", "new"),
    ]


def test_a_recheck_with_the_same_scores_asks_for_no_timeline() -> None:
    row = timelines.read_game(Sorare(), FIX["game"], "laliga-es", NOW)
    sorare = Sorare()
    again = timelines.recheck(sorare, row, NOW)
    assert again["rechecked"] is True and again["players"] == row["players"]
    assert len(sorare.calls) == 1

    changed = copy.deepcopy(FIX["roster"])
    changed["playerGameScores"][0]["score"] += 2.5
    sorare = Sorare(changed)
    again = timelines.recheck(sorare, row, NOW)
    assert again["rechecked"] is True and len(sorare.calls) == 2


def test_run_keeps_one_file_a_month_and_goes_on_where_it_stopped(tmp_path: Path) -> None:
    games = [("laliga-es", FIX["game"]), ("laliga-es", game("2026-11-29", "Game:older"))]
    result = timelines.run(Sorare(), games, tmp_path, NOW)
    assert result["read"] == 2 and sorted(result["months"]) == ["laliga-es/2026-11", "laliga-es/2026-12"]
    kept = timelines.load(tmp_path)
    assert set(kept) == {FIX["game"]["id"], "Game:older"}
    assert kept[FIX["game"]["id"]]["players"]["jude-bellingham"]["tl"][-1]["score"] == 44.4

    sorare = Sorare()
    assert timelines.run(sorare, games, tmp_path, NOW)["read"] == 0 and sorare.calls == []

    index = timelines.index(kept)
    assert index["games"] == 2 and index["newest"] == FIX["game"]["date"]
    assert index["competitions"]["laliga-es"] == {
        "games": 2,
        "newest": FIX["game"]["date"],
        "players": 4,
        "recorded": 2,
    }


def test_set_pieces_are_kept_and_games_read_before_them_are_filled_once(tmp_path: Path) -> None:
    roster = copy.deepcopy(FIX["roster"])
    for score in roster["playerGameScores"]:
        if score["anyPlayer"]["slug"] == "jude-bellingham":
            score["anyPlayerGameStats"] |= {"cornerTaken": 3, "setPieceTaken": 5}
    row = timelines.read_game(Sorare(roster), FIX["game"], "laliga-es", NOW)
    assert row["sp"] is True and row["players"]["jude-bellingham"]["sp"] == {"corners": 3, "setPieces": 5}
    assert "sp" not in row["players"]["thibaut-courtois"]

    old = copy.deepcopy(row)
    del old["sp"]
    for player in old["players"].values():
        player.pop("sp", None)
    rows = {old["id"]: old}
    sorare = Sorare(roster)
    months = timelines.fill_set_pieces(sorare, tmp_path, rows, {"real-madrid-madrid"})
    assert months == {"laliga-es/2026-12"} and len(sorare.calls) == 1
    kept = timelines.load(tmp_path)[old["id"]]
    assert kept["sp"] is True and kept["players"]["jude-bellingham"]["sp"]["corners"] == 3
    assert kept["players"]["jude-bellingham"]["tl"] == old["players"]["jude-bellingham"]["tl"]

    again = Sorare(roster)
    assert timelines.fill_set_pieces(again, tmp_path, timelines.load(tmp_path), {"real-madrid-madrid"}) == set()
    assert again.calls == []
    assert (
        timelines.fill_set_pieces(again, tmp_path, {old["id"]: old}, {"getafe-getafe-madrid"}) == set()
    )  # not that club's
    assert again.calls == []
