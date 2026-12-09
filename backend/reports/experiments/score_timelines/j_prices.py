# ruff: noqa  -- a one-off fetch kept as run, for the record (plans/score-timelines.md Results, J and R)
"""Card sales for the J and R replays (Sorare's public `Player.tokenPrices`, read only, no key).

For each (player, date) of j_points.py it asks for the first 10 Limited sales from that date on of the card season the decision
was made in (`season:`), up to 9 dates a question (a keyless question may cost 500, about 5 a sale returned). Kept as asked, so
a rerun asks only for what it lacks.
Run from backend: python reports/experiments/score_timelines/j_prices.py <points.json> <pairs.json> <cache.json>
"""

import json
import sys
import time
from datetime import datetime
from pathlib import Path

sys.path.insert(0, ".")
from app.sorare.client import SorareClient, SorareError  # noqa: E402

POINTS, PAIRS, CACHE = (Path(a) for a in sys.argv[1:4])
cache = json.loads(CACHE.read_text()) if CACHE.exists() else {}
PER_QUESTION = 9
FIELD = """{alias}: tokenPrices(rarity: limited, season: {season}, first: 10, since: "{date}"){{ nodes {{ date amounts {{ eurCents }} }} }}"""


def season(iso):
    d = datetime.fromisoformat(iso.replace("Z", "+00:00"))
    return d.year if d.month >= 7 else d.year - 1


# The card season is the decision's: a date 30 or 60 days on keeps the card that was bought.
points = json.loads(POINTS.read_text())
card = {}
for kind in points.values():
    for p in kind:
        card.setdefault(p["slug"], set()).add(p["season"])
wanted = []
for slug, date in json.loads(PAIRS.read_text()):
    for s in card.get(slug, ()):
        if season(date) in (s, s + 1) and date >= f"{s}-08-01":
            wanted.append((slug, s, date))
todo = [w for w in dict.fromkeys(wanted) if f"{w[0]}|{w[1]}|{w[2]}" not in cache]
print(f"{len(todo)} to ask of {len(set(wanted))}", flush=True)
groups = {}
for slug, s, date in todo:
    groups.setdefault((slug, s), []).append(date)
questions = [
    (key, dates[i : i + PER_QUESTION]) for key, dates in groups.items() for i in range(0, len(dates), PER_QUESTION)
]
print(f"{len(questions)} questions", flush=True)
waits = 0
with SorareClient(pause=1.1) as client:
    for n, ((slug, s), dates) in enumerate(questions, 1):
        fields = " ".join(FIELD.format(alias=f"q{i}", season=s, date=date) for i, date in enumerate(dates))
        query = f'query {{ anyPlayer(slug:"{slug}") {{ ... on Player {{ {fields} }} }} }}'
        while True:
            try:
                data = client.query(query)
                break
            except SorareError as error:
                if "rate" not in str(error).lower() or waits >= 20:
                    data = {"error": str(error)[:200]}
                    break
                waits += 1
                time.sleep(75)
        if "error" in data:  # not kept, so a rerun asks again
            print("refused:", slug, data["error"], flush=True)
            continue
        player = data.get("anyPlayer") or {}
        for i, date in enumerate(dates):
            cache[f"{slug}|{s}|{date}"] = [
                [x["date"], x["amounts"]["eurCents"]] for x in (player.get(f"q{i}") or {}).get("nodes") or []
            ]
        if n % 25 == 0 or n == len(questions):
            CACHE.write_text(json.dumps(cache))
            print(f"{n}/{len(questions)} questions", flush=True)
CACHE.write_text(json.dumps(cache))
