"""The coach sheet of each LaLiga club, from the kept score timelines (plans/score-timelines.md Feature E, part 1).

A kept game gives each player's minutes and his timeline: a starter taken off played `mins` minutes, a substitute's first
checkpoint is the minute he came on (46 for the break), and the goal and card checkpoints carry their minute. From every kept game
of the club (LaLiga and the European cups, the coach being the same) the sheet says:

- when the coach takes each role and each player off: the usual minute (the median) and the middle half of the minutes;
- how many changes he makes, how many before the hour and how often at the break;
- what he does ahead, level and behind: his changes in each state and whether they bring a more attacking, a like-for-like or a more
  defensive player on (forward > midfielder > defender > keeper);
- booked players at half-time: how many he took off at the break, beside the unbooked starters;
- rotation: starters changed from one LaLiga game to the next, after a European game and without one.

A game whose goal checkpoints do not add up to its result leaves its game states out (never guessed). Published R2-only per club,
`team_dynamics:<CODE>`; the Team page reads its club's block.
"""

from __future__ import annotations

import logging
import statistics
from collections import Counter, defaultdict
from collections.abc import Mapping
from datetime import datetime
from typing import Any

from app.services import r2
from app.services.team_registry import by_odds_name
from app.sorare import card_art, roles, team_page

logger = logging.getLogger(__name__)

PREFIX = "team_dynamics:"
LEAGUE = "laliga-es"
HOUR = 60
RANK = {"GK": 0, "DEF": 1, "MID": 2, "FWD": 3}
STATES = ("ahead", "level", "behind")


def _spread(minutes: list[float]) -> dict[str, Any] | None:
    """The usual minute and the middle half of the minutes; one minute alone has no spread."""
    if not minutes:
        return None
    ordered = sorted(minutes)
    lo, hi = (
        (ordered[0], ordered[-1])
        if len(ordered) < 4
        else tuple(statistics.quantiles(ordered, n=4, method="inclusive")[i] for i in (0, 2))
    )
    return {"n": len(ordered), "median": round(statistics.median(ordered)), "lo": round(lo), "hi": round(hi)}


def _events(player: Mapping[str, Any], stat: str) -> list[tuple[int, int, int]]:
    """(minute, period, count) of each checkpoint where the stat moved."""
    out = []
    for point in player.get("tl") or []:
        for change in point.get("statChanges") or []:
            if change.get("stat") == stat and change.get("statValue"):
                out.append((int(point["minute"]), int(point.get("periodNumber") or 0), int(change["statValue"])))
    return out


def _goals(game: Mapping[str, Any]) -> dict[str, list[int]] | None:
    """Each side's goal minutes, from the scorers' and own-goalers' checkpoints; None when they do not add up to the result."""
    home, away = str((game.get("home") or {}).get("slug") or ""), str((game.get("away") or {}).get("slug") or "")
    minutes: dict[str, list[int]] = {home: [], away: []}
    for player in (game.get("players") or {}).values():
        team = player.get("team")
        if team not in minutes:
            continue
        other = away if team == home else home
        for minute, _, count in _events(player, "goals"):
            minutes[team].extend([minute] * count)
        for minute, _, count in _events(player, "own_goals"):
            minutes[other].extend([minute] * count)
    if len(minutes[home]) != game.get("homeGoals") or len(minutes[away]) != game.get("awayGoals"):
        return None
    return minutes


def _came_on(player: Mapping[str, Any]) -> int | None:
    timeline = player.get("tl") or []
    return int(timeline[0]["minute"]) if timeline else None


def _side(game: Mapping[str, Any], club: str) -> dict[str, Any] | None:
    """One club's changes in one game: who went off and came on, and when; None when it has no timelines."""
    players = {s: p for s, p in (game.get("players") or {}).items() if p.get("team") == club}
    if not players or not any(p.get("tl") for p in players.values()):
        return None
    xi = (game.get("xi") or {}).get("home" if (game.get("home") or {}).get("slug") == club else "away") or {}
    role = roles.roles_of(xi.get("start") or []) if xi.get("available") else {}
    end = max(int((p.get("tl") or [{"minute": 90}])[-1]["minute"]) for p in players.values() if p.get("tl"))
    off, on = [], []
    for slug, player in players.items():
        mins = player.get("mins") or 0
        sent_off = bool(_events(player, "red_card"))
        if player.get("started"):
            if mins and mins < end - 1 and not sent_off:
                off.append({"slug": slug, "pos": player.get("pos"), "role": role.get(slug), "minute": int(mins)})
        elif mins:
            minute = _came_on(player)
            if minute is not None:
                on.append({"slug": slug, "pos": player.get("pos"), "minute": minute})
    starters = [s for s, p in players.items() if p.get("started")]
    booked = {s for s in starters if any(period == 1 for _, period, _ in _events(players[s], "yellow_card"))}
    lines = [list(line) for line in xi.get("start") or []] if xi.get("available") else []
    return {
        "off": off,
        "on": on,
        "starters": starters,
        "booked": booked,
        "role": role,
        "players": players,
        "lines": lines,
    }


def _state(goals: Mapping[str, list[int]], club: str, minute: int) -> str:
    mine = sum(1 for m in goals[club] if m < minute)
    theirs = sum(1 for team, ms in goals.items() if team != club for m in ms if m < minute)
    return "ahead" if mine > theirs else "behind" if mine < theirs else "level"


def _score(goals: Mapping[str, list[int]], club: str, minute: int) -> str:
    mine = sum(1 for m in goals[club] if m < minute)
    theirs = sum(1 for team, ms in goals.items() if team != club for m in ms if m < minute)
    return f"{mine}-{theirs}"


def _pairs(ons: list[dict[str, Any]], offs: list[dict[str, Any]]) -> list[tuple[dict[str, Any], dict[str, Any] | None]]:
    """Who came on for whom at one minute: each side sorted from keeper to forward, matched in order."""
    ons = sorted(ons, key=lambda p: RANK.get(p["pos"], 0))
    offs = sorted(offs, key=lambda p: RANK.get(p["pos"], 0))
    if len(ons) != len(offs):
        return [(p, None) for p in ons]
    return list(zip(ons, offs, strict=True))


def _usual_xi(lineups: list[list[list[str]]]) -> dict[str, Any] | None:
    """The most used formation and, for each of its places, the player who filled it most often."""
    shaped = [(roles.formation_of(lines), lines) for lines in lineups]
    counts = Counter(shape for shape, _ in shaped if shape)
    if not counts:
        return None
    shape, games = counts.most_common(1)[0]
    occupants: dict[tuple[int, int], Counter[str]] = defaultdict(Counter)
    template: list[list[str]] = []
    for found, lines in shaped:
        if found != shape:
            continue
        template = lines
        for i, line in enumerate(lines):
            for j, slug in enumerate(line):
                occupants[(i, j)][slug] += 1
    slot_roles = roles.roles_of(template)
    # each place goes to its most frequent player, the most certain places first, no player twice
    chosen: dict[tuple[int, int], tuple[str, int]] = {}
    used: set[str] = set()
    for times, slot, slug in sorted(
        ((times, slot, slug) for slot, counter in occupants.items() for slug, times in counter.items()),
        key=lambda t: (-t[0], t[1], t[2]),
    ):
        if slot not in chosen and slug not in used:
            chosen[slot] = (slug, times)
            used.add(slug)
    return {
        "formation": shape,
        "games": games,
        "lines": [
            [
                {"slug": chosen[(i, j)][0], "times": chosen[(i, j)][1], "role": slot_roles.get(slug)}
                for j, slug in enumerate(line)
                if (i, j) in chosen
            ]
            for i, line in enumerate(template)
        ],
    }


DEPTH = 3  # stand-ins shown for each place


def depth(sides: list[Mapping[str, Any]], xi: Mapping[str, Any] | None) -> list[dict[str, Any]]:
    """Feature Q, the depth chart: for each player of the usual eleven, in the club's games with known lines, who started in his
    role when he did not start (his share of those games is his start % then) and who came on for him when he was taken off.

    Two regulars of one role out together share their stand-ins: each is counted for both."""
    if not xi:
        return []
    regulars = [p for line in xi["lines"] for p in line]
    by_role: dict[str | None, set[str]] = defaultdict(set)
    for p in regulars:
        by_role[p["role"]].add(p["slug"])
    out = {p["slug"]: {"starts": 0, "out": 0, "stood": Counter(), "on": Counter()} for p in regulars}
    for side in sides:
        if not side["lines"]:
            continue
        starters = set(side["starters"])
        role = side["role"]
        ons: dict[int, list[dict[str, Any]]] = defaultdict(list)
        offs: dict[int, list[dict[str, Any]]] = defaultdict(list)
        for p in side["on"]:
            ons[p["minute"]].append(p)
        for p in side["off"]:
            offs[p["minute"]].append(p)
        came_for = {off["slug"]: on["slug"] for m in ons for on, off in _pairs(ons[m], offs.get(m, [])) if off}
        for p in regulars:
            me = out[p["slug"]]
            if p["slug"] in starters:
                me["starts"] += 1
                if p["slug"] in came_for:
                    me["on"][came_for[p["slug"]]] += 1
            else:
                me["out"] += 1
                for slug in starters:
                    if role.get(slug) == p["role"] and slug not in by_role[p["role"]]:
                        me["stood"][slug] += 1
    return [
        {
            "slug": p["slug"],
            "role": p["role"],
            "starts": out[p["slug"]]["starts"],
            "out": out[p["slug"]]["out"],
            "stood": [[s, n] for s, n in sorted(out[p["slug"]]["stood"].items(), key=lambda x: (-x[1], x[0]))[:DEPTH]],
            "on": [[s, n] for s, n in sorted(out[p["slug"]]["on"].items(), key=lambda x: (-x[1], x[0]))[:DEPTH]],
        }
        for p in regulars
    ]


def _lean(on: list[dict[str, Any]], off: list[dict[str, Any]]) -> str | None:
    """A change's direction: the players brought on against the players taken off at the same minute."""
    if not on or len(on) != len(off):
        return None
    diff = sum(RANK.get(p["pos"], 0) for p in on) - sum(RANK.get(p["pos"], 0) for p in off)
    return "attack" if diff > 0 else "defend" if diff < 0 else "same"


def club_sheet(games: list[Mapping[str, Any]], club: str) -> dict[str, Any]:
    """The coach sheet of one club from its kept games, oldest first."""
    by_role: dict[str, list[float]] = defaultdict(list)
    role_starts: Counter[str] = Counter()
    by_player: dict[str, dict[str, Any]] = {}
    changes = before_hour = at_break = played = 0
    first: list[float] = []
    states: dict[str, Counter[str]] = {state: Counter() for state in STATES}
    booked = {"booked": [0, 0], "others": [0, 0]}
    rotation: dict[str, list[int]] = {"europe": [], "rest": []}
    last_xi: set[str] | None = None
    europe_since = False
    log: list[dict[str, Any]] = []
    lineups: list[list[list[str]]] = []
    sides: list[dict[str, Any]] = []
    rotation_games: list[dict[str, Any]] = []
    for game in games:
        side = _side(game, club)
        if side is None:
            continue
        played += 1
        sides.append(side)
        league = game.get("comp") == LEAGUE
        # rotation: starters changed since the club's last LaLiga game, with or without a European game between
        if league:
            xi = set(side["starters"])
            if last_xi is not None and len(xi) == 11 and len(last_xi) == 11:
                changed = len(last_xi - xi)
                rotation["europe" if europe_since else "rest"].append(changed)
                rotation_games.append(
                    {"date": str(game.get("date") or "")[:10], "changed": changed, "europe": europe_since}
                )
            last_xi, europe_since = xi, False
        else:
            europe_since = True
        if side["lines"]:
            lineups.append(side["lines"])
        changes += len(side["on"])
        before_hour += sum(1 for p in side["on"] if p["minute"] < HOUR)
        at_break += any(p["minute"] in (45, 46) for p in side["on"])
        if side["on"]:
            first.append(min(p["minute"] for p in side["on"]))
        off_at = {p["slug"]: p["minute"] for p in side["off"]}
        for slug in side["starters"]:
            player = side["players"][slug]
            entry = by_player.setdefault(
                slug, {"starts": 0, "off": [], "on": [], "roles": Counter(), "pos": player.get("pos")}
            )
            entry["starts"] += 1
            role = side["role"].get(slug)
            if role:
                entry["roles"][role] += 1
                role_starts[role] += 1
            if slug in off_at:
                entry["off"].append(off_at[slug])
                if role:
                    by_role[role].append(off_at[slug])
            if player.get("pos") != "GK":
                bucket = "booked" if slug in side["booked"] else "others"
                booked[bucket][0] += 1
                booked[bucket][1] += off_at.get(slug, 99) <= 46
        for sub in side["on"]:
            entry = by_player.setdefault(
                sub["slug"], {"starts": 0, "off": [], "on": [], "roles": Counter(), "pos": sub["pos"]}
            )
            entry["on"].append(sub["minute"])
        goals = _goals(game)
        home = (game.get("home") or {}).get("slug") == club
        opponent = (game.get("away" if home else "home") or {}).get("name")
        for minute in sorted({p["minute"] for p in side["on"]}):
            ons = [p for p in side["on"] if p["minute"] == minute]
            offs = [p for p in side["off"] if abs(p["minute"] - minute) <= 1 or (minute == 46 and p["minute"] == 45)]
            for came, went in _pairs(ons, offs):
                log.append(
                    {
                        "minute": minute,
                        "on": came["slug"],
                        "off": went["slug"] if went else None,
                        "state": _state(goals, club, minute) if goals is not None else None,
                        "score": _score(goals, club, minute) if goals is not None else None,
                        "date": str(game.get("date") or "")[:10],
                        "comp": game.get("comp"),
                        "vs": opponent,
                        "home": home,
                    }
                )
        if goals is not None:
            for minute in sorted({p["minute"] for p in side["on"]}):
                ons = [p for p in side["on"] if p["minute"] == minute]
                offs = [
                    p for p in side["off"] if abs(p["minute"] - minute) <= 1 or (minute == 46 and p["minute"] == 45)
                ]
                state = _state(goals, club, minute)
                states[state]["changes"] += len(ons)
                lean = _lean(ons, offs)
                if lean:
                    states[state][lean] += len(ons)
    players = [
        {
            "slug": slug,
            "pos": entry["pos"],
            "role": entry["roles"].most_common(1)[0][0] if entry["roles"] else None,
            "starts": entry["starts"],
            "off": _spread(entry["off"]),
            "on": _spread(entry["on"]),
            "offs": sorted(entry["off"]),
            "ons": sorted(entry["on"]),
        }
        for slug, entry in by_player.items()
    ]
    players.sort(key=lambda p: (-p["starts"], -(p["on"] or {}).get("n", 0), p["slug"]))
    return {
        "games": played,
        "changes": changes,
        "beforeHour": before_hour,
        "atBreak": at_break,
        "first": _spread(first),
        "roles": sorted(
            ({"role": r, "starts": role_starts[r], "off": _spread(by_role[r])} for r in role_starts),
            key=lambda r: list(roles.NAMES).index(r["role"]) if r["role"] in roles.NAMES else 99,
        ),
        "players": players,
        "states": {state: dict(counts) for state, counts in states.items()},
        "booked": booked,
        "rotation": {k: {"games": len(v), "changed": sum(v)} for k, v in rotation.items()},
        "rotationGames": rotation_games,
        "log": log,
        "xi": (xi := _usual_xi(lineups)),
        "depth": depth(sides, xi),
    }


def league_clubs(rows: Mapping[str, Mapping[str, Any]]) -> dict[str, str]:
    """Every LaLiga club of the kept games: its Sorare slug and the name the games give it (the latest)."""
    clubs: dict[str, str] = {}
    for game in sorted(rows.values(), key=lambda g: str(g.get("date") or "")):
        if game.get("comp") == LEAGUE:
            for side in ("home", "away"):
                team = game.get(side) or {}
                if team.get("slug"):
                    clubs[team["slug"]] = team.get("name") or team["slug"]
    return clubs


def build(
    rows: Mapping[str, Mapping[str, Any]],
    art: Mapping[str, Mapping[str, Any]] | None = None,
    desk: Mapping[str, Any] | None = None,
) -> dict[str, dict[str, Any]]:
    """Every LaLiga club's sheet and Team page, keyed by its team code, with each player's name and card where known.

    `desk`: the player desk's kept answers (crests, prices; app/sorare/player_desk.py)."""
    games = sorted(rows.values(), key=lambda g: str(g.get("date") or ""))
    clubs = league_clubs(rows)
    art = art or {}
    pages = team_page.build(rows, clubs, art, desk or {})
    newest = datetime.fromisoformat(str(games[-1].get("date") or "2000-01-01")[:10]) if games else datetime(2000, 1, 1)
    out: dict[str, dict[str, Any]] = {}
    for slug, name in clubs.items():
        info = by_odds_name(name)
        if info is None:
            logger.warning("coach sheet: %s (%s) is not in the team registry", name, slug)
            continue
        mine = [g for g in games if slug in {(g.get("home") or {}).get("slug"), (g.get("away") or {}).get("slug")}]
        sheet = club_sheet(mine, slug)
        for player in sheet["players"]:
            card = art.get(player["slug"]) or {}
            player["name"] = card.get("name") or " ".join(
                w.capitalize() for w in player["slug"].split("-") if not w.isdigit()
            )
            player["pic"] = card.get("url")
        page = pages[slug]
        # who each goal came from, on the Team page (goal_share.py); read at call time, as it imports this module
        from app.sorare import goal_share

        page["goalWeb"] = goal_share.web(rows, slug, newest, (desk or {}).get("crests") or {})
        for s in page["goalWeb"]["players"]:
            page["people"].setdefault(s, team_page.person(s, art, (desk or {}).get("profiles") or {}))
        out[info.code] = {"club": {"slug": slug, "name": name, "code": info.code}, "coach": sheet, "page": page}
    return out


def publish(sheets: Mapping[str, Mapping[str, Any]], now: datetime) -> int:
    return sum(1 for code, sheet in sheets.items() if r2.put_block(f"{PREFIX}{code}", dict(sheet), now))


def run(rows: Mapping[str, Mapping[str, Any]], now: datetime, desk: Mapping[str, Any] | None = None) -> dict[str, Any]:
    """Build every club's sheet and page from the kept games and publish them; R2 not set: nothing to write."""
    if not r2.configured():
        return {"published": False}
    art = (r2.read(card_art.ART_KEY) or {}).get("players") or {}
    sheets = build(rows, art, desk)
    written = publish(sheets, now)
    logger.info("coach sheets: %d clubs, %d written", len(sheets), written)
    return {"published": True, "clubs": len(sheets), "written": written}
