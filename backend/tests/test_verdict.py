from datetime import UTC, datetime

from app.sorare import verdict

NOW = datetime(2026, 12, 10, tzinfo=UTC)


def _games(xs: float, n: int = 5) -> list[list[object]]:
    later = [[f"2026-12-{11 + i:02d}T20:00:00+00:00", "laliga-es", "H", "Sevilla", xs] for i in range(n)]
    return [["2026-12-01T20:00:00+00:00", "laliga-es", "H", "Getafe", 99.0], *later]  # a played game does not count


def test_points_a_euro_against_the_position_give_the_label_by_rank_among_regulars():
    # ten regular forwards at 1 euro whose xS climbs 10..100, so points a euro climb with it; one bench forward, one gem
    market = [{"slug": f"f{i}", "pos": "FWD", "eur": 1.0, "p": 1.0, "name": f"F{i}"} for i in range(10)]
    market += [
        {"slug": "bench", "pos": "FWD", "eur": 1.0, "p": 0.3},
        {"slug": "unpriced", "pos": "FWD", "eur": None, "p": 1.0},
        {"slug": "coach", "pos": "Coach", "eur": 1.0, "p": 1.0},
    ]
    ahead = {f"f{i}": _games(10.0 * (i + 1)) for i in range(10)} | {"bench": _games(60.0), "unpriced": _games(50.0)}
    block = verdict.build(market, ahead, gems=["f6"], now=NOW)
    players = block["players"]
    assert [players[f"f{i}"][0] for i in range(10)] == [
        "Sell", "Sell", "Sell", "Maybe", "Maybe", "Maybe", "Gem", "Good buy", "Very good buy", "Very good buy"
    ]  # fmt: skip
    assert players["f9"][3] == 100.0 and players["f9"][2] == 100.0  # 100 points a GW for 1 euro
    assert players["bench"][0] is None and players["bench"][3] == 18.0  # 60 if he starts, 30%: numbers, no label
    assert "unpriced" not in players and "coach" not in players
    assert set(block["cards"]) == {f"f{i}" for i in range(10)}
    assert block["medians"]["FWD"] == 50.0  # every priced forward, the bench one too
