from datetime import UTC, datetime
from types import SimpleNamespace

import pytest

from app.sorare import foreign_coverage as f
from app.sorare.client import SorareError

NOW = datetime(2026, 10, 21, tzinfo=UTC)


def test_european_cold_start_uses_exact_36_main_stage_clubs_and_reuses_shared_squads(monkeypatch):
    clubs = [f"main-{i}" for i in range(36)]
    calls = []

    def squad(client, club, fixture, strict=False, ahead=None):
        calls.append(club)
        return [{"slug": club, "position": "Defender", "activeClub": {"slug": club}, "plan": [{"id": "selected"}]}]

    monkeypatch.setattr(f.sync, "_squad", squad)
    client = SimpleNamespace(query=lambda *args: pytest.fail("European competition teams also include qualifiers"))
    shared = {}
    for code in ("CL", "EL"):
        index = f.collect_index(client, code, "gw", NOW, clubs=clubs, squads=shared)
        assert index["complete"] and len(index["clubs"]) == 36
        assert len(f.rows(index)) == 36 and f.rows(index)[0]["player"]["plan"][0]["id"] == "selected"
    assert len(calls) == 36
    kept = f.compact_index(index)
    assert len(f.rows(kept)) == 36 and all(
        not row["player"]["plan"] and row["projection"] is None for row in f.rows(kept)
    )
    bad = f.collect_index(client, "CL", "gw", NOW, clubs=clubs[:-1])
    assert bad["complete"] is False


@pytest.mark.parametrize("code,size", [("PL", 20), ("BL1", 18), ("FL1", 18)])
def test_cold_start_covers_every_club_and_deduplicates_transfers(monkeypatch, code, size):
    clubs = [{"slug": f"club-{i}"} for i in range(size)]
    client = SimpleNamespace(query=lambda *args: {"football": {"competition": {"teams": {"nodes": clubs}}}})

    def squad(client, club, fixture, strict=False, ahead=None):
        assert strict
        return [
            {
                "slug": "transfer" if club in ("club-0", "club-1") else club,
                "displayName": club,
                "activeClub": {"slug": "club-1" if club == "club-0" else club},
                "position": "Defender",
                "average": 0,
                "plan": [],
            }
        ]

    monkeypatch.setattr(f.sync, "_squad", squad)
    index = f.collect_index(client, code, "selected-gw", NOW)
    assert index["complete"] and len(index["clubs"]) == size
    assert len(f.rows(index)) == size - 1
    assert next(p for p in f.rows(index) if p["slug"] == "transfer")["player"]["activeClub"]["slug"] == "club-1"


def test_partial_failure_keeps_identity_but_expires_old_game_and_projection(monkeypatch):
    clubs = [{"slug": f"club-{i}"} for i in range(20)]
    client = SimpleNamespace(query=lambda *args: {"football": {"competition": {"teams": {"nodes": clubs}}}})
    old = {
        "clubs": {
            "club-0": [
                {
                    "slug": "old",
                    "player": {
                        "slug": "old",
                        "activeClub": {"slug": "club-0"},
                        "plan": [{"id": "old-gw"}],
                        "nextClassicFixtureProjectedScore": 70,
                        "nextClassicFixturePlayingStatusOdds": {"starterOddsBasisPoints": 10000},
                    },
                    "projection": 70,
                }
            ]
        }
    }

    def squad(client, club, fixture, strict=False, ahead=None):
        if club == "club-0":
            raise SorareError("unavailable")
        return [{"slug": club, "activeClub": {"slug": club}, "position": "Defender"}]

    monkeypatch.setattr(f.sync, "_squad", squad)
    index = f.collect_index(client, "PL", "new-gw", NOW, old)
    player = next(p for p in f.rows(index) if p["slug"] == "old")
    assert not index["complete"] and len(index["clubs"]) == 20
    assert player["player"]["plan"] == [] and player["projection"] is None
    assert player["player"]["nextClassicFixturePlayingStatusOdds"] is None


def test_strict_squad_rejects_truncated_pagination():
    page = {"nodes": [{"slug": "one"}], "pageInfo": {"hasNextPage": True, "endCursor": None}}
    client = SimpleNamespace(query=lambda *args: {"football": {"club": {"activePlayers": page}}})
    with pytest.raises((ValueError, SorareError), match="cursor|page"):
        f.sync._squad(client, "club", "gw", strict=True)


def test_unknown_football_role_keeps_identity_without_inventing_role_or_forecast(monkeypatch):
    clubs = [f"club-{i}" for i in range(36)]
    monkeypatch.setattr(
        f.sync,
        "_squad",
        lambda client, club, fixture, strict, ahead=None: [
            {"slug": club, "position": "Unknown", "activeClub": {"slug": club}}
        ],
    )
    result = f.collect_index(None, "EL", "gw", NOW, clubs=clubs)
    assert result["complete"] and len(f.rows(result)) == 36
    assert all(p["pos"] == "UNK" and p["projection"] is None for p in f.rows(result))


def test_blocks_keep_player_details_small_and_forecasts_bound_to_their_own_week():
    market = {
        "PL": {
            "competition": "PL",
            "weekId": "22",
            "market": [
                {"slug": f"player-{i}", "name": str(i), "club": "Arsenal", "pic": "", "pos": "DEF", "x": 0}
                for i in range(619)
            ],
        }
    }
    blocks = f.blocks(market)
    assert blocks["players:PL"]["weekId"] == "22"
    directory = blocks["player_index"]["players"]
    assert len(directory) == 619 and directory[0]["league"] == "PL"
    assert directory[0]["pos"] == "DEF"
    shard = blocks[f"players:PL:{sum(map(ord, 'player-0')) % 16:x}"]
    assert shard["market"][0]["x"] == 0 and shard["weekId"] == "22"
    assert max(len(b["market"]) for k, b in blocks.items() if k.startswith("players:PL:")) < 60
    assert sum(len(b["market"]) for k, b in blocks.items() if k.startswith("players:PL:")) == 619


def test_a_european_player_is_drawn_as_his_real_card_where_one_is_known_not_his_photo():
    photo = "https://assets.sorare.com/playerpicture/a/picture/trimmed-1.png"
    card = "https://assets.sorare.com/card/c/picture/tinified-1.png"
    row = {"slug": "daniel-olmo-carvajal", "name": "Dani Olmo", "club": "Barcelona", "pic": photo, "pos": "MID"}
    other = {**row, "slug": "someone-else"}
    blocks = f.blocks({"CL": {"competition": "CL", "market": [row, other]}}, art={"daniel-olmo-carvajal": card})
    found = {p["slug"]: p["pic"] for b in blocks.values() for p in b.get("market") or []}
    assert found == {"daniel-olmo-carvajal": card, "someone-else": photo}  # his page and Squads read these
    assert {p["slug"]: p["pic"] for p in blocks["player_index"]["players"]}["daniel-olmo-carvajal"] == card


def test_squad_coaches_are_not_indexed_as_unknown_position_players(monkeypatch):
    clubs = [{"slug": f"club-{i}"} for i in range(20)]
    client = SimpleNamespace(query=lambda *args: {"football": {"competition": {"teams": {"nodes": clubs}}}})

    def squad(client, club, fixture, strict=False, ahead=None):
        return [
            {"slug": club, "position": "Defender", "activeClub": {"slug": club}},
            {"slug": club + "-coach", "position": "Coach", "activeClub": {"slug": club}},
        ]

    monkeypatch.setattr(f.sync, "_squad", squad)
    index = f.collect_index(client, "PL", "gw", NOW)
    assert index["complete"]
    assert len(f.rows(index)) == 20
    assert all(row["pos"] == "DEF" for row in f.rows(index))


def test_a_squad_asks_for_the_week_after_too_and_the_kept_index_leaves_it_out():
    asked = []

    def query(text, variables):
        asked.append((text, variables))
        page = {"nodes": [{"slug": "one", "plan": [], "a0": [{"id": "next"}]}], "pageInfo": {"hasNextPage": False}}
        return {"football": {"club": {"activePlayers": page}}}

    players = f.sync._squad(SimpleNamespace(query=query), "club", "gw-29", ahead="gw-30")
    text, variables = asked[0]
    assert "$plan:String!" in text and "$a0:String!" in text and "a0: anyGamesForFixture(so5FixtureSlug: $a0)" in text
    assert "code styleGuideColor" in text  # the opponent's three letters and colour, for a crest Sorare does not have
    assert (variables["plan"], variables["a0"]) == ("gw-29", "gw-30")
    assert players[0]["a0"] == [{"id": "next"}]
    f.sync._squad(SimpleNamespace(query=query), "club", "gw-29")
    assert "$a0" not in asked[-1][0] and "a0" not in asked[-1][1]

    index = {
        "competition": "PL",
        "clubs": {"club": [{"slug": "one", "player": {"slug": "one", "plan": [1], "a0": [2]}}]},
    }
    kept = f.stored(index)
    assert kept["clubs"]["club"][0]["player"] == {"slug": "one", "plan": [1]}
    assert index["clubs"]["club"][0]["player"]["a0"] == [2]  # the run itself still has it


def test_a_league_too_big_for_one_block_is_read_from_its_16_shards():
    # 21 Nov 2026: the Champions League block passed 1.6 MB and every refresh's Sorare step failed on it.
    big = {"competition": "CL", "market": [{"slug": f"p{i}", "pad": "x" * 2_000} for i in range(1_000)]}
    out = f.blocks({"CL": big})
    head = out["players:CL"]
    assert head["market"] == [] and head["shards"] == "0123456789abcdef" and head["competition"] == "CL"
    pieces = [p["slug"] for b in "0123456789abcdef" for p in out[f"players:CL:{b}"]["market"]]
    assert sorted(pieces) == sorted(p["slug"] for p in big["market"])
    small = f.blocks({"PL": {"competition": "PL", "market": [{"slug": "a"}]}})
    assert small["players:PL"]["market"] == [{"slug": "a"}] and "shards" not in small["players:PL"]
