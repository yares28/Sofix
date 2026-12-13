"""Squads (plans/squad-prices.md): the club team with the best real score inside a budget that still fields five starters."""

from __future__ import annotations

import ast
import inspect
import json
from datetime import UTC, datetime, timedelta

from app.jobs import sorare as sorare_job
from app.sorare import squads

NOW = datetime(2026, 11, 24, tzinfo=UTC)
LEAGUE = "laliga-es"


def games_for(club: str, plays: list[str | None], *, start: datetime = datetime(2026, 9, 1, tzinfo=UTC)) -> list[dict]:
    """One player's league games: per game 'S<score>' started, 'B<score>:<mins>' came on, None did not play."""
    out = []
    for i, p in enumerate(plays):
        row = {
            "game_id": f"Game:{club}:{i}",
            "date": start + timedelta(days=7 * i),
            "competition": LEAGUE,
            "home": club if i % 2 == 0 else f"Rival {i}",
            "away": f"Rival {i}" if i % 2 == 0 else club,
            "status": "FINAL",
            "started": False,
            "played": False,
            "mins": 0,
            "score": 0.0,
            "sofix_x": None,
        }
        if p and p[0] == "S":
            row.update(started=True, played=True, mins=90, score=float(p[1:]))
        elif p and p[0] == "B":
            score, mins = p[1:].split(":")
            row.update(played=True, mins=int(mins), score=float(score))
        out.append(row)
    return out


def market(slug: str, pos: str, eur: float, club: str = "Club A") -> dict:
    return {
        "slug": slug,
        "name": slug.title(),
        "pos": pos,
        "eur": eur,
        "club": club,
        "crest": f"crest:{club}",
        "pic": None,
    }


def club_of(
    rows: list[tuple[dict, list[str | None]]],
    owned: frozenset[str] = frozenset(),
    club: str = "Club A",
    *,
    prices: dict | None = None,
    owned_classic: frozenset[str] = frozenset(),
):
    games = {m["slug"]: games_for(club, plays) for m, plays in rows}
    return squads.club(
        club,
        [m for m, _ in rows],
        games,
        LEAGUE,
        NOW,
        owned=owned,
        art={},
        prices=prices or {},
        owned_classic=owned_classic,
    )


ALL = ["S50"] * 6


def base_rows() -> list[tuple[dict, list[str | None]]]:
    return [
        (market("keeper", "GK", 5.0), ALL),
        (market("back", "DEF", 3.0), ALL),
        (market("mid", "MID", 3.0), ALL),
        (market("striker", "FWD", 3.0), ALL),
        (market("wide", "MID", 3.0), ALL),
    ]


def test_the_team_is_the_best_score_inside_the_budget_not_the_cheapest():
    # A star who starts as often as the cheap defender: inside €30 he replaces him, inside €17 he does not fit.
    rows = [*base_rows(), (market("star", "DEF", 12.0), ["S90"] * 6)]
    c = club_of(rows)
    rich = squads.pick(c.pro, budget=30, target=0.9, owned=False)
    poor = squads.pick(c.pro, budget=17, target=0.9, owned=False)
    assert "star" in rich.cards and rich.mean > poor.mean
    assert "star" not in poor.cards and poor.cost <= 17


def test_more_money_buys_better_cards_never_more_cards():
    # the owner, 10 Dec 2026: "going up in price the cards get more expensive, not more cards". A sixth card lifts the
    # best five here (a midfielder who scores 80 when he starts, half the games), but the team keeps the cheapest team's
    # five and upgrades a card instead (a defender who scores 90 every game).
    rows = [*base_rows(), (market("ace", "MID", 6.0), ["S80", None] * 3), (market("star", "DEF", 12.0), ["S90"] * 6)]
    c = club_of(rows)
    rich = squads.pick(c.pro, budget=100, target=0.9, owned=False)
    poor = squads.pick(c.pro, budget=17, target=0.9, owned=False)
    assert len(poor.cards) == 5 and len(rich.cards) == 5
    assert "star" in rich.cards and "ace" not in rich.cards and rich.mean > poor.mean
    block = squads.club_block(c, None, squads.CAPTAIN, targets=(0.9,))
    sizes = {len(t["cards"]) for t in block["teams"] if any(e["id"] == t["id"] for e in block["pro"]["0.9"]["full"])}
    assert sizes == {5}


def test_a_game_without_five_starters_scores_nothing_and_misses_the_coverage():
    rows = base_rows()
    rows[3] = (market("striker", "FWD", 3.0), ["S50", "S50", "S50", "S50", "S50", None])  # no forward in game 6
    c = club_of(rows)
    full = squads.pick(c.pro, budget=100, target=0.0, owned=False)
    assert full.cov == 5 / 6
    assert squads.series(c, full.cards)["best"][5] is None
    assert squads.pick(c.pro, budget=100, target=0.9, owned=False) is None  # no one else can play up front


def test_a_rotating_forward_pair_covers_what_neither_covers_alone():
    rows = base_rows()[:3] + [
        (market("wide", "MID", 3.0), ALL),
        (market("fwd1", "FWD", 3.0), ["S50", None, "S50", None, "S50", None]),
        (market("fwd2", "FWD", 3.0), [None, "S50", None, "S50", None, "S50"]),
    ]
    team = squads.pick(club_of(rows).pro, budget=100, target=1.0, owned=False)
    assert team is not None and {"fwd1", "fwd2"} <= set(team.cards)


def test_the_captain_adds_half_of_the_best_score():
    rows = [*base_rows()[:4], (market("wide", "MID", 3.0), ["S80"] * 6)]
    c = club_of(rows)
    team = squads.pick(c.pro, budget=100, target=1.0, owned=False)
    assert squads.series(c, team.cards)["best"][0] == 50 * 4 + 80 + 0.5 * 80


def test_cards_you_own_cost_nothing_when_they_count():
    rows = [*base_rows(), (market("star", "DEF", 12.0), ["S90"] * 6)]
    c = club_of(rows, owned=frozenset({"star"}))
    team = squads.pick(c.pro, budget=17, target=0.9, owned=True)
    assert "star" in team.cards and team.cost <= 17
    assert team.full > team.cost  # the price of all its cards is still shown


def test_a_player_counts_only_his_games_for_this_club():
    rows = base_rows()
    games = {m["slug"]: games_for("Club A", plays) for m, plays in rows}
    games["mover"] = games_for("Club B", ["S90"] * 3) + games_for(
        "Club A", ["S40"] * 3, start=datetime(2026, 9, 1, tzinfo=UTC) + timedelta(days=21)
    )
    c = squads.club(
        "Club A", [m for m, _ in rows] + [market("mover", "FWD", 3.0)], games, LEAGUE, NOW, owned=frozenset(), art={}
    )
    assert len(c.games) == 6
    assert c.players["mover"].starts.sum() == 3 and max(c.players["mover"].scores) == 40


def test_an_arena_sub_comes_in_only_for_a_player_who_did_not_play():
    rows = base_rows()[:4] + [
        (market("wide", "MID", 3.0), ["S50", "B10:20", None, "S50", "S50", "S50"]),
        (market("bench", "MID", 3.0), ["S60"] * 6),
    ]
    c = club_of(rows)
    seven = squads.Seven(gk="keeper", outs=("back", "mid", "striker", "wide"), gsub=None, osub="bench")
    s = squads.arena_series(c, seven)
    assert s["subIn"] == [False, False, True, False, False, False]
    # game 2: the one who came on keeps his 10; game 3: the sub's 60 replaces the one who did not play
    assert s["best"][1] == 50 * 3 + 50 + 10 + 0.5 * 50
    assert s["best"][2] == 50 * 4 + 60 + 0.5 * 60


def test_the_pro_ladder_climbs_on_a_clear_and_goes_back_to_the_first_step_on_a_miss():
    board = [(320, 0.0, 500), (360, 5.0, 0), (380, 10.0, 0)]
    out = squads.ladder([330, 370, 300, 330, None, 370], board)
    assert [step["res"] for step in out["path"]] == ["clear", "clear", "miss", "clear", "skip", "clear"]
    assert [step["target"] for step in out["path"]] == [320, 360, 380, 320, 360, 360]
    assert out["clears"] == 4 and out["cash"] == 10.0 and out["essence"] == 1000


def test_the_league_block_is_json_and_lists_each_target_and_both_prices():
    rows = [*base_rows(), (market("star", "DEF", 12.0), ["S90"] * 6)]
    games = {m["slug"]: games_for("Club A", plays) for m, plays in rows}
    block = squads.league_block(
        LEAGUE, [m for m, _ in rows], games, NOW, owned=frozenset({"star"}), art={}, board=[(320, 0.0, 500)], lines=[]
    )
    json.dumps(block)
    entry = block["clubs"][0]
    assert entry["club"] == "Club A" and len(entry["games"]) == 6
    for target in squads.TARGETS:
        assert set(entry["pro"][str(target)]) == {"full", "owned"}
    ids = {t["id"] for t in entry["teams"]}
    assert all(e["id"] in ids for lane in entry["pro"]["0.9"].values() for e in lane)
    # cheapest first; with the star owned, the team with him costs no more than without
    lane = entry["pro"]["0.9"]["owned"]
    assert [e["from"] for e in lane] == sorted(e["from"] for e in lane)
    first = next(t for t in entry["teams"] if t["id"] == lane[-1]["id"])
    assert "star" in first["cards"] and set(first["cards"]) <= set(entry["players"])
    assert set(first) >= {
        "cards",
        "full",
        "toBuy",
        "mean",
        "cov",
        "best",
        "median",
        "average",
        "xsReal",
        "xsExp",
        "ladder",
    }


# ---- Q3: buy-now prices, one classic card, the price record


def offer(eur_cents: int | None = None, usd_cents: int | None = None) -> dict:
    return {
        "liveSingleSaleOffer": {"receiverSide": {"amounts": {"eurCents": eur_cents, "usdCents": usd_cents}}},
        "livePrimaryOffer": None,
    }


def test_buy_now_prices_are_the_cheapest_listings_in_euros_and_the_market_value_when_none_is_listed():
    answer = {
        "players": [
            {
                "slug": "aspas",
                "ins": offer(54),
                "cla": offer(44),
                "commonPlayer": {"a": {"eurCents": 395}, "b": {"eurCents": 14}},
            },
            {"slug": "alonso", "ins": offer(usd_cents=220), "cla": None, "commonPlayer": {"a": {"eurCents": 409}}},
        ],
        "config": {"exchangeRate": {"ethRates": {"eurCents": 150000, "usdCents": 165000}}},
    }
    out = squads.read_prices(answer)
    assert out["aspas"] == {"in": 0.54, "inEst": 3.95, "cl": 0.44}
    assert out["alonso"] == {"in": 2.0, "inEst": 4.09, "cl": None}  # $2.20 at Sorare's rates; no classic listed


def test_an_injured_or_suspended_player_carries_sorares_word_and_stays_in_the_pick():
    # Owner, 10 Dec 2026: "Mark, keep them". Sorare's public players(slugs:) answers activeInjuries and activeSuspensions.
    answer = {
        "players": [
            {
                "slug": "esteve",
                "ins": offer(469),
                "cla": None,
                "commonPlayer": None,
                "activeInjuries": [
                    {"active": True, "expectedEndDate": "2026-12-13T00:00:00Z", "kind": "Facial Injury"}
                ],
                "activeSuspensions": [],
            },
            {
                "slug": "banned",
                "ins": offer(100),
                "cla": None,
                "commonPlayer": None,
                "activeInjuries": [{"active": False, "expectedEndDate": None, "kind": "Knee Injury"}],
                "activeSuspensions": [{"active": True, "matches": 2, "reason": "Red card"}],
            },
            {
                "slug": "fit",
                "ins": offer(100),
                "cla": None,
                "commonPlayer": None,
                "activeInjuries": [],
                "activeSuspensions": [],
            },
        ],
        "config": {"exchangeRate": {"ethRates": {"eurCents": 150000}}},
    }
    out = squads.read_prices(answer)
    assert out["esteve"]["out"] == {"why": "Facial Injury", "back": "2026-12-13", "games": None}
    assert out["banned"]["out"] == {"why": "Suspended", "back": None, "games": 2}  # a healed injury says nothing
    assert "out" not in out["fit"]
    assert "activeInjuries" in squads.PRICE_QUERY and "activeSuspensions" in squads.PRICE_QUERY
    row = {"slug": "esteve", "name": "Maxime Esteve", "pos": "DEF", "eur": 5.0}
    p = squads._player(row, 2, owned=frozenset(), art={}, prices=out, owned_classic=frozenset())
    assert squads._player_out(p)["out"] == out["esteve"]["out"]
    assert (
        squads._player_out(
            squads._player({**row, "slug": "fit"}, 2, owned=frozenset(), art={}, prices=out, owned_classic=frozenset())
        )["out"]
        is None
    )


def test_every_player_is_priced_with_a_key_since_sorare_takes_100_slugs_a_question():
    # Sorare answers "slugs is too long (maximum is 100)" (read 10 Dec 2026): 600 a question priced nobody, ever.
    class Keyed:
        api_key = "key"

        def query(self, query: str, variables: dict[str, list[str]]) -> dict[str, object]:
            if len(variables["s"]) > 100:
                raise squads.SorareError("slugs is too long (maximum is 100)")
            return {
                "players": [{"slug": s, "ins": offer(100), "cla": None, "commonPlayer": None} for s in variables["s"]]
            }

    out = squads.prices(Keyed(), [f"p{i}" for i in range(250)])  # type: ignore[arg-type]
    assert len(out) == 250 and all(p["in"] == 1.0 for p in out.values())


def test_every_page_shows_the_lowest_price_and_marks_the_market_value_an_estimate():
    # Owner, 12 Dec 2026: "All the pages where there are prices it has to use 'Lowest price' instead of 'Market value'".
    rows = [{"slug": s, "eur": 5.0} for s in ("listed", "unlisted", "refused")] + [{"slug": "unknown", "eur": None}]
    today = {
        "listed": {"in": 1.2, "inEst": 4.9, "cl": None},
        "unlisted": {"in": None, "inEst": 4.8, "cl": 0.5},
        "unknown": {"in": None, "inEst": None, "cl": None},
    }
    squads.price_rows(rows, today)
    assert rows == [
        {"slug": "listed", "eur": 1.2, "est": False},
        {"slug": "unlisted", "eur": 4.8, "est": True},
        {"slug": "refused", "eur": 5.0, "est": True},  # Sorare did not answer: what the squad said, marked
        {"slug": "unknown", "eur": None, "est": True},
    ]


def test_the_team_costs_what_its_cards_are_listed_at_and_falls_back_to_the_market_value():
    rows = base_rows()
    prices = {"keeper": {"in": 1.0, "inEst": 5.0, "cl": None}, "back": {"in": None, "inEst": 3.0, "cl": None}}
    c = club_of(rows, prices=prices)
    assert c.players["keeper"].eur == 1.0 and c.players["keeper"].listed
    assert c.players["back"].eur == 3.0 and not c.players["back"].listed
    team = squads.pick(c.pro, budget=100, target=1.0, owned=False)
    assert team.full == 1.0 + 3.0 * 4


def test_one_classic_card_at_most_the_one_that_saves_most():
    # Sorare: an in-season lineup takes at most one classic card. Two cheap classics: only the bigger saving counts.
    rows = base_rows()
    prices = {"back": {"in": 3.0, "inEst": 3.0, "cl": 0.5}, "mid": {"in": 3.0, "inEst": 3.0, "cl": 1.0}}
    c = club_of(rows, prices=prices)
    team = squads.pick(c.pro, budget=100, target=1.0, owned=False)
    assert team.full == 5.0 + 3.0 * 4 - 2.5
    assert squads.classic_of(c, team.cards, owned=False) == "back"


def test_a_classic_card_you_own_fills_the_classic_place_for_nothing():
    rows = base_rows()
    c = club_of(rows, prices={"back": {"in": 3.0, "inEst": 3.0, "cl": 0.5}}, owned_classic=frozenset({"striker"}))
    team = squads.pick(c.pro, budget=100, target=1.0, owned=True)
    assert team.cost == 5.0 + 3.0 * 3  # the striker's classic is yours: one classic place, used by him
    assert squads.classic_of(c, team.cards, owned=True) == "striker"


def test_the_price_record_keeps_one_price_a_player_a_day():
    day1 = squads.record(None, {"aspas": {"in": 0.54, "inEst": 3.95, "cl": 0.44}}, NOW)
    day1 = squads.record(day1, {"aspas": {"in": 0.6, "inEst": 3.95, "cl": 0.44}}, NOW + timedelta(hours=3))  # same day
    day2 = squads.record(day1, {"saka": {"in": None, "inEst": 9.0, "cl": None}}, NOW + timedelta(days=1))
    assert day2["days"] == ["2026-11-24", "2026-11-25"]
    assert day2["in"] == {"aspas": [60, None], "saka": [None, 900]}  # cents; an estimate when nothing is listed
    assert day2["listed"] == {"aspas": [True, None], "saka": [None, False]}
    assert day2["cl"] == {"aspas": [44, None], "saka": [None, None]}


# ---- Q5: the start-of-season pick, from every player's own record last season


LAST = datetime(2025, 9, 6, 16, tzinfo=UTC)  # a Saturday of 2025/26


def test_last_seasons_rounds_are_the_weekends_and_midweeks_most_clubs_played_in():
    games = {f"p{c}": games_for(f"Club {c}", ["S50"] * 3, start=LAST) for c in "ABCD"}
    games["pA"] += games_for("Club A", ["S50"], start=LAST + timedelta(days=25))  # a lone rearranged game, a Wednesday
    rounds = squads.rounds_of(games, LEAGUE, datetime(2025, 7, 1, tzinfo=UTC), datetime(2026, 7, 1, tzinfo=UTC))
    assert len(rounds) == 3


def test_the_start_of_season_team_counts_each_players_own_record_at_any_club_last_season():
    stayed = {s: games_for("Club A", ["S50"] * 6, start=LAST) for s in ("keeper", "back", "mid", "striker")}
    signing = games_for("Club B", ["S70"] * 6, start=LAST)  # started every round for another club
    others = {f"x{c}": games_for(f"Club {c}", ["S40"] * 6, start=LAST) for c in "CD"}
    rows = [m for m, _ in base_rows()[:4]] + [market("signing", "MID", 3.0), market("newboy", "FWD", 1.0)]
    games = {**stayed, "signing": signing, **others}
    block = squads.next_block(LEAGUE, rows, games, NOW, owned=frozenset(), art={}, board=[(320, 0.0, 500)], lines=[])
    assert block is not None and block["record"] == "2025/26" and block["rounds"] == 6
    c = block["clubs"][0]
    assert c["players"]["signing"]["from"] == "Club B"
    assert c["players"]["signing"]["played"] == "S" * 6
    assert [p["slug"] for p in c["newcomers"]] == ["newboy"]  # no LaLiga record: listed, never guessed
    team = next(t for t in c["teams"] if t["id"] == c["pro"]["0.9"]["full"][-1]["id"])
    assert "signing" in team["cards"] and team["cov"] == 1.0
    assert team["proof"] == {"games": 0, "five": 0, "mean": None, "clears": 0}  # nothing of 2026/27 in these rows


def test_the_proof_is_how_last_augusts_pick_did_this_season():
    last = {s: games_for("Club A", ["S50"] * 4, start=LAST) for s in ("keeper", "back", "mid", "striker", "wide")}
    now = {s: games_for("Club A", ["S60", "S60", None]) for s in ("keeper", "back", "mid", "striker", "wide")}
    games = {s: last[s] + now[s] for s in last}
    games |= {f"x{c}": games_for(f"Club {c}", ["S40"] * 4, start=LAST) for c in "BCD"}  # the rest of the league
    block = squads.next_block(
        LEAGUE, [m for m, _ in base_rows()], games, NOW, owned=frozenset(), art={}, board=[(320, 0.0, 500)], lines=[]
    )
    team = next(t for t in block["clubs"][0]["teams"] if t["id"] == block["clubs"][0]["pro"]["0.9"]["full"][-1]["id"])
    assert team["proof"] == {"games": 3, "five": 2, "mean": round(330 * 2 / 3, 1), "clears": 2}  # 5 x 60 + captain


# ---- Q4: two clubs, one team from both, each club's game a try of its round


def five_of(club: str, plays: list[str | None]) -> list[tuple[dict, list[str | None]]]:
    return [
        (market(f"{club[-1].lower()}-{pos.lower()}{i}", pos, 2.0, club=club), plays)
        for i, pos in enumerate(("GK", "DEF", "MID", "FWD", "MID"))
    ]


def clubs_of(*squads_: list[tuple[dict, list[str | None]]]):
    out = []
    for rows in squads_:
        name = rows[0][0]["club"]
        games = {m["slug"]: games_for(name, plays) for m, plays in rows}
        out.append(squads.club(name, [m for m, _ in rows], games, LEAGUE, NOW, owned=frozenset(), art={}))
    return out


def test_two_tries_in_a_round_a_miss_is_forgiven_when_the_next_try_clears():
    board = [(320, 0.0, 500), (360, 5.0, 0)]
    out = squads.ladder([300, 330, 300, 300], board, rounds=[0, 0, 1, 1])
    assert [s["res"] for s in out["path"]] == ["miss", "clear", "miss", "miss"]
    assert out["clears"] == 1 and out["path"][-1]["back"] is True


def test_a_pair_does_not_double_the_team_when_the_second_club_adds_nothing():
    a, b = clubs_of(five_of("Club A", ["S60"] * 6), five_of("Club B", ["S30"] * 6))
    pair = squads.pair_club(a, b)
    team = squads.pick(pair.pro, budget=100, target=1.0, owned=False)
    assert {pair.players[s].mine is not None for s in team.cards} == {True}
    assert all(s.startswith("a-") for s in team.cards) and len(team.cards) == 5


def test_a_pair_covers_the_rounds_each_club_alone_misses():
    a, b = clubs_of(five_of("Club A", ["S60", None] * 3), five_of("Club B", [None, "S50"] * 3))
    assert squads.pick(a.pro, budget=100, target=0.9, owned=False) is None  # alone: five in half the rounds
    pair = squads.pair_club(a, b)
    team = squads.pick(pair.pro, budget=100, target=0.9, owned=False)
    assert team is not None and team.cov == 1.0 and len(team.cards) == 10


def test_the_pairs_blocks_list_every_pair_and_mark_the_other_clubs_games():
    rows = [
        m for m, _ in five_of("Club A", ["S60"] * 4) + five_of("Club B", ["S50"] * 4) + five_of("Club C", ["S40"] * 4)
    ]
    games: dict = {}
    for club_name, plays in (("Club A", ["S60"] * 4), ("Club B", ["S50"] * 4), ("Club C", ["S40"] * 4)):
        games |= {m["slug"]: games_for(club_name, plays) for m, _ in five_of(club_name, plays)}
    picker, details = squads.pairs_blocks(
        LEAGUE, rows, games, NOW, owned=frozenset(), art={}, board=[(320, 0.0, 500)], lines=[]
    )
    json.dumps(picker), json.dumps(details)
    assert len(picker["pairs"]) == 3 and set(details) == {p["id"] for p in picker["pairs"]}
    one = details[squads.pair_id("Club A", "Club B")]["clubs"][0]
    assert one["rounds"] == [0, 0, 1, 1, 2, 2, 3, 3]
    assert one["players"]["a-gk0"]["played"] == "SxSxSxSx"


def test_the_nightly_pairs_take_the_records_last_day_as_prices():
    from app.jobs.squads_pairs import prices_of

    day1 = squads.record(
        None, {"aspas": {"in": 0.54, "inEst": 3.95, "cl": 0.44}, "saka": {"in": None, "inEst": 9.0, "cl": None}}, NOW
    )
    assert prices_of(day1) == {
        "aspas": {"in": 0.54, "inEst": None, "cl": 0.44},
        "saka": {"in": None, "inEst": 9.0, "cl": None},  # nothing listed: the estimate, as the day's search had it
    }
    assert prices_of(None) == {}


def test_the_pairs_game_against_each_other_is_one_try_whose_five_mixes_both_clubs():
    rows_a, rows_b = five_of("Club A", ["S60"] * 2), five_of("Club B", ["S50"] * 2)
    a, b = clubs_of(rows_a, rows_b)
    for x, other in ((a, b), (b, a)):  # game 0: the two clubs meet
        x.games[0]["id"], x.games[0]["opponent"] = "Game:derby", other.name
    pair = squads.pair_club(a, b)
    assert len(pair.games) == 3 and pair.games[0]["club"] == "both"
    assert pair.players["a-gk0"].mine.tolist() == [True, True, False]
    assert pair.players["b-gk0"].mine.tolist() == [True, False, True]


def test_an_in_season_card_scores_its_season_bonus_the_classic_card_does_not_and_the_captain_counts_raw():
    rows = [*base_rows()[:4], (market("wide", "MID", 3.0), ["S80"] * 6)]
    games = {m["slug"]: games_for("Club A", plays) for m, plays in rows}
    c = squads.club("Club A", [m for m, _ in rows], games, LEAGUE, NOW, owned=frozenset(), art={}, season=0.05)
    cards = ("keeper", "back", "mid", "striker", "wide")
    assert squads.series(c, cards)["best"][0] == round(1.05 * (50 * 4 + 80) + 0.5 * 80, 1)
    assert squads.series(c, cards, classic="keeper")["best"][0] == round(1.05 * (50 * 3 + 80) + 50 + 0.5 * 80, 1)
    team = squads.pick(c.pro, budget=100, target=1.0, owned=False)
    assert round(team.mean, 1) == round(1.05 * (50 * 4 + 80) + 0.5 * 80, 1)  # the search counts it the same way


def test_the_step_clock_a_step_started_right_after_a_clear_has_until_the_end_of_the_next_matchday():
    # Sorare's "What is Pro?" (20 Nov 2026): a step must be cleared by the end of the matchday it was started in, with 4
    # lives; one started later in the matchday of a clear has until the end of the following matchday.
    board = [(320, 0.0, 500), (360, 5.0, 0), (380, 10.0, 0)]
    out = squads.ladder([330, 300, 370], board, rounds=[0, 0, 1])
    assert [s["target"] for s in out["path"]] == [320, 360, 360]  # the 360 step lives on into the next matchday
    assert [s["res"] for s in out["path"]] == ["clear", "miss", "clear"] and out["path"][1]["back"] is False
    one = squads.ladder([330, 300, 370], board)  # one club: a try a matchday, a miss fails the step
    assert [s["target"] for s in one["path"]] == [320, 360, 320] and one["path"][1]["back"] is True


def test_four_lives_a_step():
    board = [(320, 0.0, 500), (360, 5.0, 0)]
    out = squads.ladder([330, 300, 300, 300, 300, 330], board, rounds=[0, 0, 0, 0, 0, 0])
    # the 360 step, started after the clear, has four lives: the fourth miss fails it, and the board starts again
    assert [s["target"] for s in out["path"]] == [320, 360, 360, 360, 360, 320]
    assert out["path"][4]["back"] is True and out["clears"] == 2


def test_start_of_season_pairs_give_each_club_its_own_try_a_round():
    last = {}
    for name in ("Club A", "Club B", "Club C"):
        last |= {m["slug"]: games_for(name, plays, start=LAST) for m, plays in five_of(name, ["S50"] * 4)}
    rows = [m for name in ("Club A", "Club B", "Club C") for m, _ in five_of(name, ["S50"] * 4)]
    out = squads.pairs_blocks(
        LEAGUE, rows, last, NOW, owned=frozenset(), art={}, board=[(320, 0.0, 500)], lines=[], start_of_season=True
    )
    assert out is not None
    picker, details = out
    one = details[squads.pair_id("Club A", "Club B")]["clubs"][0]
    assert one["rounds"] == [0, 0, 1, 1, 2, 2, 3, 3]  # "R1" of each club is its own try, not one shared game
    assert len(picker["pairs"]) == 3


# ---- Q6: the fixture run


def grid_of(teams: dict[str, list[tuple[str, str, str, str, int | None]]]) -> dict:
    """{code: [(kickoff, venue, opponent code, status, bucket)]} as the fixture grid publishes it."""
    return {
        "teams": [
            {
                "code": code,
                "name": f"Grid {code}",
                "crest_url": f"https://crests.football-data.org/{code}.png",
                "cells": [
                    [
                        {
                            "kickoff_utc": at,
                            "venue": venue,
                            "opponent_code": opp,
                            "status": status,
                            "prediction": {"bucket": bucket, "label": f"label {bucket}"} if bucket else None,
                        }
                    ]
                    for at, venue, opp, status, bucket in cells
                ],
            }
            for code, cells in teams.items()
        ]
    }


def test_the_fixture_run_is_the_clubs_next_six_league_games_found_by_its_kickoffs_not_its_name():
    c = club_of(base_rows())  # six weekly games from 1 Sep 2026
    played = [(g["date"].replace("+00:00", "Z"), "H", "OPP", "finished", None) for g in c.games]
    ahead = [(f"2026-12-{d:02d}T20:00:00Z", "A" if d % 2 else "H", "RIV", "scheduled", 1 + d % 5) for d in range(1, 9)]
    grid = grid_of({"OPP": [], "AAA": played + ahead, "RIV": []})
    runs = squads.runs(grid, [c])
    run = runs["Club A"]
    assert len(run) == 6 and run[0]["date"].startswith("2026-12-01") and run[0]["home"] is False
    assert run[0]["bucket"] == 2 and run[0]["label"] == "label 2" and run[0]["opponent"] == "Grid RIV"


# ---- Any clubs: one best team a league, any five of a matchday in one lineup


def test_any_clubs_mixes_players_whose_games_are_on_different_days_of_a_matchday():
    # Club A plays Saturdays, Club B Sundays: neither fields five alone, together they do every matchday
    sat, sun = datetime(2026, 9, 5, 16, tzinfo=UTC), datetime(2026, 9, 6, 16, tzinfo=UTC)
    a = [
        (market(f"a-{p}", pos, 2.0, club="Club A"), ["S60"] * 4)
        for p, pos in (("gk", "GK"), ("d1", "DEF"), ("d2", "DEF"))
    ]
    b = [(market(f"b-{p}", pos, 2.0, club="Club B"), ["S60"] * 4) for p, pos in (("m1", "MID"), ("f1", "FWD"))]
    games = {m["slug"]: games_for("Club A", plays, start=sat) for m, plays in a}
    games |= {m["slug"]: games_for("Club B", plays, start=sun) for m, plays in b}
    others = {f"x{c}": games_for(f"Club {c}", ["S40"] * 4, start=sat) for c in "CD"}  # the rest of the league
    block = squads.any_block(
        LEAGUE, [m for m, _ in a + b], {**games, **others}, NOW, owned=frozenset(), art={}, board=None, lines=[]
    )
    assert block is not None
    entry = block["clubs"][0]
    team = next(t for t in entry["teams"] if t["id"] == entry["pro"]["1.0"]["full"][-1]["id"])
    assert sorted(team["cards"]) == ["a-d1", "a-d2", "a-gk", "b-f1", "b-m1"] and team["cov"] == 1.0
    assert entry["players"]["b-m1"]["from"] == "Club B"  # each card's club


def test_before_kickoff_a_pick_that_did_not_start_scores_nothing():
    rows = [*base_rows(), (market("bench", "MID", 3.0), [None] * 6)]
    games = {m["slug"]: games_for("Club A", plays) for m, plays in rows}
    for g in (g for gs in games.values() for g in gs):
        g["sofix_x"] = 90.0 if g is games["bench"][0] else 40.0  # xS loved the benched midfielder in game one
    c = squads.club("Club A", [m for m, _ in rows], games, LEAGUE, NOW, owned=frozenset(), art={})
    cards = ("keeper", "back", "mid", "striker", "wide", "bench")
    assert squads._player_out(c.players["bench"])["xs"][:2] == [90.0, 40.0]  # each game's number, for a bar's lineup
    blind = squads.series(c, cards, blind=True)
    assert blind["xsReal"][0] == 50 * 4 + 0 + 0.5 * 0  # picked and captained on his xS, he did not play: 0, captain too
    assert squads.series(c, cards)["xsReal"][0] == 50 * 5 + 0.5 * 50  # after the teamsheets he is never picked


def test_the_any_clubs_block_reads_as_a_club_block():
    sat = datetime(2026, 9, 5, 16, tzinfo=UTC)
    rows = [m for name in ("Club A", "Club B") for m, _ in five_of(name, ["S50"] * 3)]
    games = {}
    for name in ("Club A", "Club B", "Club C"):
        games |= {m["slug"]: games_for(name, plays, start=sat) for m, plays in five_of(name, ["S50"] * 3)}
    block = squads.any_block(LEAGUE, rows, games, NOW, owned=frozenset(), art={}, board=None, lines=[])
    assert block is not None
    assert all({"id", "date", "home", "opponent", "crest"} <= set(g) for g in block["clubs"][0]["games"])


def test_any_clubs_scores_a_team_on_its_median_five_not_the_luckiest():
    rows = [
        *base_rows(),
        (market("hot", "FWD", 3.0), ["S90", None, None, None, None, None]),
        (market("dud", "MID", 3.0), ["S10", None, None, None, None, None]),
    ]
    games = {m["slug"]: games_for("Club A", plays) for m, plays in rows}
    c = squads.club("Club A", [m for m, _ in rows], games, LEAGUE, NOW, owned=frozenset(), art={})
    team = ("keeper", "back", "mid", "striker", "wide", "hot", "dud")
    median, cov = squads._median_score(c, team, squads.CAPTAIN)
    s = squads.series(c, team)
    assert cov == 1.0
    assert round(median, 1) == round(sum(v for v in s["median"] if v is not None) / 6, 1)
    assert median < squads._score(c, team, squads.CAPTAIN)[0]  # game one's best five flatters it, its median does not


def test_a_clubs_european_games_show_beside_its_league_games_but_never_count_for_pro():
    # the owner, 10 Dec 2026: "Add the european games if they have". Each European game of the club this season, with
    # who started, came on or did not play, his score and minutes; Pro and the Arena still count league games only.
    rows = base_rows()
    games = {m["slug"]: games_for("Club A", plays) for m, plays in rows}

    def cup(i: int, slug: str, started: bool, score: float, mins: int, comp: str = "uefa-europa-league") -> dict:
        return {
            "game_id": f"Game:cup:{i}",
            "date": datetime(2026, 9, 4 + 7 * i, tzinfo=UTC),
            "competition": comp,
            "home": "Club A" if i == 0 else "Away FC",
            "away": "Away FC" if i == 0 else "Club A",
            "status": "FINAL",
            "started": started,
            "played": mins > 0,
            "mins": mins,
            "score": score,
            "sofix_x": None,
        }

    games["keeper"] += [cup(0, "keeper", True, 61.0, 90), cup(1, "keeper", True, 44.0, 90)]
    games["back"] += [cup(1, "back", False, 33.0, 20)]
    # another club's European game (a player who moved in the summer) and an unfinished one are left out
    games["mid"] += [{**cup(2, "mid", True, 70.0, 90), "home": "Old Club", "away": "Away FC"}]
    games["striker"] += [{**cup(3, "striker", False, 0.0, 0), "status": "PENDING"}]
    c = squads.club("Club A", [m for m, _ in rows], games, LEAGUE, NOW, owned=frozenset(), art={})
    assert [g["id"] for g in c.europe] == ["Game:cup:0", "Game:cup:1"]
    assert c.europe[0] | {"date": None} == {
        "id": "Game:cup:0",
        "date": None,
        "comp": "uefa-europa-league",
        "home": True,
        "opponent": "Away FC",
    }
    out = squads._player_out(c.players["keeper"])
    assert out["eu"] == {"played": "SS", "scores": [61.0, 44.0], "mins": [90, 90]}
    assert squads._player_out(c.players["back"])["eu"] == {"played": "-B", "scores": [0.0, 33.0], "mins": [0, 20]}
    assert len(c.games) == 6 and c.players["keeper"].scores.tolist() == [50.0] * 6  # league only, as before
    # Sorare's crest of the opponent goes on each European game; a club with none publishes no "eu" at all
    block = squads.club_block(c, None, squads.CAPTAIN)
    squads.dress_europe([c], {"Club A": "crest:a", "Away FC": "crest:away"})
    assert c.europe[0]["crest"] == "crest:away" and c.europe[1]["crest"] == "crest:away"
    assert block["europe"] == c.europe
    plain = club_of(base_rows())
    assert "europe" not in squads.club_block(plain, None, squads.CAPTAIN)
    assert "eu" not in squads._player_out(plain.players["keeper"])
    assert 'game(id: "cup:0")' in squads.GAME_ART.format(a="g0", id="cup:0")


def euro(gid: str, at: datetime, home: str, away: str, play: str = "S50", comp: str = "uefa-europa-league") -> dict:
    """One European game of one player, as `games_for` writes a league game."""
    return {
        **games_for(home, [play], start=at)[0],
        "game_id": gid,
        "competition": comp,
        "home": home,
        "away": away,
    }


WED = datetime(2026, 9, 9, 19, tzinfo=UTC)


def test_a_game_saved_under_two_spellings_of_a_club_is_one_game_of_that_club():
    # Villarreal v Sabah, 8 Dec 2026: 12 players' rows said "Villarreal CF", 4 said "Villarreal", and those 4 were dropped, so
    # they read as not having played. Sorare's short and full names of a club are one club: each game keeps its usual spelling.
    games = {
        "a": [*games_for("Villarreal CF", ["S50"] * 3), euro("G", WED, "Villarreal CF", "Sabah FK")],
        "b": [*games_for("Villarreal CF", ["S50"] * 3), euro("G", WED, "Villarreal", "Sabah", "S71")],
    }
    squads.one_spelling(games)
    assert {(g["home"], g["away"]) for gs in games.values() for g in gs if g["game_id"] == "G"} == {
        ("Villarreal CF", "Sabah FK")
    }
    rows = [market("a", "DEF", 1.0, club="Villarreal"), market("b", "MID", 1.0, club="Villarreal")]
    c = squads.club("Villarreal", rows, games, LEAGUE, NOW, owned=frozenset(), art={})
    assert c is not None and [c.players[s].cups for s in "ab"] == [[("S", 50.0, 90)], [("S", 71.0, 90)]]


def test_two_clubs_show_both_clubs_european_games_each_to_its_own_players():
    a_rows, b_rows = five_of("Club A", ["S60"] * 4), five_of("Club B", ["S50"] * 4)
    games = {m["slug"]: games_for(m["club"], plays) for m, plays in a_rows + b_rows}
    games["a-gk0"].append(euro("GA", WED, "Club A", "Roma"))
    games["b-gk0"].append(euro("GB", WED + timedelta(days=1), "Lens", "Club B", "S33"))
    games["a-mid2"].append(euro("GAB", WED + timedelta(days=14), "Club A", "Club B", "B20:9"))
    games["b-mid2"].append(euro("GAB", WED + timedelta(days=14), "Club A", "Club B", "S44"))
    rows = [m for m, _ in a_rows + b_rows]
    out = squads.pairs_blocks(
        LEAGUE, rows, games, NOW, owned=frozenset(), art={}, board=None, lines=[], crests={"Roma": "crest:roma"}
    )
    assert out is not None
    one = out[1][squads.pair_id("Club A", "Club B")]["clubs"][0]
    assert [(g["id"], g["club"], g["opponent"], g["crest"]) for g in one["europe"]] == [
        ("GA", "Club A", "Roma", "crest:roma"),
        ("GB", "Club B", "Lens", None),
        ("GAB", "both", "Club B", None),
    ]
    assert one["players"]["a-gk0"]["eu"]["played"] == "Sx-" and one["players"]["b-gk0"]["eu"]["played"] == "xS-"
    assert one["players"]["a-mid2"]["eu"]["played"] == "-xB" and one["players"]["b-mid2"]["eu"]["scores"][2] == 44.0


def test_last_season_and_any_clubs_show_each_players_own_european_games_a_column_a_midweek():
    wed = datetime(2025, 9, 17, 19, tzinfo=UTC)
    games = {s: games_for("Club A", ["S50"] * 6, start=LAST) for s in ("keeper", "back", "mid", "striker")}
    games["wide"] = games_for("Club B", ["S70"] * 6, start=LAST)  # joined in the summer
    games |= {f"x{c}": games_for(f"Club {c}", ["S40"] * 6, start=LAST) for c in "CD"}
    games["keeper"].append(euro("GA", wed, "Roma", "Club A", "S61"))
    games["wide"] += [
        euro("GB", wed + timedelta(days=1), "Club B", "Lens", "B30:12"),
        euro("GC", wed + timedelta(days=14), "Club B", "Porto"),
    ]
    rows = [m for m, _ in base_rows()]
    block = squads.next_block(
        LEAGUE, rows, games, NOW, owned=frozenset(), art={}, board=None, lines=[], crests={"Roma": "crest:roma"}
    )
    assert block is not None
    c = block["clubs"][0]
    assert [(g["opponent"], g["home"], g["crest"]) for g in c["europe"]] == [
        ("Roma", False, "crest:roma"),
        ("", False, None),
    ]
    assert c["players"]["keeper"]["eu"]["played"] == "Sx" and c["players"]["keeper"]["eu"]["scores"][0] == 61.0
    assert c["players"]["wide"]["eu"]["played"] == "BS" and c["players"]["wide"]["eu"]["mins"] == [12, 90]
    assert c["players"]["back"]["eu"]["played"] == "-x"  # his club played that week without him; then nobody of it did

    anyone = squads.any_block(
        LEAGUE, rows, games, NOW, owned=frozenset(), art={}, board=None, lines=[], start_of_season=True
    )
    assert anyone is not None
    assert [(g["opponent"], g["crest"]) for g in anyone["clubs"][0]["europe"]] == [("", None), ("", None)]


def test_one_question_a_club_names_every_european_crest():
    games = {
        "a": [euro("G1", WED, "Club A", "Roma"), euro("G2", WED + timedelta(days=7), "Lens", "Club A")],
        "b": [euro("G3", WED, "Roma", "Lens"), *games_for("Club A", ["S50"])],
    }

    class Client:
        asked: list[str] = []

        def query(self, query: str) -> dict:
            self.asked.append(query)
            return {
                "football": {
                    "g0": {
                        "homeTeam": {"slug": "a", "pictureUrl": "h0"},
                        "awayTeam": {"slug": "roma", "pictureUrl": None},
                    },
                    "g1": None,
                }
            }

    client = Client()
    crests = squads.europe_crests(client, games, {"roma": "uefa-roma"})  # type: ignore[arg-type]
    assert len(client.asked) == 1 and client.asked[0].count("game(id:") == 2  # G1 and G2 name all three clubs
    # Sorare has no picture of some clubs: the crest the Table page has
    assert crests == {"Club A": "h0", "Roma": "uefa-roma"}


def test_the_refresh_asks_sorare_nothing_once_its_connection_is_closed() -> None:
    """11-13 Dec 2026: Squads' crest lookup used the run's client after its `with` block, so every daily Squads run failed and the
    prices on the page stayed two days old."""
    tree = ast.parse(inspect.getsource(sorare_job))
    for f in (n for n in ast.walk(tree) if isinstance(n, ast.FunctionDef)):
        opened = [
            w
            for w in ast.walk(f)
            if isinstance(w, ast.With) and any(getattr(i.optional_vars, "id", "") == "client" for i in w.items)
        ]
        if opened:
            end = max(w.end_lineno or 0 for w in opened)
            late = [n.lineno for n in ast.walk(f) if isinstance(n, ast.Name) and n.id == "client" and n.lineno > end]
            assert late == [], f"{f.name} uses the closed client on lines {late}"


def test_latest_prices_keep_what_is_listed_apart_from_the_market_value() -> None:
    today: dict[str, squads.Price] = {
        "b": {"in": None, "inEst": 4.0, "cl": 1.5},
        "a": {"in": 2.5, "inEst": 3.0, "cl": None},
    }
    assert squads.latest(today) == {"players": {"a": [2.5, 3.0, None], "b": [None, 4.0, 1.5]}}
