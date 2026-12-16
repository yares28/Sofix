"""Match insights for the Team page's Best five (owner's ask, 16 Dec 2026; the canvas "Sofix match insights").

    python -m app.jobs.match_insights [--games .cache/sorare_games.jsonl] [--out ../frontend/.blocks/match_insights.json]

For each LaLiga club, and each club it can meet in LaLiga, only the facts that came out unusual; a game with nothing unusual
shows nothing:

- the club's own: a run of LaLiga results, or a count in its last 10 LaLiga games, that LaLiga's own rates make a 5% chance
  or less; its home or away wins this season, as rare; a per-game figure this season where it is first or last in LaLiga and
  20% or more off the usual; the share of duels it wins (first or last) and its starters' Sorare points (top or bottom two);
- between the two: their LaLiga record since 2016/17 and its runs, as rare, and one club's attack against the other's defence
  when both are in LaLiga's top three at the same end;
- Sorare: the points a start each position scores facing a club, published when a position scores 10% or more off its usual
  in 70% of 8 or more games since last season (on the real games 5 club-positions; shuffled opponents give 0.7); and the
  players who score 15% or more above, or below, their usual against a club in all but one of 3 or more starts.

Results and match figures come from football-data.co.uk's LaLiga files (2016/17 on), the Sorare ones from the kept LaLiga
games (`app.jobs.export_games`). A start is 60 minutes or more. Rebuilt by the "Keep every LaLiga game" run each morning
(.github/workflows/games-export.yml), after it has read the day's games, and published to R2 as `match_insights`.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import logging
import math
import sys
from collections import defaultdict
from collections.abc import Callable, Iterable, Mapping, Sequence
from datetime import UTC, datetime
from pathlib import Path
from statistics import mean, median
from typing import Any

import httpx

from app.logging_config import configure_logging
from app.services import r2
from app.services.team_registry import by_history_name, by_odds_name
from app.sources.football_data_co_uk import fetch_season_csv

logger = logging.getLogger(__name__)

KEY = "match_insights"
FIRST_SEASON = 2016  # 2016/17, the first LaLiga file kept
ALPHA = 0.05  # a fact shows when its chance under LaLiga's own rates is this or less
RUN = 3  # shortest run worth a word
LAST = 10  # the recent games a count looks at
VENUE_GAMES = 4  # home or away games this season before their wins can say anything
RANK_GAMES = 5  # games this season before a club's per-game figure is ranked
RANK_GAP = 0.20  # first or last, and this far off LaLiga's usual
H2H_GAMES = 3
TOP = 3  # an attack against a defence: both in LaLiga's top three at the same end
START_MINUTES = 60
POSITION_GAMES, POSITION_EDGE, POSITION_SHARE = 8, 0.10, 0.70
USUAL_STARTS = 5  # starts in a season before a player's usual counts for the position rule
PLAYER_STARTS, PLAYER_VS, PLAYER_EDGE = 10, 3, 0.15
GROUPS = ("GK", "DEF", "MID", "FWD")
SIDES = (("H", "A"), ("A", "H"))
CSV_COLUMNS = {"shots": "S", "sot": "ST", "corners": "C", "yellows": "Y", "fouls": "F", "xg": "xG"}

Fact = dict[str, Any]
View = dict[str, Any]


def season_of(date: str) -> int:
    """The year a season starts in: 2026 for 2026/27."""
    year, month = int(date[:4]), int(date[5:7])
    return year if month >= 7 else year - 1


def label(season: int) -> str:
    return f"{season}/{str(season + 1)[-2:]}"


def _number(value: Any) -> float | None:
    try:
        out = float(value)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(out) else out


def results(rows: Iterable[Mapping[str, Any]], season: int) -> list[dict[str, Any]]:
    """One season's LaLiga results from football-data.co.uk's file: the score and each side's match figures."""
    out = []
    for r in rows:
        home_goals, away_goals = _number(r.get("FTHG")), _number(r.get("FTAG"))
        if not isinstance(r.get("HomeTeam"), str) or home_goals is None or away_goals is None:
            continue
        day, month, year = str(r["Date"]).split("/")
        game: dict[str, Any] = {
            "season": season,
            "date": f"{'20' + year if len(year) == 2 else year}-{month}-{day}",
            "H": {"team": r["HomeTeam"], "goals": int(home_goals)},
            "A": {"team": r["AwayTeam"], "goals": int(away_goals)},
        }
        for side, _ in SIDES:
            game[side] |= {key: _number(r.get(side + col)) for key, col in CSV_COLUMNS.items()}
        out.append(game)
    return out


# ---------------------------------------------------------------- results


def view(game: Mapping[str, Any], team: str) -> View:
    """The game from one side: goals for and against, where it played and whom."""
    me, them = ("H", "A") if game["H"]["team"] == team else ("A", "H")
    return {
        "game": game,
        "home": me == "H",
        "opp": game[them]["team"],
        "gf": game[me]["goals"],
        "ga": game[them]["goals"],
        "me": game[me],
        "them": game[them],
    }


TESTS: dict[str, Callable[[View], bool]] = {
    "W": lambda v: v["gf"] > v["ga"],
    "L": lambda v: v["gf"] < v["ga"],
    "U": lambda v: v["gf"] >= v["ga"],
    "NW": lambda v: v["gf"] <= v["ga"],
    "scored": lambda v: v["gf"] > 0,
    "blank": lambda v: v["gf"] == 0,
    "cs": lambda v: v["ga"] == 0,
    "conceded": lambda v: v["ga"] > 0,
    "btts": lambda v: v["gf"] > 0 and v["ga"] > 0,
    "o25": lambda v: v["gf"] + v["ga"] > 2,
    "u25": lambda v: v["gf"] + v["ga"] < 3,
}
RUNS = {
    "W": "LaLiga wins in a row",
    "L": "LaLiga defeats in a row",
    "U": "LaLiga games in a row unbeaten",
    "NW": "LaLiga games in a row without a win",
    "scored": "LaLiga games in a row with a goal",
    "blank": "LaLiga games in a row without a goal",
    "cs": "LaLiga clean sheets in a row",
    "conceded": "LaLiga games in a row conceding",
    "btts": "LaLiga games in a row with both sides scoring",
    "o25": "LaLiga games in a row with 3 or more goals",
    "u25": "LaLiga games in a row with 2 goals or fewer",
}
COUNTS = {
    "W": "wins in their last 10 LaLiga games",
    "L": "defeats in their last 10 LaLiga games",
    "cs": "clean sheets in their last 10 LaLiga games",
    "blank": "of their last 10 LaLiga games without a goal",
    "btts": "of their last 10 LaLiga games had both sides scoring",
    "o25": "of their last 10 LaLiga games had 3 or more goals",
}
# a run that says no more than another of the same length
TWINS = {"U": "W", "NW": "L", "conceded": "btts", "scored": "btts"}


def rates(games: Iterable[Mapping[str, Any]]) -> dict[str, float]:
    """How often each test holds for one side of a LaLiga game, over every game kept."""
    views = [view(g, g[s]["team"]) for g in games for s in ("H", "A")]
    return {key: sum(test(v) for v in views) / len(views) for key, test in TESTS.items()}


def run_of(views: list[View], key: str) -> int:
    k = 0
    for v in reversed(views):
        if not TESTS[key](v):
            break
        k += 1
    return k


def tail(k: int, n: int, p: float) -> float:
    """The chance of a count at least this far from the usual, on its own side."""
    upper = k / n >= p
    ks = range(k, n + 1) if upper else range(0, k + 1)
    return sum(math.comb(n, i) * p**i * (1 - p) ** (n - i) for i in ks)


def fact(big: str, text: str, weight: float, **extra: Any) -> Fact:
    return {"f": big, "t": text, "w": round(weight, 6), **extra}


def spell(team: str, games: Sequence[Mapping[str, Any]]) -> list[View]:
    """A club's LaLiga games, back through the seasons it spent in LaLiga without a break."""
    seasons = sorted({g["season"] for g in games}, reverse=True)
    played = {g["season"] for g in games if team in (g["H"]["team"], g["A"]["team"])}
    keep: set[int] = set()
    for s in seasons:
        if s not in played:
            break
        keep.add(s)
    return [view(g, team) for g in games if g["season"] in keep and team in (g["H"]["team"], g["A"]["team"])]


def form(views: list[View], rate: Mapping[str, float]) -> list[Fact]:
    out = []
    runs = {key: run_of(views, key) for key in RUNS}
    for key, text in RUNS.items():
        k = runs[key]
        twin = TWINS.get(key)
        if k >= RUN and rate[key] ** k <= ALPHA and not (twin and runs[twin] == k):
            out.append(fact(str(k), text, rate[key] ** k))
    last = views[-LAST:]
    if len(last) == LAST:
        for key, text in COUNTS.items():
            k = sum(TESTS[key](v) for v in last)
            p = tail(k, LAST, rate[key])
            if k > 0 and p <= ALPHA and runs[key] < RUN:
                out.append(fact(f"{k}/{LAST}", text, p))
    return out


def venue(views: list[View], season: int, rate: Mapping[str, float]) -> list[Fact]:
    out = []
    for home, word, at in ((True, "home", "H"), (False, "away", "A")):
        here = [v for v in views if v["game"]["season"] == season and v["home"] == home]
        wins = sum(TESTS["W"](v) for v in here)
        if len(here) >= VENUE_GAMES and (p := tail(wins, len(here), rate["W"])) <= ALPHA:
            out.append(fact(f"{wins}/{len(here)}", f"{word} wins this season", p, at=at))
    return out


# per-game figures this season: key, the figure, theirs (False) or the opponent's (True), its noun
STATS: tuple[tuple[str, str, bool, str], ...] = (
    ("goals", "goals", False, "goals"),
    ("goals against", "goals", True, "goals conceded"),
    ("xG", "xg", False, "xG"),
    ("xG against", "xg", True, "xG allowed"),
    ("shots", "shots", False, "shots"),
    ("shots against", "shots", True, "shots allowed"),
    ("shots on target", "sot", False, "shots on target"),
    ("shots on target against", "sot", True, "shots on target allowed"),
    ("corners", "corners", False, "corners"),
    ("corners against", "corners", True, "corners conceded"),
    ("yellow cards", "yellows", False, "yellow cards"),
    ("fouls", "fouls", False, "fouls"),
    ("fouls won", "fouls", True, "fouls won"),
)
NOUN = {key: noun for key, _, _, noun in STATS}
# an attack against a defence: the first club's figure, the second's, the noun, the two verbs
MATCHUPS = (
    ("goals", "goals against", "goals", "score", "concede"),
    ("xG", "xG against", "xG", "create", "allow"),
    ("shots on target", "shots on target against", "shots on target", "take", "allow"),
    ("shots", "shots against", "shots", "take", "allow"),
    ("corners", "corners against", "corners", "win", "concede"),
    ("fouls", "fouls won", "fouls", "commit", "win"),
)
ORDINAL = {1: "", 2: "second ", 3: "third "}


def table(games: Sequence[Mapping[str, Any]], season: int) -> dict[str, dict[str, float]]:
    """Each club's per-game figures this season: {figure: {club: average}}, for clubs with enough games."""
    seen: dict[str, dict[str, list[float]]] = defaultdict(lambda: defaultdict(list))
    for g in games:
        if g["season"] != season:
            continue
        for me, them in SIDES:
            for key, col, theirs, _ in STATS:
                value = g[them if theirs else me][col]
                if value is not None:
                    seen[key][g[me]["team"]].append(value)
    return {key: {c: mean(v) for c, v in by.items() if len(v) >= RANK_GAMES} for key, by in seen.items()}


def place(tbl: Mapping[str, Mapping[str, float]], key: str, team: str) -> tuple[int, int, float, float] | None:
    """(rank from the top, rank from the bottom, its figure, LaLiga's usual), None when it is not ranked."""
    figures = tbl.get(key) or {}
    if team not in figures:
        return None
    order = sorted(figures, key=lambda c: figures[c], reverse=True)
    i = order.index(team)
    return i + 1, len(order) - i, figures[team], mean(figures.values())


def ranks(tbl: Mapping[str, Mapping[str, float]], team: str) -> list[Fact]:
    out = []
    for key, _, _, noun in STATS:
        if not (pl := place(tbl, key, team)):
            continue
        top, bottom, me, usual = pl
        gap = me / usual - 1 if usual else 0
        for first, end, far in ((top, "most", gap >= RANK_GAP), (bottom, "fewest", gap <= -RANK_GAP)):
            if first == 1 and far:
                out.append(
                    fact(
                        f"{me:.1f}",
                        f"{noun} a game, the {end} in LaLiga (usual {usual:.1f})",
                        0.05 / (1 + abs(gap)),
                        k=key,
                    )
                )
    return out


def matchups(tbl: Mapping[str, Mapping[str, float]], a: str, b: str, names: Mapping[str, str]) -> list[Fact]:
    """The strongest attack-against-defence pair each way and at each end, both clubs in LaLiga's top three."""
    best: dict[tuple[str, int, bool], tuple[int, Fact]] = {}
    for x, y in ((a, b), (b, a)):
        for att, dfn, noun, verb_x, verb_y in MATCHUPS:
            px, py = place(tbl, att, x), place(tbl, dfn, y)
            if not px or not py:
                continue
            for end, word in ((0, "most"), (1, "fewest")):
                rx, ry = int(px[end]), int(py[end])
                if rx > TOP or ry > TOP:
                    continue
                score = rx * ry
                text = (
                    f"{noun} a game: {names[x]} {verb_x} the {ORDINAL[rx]}{word} in LaLiga, "
                    f"{names[y]} {verb_y} the {ORDINAL[ry]}{word}"
                )
                found = fact(f"{px[2]:.1f} · {py[2]:.1f}", text, 0.05 * score / TOP**2, uses={x: att, y: dfn})
                slot = (x, end, att == "fouls")
                if slot not in best or score < best[slot][0]:
                    best[slot] = (score, found)
    return [f for _, f in best.values()]


def between(
    a: str, b: str, games: Sequence[Mapping[str, Any]], rate: Mapping[str, float], names: Mapping[str, str]
) -> list[Fact]:
    """Their LaLiga record since the first file and its runs, each said from the side it favours."""
    out: list[Fact] = []
    meetings = [g for g in games if {g["H"]["team"], g["A"]["team"]} == {a, b}]
    n = len(meetings)
    if n < H2H_GAMES:
        return out
    since = label(meetings[0]["season"])
    va = [view(g, a) for g in meetings]
    wins = {a: sum(TESTS["W"](v) for v in va), b: sum(TESTS["L"](v) for v in va)}
    draws = n - wins[a] - wins[b]
    lead, other = (a, b) if wins[a] >= wins[b] else (b, a)
    p = tail(wins[lead], n, rate["W"])
    if wins[lead] == n and rate["W"] ** n <= ALPHA:
        out.append(
            fact(f"{n}/{n}", f"{names[lead]} wins against {names[other]} in LaLiga since {since}", rate["W"] ** n)
        )
    elif p <= ALPHA:
        out.append(
            fact(
                f"{wins[lead]}-{draws}-{wins[other]}",
                f"{names[lead]} won, drew and lost in {n} LaLiga games with {names[other]} since {since}",
                p,
            )
        )
    for side, opp in ((a, b), (b, a)):
        vs = [view(g, side) for g in meetings]
        won = run_of(vs, "W")
        for key, text in (
            ("W", f"{names[side]} wins in a row against {names[opp]} in LaLiga"),
            ("U", f"LaLiga games in a row {names[side]} unbeaten against {names[opp]}"),
            ("cs", f"{names[side]} clean sheets in a row against {names[opp]} in LaLiga"),
        ):
            k = run_of(vs, key)
            if k >= RUN and rate[key] ** k <= ALPHA and not (key == "U" and k == won) and not (key == "W" and k == n):
                out.append(fact(str(k), text, rate[key] ** k))
        at_home = [v for v in vs if v["home"]]
        k = run_of(at_home, "U")
        if k >= RUN and rate["U"] ** k <= ALPHA and k != run_of(vs, "U"):
            out.append(
                fact(
                    str(k),
                    f"{names[side]} home games in a row unbeaten against {names[opp]}",
                    rate["U"] ** k,
                    home=side,
                )
            )
    for key, text in (
        ("btts", "with both sides scoring"),
        ("o25", "with 3 or more goals"),
        ("u25", "with 2 goals or fewer"),
    ):
        k = run_of(va, key)
        if k >= RUN and rate[key] ** k <= ALPHA:
            out.append(fact(str(k), f"LaLiga games in a row {text} between {names[a]} and {names[b]}", rate[key] ** k))
    return out


# ---------------------------------------------------------------- Sorare


def _code(team: Mapping[str, Any]) -> str | None:
    info = by_odds_name(str(team.get("name") or ""))
    return info.code if info else None


def sorare_rows(games: Iterable[Mapping[str, Any]]) -> list[dict[str, Any]]:
    """Each start of 60 minutes or more in the kept LaLiga games: who, for which club, against which, his score."""
    out = []
    for g in games:
        sides = {
            g["home"]["slug"]: (_code(g["home"]), _code(g["away"])),
            g["away"]["slug"]: (_code(g["away"]), _code(g["home"])),
        }
        date = str(g["date"])[:10]
        for slug, p in (g.get("players") or {}).items():
            club, opp = sides.get(p.get("team"), (None, None))
            if (
                club
                and opp
                and p.get("started")
                and (p.get("mins") or 0) >= START_MINUTES
                and p.get("score") is not None
            ):
                out.append(
                    {
                        "slug": slug,
                        "date": date,
                        "season": season_of(date),
                        "club": club,
                        "opp": opp,
                        "pos": p.get("pos"),
                        "score": float(p["score"]),
                    }
                )
    return out


def position_strips(rows: list[dict[str, Any]], since: int) -> dict[str, list[dict[str, Any]]]:
    """What each position's starters score facing a club since `since`, with the clubs where one position scores off its usual game after game."""
    usual: dict[tuple[int, str], list[float]] = defaultdict(list)
    for r in rows:
        usual[(r["season"], r["slug"])].append(r["score"])
    own = {k: mean(v) for k, v in usual.items() if len(v) >= USUAL_STARTS and sum(v) > 0}
    edges: dict[tuple[str, str, str, str], list[float]] = defaultdict(
        list
    )  # (opp, pos, date, club) -> each starter's edge
    scores: dict[tuple[str, str], list[float]] = defaultdict(list)
    league: dict[str, list[float]] = defaultdict(list)
    for r in rows:
        if r["season"] < since or r["pos"] not in GROUPS:
            continue
        scores[(r["opp"], r["pos"])].append(r["score"])
        league[r["pos"]].append(r["score"])
        if u := own.get((r["season"], r["slug"])):
            edges[(r["opp"], r["pos"], r["date"], r["club"])].append(r["score"] / u - 1)
    per_game: dict[tuple[str, str], list[float]] = defaultdict(list)
    for (opp, pos, _, _), ds in edges.items():
        per_game[(opp, pos)].append(mean(ds))
    out: dict[str, list[dict[str, Any]]] = {}
    for opp in sorted({o for o, _ in scores}):
        cells, steady = [], False
        for pos in GROUPS:
            mine = scores.get((opp, pos)) or []
            if not mine or not league[pos]:
                continue
            ds = per_game.get((opp, pos)) or []
            edge = consistent(ds)
            steady |= edge is not None
            cell = {"pos": pos, "v": round(mean(mine), 1), "u": round(mean(league[pos]), 1), "n": len(ds)}
            if edge is not None:
                cell["d"] = round(edge, 3)
            cells.append(cell)
        if steady:
            out[opp] = cells
    return out


def consistent(edges: list[float]) -> float | None:
    """The median edge when it is 10% or more and most games lean the same way by at least half that; else None."""
    if len(edges) < POSITION_GAMES:
        return None
    m = median(edges)
    same = sum((d > 0) == (m > 0) and abs(d) >= POSITION_EDGE / 2 for d in edges) / len(edges)
    return m if abs(m) >= POSITION_EDGE and same >= POSITION_SHARE else None


def player_edges(
    rows: list[dict[str, Any]], season: int, names: Mapping[str, str]
) -> dict[str, dict[str, list[dict[str, Any]]]]:
    """Each club's current players who score far above or below their usual against a club: {club: {opp: [players]}}."""
    starts: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for r in rows:
        starts[r["slug"]].append(r)
    out: dict[str, dict[str, list[dict[str, Any]]]] = defaultdict(lambda: defaultdict(list))
    for slug, mine in starts.items():
        latest = max(mine, key=lambda r: r["date"])
        if latest["season"] != season or len(mine) < PLAYER_STARTS:
            continue
        usual = mean(r["score"] for r in mine)
        if usual <= 0:
            continue
        by_opp: dict[str, list[float]] = defaultdict(list)
        for r in mine:
            by_opp[r["opp"]].append(r["score"])
        for opp, scores in by_opp.items():
            if len(scores) < PLAYER_VS or opp == latest["club"]:
                continue
            m = mean(scores)
            above = sum(s > usual for s in scores)
            up = m >= usual * (1 + PLAYER_EDGE) and above >= len(scores) - 1
            down = m <= usual * (1 - PLAYER_EDGE) and len(scores) - above >= len(scores) - 1
            if up or down:
                name = names.get(slug) or " ".join(w.capitalize() for w in slug.split("-") if not w.isdigit())
                weight = 0.02 / (abs(m / usual - 1) / PLAYER_EDGE)
                out[latest["club"]][opp].append(
                    {
                        "slug": slug,
                        "name": name,
                        "v": round(m, 1),
                        "n": len(scores),
                        "u": round(usual, 1),
                        "w": round(weight, 6),
                    }
                )
    return {c: {o: sorted(ps, key=lambda p: p["w"]) for o, ps in by.items()} for c, by in out.items()}


def sorare_club_facts(
    rows: list[dict[str, Any]], games: Iterable[Mapping[str, Any]], season: int
) -> dict[str, list[Fact]]:
    """This season's duels won (first or last in LaLiga) and starters' Sorare points (top or bottom two), per club."""
    out: dict[str, list[Fact]] = defaultdict(list)
    duels: dict[str, list[float]] = defaultdict(lambda: [0.0, 0.0])
    for g in games:
        if season_of(str(g["date"])[:10]) != season:
            continue
        sides = {g["home"]["slug"]: _code(g["home"]), g["away"]["slug"]: _code(g["away"])}
        for p in (g.get("players") or {}).values():
            club = sides.get(p.get("team"))
            stats = p.get("stats") or {}
            if club:
                duels[club][0] += (stats.get("duel_won") or [0])[0]
                duels[club][1] += (stats.get("duel_lost") or [0])[0]
    share = {c: won / (won + lost) for c, (won, lost) in duels.items() if won + lost}
    if share:
        order = sorted(share, key=lambda c: share[c], reverse=True)
        out[order[0]].append(fact(f"{share[order[0]]:.0%}", "of their duels won, the most in LaLiga", 0.03))
        out[order[-1]].append(fact(f"{share[order[-1]]:.0%}", "of their duels won, the fewest in LaLiga", 0.03))
    starters: dict[str, list[float]] = defaultdict(list)
    for r in rows:
        if r["season"] == season:
            starters[r["club"]].append(r["score"])
    avg = {c: mean(v) for c, v in starters.items()}
    if len(avg) > 4:
        usual = mean(s for v in starters.values() for s in v)
        order = sorted(avg, key=lambda c: avg[c], reverse=True)
        for i, end in ((0, "most"), (1, "most"), (-1, "fewest"), (-2, "fewest")):
            c, nth = order[i], ORDINAL[abs(i) + (1 if i >= 0 else 0)]
            out[c].append(
                fact(
                    f"{avg[c]:.0f}",
                    f"Sorare points a start for their starters, the {nth}{end} in LaLiga (usual {usual:.0f})",
                    0.03 + 0.01 * (nth != ""),
                )
            )
    return out


# ---------------------------------------------------------------- the block


def build(
    history: list[dict[str, Any]],
    sorare: Sequence[Mapping[str, Any]],
    names: Mapping[str, str],
    now: datetime,
) -> dict[str, Any]:
    """Every LaLiga club's own facts, every pair's, the position strips and the players' records against each club."""
    season = season_of(now.date().isoformat())
    games = sorted(history, key=lambda g: g["date"])
    rate = rates(games)
    tbl = table(games, season)
    current = sorted({g[s]["team"] for g in games if g["season"] == season for s in ("H", "A")})
    codes = {t: info.code for t in current if (info := by_history_name(t))}
    clubs = {code: (info.name if (info := by_history_name(t)) else t) for t, code in codes.items()}
    rows = sorare_rows(sorare)
    sorare_facts = sorare_club_facts(rows, sorare, season)
    by_code = {code: t for t, code in codes.items()}

    out_clubs: dict[str, list[Fact]] = {}
    for team, code in codes.items():
        views = spell(team, games)
        found = form(views, rate) + venue(views, season, rate) + ranks(tbl, team) + sorare_facts.get(code, [])
        out_clubs[code] = sorted(found, key=lambda f: f["w"])
    pairs: dict[str, list[Fact]] = {}
    team_names = {t: clubs[c] for t, c in codes.items()}
    for i, a in enumerate(sorted(by_code)):
        for b in sorted(by_code)[i + 1 :]:
            ta, tb = by_code[a], by_code[b]
            found = between(ta, tb, games, rate, team_names) + matchups(tbl, ta, tb, team_names)
            for f in found:  # the clubs by their codes, as the page knows them
                if "home" in f:
                    f["home"] = codes[f["home"]]
                if "uses" in f:
                    f["uses"] = {codes[t]: key for t, key in f["uses"].items()}
            if found:
                pairs[f"{a}-{b}"] = sorted(found, key=lambda f: f["w"])
    return {
        "builtAt": now.isoformat(),
        "season": label(season),
        "since": label(season - 1),
        "names": clubs,
        "clubs": out_clubs,
        "pairs": pairs,
        "strips": {c: s for c, s in position_strips(rows, season - 1).items() if c in by_code},
        "players": {
            c: {o: ps for o, ps in by.items() if o in by_code}
            for c, by in player_edges(rows, season, names).items()
            if c in by_code
        },
    }


def load_history(folder: Path, now: datetime) -> list[dict[str, Any]]:
    """Every LaLiga file from 2016/17, the season being played asked again (an unchanged file costs a 304)."""
    current = season_of(now.date().isoformat())
    out = []
    for season in range(FIRST_SEASON, current + 1):
        try:
            frame = fetch_season_csv(season, folder, refresh=season == current)
        except httpx.HTTPStatusError as error:
            if season == current and error.response.status_code == 404:  # the new season's file is not up yet
                continue
            raise
        out += results(frame.to_dict("records"), season)
    return out


def main(argv: list[str] | None = None) -> int:
    configure_logging()
    here = Path(__file__).resolve().parents[2]
    parser = argparse.ArgumentParser(description="Build the Team page's match insights and publish them.")
    parser.add_argument("--games", type=Path, default=here / "data" / "raw" / "sorare_games.jsonl")
    parser.add_argument("--csv-dir", type=Path, default=here / "data" / "raw" / "football-data-co-uk")
    parser.add_argument(
        "--out",
        type=Path,
        help="also write the block here as {updatedAt, payload}: frontend/.blocks/match_insights.json for `npm run dev`",
    )
    args = parser.parse_args(argv)
    now = datetime.now(UTC)
    history = load_history(args.csv_dir, now)
    sorare = [json.loads(line) for line in args.games.read_text(encoding="utf-8").splitlines() if line.strip()]
    from app.sorare import card_art

    art = (r2.read(card_art.ART_KEY) or {}).get("players") or {}
    names = {s: c["name"] for s, c in art.items() if c.get("name")}
    if not names and args.out:  # a local run: the names the local blocks' Team pages carry
        for team in args.out.parent.glob("team_dynamics%3A*.json"):
            people = json.loads(team.read_text(encoding="utf-8"))["payload"]["page"]["people"]
            names |= {s: p["name"] for s, p in people.items() if p.get("name")}
    block = build(history, sorare, names, now)
    if args.out:
        text = json.dumps({"updatedAt": now.isoformat(), "payload": block}, ensure_ascii=False)
        args.out.write_text(text, encoding="utf-8")
        index = args.out.parent / "index.json"  # the local blocks folder lists each block's version
        if index.exists():
            versions = json.loads(index.read_text(encoding="utf-8"))
            versions[KEY] = hashlib.md5(text.encode()).hexdigest()
            index.write_text(json.dumps(versions, separators=(",", ":")), encoding="utf-8")
    written = r2.put_block(KEY, block, now)
    print(
        json.dumps(
            {
                "clubs": len(block["clubs"]),
                "pairs": len(block["pairs"]),
                "strips": len(block["strips"]),
                "written": written,
            }
        )
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
