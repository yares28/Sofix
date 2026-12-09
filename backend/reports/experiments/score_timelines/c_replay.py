# ruff: noqa  -- a one-off replay kept as run, for the record (plans/score-timelines.md Results, step 7)
"""Feature C replay: v3's normal score moved by his expected minutes against the minutes behind his record.

Each period's slope per position is fitted on the previous period's starters only (the first period reports only).
Run from the research worktree's backend: python c_replay.py <games.jsonl> <out.json>
"""

import json
import sys
from datetime import datetime
from pathlib import Path

import numpy as np

WT = Path("C:/Users/Yaya/.codex/worktrees/7cef/FixtureDiff/backend")
sys.path.insert(0, str(WT))
sys.path.insert(0, str(WT / "data/raw/formula-packages"))
from app.research import sofix_v1_release as release  # noqa: E402
from app.sorare import outfield, sofix_v1  # noqa: E402

GAMES, OUT = Path(sys.argv[1]), Path(sys.argv[2])
WIDTHS = (7, 10, 15)
ctx = json.loads((WT / "data/raw/score-foundation/football.json").read_bytes())["context"]
GAMES_ROWS = [json.loads(x) for x in GAMES.read_bytes().splitlines() if x.strip()]
ACT = {}
for g in GAMES_ROWS:
    w = datetime.fromisoformat(g["date"].replace("Z", "+00:00")).isoformat()
    for p in g["players"].values():
        if p.get("started") and p.get("score") is not None:
            ACT[(w, float(p["score"]), p.get("pos"))] = p.get("mins")
from collections import defaultdict as _dd

_hist = _dd(list)
for g in GAMES_ROWS:
    w = datetime.fromisoformat(g["date"].replace("Z", "+00:00"))
    for slug, p in g["players"].items():
        if p.get("played"):
            _hist[slug].append((w, p.get("started"), p.get("mins") or 0, p.get("score"), p.get("pos")))
TIRED = {}
for slug, gs in _hist.items():
    gs.sort()
    for i, (w, st, m, sc, pos) in enumerate(gs):
        if st and sc is not None and i:
            pw, pst, pm, _, _ = gs[i - 1]
            gap = (w - pw).total_seconds() / 86400
            TIRED[(w.isoformat(), float(sc), pos)] = (2.5 <= gap <= 4.5 and pm >= 85, 2.5 <= gap <= 4.5)
cases = release.cases([json.loads(x) for x in GAMES.read_bytes().splitlines() if x.strip()], ctx)


def when(g):
    return datetime.fromisoformat(g["date"].replace("Z", "+00:00"))


def minute_inputs(r):
    """Minutes of his past starts (newest first), the mean behind his record, and the newest-weighted mean."""
    ms = [float(p["mins"]) for p in r.past if p["started"] and p.get("mins") is not None]
    if not ms:
        return None
    mean = float(np.mean(ms))
    w = 0.6 ** np.arange(len(ms))
    recent = float(np.dot(w, ms) / w.sum())
    last3 = float(np.mean(ms[:3]))
    back = (r.lock - when(r.past[0])).days if r.past else 99  # days since his last LaLiga game
    return {"mean": mean, "recent": recent, "last3": last3, "n": len(ms), "back": back}


def starters(model, test):
    gks, field = model
    out = []
    for r in test:
        if r.role != "start" or r.numbers is None:
            continue
        o = None
        if r.pos == "GK" and gks:
            o = gks.predict(r.numbers)
        elif r.pos in field:
            d, m = outfield.own_record([p["score"] for p in r.past if p["started"]])
            o = field[r.pos].outcome(r.numbers, r.home, d, m)
        if o is None:
            continue
        mi = minute_inputs(r)
        out.append(
            {
                "pos": r.pos,
                "y": r.score,
                "plain": o.if_plain,
                "mi": mi,
                "mins": ACT.get((r.when.isoformat(), r.score, r.pos)),
                "tired": TIRED.get((r.when.isoformat(), r.score, r.pos)),
            }
        )
    return out


VARIANTS = {
    "recent": lambda mi: mi["recent"] - mi["mean"],
    "last3": lambda mi: mi["last3"] - mi["mean"],
}


def fit(rows, name):
    """Per position: least-squares slope of (score - v3) on the minutes change, no intercept, shrunk (ridge 200)."""
    out = {}
    for pos in ("GK", "DEF", "MID", "FWD"):
        xs, ys = [], []
        for r in rows:
            if r["pos"] == pos and r["mi"] and r["mi"]["n"] >= 3:
                xs.append(VARIANTS[name](r["mi"]))
                ys.append(r["y"] - r["plain"])
        x, y = np.array(xs), np.array(ys)
        out[pos] = float(x @ y / (x @ x + 200.0)) if len(x) else 0.0
    return out


def card(rows, name, b):
    return np.array(
        [r["plain"] + (b[r["pos"]] * VARIANTS[name](r["mi"]) if r["mi"] and r["mi"]["n"] >= 3 else 0.0) for r in rows]
    )


def hits(y, c, w):
    return int(np.sum(np.abs(y - c) <= w))


report, prev = [], None
for start, end in release.PHASES:
    first_lock = min(r.lock for r in cases if start <= r.when.date().isoformat() < end)
    train = [r for r in cases if r.when + sofix_v1.DELAY < first_lock]
    test = [r for r in cases if start <= r.when.date().isoformat() < end]
    rows = starters(release.previous(train), test)
    y = np.array([r["y"] for r in rows])
    base = np.array([r["plain"] for r in rows])
    ph = {"from": start, "to": end, "starts": len(rows), "v3": {w: hits(y, base, w) for w in WIDTHS}}
    moved = [r for r in rows if r["mi"] and r["mi"]["n"] >= 3]
    ph["minutesDropped10"] = sum(1 for r in moved if r["mi"]["recent"] - r["mi"]["mean"] <= -10)
    for name in VARIANTS:
        ph[name + "_inSample"] = fit(rows, name)
        if prev is not None:
            b = fit(prev, name)
            c = card(rows, name, b)
            ph[name] = {
                "slopes": b,
                **{w: hits(y, c, w) for w in WIDTHS},
                "changedBy1": int(np.sum(np.abs(c - base) >= 1)),
            }
    # diagnostics: minutes forecast error, the hindsight ceiling, first start back
    ok = [r for r in moved if r["mins"] is not None]
    a = np.array([r["mins"] for r in ok], float)
    ph["minsMAE"] = {
        k: round(float(np.mean(np.abs(a - np.array([r["mi"][k] for r in ok])))), 2) for k in ("mean", "recent", "last3")
    }
    ph["shortStarts"] = int(np.sum(a <= 60))
    resid = np.array([r["y"] - r["plain"] for r in ok])
    dm = a - np.array([r["mi"]["mean"] for r in ok])
    slope = float(dm @ resid / (dm @ dm))
    oc = np.array([r["plain"] for r in ok]) + slope * dm
    yy = np.array([r["y"] for r in ok])
    ph["hindsight"] = {
        "slopePerMinute": round(slope, 3),
        "v3": hits(yy, np.array([r["plain"] for r in ok]), 7),
        "knewMinutes": hits(yy, oc, 7),
        "n": len(ok),
    }
    bk = [r for r in ok if r["mi"]["back"] >= 21]
    ph["firstBack"] = {
        "n": len(bk),
        "meanMins": round(float(np.mean([r["mins"] for r in bk])), 1) if bk else None,
        "usualMins": round(float(np.mean([r["mi"]["mean"] for r in bk])), 1) if bk else None,
        "scoreMinusV3": round(float(np.mean([r["y"] - r["plain"] for r in bk])), 2) if bk else None,
        "othersScoreMinusV3": round(float(np.mean([r["y"] - r["plain"] for r in ok if r["mi"]["back"] < 21])), 2),
    }

    def grp(f):
        g = [r for r in rows if r.get("tired") is not None and f(r["tired"])]
        return {
            "n": len(g),
            "scoreMinusV3": round(float(np.mean([r["y"] - r["plain"] for r in g])), 2) if g else None,
            "mins": round(float(np.mean([r["mins"] for r in g if r["mins"] is not None])), 1) if g else None,
        }

    ph["tiredLegs"] = {
        "full90_3to4days": grp(lambda t: t[0]),
        "short_gap_not90": grp(lambda t: t[1] and not t[0]),
        "rested": grp(lambda t: not t[1]),
    }
    print(json.dumps({k: ph[k] for k in ("from", "starts", "tiredLegs")}), flush=True)
    report.append(ph)
    prev = rows
OUT.write_text(json.dumps(report, indent=1))
