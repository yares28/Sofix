# ruff: noqa  -- a one-off replay kept as run, for the record (plans/score-timelines.md Results, step 7)
"""Feature G replay: a starter's decisive chance from his share of his team's goals, against v0's chance (v3's line).

share = his goals + assists over his team's goals in his past starts, pulled towards his position's share (K goals' worth);
raw = share x his side's expected goals x his usual minutes / 90; mapped to a chance on the previous period (logistic),
alone and beside v0's chance. Judged on the next period: Brier, log loss, honesty above 50%, v3's switch.
Run from the research worktree's backend: python g_replay.py <games.jsonl> <out.json>
"""

import json
import sys
from pathlib import Path

import numpy as np

WT = Path("C:/Users/Yaya/.codex/worktrees/7cef/FixtureDiff/backend")
sys.path.insert(0, str(WT))
sys.path.insert(0, str(WT / "data/raw/formula-packages"))
from app.research import sofix_v1_release as release  # noqa: E402
from app.sorare import outfield, sofix_v1  # noqa: E402

GAMES, OUT = Path(sys.argv[1]), Path(sys.argv[2])
K = 10.0
rows_raw = [json.loads(x) for x in GAMES.read_bytes().splitlines() if x.strip()]
TEAM_GOALS = {}
for g in rows_raw:
    TEAM_GOALS[(g["date"], g["home"]["slug"])] = g["homeGoals"]
    TEAM_GOALS[(g["date"], g["away"]["slug"])] = g["awayGoals"]
ctx = json.loads((WT / "data/raw/score-foundation/football.json").read_bytes())["context"]
cases = release.cases(rows_raw, ctx)


def stat(p, k):
    v = (p.get("stats") or {}).get(k)
    return float(v[0]) if v else 0.0


def part(r):
    """His goals + assists and his team's goals over his past starts, and his usual minutes."""
    mine = team = 0.0
    mins = []
    for p in r.past:
        if not p["started"]:
            continue
        tg = TEAM_GOALS.get((p["date"], p["team"]))
        if tg is None:
            continue
        mine += stat(p, "goals") + stat(p, "goal_assist")
        team += tg
        mins.append(float(p.get("mins") or 90))
    return mine, team, (float(np.mean(mins)) if mins else 80.0)


def rows_for(model, test):
    gks, field = model
    out = []
    for r in test:
        if r.role != "start" or r.numbers is None or r.pos not in field:
            continue
        d, m = outfield.own_record([p["score"] for p in r.past if p["started"]])
        o = field[r.pos].outcome(r.numbers, r.home, d, m)
        mine, team, mins = part(r)
        out.append(
            {
                "pos": r.pos,
                "y": r.score,
                "dec": int(r.decisive),
                "p0": o.p_decisive,
                "plain": o.if_plain,
                "decIf": o.if_decisive,
                "mine": mine,
                "team": team,
                "mins": mins,
                "xgf": r.numbers.xgf,
            }
        )
    return out


def position_share(rows):
    out = {}
    for pos in ("DEF", "MID", "FWD"):
        rr = [r for r in rows if r["pos"] == pos]
        out[pos] = sum(r["mine"] for r in rr) / max(1.0, sum(r["team"] for r in rr))
    return out


def raw(r, prior):
    share = (r["mine"] + K * prior[r["pos"]]) / (r["team"] + K)
    return share * r["xgf"] * r["mins"] / 90.0


def X(rows, prior, which):
    lp0 = np.log(
        np.clip([r["p0"] for r in rows], 1e-4, 1 - 1e-4) / (1 - np.clip([r["p0"] for r in rows], 1e-4, 1 - 1e-4))
    )
    lg = np.log(np.maximum([raw(r, prior) for r in rows], 1e-4))
    pos = np.array([[r["pos"] == p for p in ("DEF", "MID", "FWD")] for r in rows], float)
    cols = {"v0": [lp0], "G": [lg], "v0+G": [lp0, lg]}[which]
    return np.column_stack([*cols, pos])


def logit_fit(x, y, ridge=1.0, steps=60):
    w = np.zeros(x.shape[1])
    for _ in range(steps):
        p = 1 / (1 + np.exp(-x @ w))
        g = x.T @ (p - y) + ridge * w
        h = x.T @ (x * (p * (1 - p))[:, None]) + ridge * np.eye(x.shape[1])
        w -= np.linalg.solve(h, g)
    return w


def judge(p, y):
    p = np.clip(p, 1e-4, 1 - 1e-4)
    top = p >= 0.5
    return {
        "brier": round(float(np.mean((p - y) ** 2)), 5),
        "logLoss": round(float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))), 5),
        "over50": int(top.sum()),
        "over50Made": int(y[top].sum()),
        "auc": round(float(auc(p, y)), 4),
    }


def auc(p, y):
    o = np.argsort(p)
    ranks = np.empty(len(p))
    ranks[o] = np.arange(1, len(p) + 1)
    pos = y == 1
    return (ranks[pos].sum() - pos.sum() * (pos.sum() + 1) / 2) / (pos.sum() * (~pos).sum())


def switch_hits(rows, p, t):
    c = np.array([r["decIf"] if pi >= t else r["plain"] for r, pi in zip(rows, p)])
    return int(np.sum(np.abs(np.array([r["y"] for r in rows]) - c) <= 7))


report, prev = [], None
for start, end in release.PHASES:
    first_lock = min(r.lock for r in cases if start <= r.when.date().isoformat() < end)
    train = [r for r in cases if r.when + sofix_v1.DELAY < first_lock]
    test = [r for r in cases if start <= r.when.date().isoformat() < end]
    rows = rows_for(release.previous(train), test)
    y = np.array([r["dec"] for r in rows], float)
    ph = {
        "from": start,
        "starts": len(rows),
        "made": int(y.sum()),
        "v0raw": judge(np.array([r["p0"] for r in rows]), y),
        "never": switch_hits(rows, np.zeros(len(rows)), 2.0),
    }
    if prev is not None:
        prior = position_share(prev)
        py = np.array([r["dec"] for r in prev], float)
        for which in ("v0", "G", "v0+G"):
            w = logit_fit(X(prev, prior, which), py)
            p = 1 / (1 + np.exp(-X(rows, prior, which) @ w))
            pp = 1 / (1 + np.exp(-X(prev, prior, which) @ w))
            ts = np.round(np.arange(0.3, 0.96, 0.05), 2)
            best = max([*ts, 2.0], key=lambda t: switch_hits(prev, pp, t))
            ph[which] = judge(p, y) | {"switchAt": float(best), "switchHits": switch_hits(rows, p, best)}
    print(json.dumps(ph), flush=True)
    report.append(ph)
    prev = rows
OUT.write_text(json.dumps(report, indent=1))
