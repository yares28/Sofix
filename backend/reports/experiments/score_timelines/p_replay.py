# ruff: noqa  -- a one-off replay kept as run, for the record (plans/score-timelines.md Results, P)
"""Feature P replay: does a starter's direct opponent move his score beyond v3's normal score?

Direct opponents from each side's starting lines (`roles.roles_of`): a right-sided attacker (RW, RM) against the other side's
left-back (LB, LWB) and so on; a full-back against the winger on his side; a striker against the centre-backs. Each player's
matchup record, from games settled before the lock only: how far the players he faced scored from their own running
average (pulled towards 0 with K games' worth), and his duels lost a 90 (defenders) or dribbles won a 90 (attackers).
v3 + slope x record, the slope fitted per role group on the previous period. Gain judged on the next period, with a band from
resampling whole gameweeks. Run from the research worktree's backend: python p_replay.py <games.jsonl> <out.json>
"""

import json
import sys
from collections import defaultdict
from datetime import datetime, timedelta
from pathlib import Path

import numpy as np

WT = Path("C:/Users/Yaya/.codex/worktrees/7cef/FixtureDiff/backend")
sys.path.insert(0, str(WT))
sys.path.insert(0, str(WT / "data/raw/formula-packages"))
from app.research import sofix_v1_release as release  # noqa: E402
from app.sorare import outfield, sofix_v1  # noqa: E402
import importlib.util  # noqa: E402  (roles.py lives on main, not on the research branch)

_spec = importlib.util.spec_from_file_location(
    "roles", "C:/Users/Yaya/Desktop/PROJECTS/FixtureDiff/backend/app/sorare/roles.py"
)
roles = importlib.util.module_from_spec(_spec)
sys.modules["roles"] = roles
_spec.loader.exec_module(roles)

GAMES, OUT = Path(sys.argv[1]), Path(sys.argv[2])
K = 8.0
GROUPS = {"wide": {"RW", "RM", "LW", "LM"}, "striker": {"ST"}, "fullback": {"RB", "LB", "RWB", "LWB"}}
FACES = {
    "RW": {"LB", "LWB"},
    "RM": {"LB", "LWB"},
    "LW": {"RB", "RWB"},
    "LM": {"RB", "RWB"},
    "RB": {"LW", "LM"},
    "RWB": {"LW", "LM", "LWB"},
    "LB": {"RW", "RM"},
    "LWB": {"RW", "RM", "RWB"},
    "ST": {"CB"},
}
raw = [json.loads(x) for x in GAMES.read_bytes().splitlines() if x.strip()]
raw.sort(key=lambda g: (g["date"], g["id"]))


def when(d):
    return datetime.fromisoformat(d.replace("Z", "+00:00"))


def per90(p, k):
    v = (p.get("stats") or {}).get(k)
    return (float(v[0]) if v else 0.0) * 90.0 / max(30.0, float(p.get("mins") or 90))


# Pass 1: every start's direct opponents and the score residual against the player's own running average.
running = defaultdict(list)  # slug -> his past start scores
faced = []  # (date, slug, role, opponents, residual)
for g in raw:
    sides = {}
    for side in ("home", "away"):
        xi = (g.get("xi") or {}).get(side) or {}
        if xi.get("available"):
            sides[g[side]["slug"]] = roles.roles_of(xi.get("start") or [])
    if len(sides) != 2:
        for slug, p in g["players"].items():
            if p.get("started") and p.get("score") is not None:
                running[slug].append(float(p["score"]))
        continue
    teams = list(sides)
    for slug, p in g["players"].items():
        if not p.get("started") or p.get("score") is None or p.get("team") not in sides:
            continue
        mine, theirs = sides[p["team"]], sides[teams[1] if p["team"] == teams[0] else teams[0]]
        role = mine.get(slug)
        opp = [s for s, r in theirs.items() if role in FACES and r in FACES[role]]
        past = running[slug][-10:]
        if role and opp and len(past) >= 3:
            faced.append((g["date"], slug, role, opp, float(p["score"]) - float(np.mean(past))))
    for slug, p in g["players"].items():
        if p.get("started") and p.get("score") is not None:
            running[slug].append(float(p["score"]))

allowed = defaultdict(list)  # opponent slug -> [(date, residual of the player who faced him)]
for date, slug, role, opp, res in faced:
    for o in opp:
        allowed[o].append((date, res))
stats = defaultdict(list)  # slug -> [(date, duels lost a 90, dribbles won a 90)]
for g in raw:
    for slug, p in g["players"].items():
        if p.get("started") and p.get("mins"):
            stats[slug].append((g["date"], per90(p, "duel_lost"), per90(p, "won_contest")))
matchup = {}  # (date, slug) -> (role, allowed record, opponents' duels lost or dribbles won)
for date, slug, role, opp, _ in faced:
    cut = when(date) - timedelta(days=2)
    rec, d = [], []
    for o in opp:
        rr = [x for dd, x in allowed[o] if when(dd) < cut]
        rec.append(sum(rr) / (len(rr) + K))
        ss = [s for s in stats[o] if when(s[0]) < cut][-10:]
        if ss:
            d.append(np.mean([s[1] if role in GROUPS["wide"] | GROUPS["striker"] else s[2] for s in ss]))
    matchup[(date, slug)] = (role, float(np.mean(rec)), float(np.mean(d)) if d else None)

# The replay's cases, with the same filter as `release.cases` so the slugs line up.
slugs = []
for g in raw:
    for slug, row in g["players"].items():
        if (
            row.get("played") is True
            and type(row.get("started")) is bool
            and row.get("score") is not None
            and row.get("ver") == 7
            and row.get("pos") in sofix_v1.POSITIONS
        ):
            slugs.append((g["date"], slug))
ctx = json.loads((WT / "data/raw/score-foundation/football.json").read_bytes())["context"]
cases = release.cases(raw, ctx)
assert len(cases) == len(slugs)
for c, s in zip(cases, slugs):
    c.key = s


def group_of(role):
    return next((k for k, v in GROUPS.items() if role in v), None)


def rows_for(model, test):
    gks, field = model
    out = []
    for r in test:
        if r.role != "start" or r.numbers is None or r.pos not in field:
            continue
        m = matchup.get(r.key)
        if not m or not group_of(m[0]):
            continue
        d, mean = outfield.own_record([p["score"] for p in r.past if p["started"]])
        o = field[r.pos].outcome(r.numbers, r.home, d, mean)
        out.append(
            {
                "g": group_of(m[0]),
                "y": r.score,
                "plain": o.if_plain,
                "rec": m[1],
                "duel": m[2],
                "week": r.when.isocalendar()[:2],
            }
        )
    return out


def fit(rows, f):
    b = {}
    for g in GROUPS:
        xs = np.array([f(r) for r in rows if r["g"] == g and f(r) is not None])
        ys = np.array([r["y"] - r["plain"] for r in rows if r["g"] == g and f(r) is not None])
        xm = xs.mean() if len(xs) else 0.0
        b[g] = (
            float((xs - xm) @ (ys - ys.mean()) / (((xs - xm) @ (xs - xm)) + 1e-9)) if len(xs) > 30 else 0.0,
            float(xm),
        )
    return b


FEATURES = {"allowed": lambda r: r["rec"], "duels": lambda r: r["duel"]}
report, prev = [], None
for start, end in release.PHASES:
    first_lock = min(r.lock for r in cases if start <= r.when.date().isoformat() < end)
    train = [r for r in cases if r.when + sofix_v1.DELAY < first_lock]
    test = [r for r in cases if start <= r.when.date().isoformat() < end]
    rows = rows_for(release.previous(train), test)
    ph = {"from": start, "starts": len(rows)}
    if prev is not None:
        for name, f in FEATURES.items():
            b = fit(prev, f)
            for g in GROUPS:
                rr = [r for r in rows if r["g"] == g]
                y = np.array([r["y"] for r in rr])
                base = np.array([r["plain"] for r in rr])
                c = np.array([r["plain"] + (b[g][0] * (f(r) - b[g][1]) if f(r) is not None else 0.0) for r in rr])
                gain = (np.abs(y - c) <= 7).astype(int) - (np.abs(y - base) <= 7).astype(int)
                weeks = defaultdict(int)
                for r, x in zip(rr, gain):
                    weeks[r["week"]] += int(x)
                wk = np.array(list(weeks.values()))
                rng = np.random.default_rng(7)
                boot = [int(rng.choice(wk, len(wk)).sum()) for _ in range(1000)]
                ph[f"{name}:{g}"] = {
                    "n": len(rr),
                    "slope": round(b[g][0], 3),
                    "v3": int((np.abs(y - base) <= 7).sum()),
                    "with": int((np.abs(y - c) <= 7).sum()),
                    "band": [int(np.percentile(boot, 5)), int(np.percentile(boot, 95))],
                }
    print(json.dumps(ph), flush=True)
    report.append(ph)
    prev = rows
OUT.write_text(json.dumps(report, indent=1))
