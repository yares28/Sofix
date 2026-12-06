"""Run: python download_laliga.py 40 (from a folder holding cache/week-*.json), then python after_goal.py laliga.
Every player's timeline in recent LaLiga games, newest first, one player per request (keyless cap 500). Resumable."""
import glob, json, sys, time, urllib.request, urllib.error
from pathlib import Path

OUT = Path("laliga"); OUT.mkdir(exist_ok=True)
LIMIT = int(sys.argv[1]) if len(sys.argv) > 1 else 40


def q(query, v):
    for _ in range(8):
        time.sleep(1.1)
        req = urllib.request.Request("https://api.sorare.com/graphql", data=json.dumps({"query": query, "variables": v}).encode(),
                                     headers={"content-type": "application/json", "user-agent": "sofix-research"})
        try:
            return json.load(urllib.request.urlopen(req, timeout=60))
        except urllib.error.HTTPError as e:
            if e.code != 429:
                raise
            print("429, waiting 75 s", flush=True); time.sleep(75)
        except Exception as e:  # network blip
            print("retry", e, flush=True); time.sleep(10)
    raise SystemExit("rate limited")


games = {}
for f in glob.glob("cache/week-*.json"):
    for g in json.load(open(f)):
        if g["competition"]["slug"] == "laliga-es" and g["statusTyped"] == "played":
            games[g["id"]] = g
TL = 'query($g:ID!,$p:String!){ anyGame(id:$g){ ... on Game { playerGameScore(playerSlug:$p) { score scoreTimeline { minute periodNumber score statChanges { stat statValue totalScore } } } } } }'
for g in sorted(games.values(), key=lambda g: g["date"], reverse=True)[:LIMIT]:
    path = OUT / f"{g['date'][:10]}-{g['id'][-8:]}.json"
    if path.exists():
        continue
    r = q('query($g:ID!){ anyGame(id:$g){ ... on Game { playerGameScores { positionTyped anyPlayer { slug } anyPlayerGameStats { ... on PlayerGameStats { minsPlayed gameStarted anyTeam { slug } } } } } } }', {"g": g["id"]})
    roster = [{"slug": x["anyPlayer"]["slug"], "pos": x["positionTyped"], "team": x["anyPlayerGameStats"]["anyTeam"]["slug"],
               "mins": x["anyPlayerGameStats"].get("minsPlayed"), "started": x["anyPlayerGameStats"].get("gameStarted")}
              for x in r["data"]["anyGame"]["playerGameScores"] if x.get("anyPlayerGameStats")]
    timelines = {}
    for p in [p for p in roster if p["mins"]]:
        t = q(TL, {"g": g["id"], "p": p["slug"]})
        if "errors" not in t and t["data"]["anyGame"]["playerGameScore"]:
            timelines[p["slug"]] = t["data"]["anyGame"]["playerGameScore"]
    path.write_text(json.dumps({"game": g, "roster": roster, "timelines": timelines}))
    print("saved", path.name, len(timelines), flush=True)
print("done", flush=True)
