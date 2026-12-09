from datetime import UTC, datetime
from typing import Any

from app.sorare import role_points

GET, SEV, BET = (
    ("getafe-getafe-madrid", "Getafe CF"),
    ("sevilla-sevilla-1890", "Sevilla FC"),
    ("real-betis-sevilla", "Real Betis"),
)
NOW = datetime(2026, 12, 9, tzinfo=UTC)


def _player(team: str, mins: int, points: float, *, started: bool = True) -> dict[str, Any]:
    timeline = [
        {"minute": 0, "statChanges": []},
        {
            "minute": mins,
            "statChanges": [
                {"stat": "accurate_pass", "statValue": 10, "totalScore": points},
                {"stat": "level_score", "statValue": 1, "totalScore": 60.0},  # a goal: decisive, left out
                {"stat": "clean_sheet_60", "statValue": 1, "totalScore": 10.0},  # left out too
            ],
        },
    ]
    return {"team": team, "pos": "DEF", "started": started, "mins": mins, "score": 40.0, "tl": timeline}


def _game(
    home: tuple[str, str],
    away: tuple[str, str],
    date: str,
    players: dict[str, dict[str, Any]],
    *,
    comp: str = "laliga-es",
    lines: bool = True,
) -> dict[str, Any]:
    def xi(club: str) -> dict[str, Any]:
        mine = [s for s, p in players.items() if p["team"] == club and p["started"]]
        # a keeper, a back four (its ends are full-backs), then a striker
        return {"available": lines, "start": [mine[:1], mine[1:5], mine[5:]]}

    return {
        "date": f"{date}T19:00:00Z",
        "comp": comp,
        "home": {"slug": home[0], "name": home[1]},
        "away": {"slug": away[0], "name": away[1]},
        "xi": {"home": xi(home[0]), "away": xi(away[0])},
        "players": players,
    }


def _side(club: str, prefix: str, right_back: float, *, mins: int = 90) -> dict[str, dict[str, Any]]:
    out = {f"{prefix}-{i}": _player(club, 90, 20.0) for i in range(6)}
    out[f"{prefix}-1"] = _player(club, mins, right_back)  # the back four's first: the right-back
    return out


def test_a_club_gives_away_what_the_role_scored_against_it_a_90_pulled_towards_the_league() -> None:
    rows = {
        # Getafe's right-back scores 50 a 90 at Sevilla's; Sevilla's scores 10 against Getafe
        "a": _game(GET, SEV, "2026-10-01", {**_side(GET[0], "g", 50.0), **_side(SEV[0], "s", 10.0)}),
        # in 45 minutes a right-back is left out (under an hour); Betis's one scores 30 at Getafe's
        "b": _game(BET, GET, "2026-10-08", {**_side(BET[0], "b", 30.0), **_side(GET[0], "h", 15.0, mins=45)}),
        "cup": _game(
            GET, SEV, "2026-10-15", {**_side(GET[0], "c", 99.0), **_side(SEV[0], "d", 99.0)}, comp="copa-del-rey"
        ),
        "last season": _game(GET, SEV, "2026-05-01", {**_side(GET[0], "e", 99.0), **_side(SEV[0], "f", 99.0)}),
        "no lines": _game(
            GET, SEV, "2026-10-22", {**_side(GET[0], "x", 99.0), **_side(SEV[0], "y", 99.0)}, lines=False
        ),
    }
    out = role_points.build(rows, NOW)
    assert out["season"] == "2026-07-01" and out["games"] == 2
    fb = out["roles"]["fb"]
    # the league's full-backs over an hour: right-backs 50, 10 and 30, and four left-backs on 20
    norm = (50 + 10 + 30 + 20 * 4) / 7
    assert fb["norm"] == round(norm, 1)
    pull = role_points.PULL
    # given away by Sevilla: Getafe's right-back's 50 and left-back's 20
    assert fb["clubs"]["SEV"] == [round((50 + 20 + pull * norm) / (2 + pull), 1), 2]
    # by Getafe: Sevilla's 10 and 20, and Betis's 30 and 20
    assert fb["clubs"]["GET"] == [round((10 + 20 + 30 + 20 + pull * norm) / (4 + pull), 1), 4]
    # by Betis: only Getafe's left-back played an hour
    assert fb["clubs"]["BET"] == [round((20 + pull * norm) / (1 + pull), 1), 1]
    assert set(out["roles"]) == set(role_points.GROUPS)


def test_the_board_carries_the_opponents_figures_on_games_still_to_come(monkeypatch) -> None:
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool

    import app.models  # noqa: F401  (register tables)
    from app.db import Base
    from app.jobs.seed_and_sync import sync
    from app.services import fixture_grid

    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine)
    fcb = {"id": 81, "tla": "FCB", "name": "FC Barcelona", "crest": None}
    rma = {"id": 86, "tla": "RMA", "name": "Real Madrid CF", "crest": None}

    def match(i: int, when: str, status: str, home: dict, away: dict, score: tuple) -> dict:
        return {
            "id": i,
            "utcDate": when,
            "status": status,
            "matchday": i,
            "homeTeam": home,
            "awayTeam": away,
            "season": {"startDate": "2099-08-13"},
            "score": {"fullTime": {"home": score[0], "away": score[1]}},
        }

    sync(
        {
            "matches": [
                match(1, "2099-08-15T19:00:00Z", "FINISHED", fcb, rma, (1, 0)),
                match(2, "2099-08-22T19:00:00Z", "TIMED", rma, fcb, (None, None)),
            ]
        },
        session_factory=factory,
    )
    given = {
        "fb": {"norm": 12.0, "clubs": {"RMA": [9.5, 10], "FCB": [14.2, 10]}},
        "st": {"norm": 5.0, "clubs": {"FCB": [6.1, 9]}},
    }
    monkeypatch.setattr(fixture_grid.role_points, "load", lambda: given)
    grid = fixture_grid.build_fixture_grid(factory())
    assert grid is not None
    cells = {t.code: [c for col in t.cells for c in col] for t in grid.teams}
    played, coming = cells["FCB"]
    assert played.points is None  # history: nothing rates a played game
    assert coming.points == {"fb": 9.5}  # Barcelona at Real Madrid: what Real Madrid give away
    assert cells["RMA"][1].points == {"fb": 14.2, "st": 6.1}
    assert grid.lens_scales.points is not None and set(grid.lens_scales.points) == {"fb", "st"}
    assert grid.lenses is not None and grid.lenses[-2:] == ["pts_st", "pts_fb"]
