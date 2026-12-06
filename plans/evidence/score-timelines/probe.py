"""Sorare's score timelines without a key (plans/score-timelines.md §2).

    python plans/evidence/score-timelines/probe.py jude-bellingham

1. Reads the player's latest game and his `scoreTimeline` in it: works without a key.
2. Asks for every player's timeline of that game in one query: refused without a key (complexity over 500).
"""

import json
import sys
import urllib.error
import urllib.request

URL = "https://api.sorare.com/graphql"


def ask(query: str, variables: dict) -> dict:
    body = json.dumps({"query": query, "variables": variables}).encode()
    request = urllib.request.Request(URL, data=body, headers={"content-type": "application/json", "user-agent": "sofix-probe"})
    try:
        return json.load(urllib.request.urlopen(request, timeout=60))
    except urllib.error.HTTPError as error:
        return {"http": error.code, "body": error.read().decode()[:300]}


slug = sys.argv[1] if len(sys.argv) > 1 else "jude-bellingham"
latest = ask('query($p:String!){ anyPlayer(slug:$p){ ... on Player { playerGameScores(last: 1) { anyGame { id } } } } }', {"p": slug})
game = latest["data"]["anyPlayer"]["playerGameScores"][0]["anyGame"]["id"]

one = ask(
    'query($g:ID!,$p:String!){ anyGame(id:$g){ ... on Game { minute playerGameScore(playerSlug:$p) {'
    " score scoreTimeline { minute periodNumber score statChanges { stat statValue totalScore } } } } } }",
    {"g": game, "p": slug},
)
print("one player:", json.dumps(one)[:600])

roster = ask('query($g:ID!){ anyGame(id:$g){ ... on Game { playerGameScores { anyPlayer { slug } } } } }', {"g": game})
slugs = [row["anyPlayer"]["slug"] for row in roster["data"]["anyGame"]["playerGameScores"]]
fields = " ".join(f'p{i}: playerGameScore(playerSlug: "{s}") {{ scoreTimeline {{ minute score }} }}' for i, s in enumerate(slugs))
whole = ask("query($g:ID!){ anyGame(id:$g){ ... on Game { " + fields + " } } }", {"g": game})
print(f"whole game ({len(slugs)} players):", json.dumps(whole.get("errors") or whole)[:300])
