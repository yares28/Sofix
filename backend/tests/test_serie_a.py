from app.jobs import serie_a


def test_games_and_market_rows_keep_only_players_who_started() -> None:
    def score(slug: str, started: int) -> dict[str, object]:
        return {
            "score": 61.0,
            "scoreStatus": "FINAL",
            "positionTyped": "Defender",
            "anyPlayer": {"slug": slug},
            "anyPlayerGameStats": {
                "playedInGame": True,
                "gameStarted": started,
                "minsPlayed": 90,
                "anyTeam": {"slug": "como"},
            },
            "decisiveScore": {"totalScore": 35},
            "detailedScore": [{"stat": "won_contest", "statValue": 2, "totalScore": 1.0}],
        }

    raw = {
        "id": "g1",
        "date": "2026-09-01T18:00:00Z",
        "homeTeam": {"slug": "como", "name": "Como 1907"},
        "awayTeam": {"slug": "roma", "name": "Roma"},
        "playerGameScores": [score("a", 1), score("b", 0)],
    }
    games, export = serie_a.read_games([raw])
    assert games["a"][0]["started"] and not games["b"][0]["started"]
    assert list(export[0]["players"]) == ["a"]
    people = [{"slug": s, "displayName": s, "position": "Defender"} for s in ("a", "b", "c")]
    rows = serie_a.market([{"name": "Como", "crest": None, "players": people}], games)
    assert [(r["slug"], r["pos"], r["crest"]) for r in rows] == [
        ("a", "DEF", "https://crests.football-data.org/7397.png")
    ]
