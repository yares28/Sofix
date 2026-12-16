from datetime import UTC, datetime
from typing import Any

from app.jobs import match_insights as mi

RATE = {"W": 0.37, "L": 0.37, "U": 0.63, "NW": 0.63, "scored": 0.73, "blank": 0.27, "cs": 0.27, "conceded": 0.73,
        "btts": 0.48, "o25": 0.47, "u25": 0.53}  # fmt: skip


def game(date: str, home: str, away: str, hg: int, ag: int, **figures: float) -> dict[str, Any]:
    side = {key: figures.get(key) for key in mi.CSV_COLUMNS}
    return {
        "season": mi.season_of(date),
        "date": date,
        "H": {"team": home, "goals": hg, **side},
        "A": {"team": away, "goals": ag, **side},
    }


def views(team: str, scores: list[tuple[int, int]]) -> list[mi.View]:
    return [mi.view(game(f"2026-09-{i + 1:02d}", team, "Other", gf, ga), team) for i, (gf, ga) in enumerate(scores)]


def test_csv_rows_become_games_with_both_sides_figures():
    rows = [
        {
            "Date": "16/08/2026",
            "HomeTeam": "Getafe",
            "AwayTeam": "Real Madrid",
            "FTHG": 0,
            "FTAG": 2,
            "HC": 3,
            "AC": 7,
            "HxG": 0.4,
        },
        {"Date": "17/08/26", "HomeTeam": None, "AwayTeam": None, "FTHG": None},  # the file's blank trailing line
    ]
    [g] = mi.results(rows, 2026)
    assert g["date"] == "2026-08-16" and g["H"]["team"] == "Getafe" and g["A"]["goals"] == 2
    assert g["H"]["corners"] == 3 and g["A"]["corners"] == 7 and g["H"]["xg"] == 0.4 and g["A"]["xg"] is None


def test_a_run_shows_only_when_rare_and_says_nothing_twice():
    five_wins = views("Real Madrid", [(1, 1)] + [(2, 0)] * 5)
    facts = {f["t"]: f["f"] for f in mi.form(five_wins, RATE)}
    assert facts["LaLiga wins in a row"] == "5"  # 0.37^5 = 0.7%
    assert "LaLiga games in a row unbeaten" not in facts  # unbeaten in the same five says nothing more
    assert facts["LaLiga clean sheets in a row"] == "5"
    two_wins = views("Real Madrid", [(0, 1), (2, 0), (2, 0)])
    assert not any(f["t"] == "LaLiga wins in a row" for f in mi.form(two_wins, RATE))  # 0.37^2 is ordinary


def test_a_count_in_the_last_ten_needs_a_rare_count():
    w, d, lost = (2, 1), (1, 1), (0, 1)
    seven = views("Real Madrid", [w, w, lost, w, w, d, w, w, lost, w])
    counts = {f["t"]: f["f"] for f in mi.form(seven, RATE)}
    assert counts["wins in their last 10 LaLiga games"] == "7/10"  # 1.7% at LaLiga's 37%
    usual = views("Getafe", [(1, 0), (0, 1)] * 5)
    assert not any("last 10" in f["t"] for f in mi.form(usual, RATE))


def test_home_wins_this_season_only_apply_at_home():
    vs = [mi.view(game(f"2026-09-{i + 1:02d}", "Real Madrid", f"C{i}", 2, 0), "Real Madrid") for i in range(7)]
    vs += [mi.view(game(f"2026-10-{i + 1:02d}", f"C{i}", "Real Madrid", 1, 1), "Real Madrid") for i in range(4)]
    [home] = mi.venue(vs, 2026, RATE)
    assert home["f"] == "7/7" and home["t"] == "home wins this season" and home["at"] == "H"


def test_rank_facts_need_first_or_last_and_far_from_usual():
    tbl = {"corners": {"A": 7.2, "B": 5.0, "C": 4.9, "D": 4.8}, "fouls": {"A": 12.0, "B": 11.9, "C": 11.0, "D": 10.5}}
    facts = mi.ranks(tbl, "A")
    assert [f["t"] for f in facts] == ["corners a game, the most in LaLiga (usual 5.5)"]
    assert facts[0]["k"] == "corners"
    assert mi.ranks(tbl, "B") == []


def test_head_to_head_is_said_from_the_side_it_favours():
    names = {"RM": "Real Madrid", "DEP": "Deportivo"}
    games = [
        game(f"20{y}-01-10", "RM" if y % 2 else "DEP", "DEP" if y % 2 else "RM", *((3, 0) if y % 2 else (0, 2)))
        for y in range(17, 21)
    ]
    facts = mi.between("DEP", "RM", games, RATE, names)
    assert {k: facts[0][k] for k in ("f", "t")} == {
        "f": "4/4",
        "t": "Real Madrid wins against Deportivo in LaLiga since 2016/17",
    }
    assert not any(f["t"].startswith("Real Madrid wins in a row") for f in facts)  # the record already says all four


def test_a_home_run_against_a_club_applies_only_when_that_club_is_at_home():
    names = {"RM": "Real Madrid", "BET": "Real Betis"}
    home = [game(f"20{y}-01-10", "RM", "BET", 1, 1) for y in range(17, 24)]
    away = [game(f"20{y}-03-10", "BET", "RM", 0, 2) for y in range(17, 24)]
    facts = mi.between("BET", "RM", sorted(home + away, key=lambda g: g["date"]), RATE, names)
    run = next(f for f in facts if "home games in a row unbeaten" in f["t"])
    assert run["f"] == "7" and run["home"] == "RM"


def test_a_position_is_steady_only_with_enough_games_leaning_the_same_way():
    assert mi.consistent([0.2] * 7) is None  # seven games are too few
    assert mi.consistent([0.2] * 5 + [-0.3, 0.02, -0.1]) is None  # 5 of 8 lean up: under 70%
    assert mi.consistent([-0.25] * 7 + [0.1]) == -0.25
    assert mi.consistent([0.06] * 10) is None  # steady but under 10%


def start(slug: str, date: str, club: str, opp: str, score: float, pos: str = "DEF") -> dict[str, Any]:
    return {
        "slug": slug,
        "date": date,
        "season": mi.season_of(date),
        "club": club,
        "opp": opp,
        "pos": pos,
        "score": score,
    }


def test_players_far_off_their_usual_against_a_club_in_all_but_one_start():
    rows = [start("rudiger", f"2025-{m:02d}-01", "RMA", "OSA", 50.0) for m in range(1, 11)]
    rows += [start("rudiger", f"2025-0{d}-15", "RMA", "BET", s) for d, s in ((1, 30.0), (2, 35.0), (3, 55.0))]
    rows += [start("old", f"2024-{m:02d}-01", "RMA", "BET", 80.0) for m in range(1, 12)]  # gone before this season
    out = mi.player_edges(rows, 2025, {"rudiger": "Antonio Rüdiger"})
    [p] = out["RMA"]["BET"]
    assert p["name"] == "Antonio Rüdiger" and p["n"] == 3 and p["v"] == 40.0 and p["v"] < p["u"]
    assert "old" not in {q["slug"] for ps in out.get("RMA", {}).values() for q in ps}


def test_an_ordinary_club_has_nothing_to_say():
    now = datetime(2027, 1, 5, tzinfo=UTC)
    history = []
    for i in range(12):
        history.append(game(f"2026-09-{i + 1:02d}", "Getafe", "Sevilla", 1, 1))
        history.append(game(f"2026-10-{i + 1:02d}", "Sevilla", "Getafe", 1 + i % 2, 1))
    block = mi.build(history, [], {}, now)
    assert block["season"] == "2026/27" and block["since"] == "2025/26"
    assert set(block["clubs"]) == {"GET", "SEV"}
    assert not any("wins this season" in f["t"] for f in block["clubs"]["GET"])
    assert all(f["f"] and f["t"] and "w" in f for fs in block["clubs"].values() for f in fs)
