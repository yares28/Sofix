"""After a goal, by position: all-around points per 90 in the 15 minutes after his team scores / concedes, against his position's
league-wide rate in the same 15-minute phase with no goal in the previous 15 minutes. Windows are cut at the goal minute and pro-rated.
10-90% band from resampling games."""
import glob, json, random, sys
from collections import defaultdict

sys.stdout.reconfigure(encoding="utf-8")
WINDOW = 15
ATT = {"ontarget_scoring_att", "adjusted_total_att_assist", "won_contest", "pen_area_entries", "was_fouled", "big_chance_created",
       "big_chance_missed", "successful_final_third_passes"}
DEF = {"won_tackle", "interception_won", "effective_clearance", "outfielder_block", "blocked_cross", "poss_won", "duel_won", "duel_lost",
       "last_man_tackle", "clearance_off_line", "saves", "saved_ibox", "dive_save", "dive_catch", "good_high_claim", "punches",
       "gk_smother", "accurate_keeper_sweeper", "fouls"}
SKIP = {"level_score", "goals_conceded", "clean_sheet_60"}  # the goal itself and the clean sheet are not effort

games = []
for f in sorted(glob.glob(sys.argv[1] + "/*.json")):
    d = json.load(open(f))
    ro = {p["slug"]: p for p in d["roster"]}
    home, away = d["game"]["homeTeam"]["slug"], d["game"]["awayTeam"]["slug"]
    goals = []
    for s, t in d["timelines"].items():
        for cp in t["scoreTimeline"]:
            for x in cp["statChanges"]:
                if x["stat"] == "goals":
                    goals += [(cp["minute"], ro[s]["team"])] * int(x["statValue"])
                elif x["stat"] == "own_goals":
                    goals += [(cp["minute"], away if ro[s]["team"] == home else home)] * int(x["statValue"])
    rows = []  # (pos, team, kind, phase, minutes, aa, att, def)
    for s, t in d["timelines"].items():
        p = ro[s]
        cps = t["scoreTimeline"]
        for a, b in zip(cps, cps[1:]):
            lo, hi = a["minute"], b["minute"]
            if hi <= lo:
                continue
            ch = [x for x in b["statChanges"] if x["stat"] not in SKIP]
            tot = (sum(x["totalScore"] for x in ch), sum(x["totalScore"] for x in ch if x["stat"] in ATT), sum(x["totalScore"] for x in ch if x["stat"] in DEF))
            # cut the window into minutes and label each minute by the latest goal in the previous 15
            for minute in range(lo, hi):
                recent = [(m, team) for m, team in goals if minute - WINDOW < m <= minute]
                kind = "none" if not recent else ("scored" if max(recent)[1] == p["team"] else "conceded")
                share = 1 / (hi - lo)
                rows.append((p["pos"], p["team"], kind, min(minute // 15, 5), 1, tot[0] * share, tot[1] * share, tot[2] * share))
    games.append({"rows": rows, "goals": goals, "teams": (home, away)})


def effect(sample, pos=None, field=5):
    base = defaultdict(lambda: [0.0, 0])
    for g in sample:
        for r in g["rows"]:
            if r[2] == "none":
                base[(r[0], r[3])][0] += r[field]; base[(r[0], r[3])][1] += 1
    out = {}
    for kind in ("scored", "conceded"):
        got = exp = mins = 0.0
        for g in sample:
            for r in g["rows"]:
                if r[2] != kind or (pos and r[0] != pos):
                    continue
                b = base[(r[0], r[3])]
                if b[1]:
                    got += r[field]; exp += b[0] / b[1]; mins += 1
        out[kind] = ((got - exp) / mins * 90 if mins else None, (exp / mins * 90 if mins else None), int(mins))
    return out


def band(pos=None, field=5, n=200):
    random.seed(7)
    draws = defaultdict(list)
    for _ in range(n):
        sample = [random.choice(games) for _ in games]
        for k, v in effect(sample, pos, field).items():
            if v[0] is not None:
                draws[k].append(v[0])
    point = effect(games, pos, field)
    return {k: f"{point[k][0]:+.1f} on {point[k][1]:.1f} ({point[k][2]} player-min, band {sorted(v)[int(len(v)*.1)]:+.1f} to {sorted(v)[int(len(v)*.9)]:+.1f})" for k, v in draws.items()}


print(f"games {len(games)}, goals {sum(len(g['goals']) for g in games)}")
print("\nall-around points per 90, change against the position's usual rate in the same phase (usual rate after 'on')")
for pos in (None, "Goalkeeper", "Defender", "Midfielder", "Forward"):
    print(f"  {pos or 'everyone':11}", band(pos))
for name, field in (("attacking actions", 6), ("defensive actions", 7)):
    print(f"\n{name} only")
    for pos in ("Defender", "Midfielder", "Forward"):
        print(f"  {pos:11}", band(pos, field))

after = opps = total_for = 0
for g in games:
    for team in g["teams"]:
        total_for += sum(1 for _, t in g["goals"] if t == team)
        for m, t in g["goals"]:
            if t != team and m <= 75:
                opps += 1
                after += sum(1 for m2, t2 in g["goals"] if t2 == team and m < m2 <= m + 20)
print(f"\nteam replies within 20 min of conceding: {after} in {opps} = {after/max(1,opps):.2f}; any 20 minutes: {total_for/(2*len(games)*95)*20:.2f}")
again = sum(1 for g in games for team in g["teams"] for m, t in g["goals"] if t != team and m <= 75
            and any(t2 != team and m < m2 <= m + 20 for m2, t2 in g["goals"]))
print(f"concede again within 20 min: {again} in {opps} = {again/max(1,opps):.2f}")
