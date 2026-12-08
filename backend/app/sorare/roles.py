"""Roles from the formation lines (plans/score-timelines.md Feature F).

Sorare's cards have four positions; a game gives each starting eleven as lines in formation order, keeper first. Within a line
Sorare lists the players right to left: checked on the stored games (7 Sep to 6 Dec 2026) with well-known full-backs, the left-backs
(Cucurella, Grimaldo, Kerkez, Fran García, Robertson ...) were last in a back four in 70 of 70 starts and the right-backs (Hakimi, Ben
White, Koundé, Trent ...) first in 44 of 51, the others being Stanišić, who plays both sides (`plans/evidence/score-timelines/
roles_side.py`). Futbol Fantasy draws its predicted eleven left to right (x 11 for a left-back, 89 for a right-back), so its rows
are read reversed.

A substitute has no slot in either source: he is never given a role.
"""

from __future__ import annotations

import statistics
from collections import Counter, defaultdict
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any

# The roles a line can name, and the words the pages use for them.
NAMES = {
    "GK": "Goalkeeper",
    "CB": "Centre-back",
    "RB": "Right-back",
    "LB": "Left-back",
    "RWB": "Right wing-back",
    "LWB": "Left wing-back",
    "DM": "Holding midfielder",
    "CM": "Central midfielder",
    "RM": "Right midfielder",
    "LM": "Left midfielder",
    "AM": "Attacking midfielder",
    "RW": "Right winger",
    "LW": "Left winger",
    "ST": "Striker",
}


def formation_of(lines: Sequence[Sequence[Any]]) -> str | None:
    """The outfield lines from the back ("4-2-3-1"), or None without a keeper line and two more."""
    if len(lines) < 3:
        return None
    return "-".join(str(len(line)) for line in lines[1:])


def roles_of(lines: Sequence[Sequence[str]]) -> dict[str, str]:
    """Each starter's role from the lines, keeper first and each line right to left.

    The back line is three, four or five centre-backs and full-backs (a four's ends are full-backs, a five's wing-backs); the last
    line is the attack (a three's ends are wingers, the rest strikers); the lines between are the midfield. With two or more of
    them the first is holding and the last attacking (a three's ends there are wingers). A four- or five-man midfield's ends are
    wide midfielders, or wing-backs when it plays behind a back three.
    """
    out: dict[str, str] = {}
    if not lines:
        return out
    for slug in lines[0]:
        out[slug] = "GK"
    rest = list(lines[1:])
    if not rest:
        return out
    back = rest[0]
    n = len(back)
    for i, slug in enumerate(back):
        end = i in (0, n - 1)
        if n == 4 and end:
            out[slug] = "RB" if i == 0 else "LB"
        elif n >= 5 and end:
            out[slug] = "RWB" if i == 0 else "LWB"
        else:
            out[slug] = "CB"
    if len(rest) == 1:
        return out
    mids, attack = rest[1:-1], rest[-1]
    for k, line in enumerate(mids):
        m = len(line)
        for i, slug in enumerate(line):
            end = i in (0, m - 1)
            if end and m >= 4:
                wide = ("RWB", "LWB") if n == 3 and k == 0 else ("RM", "LM")
                out[slug] = wide[0] if i == 0 else wide[1]
            elif len(mids) > 1 and k == 0:
                out[slug] = "DM"
            elif len(mids) > 1 and k == len(mids) - 1:
                out[slug] = ("RW" if i == 0 else "LW") if m == 3 and end else "AM"
            else:
                out[slug] = "CM"
    a = len(attack)
    for i, slug in enumerate(attack):
        out[slug] = ("RW" if i == 0 else "LW") if a == 3 and i != 1 else "ST"
    return out


def ff_lines(rows: Sequence[tuple[str, Sequence[Any]]], key: str = "id") -> list[list[str]]:
    """Futbol Fantasy's pitch rows (attack first, each left to right, the keeper's row last; `ff_lineups.pitch`) as Sorare's lines."""
    keepers = [row for line, row in rows if line == "GK"]
    field_rows = [row for line, row in rows if line != "GK"]
    ids = lambda row: [p[key] if isinstance(p, Mapping) else getattr(p, key) for p in row]  # noqa: E731
    out = [ids(keepers[0])] if keepers else [[]]
    out += [list(reversed(ids(row))) for row in reversed(field_rows)]
    return out


def predicted(rows: Sequence[tuple[str, Sequence[Any]]]) -> dict[str, str]:
    """Each player of Futbol Fantasy's predicted eleven (`ff_lineups.pitch` rows) by his site id: his role."""
    return roles_of(ff_lines(rows, "ff_id"))


def level_of(timeline: Iterable[Mapping[str, Any]]) -> float:
    """The decisive level a game's checkpoints add up to: 35, moved by each decisive action. A change's `totalScore` is its
    all-around points (`statValue` x `points`) plus the level it moves: a goal +25 (+10 from a level already high), a red card -20,
    a clean sheet lost again -25 (checked on every kept change, 8 Dec 2026). `level_score` itself only states the 35."""
    return 35.0 + sum(
        float(change.get("totalScore") or 0.0)
        - float(change.get("statValue") or 0.0) * float(change.get("points") or 0.0)
        for point in timeline
        for change in point.get("statChanges") or []
        if change.get("stat") != "level_score"
    )


@dataclass
class RoleRecord:
    starts: int = 0
    mins: float = 0.0
    aa: float = 0.0
    score: float = 0.0
    shapes: Counter[str] = field(default_factory=Counter)
    last: str = ""
    rates: list[float] = field(default_factory=list)  # all-around per 90 of each start of an hour or more, for `pull`


def gather(rows: Iterable[Mapping[str, Any]]) -> dict[str, dict[str, RoleRecord]]:
    """Every starter's starts by role, from the kept games whose elevens Sorare published. A start without a recorded timeline
    leaves the all-around points unknown, so it is left out (never counted as zero)."""
    by: dict[str, dict[str, RoleRecord]] = defaultdict(dict)
    for game in rows:
        for side in ("home", "away"):
            xi = (game.get("xi") or {}).get(side) or {}
            if not xi.get("available"):
                continue
            shape = formation_of(xi.get("start") or [])
            for slug, role in roles_of(xi.get("start") or []).items():
                player = (game.get("players") or {}).get(slug)
                if not player or not player.get("mins") or player.get("score") is None or not player.get("tl"):
                    continue
                record = by[slug].setdefault(role, RoleRecord())
                record.starts += 1
                record.mins += float(player["mins"])
                record.score += float(player["score"])
                aa = float(player["score"]) - level_of(player["tl"])
                record.aa += aa
                if player["mins"] >= 60:
                    record.rates.append(aa / float(player["mins"]) * 90)
                if shape:
                    record.shapes[shape] += 1
                record.last = max(record.last, str(game.get("date") or ""))
    return by


def norms(by: Mapping[str, Mapping[str, RoleRecord]]) -> dict[str, float]:
    """Each role's all-around points per 90 over every start in it."""
    total: dict[str, list[float]] = defaultdict(lambda: [0.0, 0.0])
    for roles in by.values():
        for role, record in roles.items():
            total[role][0] += record.aa
            total[role][1] += record.mins
    return {role: round(aa / mins * 90, 1) for role, (aa, mins) in total.items() if mins}


def pull(by: Mapping[str, Mapping[str, RoleRecord]], norm: Mapping[str, float], least: int = 4) -> float:
    """How many starts in a role his own number needs to weigh as much as the role's average, measured on the games kept: one start's
    spread against the spread of players' true levels around their role's average (method of moments over every player with
    `least` full starts or more in a role). Ten when too few players have that many (the measure on 6 Dec 2026 gave about ten)."""
    groups = [
        (role, record.rates) for roles in by.values() for role, record in roles.items() if len(record.rates) >= least
    ]
    if len(groups) < 20:
        return 10.0
    within = statistics.fmean(statistics.variance(rates) for _, rates in groups)
    gaps = [statistics.fmean(rates) - norm.get(role, 0.0) for role, rates in groups]
    tau2 = statistics.fmean(g * g for g in gaps) - statistics.fmean(within / len(rates) for _, rates in groups)
    if tau2 <= 0:
        return 10.0
    return round(max(1.0, within / tau2), 1)


def table(roles: Mapping[str, RoleRecord], norm: Mapping[str, float], k: float) -> list[list[Any]]:
    """His roles, most starts first: [role, starts, all-around per 90 as he did it, the same pulled towards the role's average,
    the role's average, his most frequent shape in it]."""
    out = []
    for role, record in sorted(roles.items(), key=lambda kv: (-kv[1].starts, kv[0])):
        raw = record.aa / record.mins * 90 if record.mins else 0.0
        avg = norm.get(role, raw)
        pulled = (raw * record.starts + avg * k) / (record.starts + k)
        shape = record.shapes.most_common(1)[0][0] if record.shapes else None
        out.append([role, record.starts, round(raw, 1), round(pulled, 1), avg, shape])
    return out


def usual(roles: Mapping[str, RoleRecord]) -> str | None:
    """His most frequent role; a tie goes to the one he played last."""
    if not roles:
        return None
    return max(roles.items(), key=lambda kv: (kv[1].starts, kv[1].last))[0]
