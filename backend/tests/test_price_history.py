import time
from datetime import UTC, datetime
from typing import Any

from app.jobs import price_history as p

NOW = datetime(2026, 12, 9, tzinfo=UTC)


class Sorare:
    """Sales of one card season, two a page, oldest first from `since`, as tokenPrices answers."""

    def __init__(self, sales: list[tuple[str, int]]) -> None:
        self.sales, self.asked = sales, []

    def query(self, text: str) -> dict[str, Any]:
        self.asked.append(text)
        since = text.split("since: ")[1][1:21]
        after = int(text.split("after: ")[1][1:].split('"')[0]) if "after: " in text else 0
        found = [s for s in self.sales if s[0] >= since][after : after + 2]
        more = after + 2 < len([s for s in self.sales if s[0] >= since])
        nodes = [{"date": d, "amounts": {"eurCents": c}} for d, c in found]
        return {
            "anyPlayer": {
                "tokenPrices": {"pageInfo": {"hasNextPage": more, "endCursor": str(after + 2)}, "nodes": nodes}
            }
        }


def test_a_card_season_is_kept_as_one_median_a_day_read_on_from_the_last_day_and_closed_after_its_summer():
    sorare = Sorare(
        [
            ("2024-10-01T08:00:00Z", 300),
            ("2024-10-01T09:00:00Z", 500),
            ("2024-10-01T10:00:00Z", 400),
            ("2024-10-03T10:00:00Z", 250),
            ("2025-09-02T10:00:00Z", 999),
        ]
    )  # the last is after the card season closed
    kept = p.read_season(sorare, "oscar-valentin-martin-luengo", 2024, None, NOW)
    assert kept["days"] == {"2024-10-01": [400, 3], "2024-10-03": [250, 1]}
    assert kept["through"] == "2024-10-03T10:00:00Z" and kept["closed"]
    assert len(sorare.asked) == 3 and "season: 2024" in sorare.asked[0]
    # a later run reads that last day again whole, and keeps the days before it
    sorare.sales.insert(4, ("2024-10-03T12:00:00Z", 350))
    again = p.read_season(sorare, "oscar-valentin-martin-luengo", 2024, {**kept, "closed": False}, NOW)
    assert again["days"] == {"2024-10-01": [400, 3], "2024-10-03": [300, 2]}
    assert 'since: "2024-10-03T00:00:00Z"' in sorare.asked[3]


def test_players_and_seasons_come_from_their_laliga_games_and_never_read_ones_go_first():
    games = [
        {"date": "2023-10-01T20:00:00Z", "players": {"old": {"played": True, "mins": 90}}},
        {
            "date": "2024-10-01T20:00:00Z",
            "players": {"a": {"played": True, "mins": 90}, "bench": {"played": False, "mins": 0}},
        },
        {
            "date": "2025-10-01T20:00:00Z",
            "players": {"a": {"played": True, "mins": 10}, "b": {"played": True, "mins": 90}},
        },
    ]
    players = p.wanted(games)
    assert players == {"a": {2024, 2025}, "b": {2025}}
    store = {"a": {"2024": {"closed": True}, "2025": {"checked": "2026-12-01T00:00:00"}}}
    sorare = Sorare([])
    assert p.run(sorare, store, players, NOW, time.monotonic() + 60) == 2
    assert (
        '"b"' in sorare.asked[0] and '"a"' in sorare.asked[1] and len(sorare.asked) == 2
    )  # a's closed 2024 is not asked
    assert (
        store["b"]["2025"]["days"] == {} and store["b"]["2025"]["through"] is None
    )  # no sale: no figure, never nought


def test_the_price_line_keeps_the_current_card_s_last_ninety_days_by_first_letter():
    store = {
        "valera": {
            "2025": {"days": {"2026-11-01": [900, 3]}},  # last season's card: not his card now
            "2026": {
                "days": {"2026-08-01": [500, 2], "2026-11-20": [320, 4], "2026-12-08": [250, 1], "2026-12-09": [299, 2]}
            },
        },
        "9lives": {"2026": {"days": {"2026-12-01": [100, 3]}}},
        "nobody": {"2026": {"days": {"2026-07-02": [100, 1]}}},
    }
    shards = p.lines(store, datetime(2026, 12, 10, tzinfo=UTC))
    assert shards == {
        "v": {"valera": [["2026-11-20", 320], ["2026-12-09", 299]]},
        "0": {"9lives": [["2026-12-01", 100]]},
    }
