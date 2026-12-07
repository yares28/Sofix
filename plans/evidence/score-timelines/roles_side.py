"""Feature F1: which way Sorare lists a formation line (plans/score-timelines.md 8b).

    python plans/evidence/score-timelines/roles_side.py backend/.cache/timelines

Counts where well-known full-backs stand in a back four of the kept games: first or last. Run on 7 Dec 2026 over the store
(7 Sep to 6 Dec): left-backs last in 70 of 70 starts, right-backs first in 44 of 51 (the 7 others: Stanišić, who plays both sides).
So a line reads right to left.
"""

from __future__ import annotations

import json
import sys
from collections import Counter
from pathlib import Path

RIGHT = ["jules-kounde", "daniel-carvajal-ramos", "trent-alexander-arnold", "oscar-mingueza-garcia", "achraf-hakimi-mouh",
         "jeremie-frimpong", "diogo-dalot-teixeira", "ben-white", "pedro-porro-sauceda", "noussair-mazraoui", "josip-stanisic"]
LEFT = ["alejandro-balde-martinez", "francisco-jose-garcia-torres", "ferland-mendy", "marc-cucurella-saseta", "alphonso-davies",
        "nuno-alexandre-tavares-mendes", "andrew-robertson", "miguel-gutierrez-ortega", "milos-kerkez", "alejandro-grimaldo-garcia"]

side = {**{slug: "right-back" for slug in RIGHT}, **{slug: "left-back" for slug in LEFT}}
seen: Counter[tuple[str, str]] = Counter()
for path in Path(sys.argv[1]).glob("*/*.jsonl"):
    for line in path.read_text("utf-8").splitlines():
        game = json.loads(line)
        for team in ("home", "away"):
            xi = game["xi"][team]
            if xi.get("available") and len(xi["start"]) > 1 and len(xi["start"][1]) == 4:
                for place, slug in enumerate(xi["start"][1]):
                    if slug in side and place in (0, 3):
                        seen[(side[slug], "first" if place == 0 else "last")] += 1
print(dict(seen))
