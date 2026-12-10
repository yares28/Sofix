from datetime import UTC, datetime

from app.sorare import game_preview

NOW = datetime(2026, 12, 10, tzinfo=UTC)
KICKOFF = "2026-12-11T20:00:00Z"


def _player(slug: str, starts: int, off: dict[str, int] | None = None) -> dict[str, object]:
    return {"slug": slug, "starts": starts, "role": "ST", "off": off, "name": slug.title(), "pic": None}


def test_each_side_gets_who_the_game_suits_its_penalty_taker_and_who_usually_goes_off_early():
    grid = {
        "teams": [
            {"code": "ELC", "cells": [
                {"venue": "H", "status": "scheduled", "kickoff_utc": KICKOFF, "opponent_code": "SEV"},
                {"venue": "H", "status": "finished", "kickoff_utc": "2026-12-01T20:00:00Z", "opponent_code": "GET"},
                [{"venue": "H", "status": "scheduled", "kickoff_utc": "2027-02-01T20:00:00Z", "opponent_code": "RMA"}],
            ]},
            {"code": "SEV", "cells": [{"venue": "A", "status": "scheduled", "kickoff_utc": KICKOFF, "opponent_code": "ELC"}]},
        ]
    }  # fmt: skip
    fixtures = game_preview.games(grid, NOW)
    assert fixtures == [("ELC", "SEV", KICKOFF)]  # played and far-off games are left out, each game once
    elche = {
        "coach": {
            "players": [
                _player("valera", 11, {"n": 5, "median": 69}),  # off in 5 of 11: not usually
                _player("sangare", 10, {"n": 8, "median": 68}),
                _player("nino", 9, {"n": 7, "median": 80}),  # usually off, but late
                _player("cameo", 3, {"n": 3, "median": 50}),  # not a regular
                _player("chust", 12),
            ]
        },
        "page": {"comps": {"L": {"setPieces": {"takers": [{"slug": "buonanotte", "pens": 1, "pensIn": 1}, {"slug": "lemar", "pens": 0}]}}}, "people": {"buonanotte": {"name": "Facundo Buonanotte"}}},
    }  # fmt: skip
    ahead = {
        "valera": [[KICKOFF, "laliga-es", "H", "Sevilla", 51.6]],
        "chust": [
            [KICKOFF, "laliga-es", "H", "Sevilla", 52.4],
            ["2026-12-20T20:00:00Z", "laliga-es", "A", "Betis", 70.0],
        ],
        "cameo": [[KICKOFF, "laliga-es", "H", "Sevilla", 90.0]],
    }
    market = [{"slug": "valera", "name": "Germán Valera", "pic": "valera.png"}]
    block = game_preview.build(fixtures, {"ELC": elche}, ahead, market, NOW)
    elc = block["games"]["ELC-SEV"]["sides"]["ELC"]
    assert [(s["name"], s["xs"]) for s in elc["suits"]] == [("Chust", 52), ("Germán Valera", 52)]
    assert elc["suits"][1]["pic"] == "valera.png"
    assert elc["pen"] == {"slug": "buonanotte", "name": "Facundo Buonanotte", "pic": None, "pens": 1, "scored": 1}
    assert [(p["slug"], p["off"], p["of"], p["starts"]) for p in elc["early"]] == [("sangare", 68, 8, 10)]
    assert "SEV" not in block["games"]["ELC-SEV"]["sides"]  # no block for Sevilla: no side, never a guess
