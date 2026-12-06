# Plan · Score timelines: every player's score through the game (6 Dec 2026)

Sorare's public API now gives each player's score at checkpoints through a game (`scoreTimeline`). This plan keeps all of it
and builds on it: the live chance with the minutes left, minutes, game script, role and goal share in xS, points per minute,
cap gems and comebacks on Stats, a team-dynamics view on the Team page, the player page's "how he scores" with a buy/sell
verdict, a Sorare points lens on the difficulty board and the Audit's causes of misses. The research, the owner's words and the examples are below; a session works
through the steps in §9's order and writes each result under "Results".

## 1. What the owner asked for (the contract)

From the 6 Dec 2026 conversation, his words in quotes:

- **Store it all.** "We need to store this info, but maybe for all players and not just my players … storing everything to maybe
  later have something that could help me decide what player is the best to buy." Not interested in leagues he does not play
  ("I don't play or am interested in those leagues").
- **A · Live chance with the minutes left** (idea 1, "I love this idea"): the live "chance to reach" of Arcade and the points
  needed on Pro use what each card has and the minutes he has left, not a whole new game.
- **B · Game script in xS** (idea 2): "If it helps xScore then I am all in." Ships only if it makes xS more accurate.
- **C · Minutes in xS** (idea 3), with his question: "Does this take into account his latest average time? How does it know if a
  player is supposed to be taken out?" (answered in §6).
- **D · Points per minute on Stats** (new idea 1): on `/stats` (the page with `stat` and `min`), options for points per minute
  and points per minute per price, among players with at least X starts. The aim: "finding an Ángel Fortuño type player that had
  good AA that needed decisives to hit the big scores. That's what happened to Oyarzabal before: he was averaging 50 points and
  with him being a forward and the team scoring goals he was involved in a lot of them, moving his scores much higher."
- **E · Team dynamics on the Team page** (new ideas 2, 3 and 5 together): "match the sub times and see how the team scores with X
  in the team or out of the team at all times"; penalty and set-piece order ("YES, add it to feature 2, we can have a better team
  page view of the team dynamic"); the coach sheet ("add it with feature 2 and 3").
- **F · xS by role** (6 Dec, second round): "an xScore for each position that player plays on top of that player's best position",
  "if it recognizes 5 or 3 at the back (and other positions) then I like".
- **G · Decisive chance from his part in his team's goals:** "if it actually helps I like" (judged like B and C).
- **H · Cap gems:** "if it actually finds gems then I am all in. We need to see where I will be able to see this info." His
  warning: a substitute's rate does not simply carry over (Ferran Torres, "crazy good" as Lewandowski's substitute, did not
  replicate it as a starter), but some do (Costa, Villarreal's defender, now ~80 a game as a starter with no decisive).
- **I · Comeback desk:** "if it's reliable then yes". His warning: Isco came back from a long absence "a fraction of the player he
  is now: buying when he came back would have lost us money", and returning players play fewer minutes.
- **J · Player page, how he scores** (6 Dec, third round): "YES! This is good, match with other ideas too. Add if it's a gem, very
  good buy, good buy, maybe, sell, sell now… things like this."
- **K · Difficulty, Sorare points by role:** "it can be nice". **L · Audit, why xS missed:** "if it helps the app later on".
  **M · Fixtures, what each game will look like:** "more info but I don't think it adds a lot, it would need great styling and
  visuals". **Role and minutes chips in the overlay:** "the feature is very basic" (folded into F and C, not a feature of its own).
- **Dropped by him:** sell or keep as a separate Cards feature ("we can visually see who is carried by goals"), the gameweek replay ("barely used"), Sofix for every Sorare league ("not interested"). Same-club stacking
  is already built (`backend/app/sorare/links.py`), so it is not part of this plan.

The standing rules hold: no made-up numbers (no timeline is "no data", never zero), plain words on screen, every player as his
card and every club as its crest, one hero per page, lists over 12 paginated, €0 and the free-tier limits in AGENTS.md.

## 2. The source (researched 6 Dec 2026, read-only requests)

- **Field:** `scoreTimeline: [ScoreCheckpoint!]!` on `PlayerGameScore` / `So5Score` (and `PlayerGameScoreInterface`), each
  checkpoint `{ minute, periodNumber, score, statChanges { stat statValue points totalScore } }`. Schema text: "The score at
  checkpoints through the game, oldest first. Football and basketball only. Empty when the player did not play or no stats changes
  are recorded: recording is off, the game was not backfilled, or the game is older than 3 months." Not deprecated.
- **Checkpoints:** every 15 minutes (0, 15, 30, 45, 60, 75, 90; minutes run on through the second half, period 2), plus one at the
  minute of each decisive action and of his own substitution (Celta: 33', 44', 61', 64', 70', 85'). So goal and sub times are
  exact. `statChanges` are the change since the previous checkpoint; `level_score` carries the decisive level (35 at kick-off).
  Their sum over the game is his full scoring stat sheet. `score` is the capped Sorare score (0-100).
- **Live:** works during the game. On 6 Dec at 45' of Athletic v Real Madrid, Bellingham read 35.0 → 35.0 → 35.6 → 39.5.
- **Asking for it:** not inside a list ("Selecting `scoreTimeline` within a list … is not supported"). One player per field, but
  aliases work: `anyGame(id) { a: playerGameScore(playerSlug: "x") { scoreTimeline {…} } b: … }`.
- **Limits:** without a key Sorare refuses any query over **500 complexity** ("Using an APIKEY the limit would be 30000"). One
  player's timeline is ~340, a whole game (32 players) ~10,950. So the store runs with `SORARE_API_KEY` in GitHub Actions: one
  request per game for the timelines, one for the roster (who played, minutes, team, position). 200 requests a minute with the key.
- **Size:** one player's game is ~2.0 kB of JSON (5.8 checkpoints on average); compressed ~5-10%. ~280 Sorare football games a
  week across 40 competitions (3,612 games, 4 Sep to 4 Dec 2026), ~32 players with minutes each.
- **Disappears after 3 months:** what is not kept is gone. On 6 Dec the first September games are expiring.

Reproduction without credentials: [evidence/score-timelines/probe.py](evidence/score-timelines/probe.py) (one player's timeline
works; a whole game is refused without a key).

## 3. Step 0 · The store (first, urgent)

**What:** every player with minutes in every game of the competitions Sofix models (LaLiga, Premier League, Bundesliga, Ligue 1,
Champions League, Europa League, Conference League), from 7 Sep 2026 on: game id, date, competition, both clubs, and per player:
slug, club, position, started, minutes, final score, `scoringVersion` and the checkpoints as Sorare gives them.

**How:**
- Extend `backend/app/jobs/export_games.py` (it already reads every LaLiga game and its players daily, `games-export.yml`, with
  the key): after a game's players are read, one aliased request reads all their timelines. The same for the other competitions'
  game lists.
- A game is read once it is final and 26 hours old (Sorare's score fixes settle in that time, as `score_checks.RECHECK`), and read
  again at 7 days only if its scores changed since.
- Kept as one compressed JSON-lines file per competition and month in R2 (`timelines/<competition>/<yyyy-mm>.jsonl.gz`), with a
  working copy in GitHub's Actions cache like the games export. Never Neon (0.5 GB, and every read counts against its egress).
- **Backfill first, oldest first:** the first run reads every game since 7 Sep in date order, so the games about to expire are
  saved before the newer ones. The seven competitions had 651 played games from 4 Sep to 4 Dec: ~1,300 requests, under 10
  minutes with the key (all of Sorare would be ~7,200).
- A player with an empty timeline is stored as empty (`[]`, "not recorded"), never as zero points.

**Size:** the seven competitions are ~50 games a week → ~3 MB a week raw, ~160 MB a year raw, ~10-15 MB a year compressed.
R2's free 10 GB holds decades of it.

**Done when:** the backfill holds every game of the seven competitions since 7 Sep that Sorare still serves; each day's run adds
the new final games; a test parses a recorded game (Bellingham, 6 Dec) and keeps an empty timeline as empty; `check.mjs --live`
shows the store's last game date. **Check:** count stored games against each competition's played games for one month.

## 4. Feature A · Live chance with the minutes left

**Today:** a card whose game is on is drawn as if his whole game were still to come: `teamChances` takes `max(what he has, a
full-game draw)` ([extension/core.js:325-331](../extension/core.js), the same in `frontend/lib/lineupChances.ts`), and still
applies his chance of starting. At 85' with 40 points he is given a full game's worth of upside.

**After:** a live card adds only what fits in the minutes left: what he has + his points per minute × minutes left, with a spread
that shrinks with the minutes left. Once he is on the pitch his start chance is 1. Once he is subbed off (his timeline has a
checkpoint at his sub minute and nothing after) he is finished and banked.

- **Points per minute:** from the store, his own rate as a starter by phase of the game (§6), pulled towards his position's rate
  while he has few games. Never a made-up rate: with no stored games, his position's measured rate, said as such.
- **Where it shows:** Arcade's dock "Chance to reach", the Arcade page's live lineups, the Lineups page's chance, and Pro's
  points-needed pill, which gains a quiet "on course / behind" mark (his expected final against what he needs). The pill's look is
  agreed on a canvas first.
- **The minute:** research step A1: what Sorare's page already shows (the overlay reads the lineup page) versus `Game.minute` from
  the public API. From the browser only while the page is open and visible, minutes apart, never through the app (Vercel CPU).
- **Tests first:** at 85' with 40 points the chance counts ~5 minutes; a subbed-off card is banked; a card not yet on still uses his
  start chance. `overlayCore.test.ts` keeps core.js and the app equal.

**Done when:** on a real live gameweek the dock's chance falls as time runs out with the target out of reach, and matches the app.

## 5. Feature B · Game script in xS

**What it adds:** how each player scores when his team is ahead, level or behind, combined with how Sofix's football model
expects the game to go. Example from Celta's 10 games (7 Sep to 29 Nov), all-around points per 90 minutes:

| | ahead | level | behind |
|---|---|---|---|
| Moriba (MID) | 30.7 (135 min) | 20.7 (570) | 11.9 (135) |
| Jutglà (FWD) | −1.6 (118 min) | 12.3 (351) | 57.7 (54) |

If the model expects Celta to lead for about an hour, Moriba gains ~7 points against a level game and Jutglà loses ~9; against
Real Madrid the other way round. Ten games are mostly noise: each player's split is pulled towards his position's and team's
split until he has enough minutes in each state.

**How:**
- Score state at every checkpoint: from the goals in each game (the keepers' `goals_conceded`, the scorers' `goals`, own goals).
- Each player's all-around rate per state, partially pooled (position × team strength), decisive actions kept apart as today.
- Expected minutes ahead/level/behind per side: goal times simulated from the Dixon-Coles rates
  (`backend/app/modeling/dixon_coles.py`) over the 90 minutes.
- xS = Σ state minutes × his rate in that state + the decisive part as today.
- **Ships only if it is more accurate:** it is judged like every xS version (plans/xscore-versions.md): a new version in the xS
  switch, replayed blind on stored games and compared on the Audit with v3 (starts within ±7/±10/±15). It becomes the default only
  if it beats v3 on enough held-out starts (at least the 792 starts v3 was chosen on), and the owner decides.
- Before changing the forecast, read the Play contracts: `node scripts/docs.mjs lookup "xS forecast game script minutes"`.

**Done when:** the replay table shows the new version against v3 on held-out starts; if it wins, it is offered in the switch.

## 6. Feature C · Minutes in xS (and the owner's question)

**Today:** nothing in the forecast reads minutes. "If he starts" is the average of his past starts (`forecast._split`), so it
already carries his usual minutes, and is wrong when his minutes change.

**His question, answered:** yes, his latest minutes come first: expected minutes are his recent starts' minutes, the newest
weighted most. Nobody publishes when a coach plans to take a player off (Futbol Fantasy gives a start chance, not minutes, and
Sorare's playing-status odds are "only available within Sorare products"). So Sofix predicts it from what has happened before,
measured in the store: the coach's habit for that player and position (Feature E's coach sheet), a first start back from injury
(`player_absences.py`), a European or cup game three days either side, an early yellow card, his team two goals up. Each reason
counts only if the stored games show it changes minutes.

**After:** xS = Σ over the six 15-minute phases of his points in that phase × the chance he is still on in it. Examples (Celta, his
starts, all-around points per 15 minutes by phase):

- **Hugo González:** starts of 83, 62, 45, 58 and 43 minutes. His points come before the hour (+4.7, +1.7, +14.1, +11.5), then
  nothing (+0.6, −4.3). Taken off at 60, he loses nothing; at half-time, ~11.
- **Moriba:** still earns late (+2.7, +4.2 after 60'). Taken off at 60 in a rotation week, he loses ~7, so his xS drops.

Judged and shipped like B (the same version or its own, whichever the replay favours). **Done when:** the replay shows it against
v3 and the player page explains a changed number in one line ("taken off around 60' lately").

## 7. Feature D · Points per minute on Stats

On `/stats`, new options in the stat selector, ranked among players with at least the chosen number of starts:

- **All-around points per 90** (his score without decisive actions, per 90 minutes on the pitch) and **score per 90**.
- **All-around points per 90 per €** (against his card's cached market value; a player with no value is left out, never zero).
- **Decisive share:** how much of his score came from decisive actions.
- **Team goals he is part of:** of his team's goals while he was on the pitch, the share he scored or assisted, and the team's
  goals per 90 while he is on. This is the Oyarzabal/Fortuño signal: good all-around points, a team that scores, and a part in
  its goals, so the decisives are likely to come.

The first three need only the minutes and stats Sofix already keeps (`PlayerGame.mins`, `.stats`) and can ship before the store.
The fourth needs the store's goal times and sub times. Each new option takes its place in the existing selector, podium and wall.

**Done when:** "All-around points per 90 per €, 10+ starts" lists real LaLiga players with their cards, and the team-goals option
names the share for every forward with 10+ starts. Checked at 1440 and 390 px.

## 8. Feature E · Team dynamics on the Team page

One new section on `/team/[code]`, designed on a canvas first (one hero; real cards and crests):

- **With or without him:** for each regular, the team's goals for and against per 90 and each teammate's all-around points per 90
  with him on the pitch and off it, from the sub times. When a player is out (Futbol Fantasy's news, an injury), Play's forecasts
  for his teammates move by the measured difference, judged on the Audit like B and C before it changes any plan.
- **Penalties and set pieces:** who took each penalty (timed in the timeline), corners and free kicks (per game in the kept
  stats), and who was on the pitch then, so the order shows: first taker, and who takes over when he is off. Research step E1:
  which set-piece counts the kept stat sheets carry.
- **Coach sheet:** when the coach takes each position and player off (usual minute and spread), how many changes before the hour,
  what he does ahead and behind, booked players at half-time, rotation in European weeks. It feeds C's expected minutes.

**Done when:** the Team page shows the three for every LaLiga club from stored games, with "too few games" where a split has under
the agreed minutes, and a player's absence moves a teammate's xS only after the Audit check.

## 8b. Feature F · xS by role (back three, back five and every other role)

**The source:** Sorare's cards have four positions only (Goalkeeper, Defender, Midfielder, Forward). Each game gives the starting
eleven as lines in formation order (`homeFormation` / `awayFormation.startingLineup: [[Player]]`, keeper line first) and each
player's `formationPlace`. Celta v Villarreal, 29 Nov 2026: [Radu] [Álvaro Núñez, Cáceres, Marcos Alonso] [Javi Rueda, Moriba,
Antañón, Galán] [Hugo Álvarez, Jutglà, Swedberg]: a 3-4-3, Galán (a Defender card, usually left-back) at left wing-back, Alonso the
left centre-back of a three. The order within a line reads right to left (Rueda right, Galán left); step F1 confirms it on 50 games
with known full-backs before anything is named by side.

**Roles named from the lines:** keeper; centre-back of a three, four or five; full-back (the ends of a back four); wing-back (the
ends of a back five, or of a four- or five-man midfield behind a back three); holding midfielder (the deeper of two midfield lines);
central and attacking midfielder; winger (the ends of a front three or of an attacking-midfield line); striker. The formation
itself (back three, four or five; 4-3-3, 4-2-3-1, 3-4-3, 5-3-2 …) is recognised from the line sizes, so a back five is never read
as a five-man midfield: a test covers each formation seen in the stored games. A substitute has no slot in Sorare's data: his role
after coming on is unknown ("came on"), never guessed.

**xS by role:** each player's all-around points per 90 in every role he has started in (pulled towards the role's norm while he
has few starts there), beside his best role. For the next game his role comes from Futbol Fantasy's predicted eleven, which Sofix
already reads (`ff_positions`, the line each player is drawn in); with no predicted eleven, his most frequent role. Judged like B
and C before it changes xS. **Where:** the player page (his roles and his number in each) and the role under the card in Play and
Lineups ("LWB"). Feeds the Team page's coach sheet (Feature E: which shape the coach plays) and the buy desk.

## 8c. Feature G · Decisive chance from his part in his team's goals

**Today:** the chance of a goal or assist when he starts is fitted per position (`backend/app/sorare/outfield.py`) from his side's
expected goals (the same push for every player in that position) and his own record: how often his starts reached 60, whatever
took him there.

**After:** his share of his team's goals while he is on the pitch (goals and assists, from the timelines) × his team's expected
goals in that game × the share of the game he is expected to play (Feature C), pulled towards his position's share while his team
has scored few goals with him on. Example (Celta, 10 games):

| | Today: his record | His share of Celta's goals while on | at Espanyol (1.09 expected) | v Deportivo at home (1.64) |
|---|---|---|---|---|
| Jutglà (FWD, ~72 min) | 21% | 3 of 6 (50%) | 36% | 48% |
| Moriba (MID, ~84 min) | 16% | 1 of 9 (11%) | 11% | 16% |

Moriba's 16% today leans on a 66.8 in a 0-0 with Levante, a start that reached 60 without a Celta goal. The raw shares rest on 6 and
9 goals; the pull towards the norm decides how much they count. **Ships only if** the replay shows a better decisive chance (and xS)
than v3 on held-out starts.

## 8d. Feature H · Cap gems

**The idea:** Room lineups are capped by the sum of Sorare averages, and some competitions pay a bonus for a low total
(`rules.py`: `sumOfAverageScores`, `average_bonus`). A player's average counts every game he played, cameos included, so a regular
substitute who would score well as a starter is cheap in cap points and in price. A gem is a player whose level as a starter will
be well above his average.

**Made reliable (the owner's Ferran/Costa warning):** a substitute's rate per minute is never carried over to 90 minutes. Instead:
- **Learned from every case since 2023:** every LaLiga player in the kept games (since July 2023) who went from mostly coming on to
  mostly starting: his level as a starter against his rate as a substitute, by position.
- **The kind of points:** points that pile up with time on the pitch (passes, duels, clearances, recoveries) against points from a
  few big moments against tired legs (shots, dribbles, late goals). The first kind should carry over (Costa), the second should not
  (Ferran). The store splits his points by kind and by minute.
- **The same minutes compared:** his output in minutes 60-90 against the starters' in those same minutes of the same games.
- **The gate:** a player is called a gem only if the rule, replayed on the past three seasons, picks the Costa-type cases and leaves
  out the Ferran-type ones (named cases and the hit rate in the Results). Until it passes, no gem is shown.

**Where:** Stats becomes the scouting page: a "Gems" view (each player as his card: expected level as a starter, his average, the
gap, his price, his start chance trend), and a small gem mark on his card in the builders of capped competitions (Play, Pick
teams). Agreed on a canvas first.

## 8e. Feature I · Comeback desk

**The idea:** injured or returning players whose price and average fell while out, shown at the moment they are worth buying or
picking, never at the return itself.

**Made reliable (the owner's Isco warning, and fewer minutes on return):**
- **The comeback curve,** from every return since 2023 by length of absence and age: minutes in his 1st, 2nd and 3rd starts back
  and his level per minute against his level before.
- **When it shows him:** only once he is back to full minutes and his level per minute has held near his old level for a few
  starts (the number of starts set by the curve), while his price and average still carry the short games. Isco would have read
  "not yet" until his level actually came back.
- **The same curve gives a returning player's expected minutes** to Feature C, so his short first games are expected in xS.
- **Limit:** injury reasons exist only since Sofix reads Futbol Fantasy's news (`player_absences`); before, an absence is a run of
  games he did not play, which cannot tell an injury from being dropped. Cases where the reason is unknown are kept apart.
- **The gate:** replayed on 2023-2026, buying at the desk's moment must beat buying at the return on his next ten starts' level.

**Where:** a "Comebacks" view on Stats beside Gems, and one line on the player page ("back 3 starts, 78% of his old level").

## 8f. Feature J · Player page: how he scores, and a verdict

One section on the player page (`frontend/app/players/[slug]`) that gathers everything this plan learns about a player, for any
player (not only yours), drawn as his card, designed on a canvas first:

- **The verdict, at the top:** one of **Gem · Very good buy · Good buy · Maybe · Sell · Sell now**, with one line saying why
  ("starting now, level 64 as a starter, average 41").
- **Below it:** his roles and his xS in each (F); when in the game his points come and the minutes his coach gives him (C, E); ahead,
  level and behind (B); with and without key teammates (E); set-piece and penalty duty (E); his share of his team's goals (G); his
  gem or comeback status (H, I). Each part appears as its feature ships; a part with too few games says so.

**How the verdict is decided:** his expected points over the next ten gameweeks (xS with minutes, role, game script, goal share and
the board's fixtures; the comeback curve for a returning player) against what the market charges for the same expected points (his
position, Limited, in-season), and the price direction learned from past sales:
- **Gem:** a cap gem (H) that is also cheap for his expected points.
- **Very good buy / Good buy / Maybe:** how far his expected points per € sit above the market's, in bands set by the replay.
- **Sell:** priced above his expected points. **Sell now:** his expected level is about to drop (minutes falling, a role change, a
  hard run of fixtures, a rival back from injury) while his price still carries the old level.

**Price history:** Sorare's API lists every sale of a player's cards with its date and price (`Player.tokenPrices(rarity, season,
since)`; read-only probe 6 Dec 2026: Oyarzabal's Limited sales go back to at least 1 Jan 2024). Sales mix card seasons (€16.49 and
€3.04 the same day), so prices are kept per card season. Step J1 keeps them with the store (weekly, Limited, the seven competitions).

**The gate:** replayed on 2024-2026 sales, "Very good buy" must beat "Maybe" on points per € over the next ten gameweeks and on the
price 30 and 60 days later, and "Sell now" must be followed by a fall more often than not. Each label's hit rate goes in the
Results; a label that fails is not shown. **Where else:** the label on the Stats scouting views (Gems, Comebacks) and on your own
cards on Cards (the sell side).

## 8g. Feature K · Difficulty: a Sorare points lens by role

A new lens on the difficulty board beside Overall, Attack and Defence: the all-around points each opponent gives away to each role
(strikers, wingers, wing-backs, full-backs, centre-backs, holding midfielders), measured from the stored games with roles (F), pulled
towards the league's norm while there are few games. A role picker on the lens; tiles keep the board's bands and colours (no bucket
numbers). It answers "will my player score points" where the other lenses answer "will my team win". Complements fdr-tuning.md,
which tunes the football lenses.

## 8h. Feature L · Audit: why xS missed

Every start where xS was off by more than 10 gets its cause, from his timeline and the game: subbed off early (minutes), the game
went against the expected flow (game script), played another role (F), a goal or assist not expected or expected and not made
(decisive), came on instead of starting. Each gameweek totals which cause costs Sofix the most, per xS version, so each version shows
whether it removed the cause it was built for (C should shrink "subbed off early", B "game flow"). On the Audit page, in its existing
sections.

## 8i. Feature M · Fixtures: what each game will look like (later, only with great visuals)

A preview on each fixture: how long each side is expected to be ahead, level and behind; the three players per side the game suits;
the penalty taker; regulars likely to come off early. Built only after B, C and E ship and only with a canvas the owner approves:
his bar is "great styling and visuals", otherwise it is not worth it.

## 9. Order (depth-first, each shipped before the next)

1. **Step 0, the store**, at once: September's games are expiring. It also keeps each game's formation lines (Feature F).
2. **D, part 1** (points per 90, per €, decisive share): needs only kept data; a quick win on Stats.
3. **A, live chance**: needs the store's rates.
4. **F, roles** (naming the roles and formations, then xS by role), with the player page's first section (J) to show them.
5. **L, why xS missed**: the yardstick every xS change after it is judged with.
6. **E, team dynamics** (coach sheet first, then with/without, then set pieces): the evidence C and the "out" forecasts need.
7. **C, minutes in xS**, then **G, decisive chance from goal share**, then **B, game script in xS**: each judged on the replay as
   the stored games grow; each adds its part to the player page.
8. **K, Sorare points by role** on the difficulty board.
9. **H, cap gems** and **I, comeback desk**: their replays on 2023-2026 first, the views only if they pass.
10. **J, the verdict**: price history kept from step 4 on, the 2024-2026 replay, then the labels.
11. **D, part 2** (team goals he is part of), then **M** if its canvas is approved.

## Results

*(none yet)*
