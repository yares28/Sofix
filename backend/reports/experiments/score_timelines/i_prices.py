# ruff: noqa  -- a one-off fetch kept as run, for the record (plans/score-timelines.md Results, I by price)
"""Card sales around each comeback (Sorare's public `Player.tokenPrices`, read only, no key: about one question a second).

For each date of i_points.json (out, back, the desk's moment, and 60 days after back and after the desk) it asks for the first
30 Limited sales from that date on and keeps them, so a rerun asks only for what it lacks.
Run from backend: python reports/experiments/score_timelines/i_prices.py <i_points.json> <cache.json>
"""

import json
import sys
import time
from datetime import datetime, timedelta
from pathlib import Path

sys.path.insert(0, ".")
from app.sorare.client import SorareClient, SorareError  # noqa: E402

POINTS, CACHE = Path(sys.argv[1]), Path(sys.argv[2])
cache = json.loads(CACHE.read_text()) if CACHE.exists() else {}
# One player a question, up to 3 of his dates (Sorare refuses the same root field twice, even under two names, and a keyless
# question may cost 500: about 5 a sale returned, so 30 sales a date).
PER_QUESTION = 3
FIELD = """{alias}: tokenPrices(rarity: limited, first: 30, since: "{date}"){{ nodes {{ date amounts {{ eurCents }} card {{ seasonYear }} }} }}"""


def later(iso, days):
    return (datetime.fromisoformat(iso.replace("Z", "+00:00")) + timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%SZ")


wanted = []
for p in json.loads(POINTS.read_text()):
    dates = [p["out"], p["back"], later(p["back"], 60)]
    if p["desk"]:
        dates += [p["desk"], later(p["desk"], 60)]
    wanted += [(p["slug"], d) for d in dates if d < "2026-12-09"]
todo = [w for w in dict.fromkeys(wanted) if f"{w[0]}|{w[1]}" not in cache]
print(f"{len(todo)} to ask of {len(set(wanted))}", flush=True)
by_player = {}
for slug, date in todo:
    by_player.setdefault(slug, []).append(date)
questions = [
    (slug, dates[i : i + PER_QUESTION]) for slug, dates in by_player.items() for i in range(0, len(dates), PER_QUESTION)
]
waits = 0
with SorareClient(pause=1.1) as client:
    for n, (slug, dates) in enumerate(questions, 1):
        fields = " ".join(FIELD.format(alias=f"q{i}", date=date) for i, date in enumerate(dates))
        query = f'query {{ anyPlayer(slug:"{slug}") {{ ... on Player {{ {fields} }} }} }}'
        while True:
            try:
                data = client.query(query)
                break
            except SorareError as error:
                if "rate" not in str(error).lower() or waits >= 6:
                    data = {"error": str(error)[:200]}
                    break
                waits += 1
                time.sleep(75)
        if "error" in data:  # not kept, so a rerun asks again
            print("refused:", slug, data["error"], flush=True)
            continue
        player = data.get("anyPlayer") or {}
        for i, date in enumerate(dates):
            cache[f"{slug}|{date}"] = (player.get(f"q{i}") or {}).get("nodes")
        CACHE.write_text(json.dumps(cache))
        if n % 20 == 0 or n == len(questions):
            print(f"{n}/{len(questions)} questions", flush=True)
