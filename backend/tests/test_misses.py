"""Why xS missed (plans/score-timelines.md L): one cause per miss of more than 10, from the kept game."""

from app.sorare import misses

BASE = {"level_score": {"stat": "level_score", "statValue": 0.0, "points": 0.0, "totalScore": 35.0}}


def tl(*decisive: float) -> list[dict]:
    changes = [
        BASE["level_score"],
        *({"stat": "goals", "statValue": 1.0, "points": 0.0, "totalScore": d} for d in decisive),
    ]
    return [{"minute": 0, "statChanges": changes}]


def game(players: dict, home_goals: int = 1, away_goals: int = 1, start=None) -> dict:
    return {
        "id": "Game:1",
        "date": "2026-11-01T18:00:00Z",
        "home": {"slug": "home-fc"},
        "away": {"slug": "away-fc"},
        "homeGoals": home_goals,
        "awayGoals": away_goals,
        "xi": {"home": {"available": bool(start), "start": start or []}, "away": {"available": False}},
        "players": players,
    }


def record(games: dict, written: str = "2026-10-31T10:00:00Z") -> dict:
    return {
        "gameweek": {"slug": "football-31-oct", "number": 10, "lock": "2026-10-31T12:00:00Z"},
        "writtenAt": written,
        "players": {
            slug: {"pos": "MID", "name": slug.title(), "pic": None, "pStart": p_start, "games": [saved]}
            for slug, (saved, p_start) in games.items()
        },
    }


def saved(sofix: float, on: float = 30.0, **extra) -> dict:
    return {
        "id": "Game:1",
        "team": "Home",
        "opponent": "Away",
        "kickoff": "2026-11-01T18:00:00Z",
        "sorare": 50.0,
        "sofix": sofix,
        "sofixOn": on,
        **extra,
    }


def player(score: float, mins: int = 90, started: bool = True, team: str = "home-fc", decisive: tuple = ()) -> dict:
    return {"team": team, "pos": "MID", "started": started, "mins": mins, "score": score, "ver": 7, "tl": tl(*decisive)}


def cause_of(out: dict, version: str = "v0") -> dict:
    return {why: tally[0] for why, tally in out["versions"][version]["causes"].items()}


def test_each_miss_gets_the_first_cause_that_applies():
    rows = {
        "Game:1": game(
            {
                "sub": player(30.0, 25, started=False),  # bet on a start (70%), came on
                "off": player(30.0, 45),  # off before the hour, xS too high
                "scorer": player(80.0, decisive=(25.0,)),  # a goal nobody expected
                "sent": player(25.0, decisive=(-20.0,)),  # a red card
                "loser": player(30.0, team="away-fc"),  # away side lost 0-3, xS too high
                "close": player(55.0),  # within 10: no miss
                "plain": player(30.0, team="home-fc"),  # home side won 3-0, xS too high: no cause
            },
            home_goals=3,
            away_goals=0,
        )
    }
    out = misses.build(
        [
            record(
                {
                    "sub": (saved(55.0), 0.7),
                    "off": (saved(55.0), 0.9),
                    "scorer": (saved(55.0), 0.9),
                    "sent": (saved(55.0), 0.9),
                    "loser": (saved(55.0), 0.9),
                    "close": (saved(50.0), 0.9),
                    "plain": (saved(55.0), 0.9),
                }
            )
        ],
        rows,
    )
    v0 = out["versions"]["v0"]
    assert (v0["cases"], v0["missed"]) == (7, 6)
    assert cause_of(out) == {"came-on": 1, "subbed-off": 1, "decisive": 1, "mistake": 1, "flow": 1, "none": 1}
    assert v0["causes"]["decisive"] == [1, 25.0, 0]  # 55 - 80: too low, never counted as too high
    assert v0["weeks"] == [{"week": 10, "lock": "2026-10-31T12:00:00Z", "cases": 7, "causes": cause_of(out)}]
    shown = out["examples"]["v0"]["decisive"][0]
    assert (shown["slug"], shown["xs"], shown["score"], shown["name"]) == ("scorer", 55.0, 80.0, "Scorer")


def test_a_substitute_not_bet_on_to_start_is_judged_on_his_coming_on_number():
    rows = {"Game:1": game({"sub": player(31.0, 25, started=False)})}
    out = misses.build([record({"sub": (saved(55.0, on=30.0), 0.3)})], rows)
    assert out["versions"]["v0"]["missed"] == 0  # 30 against 31, not 55


def test_another_role_than_his_usual_one():
    lines = [["gk"], ["rb", "cb1", "cb2", "lb"], ["m1", "m2", "m3", "m4"], ["s1", "s2"]]
    usual = [["gk"], ["m1", "cb1", "cb2", "lb"], ["rb", "m2", "m3", "m4"], ["s1", "s2"]]
    rows = {
        f"Game:{i}": {**game({"m1": player(40.0)}, start=usual), "id": f"Game:{i}", "date": f"2026-10-0{i}T18:00:00Z"}
        for i in (2, 3)
    }
    rows["Game:1"] = game({"m1": player(30.0)}, start=lines)
    out = misses.build([record({"m1": (saved(55.0), 0.9)})], rows)
    assert cause_of(out) == {"role": 1}
    assert (out["examples"]["v0"]["role"][0]["role"], out["examples"]["v0"]["role"][0]["usual"]) == ("RM", "RB")


def test_only_numbers_saved_before_the_lock_and_games_kept_count():
    rows = {"Game:1": game({"p": player(80.0, decisive=(25.0,))})}
    assert misses.build([record({"p": (saved(55.0), 0.9)}, written="2026-10-31T12:30:00Z")], rows)["versions"] == {}
    assert misses.build([record({"p": (saved(55.0), 0.9)})], {})["versions"] == {}


def test_v3_counts_a_decisive_chance_over_half_that_never_came():
    rows = {"Game:1": game({"p": player(40.0)})}
    newer = saved(
        60.0,
        modelVersion="Sofix v1",
        sofixPoint=60.0,
        sofixOnPoint=30.0,
        previousSofix=60.0,
        previousSofixOn=30.0,
        startPlainPrev=45.0,
        startDecPrev=75.0,
        pDecPrev=0.8,
    )
    out = misses.build([record({"p": (newer, 0.9)})], rows)
    assert cause_of(out, "v3") == {"unmade": 1}
    assert cause_of(out, "v2") == {"none": 1}  # only v3 saved a decisive chance it stood on


def test_a_name_and_card_for_a_player_who_is_not_yours():
    rows = {"Game:1": game({"souleymane-sidibe-1999-04-02": player(80.0, decisive=(25.0,))})}
    rec = record({"souleymane-sidibe-1999-04-02": (saved(55.0), 0.9)})
    rec["players"]["souleymane-sidibe-1999-04-02"]["name"] = None
    art = {"souleymane-sidibe-1999-04-02": {"url": "https://assets.sorare.com/card/x.png"}}
    shown = misses.build([rec], rows, art)["examples"]["v0"]["decisive"][0]
    assert (shown["name"], shown["pic"]) == ("Souleymane Sidibe", "https://assets.sorare.com/card/x.png")
