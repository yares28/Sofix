"""The player desk: profiles, card positions scored by Sorare, the best card to buy (plans/score-timelines.md F, J, T)."""

from __future__ import annotations

from typing import Any

from app.sorare import player_desk as desk


def _game(gid: str, date: str, slug: str, score: float, mins: int = 90, pos: str = "DEF") -> dict[str, Any]:
    return {
        "id": gid,
        "date": date,
        "comp": "laliga-es",
        "home": {"slug": "atm", "name": "Atlético de Madrid"},
        "away": {"slug": f"opp{gid}", "name": f"Rival {gid}"},
        "xi": {
            "home": {
                "available": True,
                "start": [["gk"], [slug, "c1", "c2", "lb"], ["m0", "m1", "m2", "m3"], ["s0", "s1"]],
            },
            "away": {"available": False, "start": []},
        },
        "players": {
            slug: {
                "team": "atm",
                "pos": pos,
                "started": True,
                "mins": mins,
                "score": score,
                "tl": [{"statChanges": [{"stat": "level_score", "points": 0}]}],
            }
        },
    }


PROFILE = {"llo": {"eurIn": 38.57, "eurClassic": 4.04, "cardPositions": ["DEF", "MID"], "l5": 63, "age": 31}}
CARDS = [[2025, "MID", False, "mid.png"], [2026, "DEF", True, "def.png"]]


def test_asks_only_the_other_positions_of_his_last_full_games() -> None:
    rows = [_game(f"g{i}", f"2026-10-{i + 10:02d}", "llo", 60.0, mins=90 if i != 3 else 30) for i in range(10)]
    wanted = desk.asks(desk._his_games(rows), PROFILE, {"g9|llo|MID": 50.0})
    games = sorted(wanted)
    assert "g3" not in games  # 30 minutes: not a full game
    assert "g9" not in games  # already known
    assert len(games) == 7 and all(items == [("llo", "MID")] for items in wanted.values())


def test_card_position_leaves_out_a_game_not_scored_as_every_position() -> None:
    rows = [_game("g1", "2026-11-01", "llo", 70.0), _game("g2", "2026-11-08", "llo", 50.0)]
    found = desk.card_position(
        desk._his_games(rows)["llo"], ["DEF", "MID"], {"g1|llo|MID": 60.0, "g2|llo|MID": None}, {}, "llo"
    )
    assert found is not None
    assert found["avg"] == {"DEF": 70.0, "MID": 60.0}
    assert [g[0] for g in found["games"]] == ["2026-11-01"]


def test_best_buy_prices_each_card_as_its_own_position() -> None:
    buy = desk.best_buy(PROFILE["llo"], CARDS, {"DEF": 62.5, "MID": 55.2})
    assert buy[0] == [
        "classic",
        "MID",
        55.2,
        4.04,
        13.7,
    ]  # Llorente, 7 Dec 2026: the old midfielder card is the better buy
    assert buy[1] == ["in-season", "DEF", 62.5, 38.57, 1.6]


def test_a_classic_price_over_cards_of_two_positions_is_no_price() -> None:
    cards = [[2023, "DEF", False, "a"], [2024, "MID", False, "b"], [2026, "MID", True, "c"]]
    buy = desk.best_buy({**PROFILE["llo"]}, cards, {"DEF": 60.0, "MID": 55.0})
    assert [row[0] for row in buy] == ["in-season"]


def test_build_names_roles_last_starts_and_shards() -> None:
    rows = [_game(f"g{i}", f"2026-10-{i + 10:02d}", "llo", 50.0 + i) for i in range(12)]
    cache = {
        "crests": {"oppg11": "crest.png", "oppg10": ""},
        "cards": {"llo": CARDS},
        "scores": {f"g{i}|llo|MID": 40.0 + i for i in range(12)},
    }
    summary, shards = desk.build(rows, PROFILE, cache)
    me = shards["l"]["llo"]
    assert summary["usual"]["llo"] == "RB" and summary["leagues"]["atm"] == "LL"
    assert summary["crests"] == {"Rival g11": "crest.png"}  # by name, for the games ahead; an empty crest is left out
    assert len(me["last"]) == 10 and me["last"][-1] == ["2026-10-21", "Rival g11", "crest.png", "H", 61]
    assert me["last"][-2][2] is None  # Sorare's empty crest: the page draws a shield
    assert me["roles"][0][:2] == ["RB", 12]
    assert me["positions"]["avg"] == {"DEF": 57.5, "MID": 47.5}
    assert me["cards"] == CARDS and me["buy"][0][0] == "classic"


def test_profiles_ask_one_players_root_and_skip_a_refused_question() -> None:
    """Sorare refuses a root field asked twice ("Duplicated root field: anyPlayer", seen 8 Dec 2026): one `players(slugs:)` a chunk."""

    class Client:
        def __init__(self) -> None:
            self.asked: list[str] = []

        def query(self, query: str, variables: dict[str, Any]) -> dict[str, Any]:
            self.asked.append(query)
            assert query.count("players(slugs:") == 1 and "anyPlayer" not in query
            if "bad" in variables["s"]:
                raise desk.SorareError("refused")
            return {
                "players": [
                    {
                        "slug": "llo",
                        "age": 31,
                        "shirtNumber": 14,
                        "country": {"name": "Spain"},
                        "cardPositions": ["Defender", "Midfielder"],
                        "cardSupply": [
                            {"season": {"startYear": 2026}, "limited": 1000},
                            {"season": {"startYear": 2019}, "limited": 0},
                        ],
                        "l5": 62.7,
                        "l15": 0,
                        "commonPlayer": {"a": {"eurCents": 3857}, "b": None},
                    }
                ]
            }

    client = Client()
    old, desk.CHUNK = desk.CHUNK, 1
    try:
        found = desk.profiles(client, ["llo", "bad"])
    finally:
        desk.CHUNK = old
    assert len(client.asked) == 2
    assert list(found) == ["llo"]
    assert found["llo"] == {
        "l5": 63,
        "l10": None,
        "l15": None,
        "l40": None,
        "age": 31,
        "shirt": 14,
        "nation": "Spain",
        "eurIn": 38.57,
        "eurClassic": None,
        "cardPositions": ["DEF", "MID"],
        "seasons": [2026],
    }


def test_his_cards_cost_the_lowest_price_and_the_market_value_only_when_none_is_listed() -> None:
    # Owner, 12 Dec 2026: "Lowest price" instead of "Market value" on every page with prices.
    profile = {"a": {"eurIn": 5.0, "eurClassic": 2.0}, "b": {"eurIn": 5.0, "eurClassic": 2.0}, "c": {"eurIn": 5.0}}
    prices = {"a": {"in": 1.5, "inEst": 4.8, "cl": 0.4}, "b": {"in": None, "inEst": 4.8, "cl": 0.4}}
    desk.lowest(profile, prices)
    assert profile["a"] == {"eurIn": 1.5, "eurInEst": False, "eurClassic": 0.4, "eurClassicEst": False}
    assert profile["b"] == {"eurIn": 5.0, "eurInEst": True, "eurClassic": 0.4, "eurClassicEst": False}
    assert profile["c"] == {"eurIn": 5.0, "eurInEst": True, "eurClassicEst": True}


def test_shard_is_the_first_letter() -> None:
    assert desk.shard("marcos-llorente-moreno") == "m"
    assert desk.shard("1-player") == "0"
