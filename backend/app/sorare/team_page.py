"""The Team page of each LaLiga club, from the kept score timelines (plans/score-timelines.md Feature E, part 2).

Every figure is a count from the kept games, per competition: LaLiga (`L`), the club's European cup (`E`, when it plays one)
and both (`B`). Beside the coach sheet (app/sorare/coach_sheet.py) it says:

- who plays: every Sorare player of the club (its card roster and anyone who played), his share of the minutes, the change
  of his place over the last five games, his usual score as a starter and his range (lowest to highest), goals and assists;
- what a starter of the club scores against every club of the competition: the usual score, a bad and a good day (one start
  in ten below, one above), the all-around points (what is not decisive) and twelve counts a game of how they play;
- the kept-game ranks a grid cannot give: scored first, goals after 75', points from losing positions and dropped from
  winning, cards;
- the goals by period, how each goal came (set up, no assist, from a mistake, a penalty, an own goal) and who set up whom;
- the set pieces (corners, other set pieces, direct free-kick shots, penalties) of the games read with them;
- the goal difference a game with and without each player (270 minutes on the pitch and 180 off it at least);
- card picks: Sorare points of a usual start for each euro of an in-season Limited card (the player desk's prices);
- each game: the score, the goal minutes and every change;
- after a goal (Feature N): all-around points per 90 in the 15 minutes after the club scores and after it concedes, against
  each position's usual rate at the same stage of games with no goal in the 15 minutes before, for the team, each position
  and its regulars, beside the competition's, with a 10-90% band from resampling the games; and how often it replies, or
  concedes again, within 20 minutes of conceding.

What Sorare does not keep (a goal from a corner or a counter) is not guessed. Published inside `team_dynamics:<CODE>`.
"""

from __future__ import annotations

import random
import statistics
from collections import Counter, defaultdict
from collections.abc import Iterable, Mapping, Sequence
from typing import Any

from app.sorare import coach_sheet as sheet  # its game readers; it imports this module, so read at call time

LEAGUE = "laliga-es"
EUROPE = ("uefa-champions-league", "uefa-europa-league", "uefa-europa-conference-league")
BINS = ((1, 15), (16, 30), (31, 45), (46, 60), (61, 75), (76, 200))
TIERS = (("Star", 0.85), ("Key", 0.65), ("Important", 0.45), ("Rotation", 0.20))
ON_MINUTES, OFF_MINUTES = 270, 180
END = 200  # a player still on at the whistle: every goal to the end counts
POS = {"Goalkeeper": "GK", "Defender": "DEF", "Midfielder": "MID", "Forward": "FWD"}
DECISIVE = frozenset(
    {
        "goals",
        "goal_assist",
        "assist_penalty_won",
        "penalty_won",
        "clearance_off_line",
        "last_man_tackle",
        "penalty_save",
        "own_goals",
        "red_card",
        "error_lead_to_goal",
        "penalty_conceded",
        "penalty_kick_missed",
        "level_score",
    }
)
# label, the stats it adds up, higher is better (None: neither)
STYLE: tuple[tuple[str, tuple[str, ...], bool | None], ...] = (
    ("Shots on target", ("ontarget_scoring_att",), True),
    ("Big chances made", ("big_chance_created",), True),
    ("Into the box", ("pen_area_entries",), True),
    ("Final-third passes", ("successful_final_third_passes",), True),
    ("Passes completed", ("accurate_pass",), True),
    ("Duels won", ("duel_won",), True),
    ("Dribbles won", ("won_contest",), True),
    ("Tackles won", ("won_tackle",), True),
    ("Interceptions", ("interception_won",), True),
    ("Clearances", ("effective_clearance",), None),
    ("Ball lost", ("poss_lost_ctrl",), False),
    ("Fouls", ("fouls",), False),
)
# kept-game counts: higher is better?
KEPT = {
    "first": True,
    "late_for": True,
    "late_against": False,
    "from_behind": True,
    "dropped": False,
    "yellow": False,
    "red": False,
}
SET_PIECES = ("corners", "setPieces", "freeKickShots", "pens", "pensIn")
KINDS = ("assisted", "solo", "error", "pen", "own")
PICKS = 6
AFTER = 15  # minutes after a goal (plans/evidence/score-timelines/after_goal.py, the method of the 6 Dec reading)
REPLY = 20  # a reply or a second goal against, within this many minutes of conceding
REPLY_BY = 75  # a goal conceded later leaves too little game for either
NOT_EFFORT = frozenset({"level_score", "goals_conceded", "clean_sheet_60"})  # the goal itself and the clean sheet
DRAWS = 200
LINES = ("GK", "DEF", "MID", "FWD")
REGULARS = ("Star", "Key", "Important")
SET_TAKERS = 8


def _stats(player: Mapping[str, Any]) -> tuple[dict[str, float], dict[str, float]]:
    """Each stat's count and points over the game, from the timeline's changes."""
    count: dict[str, float] = defaultdict(float)
    points: dict[str, float] = defaultdict(float)
    for checkpoint in player.get("tl") or []:
        for change in checkpoint.get("statChanges") or []:
            count[change["stat"]] += change.get("statValue") or 0
            points[change["stat"]] += change.get("totalScore") or 0
    return count, points


def _pct(values: list[float], q: float) -> float:
    ordered = sorted(values)
    k = (len(ordered) - 1) * q
    lo = int(k)
    hi = min(lo + 1, len(ordered) - 1)
    return ordered[lo] + (ordered[hi] - ordered[lo]) * (k - lo)


def rank(table: Mapping[str, float], club: str, high: bool) -> int:
    """1 + the clubs strictly better (a tie shares the place)."""
    me = table[club]
    return 1 + sum(1 for v in table.values() if (v > me if high else v < me))


def _clubs_of(game: Mapping[str, Any]) -> tuple[str, str]:
    return (game.get("home") or {}).get("slug") or "", (game.get("away") or {}).get("slug") or ""


def _bin(minute: int) -> int:
    return next((i for i, (lo, hi) in enumerate(BINS) if lo <= minute <= hi), len(BINS) - 1)


def _points(mine: int, theirs: int) -> int:
    return 3 if mine > theirs else 1 if mine == theirs else 0


def starters_table(games: Iterable[Mapping[str, Any]]) -> dict[str, dict[str, Any]]:
    """Per club of a competition: the starters' scores (usual, bad day, good day), all-around points, how they play, duels."""
    per: dict[str, dict[str, Any]] = defaultdict(
        lambda: {"starts": [], "aa": [], "style": defaultdict(float), "games": 0, "won": 0.0, "lost": 0.0, "name": ""}
    )
    for game in games:
        for side in ("home", "away"):
            club = (game.get(side) or {}).get("slug")
            if not club:
                continue
            figures = per[club]
            figures["games"] += 1
            figures["name"] = (game.get(side) or {}).get("name") or club
            for player in (game.get("players") or {}).values():
                if player.get("team") != club:
                    continue
                count, points = _stats(player)
                for _, stats, _ in STYLE:
                    for stat in stats:
                        figures["style"][stat] += count.get(stat, 0)
                figures["won"] += count.get("duel_won", 0)
                figures["lost"] += count.get("duel_lost", 0)
                if player.get("started") and (player.get("mins") or 0) > 0 and player.get("score") is not None:
                    figures["starts"].append(float(player["score"]))
                    if player.get("pos") != "GK":
                        figures["aa"].append(sum(v for k, v in points.items() if k not in DECISIVE))
    out: dict[str, dict[str, Any]] = {}
    for club, f in per.items():
        if not f["starts"]:
            continue
        out[club] = {
            "name": f["name"],
            "games": f["games"],
            "avg": statistics.mean(f["starts"]),
            "lo": _pct(f["starts"], 0.1),
            "hi": _pct(f["starts"], 0.9),
            "aa": statistics.mean(f["aa"]) if f["aa"] else 0.0,
            "style": {label: sum(f["style"][s] for s in stats) / f["games"] for label, stats, _ in STYLE},
            "duel": f["won"] / (f["won"] + f["lost"]) if f["won"] + f["lost"] else 0.0,
        }
    return out


def starters_of(table: Mapping[str, Mapping[str, Any]], club: str, crests: Mapping[str, str]) -> dict[str, Any] | None:
    me = table.get(club)
    if me is None:
        return None

    def by(key: str, high: bool = True) -> int:
        return rank({c: t[key] for c, t in table.items()}, club, high)

    return {
        "clubs": len(table),
        "avg": round(me["avg"], 1),
        "lo": round(me["lo"], 1),
        "hi": round(me["hi"], 1),
        "aa": round(me["aa"], 1),
        "duel": round(me["duel"], 3),
        "rank": {"avg": by("avg"), "lo": by("lo"), "hi": by("hi"), "aa": by("aa"), "duel": by("duel")},
        "range": sorted(
            (
                {
                    "slug": c,
                    "name": t["name"],
                    "crest": crests.get(c),
                    "avg": round(t["avg"], 1),
                    "lo": round(t["lo"], 1),
                    "hi": round(t["hi"], 1),
                }
                for c, t in table.items()
            ),
            key=lambda r: -r["avg"],
        ),
        "style": [
            {
                "label": label,
                "value": round(me["style"][label], 2),
                "avg": round(statistics.mean(t["style"][label] for t in table.values()), 2),
                "rank": rank({c: t["style"][label] for c, t in table.items()}, club, good is not False),
                "good": good,
            }
            for label, _, good in STYLE
        ],
    }


def kept_counts(games: Iterable[Mapping[str, Any]]) -> dict[str, dict[str, float]]:
    """Per club: the counts a grid cannot give, from the goal and card checkpoints."""
    counts: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    for game in games:
        goals = sheet._goals(game)
        for side, other in (("home", "away"), ("away", "home")):
            club = (game.get(side) or {}).get("slug")
            if not club:
                continue
            c = counts[club]
            c["games"] += 1
            players = [p for p in (game.get("players") or {}).values() if p.get("team") == club]
            c["yellow"] += sum(n for p in players for _, _, n in sheet._events(p, "yellow_card"))
            c["red"] += sum(n for p in players for _, _, n in sheet._events(p, "red_card"))
            if goals is None:
                continue
            c["timed"] += 1
            mine = goals.get(club) or []
            theirs = [m for team, ms in goals.items() if team != club for m in ms]
            for m in mine:
                c[f"for{_bin(m)}"] += 1
            for m in theirs:
                c[f"against{_bin(m)}"] += 1
            c["late_for"] += sum(m > 75 for m in mine)
            c["late_against"] += sum(m > 75 for m in theirs)
            result = _points(int(game.get(f"{side}Goals") or 0), int(game.get(f"{other}Goals") or 0))
            if mine or theirs:
                c["first" if mine and (not theirs or min(mine) < min(theirs)) else "conceded_first"] += 1
            marks = sorted(set(mine + theirs))
            if any(sum(x <= m for x in mine) < sum(x <= m for x in theirs) for m in marks):
                c["from_behind"] += result
            if any(sum(x <= m for x in mine) > sum(x <= m for x in theirs) for m in marks):
                c["dropped"] += 3 - result
    return counts


def kept_of(counts: Mapping[str, Mapping[str, float]], club: str) -> dict[str, Any] | None:
    me = counts.get(club)
    if not me or not me.get("games"):
        return None
    table = {c: v for c, v in counts.items() if v.get("games")}
    return {
        "clubs": len(table),
        "totals": {k: int(me.get(k, 0)) for k in (*KEPT, "conceded_first", "games", "timed")},
        "rank": {
            k: rank({c: v.get(k, 0) / v["games"] for c, v in table.items()}, club, high) for k, high in KEPT.items()
        },
    }


def _scored(game: Mapping[str, Any], team: str, stat: str) -> list[tuple[int, str]]:
    """(minute, player) of one stat for one side, a count of two listed twice."""
    out = []
    for slug, player in (game.get("players") or {}).items():
        if player.get("team") == team:
            for minute, _, count in sheet._events(player, stat):
                out += [(minute, slug)] * int(count)
    return out


def _near(items: list[tuple[int, str]], minute: int, span: int) -> tuple[int, str] | None:
    return next((x for x in items if abs(x[0] - minute) <= span), None)


def goal_kinds(game: Mapping[str, Any], club: str) -> list[dict[str, Any]]:
    """How each goal of the game came, for the club (`mine`) and against it."""
    home, away = _clubs_of(game)
    other = away if home == club else home
    out = []
    for side, against, mine in ((club, other, True), (other, club, False)):
        pens = _scored(game, side, "penalty_won") + _scored(game, against, "penalty_conceded")
        errors = _scored(game, against, "error_lead_to_goal")
        assists = _scored(game, side, "goal_assist")
        for minute, scorer in _scored(game, side, "goals"):
            assist = _near(assists, minute, 1)
            kind = (
                "pen"
                if _near(pens, minute, 2)
                else "error"
                if _near(errors, minute, 2)
                else "assisted"
                if assist
                else "solo"
            )
            out.append(
                {
                    "mine": mine,
                    "kind": kind,
                    "scorer": scorer,
                    "assist": assist[1] if kind == "assisted" and assist else None,
                }
            )
        for _, scorer in _scored(game, against, "own_goals"):
            out.append({"mine": mine, "kind": "own", "scorer": scorer, "assist": None})
    return out


def _tier(share: float, minutes: int) -> str:
    if not minutes:
        return "Reserves"
    return next((name for name, floor in TIERS if share >= floor), "Fringe")


def club_comp(
    games: list[Mapping[str, Any]],
    club: str,
    roster: Iterable[str],
    positions: Mapping[str, str],
    prices: Mapping[str, Any],
) -> dict[str, Any]:
    """One club's figures over its games of one competition (or all of them), oldest game first."""
    n = len(games)
    per: dict[str, dict[str, Any]] = defaultdict(
        lambda: {
            "per": [0] * n,
            "starts": 0,
            "games": 0,
            "scores": [],
            "goals": 0,
            "assists": 0,
            "pos": None,
            "for": 0,
            "against": 0,
            "on": 0,
        }
    )
    timed_for = timed_against = timed_mins = 0
    taken: dict[str, dict[str, int]] = defaultdict(lambda: dict.fromkeys(SET_PIECES, 0))
    with_sp = 0
    bins = [[0, 0] for _ in BINS]
    kinds: list[dict[str, Any]] = []
    for i, game in enumerate(games):
        goals = sheet._goals(game)
        mine = (goals or {}).get(club) or []
        theirs = [m for team, ms in (goals or {}).items() if team != club for m in ms]
        with_sp += bool(game.get("sp"))
        for slug, player in (game.get("players") or {}).items():
            if player.get("team") != club:
                continue
            for key, value in (player.get("sp") or {}).items():
                if key in SET_PIECES:
                    taken[slug][key] += int(value)
            minutes = int(player.get("mins") or 0)
            v = per[slug]
            v["pos"] = v["pos"] or player.get("pos")
            v["per"][i] = minutes
            if not minutes:
                continue
            v["games"] += 1
            count, _ = _stats(player)
            v["goals"] += int(count.get("goals", 0))
            v["assists"] += int(count.get("goal_assist", 0))
            if player.get("started"):
                v["starts"] += 1
                if player.get("score") is not None:
                    v["scores"].append(float(player["score"]))
            if goals is not None:
                start = 0 if player.get("started") else sheet._came_on(player) or 0
                stop = start + minutes if start + minutes < 90 else END
                v["for"] += sum(1 for m in mine if start < m <= stop)
                v["against"] += sum(1 for m in theirs if start < m <= stop)
                v["on"] += minutes
        if goals is not None:
            timed_for += len(mine)
            timed_against += len(theirs)
            timed_mins += 90
            for m in mine:
                bins[_bin(m)][0] += 1
            for m in theirs:
                bins[_bin(m)][1] += 1
        kinds += goal_kinds(game, club)

    total = n * 90
    squad = []
    for slug in set(roster) | set(per):
        v = per.get(slug)
        played = sum(v["per"]) if v else 0
        last, prev = (v["per"][-5:], v["per"][:-5]) if v else ([], [])
        scores = v["scores"] if v else []
        squad.append(
            {
                "slug": slug,
                "pos": (v or {}).get("pos") or positions.get(slug) or "MID",
                "mins": played,
                "share": round(played / total, 3) if total else 0.0,
                "last5": round(sum(last) / (len(last) * 90), 3) if last else 0.0,
                "prev": round(sum(prev) / (len(prev) * 90), 3) if prev else None,
                "starts": (v or {}).get("starts", 0),
                "games": (v or {}).get("games", 0),
                "avg": round(statistics.mean(scores), 1) if scores else None,
                "lo": round(min(scores)) if scores else None,
                "hi": round(max(scores)) if scores else None,
                "goals": (v or {}).get("goals", 0),
                "assists": (v or {}).get("assists", 0),
            }
        )
    squad.sort(key=lambda p: (-p["mins"], p["slug"]))
    places: dict[str, dict[str, int]] = defaultdict(dict)
    for key in ("last5", "prev"):
        for i, p in enumerate(sorted((p for p in squad if p[key] is not None), key=lambda p: -p[key])):
            places[p["slug"]][key] = i + 1
    for p in squad:
        p["tier"] = _tier(p["share"], p["mins"])
        here = places[p["slug"]]
        p["move"] = here["prev"] - here["last5"] if p["mins"] and "prev" in here else None
        del p["prev"]

    team = {k: sum(t[k] for t in taken.values()) for k in SET_PIECES}
    takers = sorted(
        ({"slug": s, **t} for s, t in taken.items() if t["setPieces"] or t["pens"] or t["freeKickShots"]),
        key=lambda t: (-t["setPieces"], -t["freeKickShots"], t["slug"]),
    )[:SET_TAKERS]

    with_without = []
    for slug, v in per.items():
        on, off = v["on"], timed_mins - v["on"]
        if on < ON_MINUTES or off < OFF_MINUTES:
            continue
        gd_on = (v["for"] - v["against"]) / on * 90
        gd_off = ((timed_for - v["for"]) - (timed_against - v["against"])) / off * 90
        with_without.append(
            {
                "slug": slug,
                "on": round(gd_on, 2),
                "off": round(gd_off, 2),
                "diff": round(gd_on - gd_off, 2),
                "onMins": on,
                "offMins": off,
            }
        )
    with_without.sort(key=lambda r: (-r["diff"], r["slug"]))

    pairs = Counter((k["assist"], k["scorer"]) for k in kinds if k["mine"] and k["assist"])
    scorers = Counter(k["scorer"] for k in kinds if k["mine"] and k["kind"] != "own")
    goal_types = {
        "for": {kind: sum(1 for k in kinds if k["mine"] and k["kind"] == kind) for kind in KINDS},
        "against": {kind: sum(1 for k in kinds if not k["mine"] and k["kind"] == kind) for kind in KINDS},
        "pairs": [[a, s, c] for (a, s), c in sorted(pairs.items(), key=lambda x: (-x[1], x[0]))[:4]],
        "scorers": [[s, c] for s, c in sorted(scorers.items(), key=lambda x: (-x[1], x[0]))[:5]],
    }

    rows = []
    for p in squad:
        eur = (prices.get(p["slug"]) or {}).get("eurIn")
        if eur and p["avg"]:
            rows.append({"slug": p["slug"], "eur": eur, "ppe": round(p["avg"] / eur, 1)})
    rows.sort(key=lambda r: (-r["ppe"], r["slug"]))
    priced = sum(1 for p in squad if (prices.get(p["slug"]) or {}).get("eurIn"))

    return {
        "n": n,
        "squad": squad,
        "bins": bins,
        "timed": timed_mins // 90,
        "setPieces": {"team": team, "games": with_sp, "takers": takers},
        "withWithout": with_without,
        "goalTypes": goal_types,
        "picks": {"rows": rows[:PICKS], "priced": priced, "of": len(squad)},
    }


def _europe_of(games: list[Mapping[str, Any]]) -> str | None:
    played = Counter(g["comp"] for g in games if g.get("comp") in EUROPE)
    return played.most_common(1)[0][0] if played else None


def game_row(game: Mapping[str, Any], club: str, crests: Mapping[str, str]) -> dict[str, Any]:
    home, away = _clubs_of(game)
    side, other = ("home", "away") if home == club else ("away", "home")
    goals = sheet._goals(game)
    changes = sheet._side(game, club)
    rival = game.get(other) or {}
    return {
        "date": str(game.get("date") or "")[:10],
        "comp": game.get("comp"),
        "home": side == "home",
        "vs": rival.get("name") or rival.get("slug"),
        "crest": crests.get(rival.get("slug") or ""),
        "for": int(game.get(f"{side}Goals") or 0),
        "against": int(game.get(f"{other}Goals") or 0),
        # [minute, 1 = the club's goal, 0 = against]; none when the checkpoints do not add up to the result
        "goals": None
        if goals is None
        else sorted(
            [[m, 1] for m in goals.get(club) or []] + [[m, 0] for t, ms in goals.items() if t != club for m in ms]
        ),
        "changes": sorted([[c["minute"], c["slug"]] for c in (changes or {}).get("on") or []]),
    }


def build(
    rows: Mapping[str, Mapping[str, Any]],
    clubs: Mapping[str, str],
    art: Mapping[str, Mapping[str, Any]],
    desk: Mapping[str, Any],
) -> dict[str, dict[str, Any]]:
    """Every LaLiga club's page, keyed by its Sorare slug. `clubs`: slug -> the name the kept games give it."""
    games = sorted(rows.values(), key=lambda g: (str(g.get("date") or ""), str(g.get("id") or "")))
    crests: dict[str, str] = desk.get("crests") or {}
    prices: dict[str, Any] = desk.get("profiles") or {}
    by_comp: dict[str, list[Mapping[str, Any]]] = defaultdict(list)
    for game in games:
        by_comp[str(game.get("comp"))].append(game)
    starters: dict[str, dict[str, dict[str, Any]]] = {}
    kept: dict[str, dict[str, dict[str, float]]] = {}

    def comp_tables(comp: str) -> tuple[dict[str, dict[str, Any]], dict[str, dict[str, float]]]:
        if comp not in starters:
            starters[comp] = starters_table(by_comp[comp])
            kept[comp] = kept_counts(by_comp[comp])
        return starters[comp], kept[comp]

    positions = {slug: POS.get(str(a.get("pos")), "MID") for slug, a in art.items()}
    leagues: dict[frozenset[str], League] = {}

    def league_of(comps: Iterable[str | None]) -> League:
        key = frozenset(c for c in comps if c)
        if key not in leagues:
            leagues[key] = League([g for g in games if g.get("comp") in key])
        return leagues[key]

    out: dict[str, dict[str, Any]] = {}
    for club, name in clubs.items():
        mine = [g for g in games if club in _clubs_of(g)]
        roster = [s for s, a in art.items() if name in (a.get("clubs") or []) and a.get("pos") != "Coach"]
        europe = _europe_of(mine)
        keep: list[tuple[str, str | None]] = [("L", LEAGUE), ("B", None)]
        if europe:
            keep.insert(1, ("E", europe))
        comps: dict[str, Any] = {}
        for key, comp in keep:
            these = [g for g in mine if comp is None or g.get("comp") == comp]
            entry = club_comp(these, club, roster, positions, prices)
            wanted = {comp} if comp else {LEAGUE, europe}
            regulars = [p["slug"] for p in entry["squad"] if p["tier"] in REGULARS][:11]
            entry["afterGoal"] = after_goal(these, league_of(wanted), club, regulars)
            if comp is not None:
                table, counts = comp_tables(comp)
                entry["starters"] = starters_of(table, club, crests)
                entry["kept"] = kept_of(counts, club)
            comps[key] = entry
        slugs = {p["slug"] for c in comps.values() for p in c["squad"]}
        slugs |= {t["slug"] for c in comps.values() for t in c["setPieces"]["takers"]}
        game_rows = [game_row(g, club, crests) for g in reversed(mine)]
        slugs |= {s for g in game_rows for _, s in g["changes"]}
        for c in comps.values():
            slugs |= {s for pair in c["goalTypes"]["pairs"] for s in pair[:2]} | {
                s for s, _ in c["goalTypes"]["scorers"]
            }
        out[club] = {
            "europe": europe,
            "comps": comps,
            "games": game_rows,
            "people": {s: person(s, art, prices) for s in sorted(slugs)},
        }
    return out


Cell = dict[tuple[str, str, str, int], list[float]]  # (slug, position, after what, stage) -> [points, minutes]


def _spread(game: Mapping[str, Any], teams: Iterable[str]) -> Iterable[tuple[str, str, str, int, float]]:
    """(team, player, position, minute, points) for every minute a player of these sides was on, each checkpoint's points
    (the goal and the clean sheet left out) spread evenly over the minutes before it."""
    teams = set(teams)
    for slug, player in (game.get("players") or {}).items():
        team = player.get("team")
        if team not in teams:
            continue
        pos = str(player.get("pos") or "MID")
        timeline = player.get("tl") or []
        for a, b in zip(timeline, timeline[1:], strict=False):
            lo, hi = int(a["minute"]), int(b["minute"])
            if hi <= lo:
                continue
            share = sum(
                c.get("totalScore") or 0 for c in b.get("statChanges") or [] if c.get("stat") not in NOT_EFFORT
            ) / (hi - lo)
            for minute in range(lo, hi):
                yield team, slug, pos, minute, share


def windows(game: Mapping[str, Any]) -> dict[str, Cell] | None:
    """Each side's minutes on the pitch, labelled by the latest goal in the 15 before them (`none` without one) and the game's
    quarter-hour. None when the goals do not add up to the result."""
    goals = sheet._goals(game)
    if goals is None:
        return None
    marks = sorted((m, team) for team, minutes in goals.items() for m in minutes)
    out: dict[str, Cell] = {team: defaultdict(lambda: [0.0, 0.0]) for team in goals}
    for team, slug, pos, minute, share in _spread(game, goals):
        recent = [x for x in marks if minute - AFTER < x[0] <= minute]
        kind = "none" if not recent else ("scored" if max(recent)[1] == team else "conceded")
        cell = out[team][(slug, pos, kind, min(minute // 15, 5))]
        cell[0] += share
        cell[1] += 1
    return out


Pulse = dict[str, list[list[float]]]  # after what -> six five-minute bins around the goal -> [points, player-minutes]


def pulse(game: Mapping[str, Any], goals: Mapping[str, list[int]]) -> dict[str, Pulse]:
    """Each side's points a player-minute from 15 minutes before each goal to 15 after it, in five-minute bins, by whether
    the side scored it or conceded it (the minute of the goal opens the first bin after it)."""
    minutes: dict[str, dict[int, list[float]]] = {team: defaultdict(lambda: [0.0, 0.0]) for team in goals}
    for team, _, _, minute, share in _spread(game, goals):
        cell = minutes[team][minute]
        cell[0] += share
        cell[1] += 1
    out: dict[str, Pulse] = {}
    for team, per in minutes.items():
        bins = {kind: [[0.0, 0.0] for _ in range(6)] for kind in KINDS_AFTER}
        for scorer, at in ((t, m) for t, ms in goals.items() for m in ms):
            kind = "scored" if scorer == team else "conceded"
            for offset in range(-AFTER, AFTER):
                cell = per.get(at + offset)
                if cell:
                    b = bins[kind][(offset + AFTER) // 5]
                    b[0] += cell[0]
                    b[1] += cell[1]
        out[team] = bins
    return out


def pulse_sum(pulses: Iterable[Pulse]) -> dict[str, list[float | None]]:
    """Points a 90 for one player in each bin, over many sides' goals."""
    total = {kind: [[0.0, 0.0] for _ in range(6)] for kind in KINDS_AFTER}
    for one in pulses:
        for kind, bins in one.items():
            for t, b in zip(total[kind], bins, strict=True):
                t[0] += b[0]
                t[1] += b[1]
    return {kind: [round(p / m * 90, 1) if m else None for p, m in bins] for kind, bins in total.items()}


def pace(sides: Iterable[Cell]) -> float | None:
    """Points a 90 for one player in the minutes with no goal in the 15 before them."""
    points = minutes = 0.0
    for side in sides:
        for (_, _, kind, _), (p, m) in side.items():
            if kind == "none":
                points, minutes = points + p, minutes + m
    return round(points / minutes * 90, 1) if minutes else None


def usual(sides: Iterable[Cell]) -> dict[tuple[str, int], float]:
    """Each position's points a minute at each stage, in minutes with no goal in the 15 before."""
    sums: dict[tuple[str, int], list[float]] = defaultdict(lambda: [0.0, 0.0])
    for side in sides:
        for (_, pos, kind, stage), (points, minutes) in side.items():
            if kind == "none":
                sums[(pos, stage)][0] += points
                sums[(pos, stage)][1] += minutes
    return {k: p / m for k, (p, m) in sums.items() if m}


def against_usual(side: Cell, base: Mapping[tuple[str, int], float], slugs: bool) -> dict[tuple[str, str], list[float]]:
    """One side of one game: (after what, team / position / player) -> [points, the league's usual points, minutes]. The
    minutes with no goal before them (`none`) are kept too: they say how far a group runs above or below the league."""
    out: dict[tuple[str, str], list[float]] = defaultdict(lambda: [0.0, 0.0, 0.0])
    for (slug, pos, kind, stage), (points, minutes) in side.items():
        rate = base.get((pos, stage))
        if rate is None:
            continue
        for group in ("all", pos, slug) if slugs else ("all", pos):
            cell = out[(kind, group)]
            cell[0] += points
            cell[1] += rate * minutes
            cell[2] += minutes
    return out


def _effect(
    parts: Sequence[Mapping[tuple[str, str], list[float]]], key: tuple[str, str]
) -> tuple[float, float, float] | None:
    """The group's points after the goal against what it scores itself at the same stages: the league's usual points scaled
    by the group's own points over the league's in its minutes with no goal before them (a strong side runs above the league
    all game, which says nothing about the goal)."""
    sums = {}
    for kind in (key[0], "none"):
        got = exp = mins = 0.0
        for part in parts:
            cell = part.get((kind, key[1]))
            if cell:
                got, exp, mins = got + cell[0], exp + cell[1], mins + cell[2]
        sums[kind] = (got, exp, mins)
    got, exp, mins = sums[key[0]]
    own, league, _ = sums["none"]
    if not mins or league <= 0:
        return None
    exp *= own / league
    return (got - exp) / mins * 90, exp / mins * 90, mins


def effects(
    parts: Sequence[Mapping[tuple[str, str], list[float]]], keys: Iterable[tuple[str, str]]
) -> dict[tuple[str, str], Any]:
    """Each key's change against the usual rate a 90 minutes, the usual rate, the minutes, and the 10-90% band of the change
    over games drawn again with replacement (a fixed seed: the same games give the same band)."""
    keys = list(keys)
    draws: dict[tuple[str, str], list[float]] = defaultdict(list)
    rng = random.Random(7)
    for _ in range(DRAWS):
        sample = [rng.choice(parts) for _ in parts]
        for key in keys:
            found = _effect(sample, key)
            if found:
                draws[key].append(found[0])
    out: dict[tuple[str, str], Any] = {}
    for key in keys:
        point = _effect(parts, key)
        if point and draws[key]:
            out[key] = {
                "n": sum(1 for part in parts if key in part),
                "d": round(point[0], 1),
                "base": round(point[1], 1),
                "mins": round(point[2]),
                "lo": round(_pct(draws[key], 0.05), 1),
                "hi": round(_pct(draws[key], 0.95), 1),
            }
    return out


def replies(goals: Mapping[str, list[int]], team: str) -> tuple[int, int, int]:
    """(goals conceded by 75', replied within 20 minutes, conceded again within 20 minutes) for one side of one game."""
    mine = goals.get(team) or []
    theirs = [m for t, minutes in goals.items() if t != team for m in minutes]
    chances = [m for m in theirs if m <= REPLY_BY]
    replied = sum(1 for m in chances if any(m < x <= m + REPLY for x in mine))
    again = sum(1 for m in chances if any(m < x <= m + REPLY for x in theirs))
    return len(chances), replied, again


Part = Mapping[tuple[str, str], list[float]]


class League:
    """The games of some competitions, each side read once: its labelled minutes, each competition's usual rates, and the
    competition-wide figures every club is set beside."""

    def __init__(self, games: list[Mapping[str, Any]]) -> None:
        self.sides = {id(g): windows(g) for g in games}
        self.goals = {id(g): sheet._goals(g) or {} for g in games}
        self.comp = {id(g): str(g.get("comp")) for g in games}
        self.bases = {
            comp: usual(
                side for g in games if str(g.get("comp")) == comp for side in (self.sides[id(g)] or {}).values()
            )
            for comp in set(self.comp.values())
        }
        parts: list[Part] = []
        counts = [0, 0, 0]
        for g in games:
            for team, side in (self.sides[id(g)] or {}).items():
                parts.append(against_usual(side, self.bases[self.comp[id(g)]], slugs=False))
                counts = [a + b for a, b in zip(counts, replies(self.goals[id(g)], team), strict=True)]
        self.figures = effects(parts, [(k, g) for k in KINDS_AFTER for g in ("all", *LINES)]) if parts else {}
        self.counts = counts
        self.pulses = {id(g): pulse(g, self.goals[id(g)]) for g in games if self.sides[id(g)] is not None}
        self.pulse = pulse_sum(p for per in self.pulses.values() for p in per.values())
        self.pace = pace(side for g in games for side in (self.sides[id(g)] or {}).values())


KINDS_AFTER = ("scored", "conceded")


def after_goal(mine: list[Mapping[str, Any]], league: League, club: str, regulars: list[str]) -> dict[str, Any]:
    """Feature N for one club over its games `mine`, beside every club of the same competitions (`league`). Each game is
    measured against its own competition's usual rates. A club figure is `clear` when the competition's figure falls outside
    its band; until then the page says there are too few goals yet."""
    parts: list[Part] = []
    counts = [0, 0, 0]
    scored = conceded = 0
    pulses: list[Pulse] = []
    sides: list[Cell] = []
    for g in mine:
        side = (league.sides.get(id(g)) or {}).get(club)
        if side is None:
            continue
        pulses.append(league.pulses[id(g)][club])
        sides.append(side)
        goals = league.goals[id(g)]
        scored += len(goals.get(club) or [])
        conceded += sum(len(m) for t, m in goals.items() if t != club)
        parts.append(against_usual(side, league.bases.get(league.comp[id(g)]) or {}, slugs=True))
        counts = [a + b for a, b in zip(counts, replies(goals, club), strict=True)]
    groups = ["all", *LINES]
    figures = effects(parts, [(k, g) for k in KINDS_AFTER for g in [*groups, *regulars]]) if parts else {}

    def cell(kind: str, group: str, line: str) -> dict[str, Any] | None:
        found = figures.get((kind, group))
        if not found:
            return None
        other = league.figures.get((kind, line))
        # one game gives no band: every draw that holds it gives the same figure
        clear = bool(other) and found["n"] > 1 and not found["lo"] <= other["d"] <= found["hi"]
        return {**found, "clear": clear}

    def row(group: str, line: str) -> dict[str, Any]:
        return {"group": group, "scored": cell("scored", group, line), "conceded": cell("conceded", group, line)}

    line_of = {
        slug: str(p.get("pos") or "MID")
        for g in mine
        for slug, p in (g.get("players") or {}).items()
        if p.get("team") == club
    }
    them = league.counts
    return {
        "games": len(parts),
        "goals": [scored, conceded],
        "team": [row(g, g) for g in groups],
        "players": [row(s, line_of.get(s, "MID")) for s in regulars if any((k, s) in figures for k in KINDS_AFTER)],
        "league": {k: {g: league.figures.get((k, g)) for g in groups} for k in KINDS_AFTER},
        "replies": {"of": counts[0], "replied": counts[1], "again": counts[2]},
        "leagueReplies": {"of": them[0], "replied": them[1], "again": them[2]},
        "pulse": pulse_sum(pulses),
        "leaguePulse": league.pulse,
        "pace": pace(sides),
        "leaguePace": league.pace,
    }


def person(slug: str, art: Mapping[str, Mapping[str, Any]], prices: Mapping[str, Any]) -> dict[str, Any]:
    card = art.get(slug) or {}
    me = prices.get(slug) or {}
    found = {
        "name": card.get("name") or " ".join(w.capitalize() for w in slug.split("-") if not w.isdigit()),
        "pic": card.get("url"),
        "pos": me.get("cardPositions") or None,
        "l15": me.get("l15"),
    }
    return {k: v for k, v in found.items() if v is not None}
