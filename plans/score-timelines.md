# Plan · Score timelines: every player's score through the game (6 Dec 2026)

Sorare's public API now gives each player's score at checkpoints through a game (`scoreTimeline`). This plan keeps all of it
and builds on it: the live chance with the minutes left, minutes, game script, role and goal share in xS, points per minute,
cap gems and comebacks on Stats, a team-dynamics view on the Team page, the player page's "how he scores" with a buy/sell
verdict, a Sorare points lens on the difficulty board and the Audit's causes of misses; then the after-goal numbers on the Team
page, the live insurance call in Arcade, matchups (research first), the depth chart, bad-luck dips, tired legs and the card
position (where he scores more, and which of his cards to buy). The research, the owner's words and the examples are below
(scripts in `plans/evidence/score-timelines/`: `probe.py`, `download_laliga.py`, `after_goal.py`); a session works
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
- **N · After a goal, on the Team page** (6 Dec, fourth round, his own idea): points per minute after the team scores or concedes,
  for the team, each position and each player, to see who "gives up" and who fights back. "Maybe 21 games wasn't enough, save this
  info now and in the future in the teams page … the more data we have the more it helps in the future."
- **O · Live insurance call in Arcade:** "I need examples" (given in §8k). **P · Matchups:** "okay but unreliable sometimes,
  research if it actually makes a difference". **Q · Depth chart:** "okay". **R · Bad-luck dips:** "okay". **S · Tired legs:**
  "Amazing".
- **T · Card position:** "if Sorare changes the player's card position we can see where he scores more and his card would be a
  better deal than the old. In the profile page I need to see this, something like 'He would score better as midfielder' but a
  better styling." And: "taking into account a player's position change to tell me the best card I can buy of that player, for
  example Llorente has a defender and a midfielder card, one of them is out of season, so maybe owning the midfielder card is better
  than the defender card. Plan everything."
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

## 8j. Feature N · After a goal, on the Team page

**What it measures:** all-around points per 90 in the 15 minutes after a team scores and after it concedes, against the normal rate
at the same stage of the game, for the team, each position and each player; and how often the team replies or concedes again within
20 minutes.

**First reading (6 Dec, 21 LaLiga games, 72 goals, every player's timeline, keyless):**

| | after his team scores | after his team concedes |
|---|---|---|
| Keepers | −2.0 per 90 (band −11.9 to +7.3) | +8.0 (band +2.9 to +15.6) |
| Defenders | −1.4 | +0.5 (defensive actions +2.9) |
| Midfielders | −5.1 (band −10.4 to +0.3) | +0.3 |
| Forwards | −2.7 | −2.8 (attacking actions −1.4, band −2.9 to −0.3) |

Normal rate ~21 per 90. Teams replied within 20 minutes 18 times in 56 (0.32, any 20 minutes 0.36) and conceded again 17 in 56
(0.30). Too few games to judge a team or a player: the store makes it grow on its own.

**How:** from the store, every game kept from Step 0 on (and every new one), the goal minutes (scorers' `goals`, `own_goals`;
keepers' `goals_conceded` to cross-check against the result) and each player's checkpoints cut at the goal minute. Recomputed after
each refresh; the method is the one in `plans/evidence/score-timelines/` (to be moved into the job).

**Where:** a block in the Team page's team dynamics (E): the team's line before and after scoring and conceding, each position's,
and its regulars', each beside the league's, with its band. Until a number's band is narrow enough to tell it from the league's it
reads "too few goals yet" (never a made-up number); it fills in as the season goes. It also feeds game script (B) once the store
shows an effect.

## 8k. Feature O · Live insurance call in Arcade

**The rule it uses:** lineups entered on the same step are insurance; when one clears, Sorare cancels the others (plans/arcade-rework.md,
21 Oct). A lineup settles 5 minutes after its last game, so a later window can kick off while an earlier lineup is still being played.

**Today:** the climb decides before kick-off, from each lineup's chance then. **After:** when a window is about to kick off while
your lineup on the same step is still live, the climb re-decides with the live chance (A): what that lineup has, the minutes its
cards have left and their rates.

**Example (numbers made up to show the call):** step 4 needs 300. Lineup A is on the 18:30 games; the 20:00 window kicks off at
85' of A's games, before A settles.
- A has 296 with two cards still on: live chance 97%. Insurance on the 20:00 games would almost surely be cancelled, and if A
  somehow misses and the insurance misses too, it costs a second life. The call: no insurance; keep the cards for step 5 at 21:00.
- A has 240 with one card left at 85': live chance 6%. The 20:00 window is now your real shot at step 4. The call: enter the best
  lineup the 20:00 games allow, as insurance, even with cards the pre-game plan kept for later.

Before-kick-off advice stays as it is; the live call shows in the dock and the Arcade page's move only while such a window is
open. Depends on A and on the loophole check "does a cancelled insurance lineup cost anything" (`arcade_loopholes.py`).

## 8l. Feature P · Matchups (research first)

**The question:** does a winger score more against a full-back who loses many duels and is often dribbled past, and a defender
less against a dangerous winger, beyond what the team-level difficulty already says?

**The research:** on every LaLiga game kept since July 2023 (the games export keeps each side's starting lines, `_formation` in
`export_games.py`, and every player's stats), name the direct opponents from the lines (right winger against left-back and so on, F),
build each defender's record from his previous games only, and test whether adding it improves the held-out xS for wingers, strikers,
full-backs and wing-backs against the current model. Runs as a GitHub job, where the kept games live. **Ships only if** the held-out
gain is real (bootstrap band above zero) for at least one role; otherwise the finding is written here and nothing changes. If it
passes: each player's xS moves with his expected direct opponent (Futbol Fantasy's predicted elevens), and the player page shows
"faces Kounde: duels lost 3.1 a game".

## 8m. Feature Q · Depth chart: who replaces whom

For each club and role (F), from the stored and kept games: who started in the role when the regular was out, and who came on for
him. When a starter is out, the depth chart names his replacement and gives that player's start %, also where Futbol Fantasy has no
number (European games, clubs outside LaLiga). On the Team page with the coach sheet (E); feeds start % and cap gems (H: the player
about to inherit minutes). Judged on the Audit's start rates before it changes any start %.

## 8n. Feature R · Bad-luck dips

Players whose price fell after a low score that was not their doing: taken off early for tactical reasons, a teammate sent off, a
10-man side. The timeline and the kept games give the cause of each low score (minutes, red cards, sub minute), and past sales
(`tokenPrices`, J) show the dip. **Ships only if**, replayed on 2024-2026 sales, buying those dips beat buying at the normal price
on the next 30 and 60 days. Feeds the player page's verdict ("Very good buy: price dip after a 30-minute substitution").

## 8o. Feature S · Tired legs

For each player and position: his points per minute after a full 90 three or four days earlier against his rested rate, and in which
half the drop comes. Whole-game figures from every LaLiga game kept since 2023 (minutes and dates), the half split from the store.
Feeds C's minutes and xS, above all in European weeks (their own competitions): it shows which starters fade and which do not.
Judged on the replay like C; on the player page as one line ("after a midweek 90: −6 in the second half").

## 8p. Feature T · Card position: where he scores more, and the best card to buy

**The source (checked 6 Dec 2026, read-only):** each card has its own position per season (`Card.positionTyped`, `anyPositions`,
`seasonYear`, `inSeasonEligible`), and Sorare scores any game for any position you ask for:
`Game.playerGameScore(playerSlug, position)`. So no model is needed: Sorare's own numbers give his score as each position.

**Example, Marcos Llorente:** his Limited cards are Midfielder for 2021-2025 and Defender for 2026 (the in-season one). His last 8
games of 45+ minutes, scored by Sorare as each:

| Game | as Defender | as Midfielder |
|---|---|---|
| Getafe v Atlético, 22 Nov | 82.7 | 62.9 |
| Levante v Atlético, 31 Oct | 75.6 | 62.1 |
| Atlético v Viking, 25 Nov | 74.0 | 57.8 |
| Atlético v Barcelona, 8 Nov | 49.0 | 49.1 |
| **Average of 8** | **62.5** | **55.2** |

His Defender card scores 7.3 more a game: here the new card is the better one, the reverse of the owner's guess, which is why it
should be measured, never assumed. (Check T1: confirm with one card of each season in a real lineup that a card scores as its own
position.)

**On the player page:** one strong visual, not a sentence: his positions side by side as his cards, each with its average over his
last games ("Defender 62.5 · Midfielder 55.2"), the better one marked, and when Sorare's next season moves him, "his new card scores
+7.3". Agreed on a canvas.

**The best card to buy:** for each player, every card he has on the market (season, position, in-season or not, Limited first) with
what it would have scored in his recent games as its own position, the competitions it can enter (in-season ones only for in-season
cards), its cheapest price, and its points per €. The best buy is marked, and the verdict (J) uses it. On the player page and in the
Stats scouting views. Prices are read only for the player being looked at or ranked (one aliased request), within Sorare's limits.

## 9. Order (depth-first, each shipped before the next)

1. **Step 0, the store**, at once: September's games are expiring. It also keeps each game's formation lines (Feature F).
2. **D, part 1** (points per 90, per €, decisive share): needs only kept data; a quick win on Stats.
3. **A, live chance**, then **O, the live insurance call in Arcade** on top of it.
4. **F, roles** (naming the roles and formations, then xS by role), with the player page's first section (J) to show them, and
   **T, card position** on the same page (Sorare's own per-position scores; the best card to buy).
5. **L, why xS missed**: the yardstick every xS change after it is judged with.
6. **E, team dynamics** (coach sheet first, then with/without, then set pieces), with **N, after a goal**, and **Q, the depth chart**.
7. **C, minutes in xS** (with **S, tired legs**), then **G, decisive chance from goal share**, then **B, game script in xS**: each
   judged on the replay as the stored games grow; each adds its part to the player page.
8. **P, matchups**: the research job on 2023-2026 first; built only if it passes.
9. **K, Sorare points by role** on the difficulty board.
10. **H, cap gems** and **I, comeback desk**: their replays on 2023-2026 first, the views only if they pass.
11. **J, the verdict**, with **R, bad-luck dips** in it: price history kept from step 4 on, the 2024-2026 replay, then the labels.
12. **D, part 2** (team goals he is part of), then **M** if its canvas is approved.

## Results

- **Step 0, the store (6 Dec 2026):** `backend/app/jobs/timelines.py`, run by `.github/workflows/timelines.yml` daily after the games
  export (and once when the job changes), with the key. 651 played games in the seven competitions from 7 Sep to 6 Dec (LaLiga 110,
  Premier League 110, Bundesliga 90, Ligue 1 89, Champions League 90, Europa League 90, Conference League 72). A game is read once
  final and 26 hours old, again at 7 days only if a score changed; oldest first. Kept per player: side, position, start, minutes,
  final score, scoring version and every checkpoint as Sorare gives it (an empty timeline stays `[]`), plus both elevens line by line
  (Feature F). R2 `timelines/<competition>/<yyyy-mm>.jsonl.gz`; the count in block `timelines_index` (R2 only), shown by
  `check.mjs --live` ("score timelines: … games kept, newest …"). Tests: `tests/test_timelines.py` (Bellingham, 6 Dec).
- **D part 1, points per 90 on Stats (6 Dec 2026):** a Points group opens the stat picker: all-around points per 90 (score minus
  the decisive level above 35), score per 90, all-around per 90 per € (Limited in-season price; no price = left out) and the
  share from decisive actions (level above 35 over the score, with a bar). Starts only, so a cameo cannot lift a rate.
  `sheets.py` `_per90` publishes `p90` in `player_sheets`; `statLeaders.ts` ranks it. Tests: `test_sheets.py`,
  `statLeaders.test.ts`, `cards.e2e.ts`. Real numbers show after the next league-history run republishes the sheets.
- **A, live chance with the minutes left (7 Dec 2026):** the lineup reads ask Sorare for each game's `minute` and `periodType` and
  each card's `fieldStatus` (checked on the public API, 7 Dec; extension 0.5.34). A card on the pitch adds his score-if-he-plays past
  the 35 base, scaled by the minutes left out of 90, its spread shrinking with them; taken off or no minute left, he is banked; on
  the bench of a live game, only his chance to come on. With no minute, it is worked out from the kick-off (15-minute half-time).
  Same rule in `core.js` (`minutesLeft`, `likelyAdd`, `lineupChance`) and `arcadePlan.ts` (`liveLineup`). The points-needed pill
  counts a live card at his likely end, so the cards still to play need less as he scores, and draws his own pill "60 ▲6" (▼ in
  amber when that end is short of his level). Tests: `overlayCore.test.ts`, `arcadePlan.test.ts`, `pointsNeeded.test.ts`,
  `pointsNeededCore.test.ts`. The bench chance does not shrink with the clock yet. Not yet proved on a real live gameweek.
- **O, live insurance call (7 Dec 2026):** while lineups of yours still run on the step and every card still to score has a forecast,
  the climb starts there with their live chance (A) instead of "as if one clears it" (`climbStart` with the outlooks,
  `runningChances`; `ClimbStart.pending`). Before they settle each window weighs insuring them (its lineups count only when the
  running ones miss, Sorare cancelling them otherwise) against holding to their outcome, by the same prize comparison and long-shot
  rule as any move; no new threshold. Your move shows "Live alone 16% → 53% with insurance" when the move goes in before they settle;
  the page re-decides on each live read (every 2 minutes), the dock shows the same line and its watch reruns every five minutes until
  they settle. A lineup with an unpriced card keeps the old start. Tests: `arcadeClimb.test.ts` (insure a 2% runner, hold a 98% one,
  no life left counts its chance), `arcadeBoard.test.ts`, `arcadeEngine.test.ts`. Ceiling: runner and insurance are taken as
  independent and both known when the runners settle.
- **F, J's first section and T, the player page (7 Dec 2026):** roles from Sorare's formation lines (`roles.py`); each player's
  all-around per 90 in each role, pulled to the role's average while he has few starts there; the next game's role from FF's predicted
  eleven, else his most frequent. Published R2-only by the timelines job: `player_roles` (usual role, leagues, crests by name, role
  averages) and `player_desk:<letter>` (last ten starts with crests, profile, roles, Sorare's score of him as each card position over
  his last eight full games, his cards, points per € for each card to buy). Role pill on the Play card, on Lineups (FF's eleven) and in
  the player page's hero; the page's first section as on the canvas: hero, dark next-game panel, timeline, ranks (LaLiga / all
  leagues), season strip, Roles, Card position, Best card to buy. xS itself is not moved by role yet: that waits for its replay, as B
  and C. Tests: `test_player_desk.py`, `test_roles.py`, `playerDesk.test.ts`, `player.e2e.ts`.
- **L, why xS missed (8 Dec 2026):** `backend/app/sorare/misses.py`, run by the timelines job after the player desk, joins each
  `score_record:<week>`'s pre-lock number of each version to the kept timeline and gives every miss of more than 10 one cause, in
  this order: came on (a bet start that came on), subbed off before 60', decisive (level above 35 and xS too low), mistake (level
  below 35 and xS too high), unmade (v3's decisive chance above half, none made), role (not his usual role), flow (final margin of 2
  or more against the direction of the miss), none. Game flow uses the final margin: no pre-game expectation is kept for finished
  games. Published R2-only as `xs_misses` (per version: causes with misses, points off and xS-too-high share; per gameweek; six
  latest misses per cause as cards). On Audit · xScore under Sofix against Sorare, following the version picked. Local data, v3:
  2,138 of 5,132 games missed; decisive 842, none 620, flow 260, role 122, mistake 110, came on 109, subbed off 74, unmade 1. The
  decisive level (`roles.level_of`) read only `level_score` points, always 0; it is now 35 plus each change's total minus its
  all-around part, which also takes decisive points out of the all-around per 90 by role (F). Tests: `test_misses.py`,
  `test_roles.py`, `misses.test.ts`, `audit.e2e.ts` ("why xS missed").
- **E, the Team page (9 Dec 2026):** `app/sorare/team_page.py` (with the coach sheet, `coach_sheet.py`) publishes each LaLiga club's
  `team_dynamics:<CODE>` (R2 only) from the kept games; `/team/[code]` draws the approved v4 board for LaLiga, Europe and both. Set
  pieces are kept per game. Not yet: a player's absence moving a teammate's xS (after the Audit check).
- **N, after a goal (9 Dec 2026):** in each club's block, `afterGoal` per competition: all-around points a 90 in the 15 minutes after
  the club scores and after it concedes, for the team, each line and its eleven regulars, against the group's own pace (the
  competition's usual rate for each position and quarter of an hour, scaled by the group's own points over it in minutes with no
  goal in the 15 before; measured against the competition's raw rate, Real Madrid read +12 after scoring only because it outscores
  the league all game); a 5-95% band from 200 redraws of the club's games; `clear` when the band leaves out the competition's
  figure and comes from two games or more, else the page reads "too few goals yet"; replies and second goals within 20 minutes of
  a goal conceded by 75'; and the pulse, points a 90 a player in five-minute bins from 15 minutes before each goal to 15
  after it, beside the competition's and the club's own pace (local data: every side peaks in the five minutes before it scores,
  about 64 a 90 against a usual 19). Local data, 10-11 LaLiga games a club: about one figure in five is clear, twice what chance alone would
  give, so most are noise until the store grows. Found with it: `r2.sync` deleted every R2-only block not on `R2_ONLY`, so
  `team_dynamics:*` and `xs_misses` never stayed on production; both are listed now (`tests/test_r2_only.py`). Tests:
  `test_team_page.py`, `team.e2e.ts`.
- **Q, the depth chart (9 Dec 2026):** `coach_sheet.depth`, in each club's coach sheet (`depth`): for each player of the usual
  eleven, over the club's games with known lines, his starts, the games he did not start, who started in his role then (top three,
  each with his share of those games) and who came on for him (changes paired by minute, keeper to forward). Two regulars of one
  role out together share their stand-ins. On the Team page the usual eleven fans each regular's first stand-in behind his card
  (not on phones) and the picked player's panel lists "When he is out" and "Comes on for him". Start % elsewhere is unchanged until
  the Audit's start rates judge it. Local data: Real Madrid, Diomande starts 5 of Vinícius's 6 games out; Rüdiger every game a
  centre-back is out. Tests: `test_coach_sheet.py` (depth), `team.e2e.ts`.
- **Step 7, C, S, G and B replayed against v3 (9 Dec 2026): none passed, so xS and the player page are unchanged.** Scripts and
  outputs in `backend/reports/experiments/score_timelines/`. C, S and G use the Sofix v1 release replay (four periods, each fitted
  on earlier games only; v3 reproduced exactly: 1,698 / 3,276 / 1,422 / 2,611 starters within 7). B uses the timelines store.
  - **C, minutes:** his plain average of his starts' minutes forecasts the next start's minutes best (off by 7.7-8.5 minutes a
    start). Newest-weighted minutes are slightly worse (8.6 / 8.2 / 7.7 / 8.4), and so are his last three. Moving v3 by the change
    in his minutes (slope fitted per position on the previous period) gave −5, +4 and −8 within 7. Knowing his real minutes
    before the game would have gained only +36, +15, +26 and +6 (2026: 1,875 against 1,869 of 4,891 matched starts). A first start
    back after three weeks out plays his usual minutes (78.6 against 79.1 in 2026) and scores no lower against v3.
  - **S, tired legs:** after a full 90 three or four LaLiga days earlier, a starter scores −0.9, +3.1, −1.3 and +1.3 points
    against v3 relative to rested starters (the sign flips), and plays more (84-86 minutes against 81). The export has no
    European games, so midweek European fatigue is untested.
  - **G, goal share:** his goals and assists over his team's goals in his starts, pulled towards his position's (10 goals'
    worth), times his side's expected goals and his usual minutes. On its own it is less accurate than v0's chance in all three
    held-out periods (log loss 0.432 against 0.428, 0.434 against 0.432, 0.460 against 0.460; AUC 0.660 against 0.670 in
    2024/25). Beside v0's chance it helps 2025/26 and 2026 and hurts 2024/25. v3's switch on it: 2,390 within 7 in 2026, against
    2,391 never switching.
  - **B, game script (ceiling):** 107 LaLiga games (Sep-Dec 2026), trained before 31 Oct and tested after (654 starts), with
    hindsight of each game's real ahead/level/behind minutes. Per-state rates for all-around points lose 6 within 7 (228
    against 234); his position's split alone loses 7. On all seven leagues (3,359 test starts) the position split gains 7
    (1,143 against 1,136, MAE 13.04 against 13.15). Forecast game states can only do worse, so B cannot pass.
  - **What it means:** a start's minutes and the game's state move a starter's points too little to matter against his
    record. The misses come from decisive actions and the ordinary points' own spread (the research's finding). C, S, G and B
    can be retried when the store has a season of timelines (B, a forecast-state version) or European games are added (S).
- **P, matchups, replayed against v3 (9 Dec 2026): did not pass, nothing changes.** `p_replay.py` in the same folder, on the
  same four periods. Direct opponents from each side's starting lines (`roles.roles_of`: a right winger or right midfielder
  against the left-back or left wing-back, a full-back against the winger on his side, a striker against the centre-backs);
  each opponent's record from games settled two days before kick-off only: how far the players who faced him scored from their
  own last-ten average (pulled towards 0 with 8 games' worth), or his duels lost (defenders) or dribbles won (attackers) a 90.
  v3 moved by a slope per role group fitted on the previous period; held-out hits within 7 against v3, band from 1,000
  resamples of whole gameweeks (5-95%). Starts with known lines and a direct opponent: 3,538 / 1,489 / 2,750.
  - What he allows: wingers −8 [−19, 3], +4 [0, 8], +2 [−1, 6]; strikers +8 [2, 16], +2 [−5, 9], −2 [−7, 3]; full-backs
    −2 [−4, 0], +5 [1, 10], +4 [−1, 9] (2024/25, 2025/26, 2026).
  - Duels lost or dribbles won: wingers +7, 0, −2; strikers +2, −1, −4; full-backs +7, −2, +2; no band above zero.
  - The slope for what he allows is positive in every period and group (a leaky full-back does lift his winger), but by too
    little to move a score across the 7-point line. Two of 18 cells have a band above zero, neither repeats.
- **K, first check (9 Dec 2026), before building the lens:** `k_check.py` in the same folder. For each season, all-around points
  a 90 (starts of 60 minutes or more) given away by each club to each role, with each club's games split in half (alternate
  games): does the same club come out leaky in both halves? Correlation between the halves, 2023/24, 2024/25, 2025/26:
  full-backs 0.74, 0.64, 0.41 (clubs differ by 3.7-4.4 points a 90); centre-backs 0.62, 0.40, 0.38; wing-backs 0.34, 0.66,
  0.42; strikers 0.35, 0.13, 0.30 (1.5-1.8 points); wingers 0.31, 0.50, 0.02; central and holding midfielders −0.13 to 0.35;
  keepers 0.40, −0.50, 0.36. So the lens holds for the back line and is mostly noise for attackers and midfielders. Not yet
  checked: how much of the back line's split is the opponent's strength, which the Attack and Defence lenses already show.
- **K, built (9 Dec 2026), every role (owner's ask):** `app/sorare/role_points.py` turns this season's kept LaLiga games into
  block `role_points` (R2 only, written by the timelines job): per role group and club, all-around points a 90 given away,
  pulled toward the league by 8 starts. The grid puts the opponent's figures on each LaLiga game still to come (`points`)
  with a scale per group; Difficulty's lenses gain one "Points" choice and a Role menu (`lens=pts_fb` and so on). On the
  2026/27 games kept so far (107): league figures run 16.6 (keepers) to 24.8 (attacking midfielders); wing-backs 7.7 on only
  67 starts, many of them forwards pushed back.
- **H, cap gems, replayed (9 Dec 2026): did not pass, no Gems view.** `h_replay.py` / `h_replay.json` in the same folder, on
  the LaLiga games export (Aug 2023-Oct 2026). Cases: a player who came on in 6+ of his last 10 appearances and then started 3+
  of his club's next 10 games (one per player and season; 459). Cap cost = his last-10-appearances average. His bench points a
  minute times 90 (the Ferran rule) misses by about 150 points; the position's starter level by 7.2-7.8; his own past starts
  pulled to the position by 6.4-6.9; moving the position by his bench all-around a 90 changes nothing (slope 0.21-0.25).
  Called a gem at 10+ above cost: 2024/25 32 calls, 38% right (any such case: 29%; band of the lift −1 to +18 percentage points);
  2025/26 21 calls, 48% against 31% (+4 to +30 percentage points); 2026/27 so far 3 of 3. Stricter calls (15+, or 3+ own starts) leave 0-3 a
  season, no better. Ferran (Aug 2024: cost 39.4, called 50.8, started at 43.8) is called wrongly. Costa is not a case: injured
  through 2025/26, his ~73 a start came this autumn, after the export (a comeback, not a substitute). Worth keeping: a regular
  substitute who goes on to start beats his cap average by 5-6 points on average, but only once his start is known.
- **I, comeback desk, replayed (9 Dec 2026): did not pass, no Comebacks view.** `i_replay.py` / `i_replay.json`. 266 returns
  of a regular (6+ starts in 10) after 4+ club games missed (reason unknown before Futbol Fantasy's news). The curve: back at his
  old level from the first start (97-103% after 4-7 or 8-15 games out, 97% after 16+), first start 73-77 minutes, then ~80.
  Desk (last 2 or 3 starts back all 75+ minutes and 85%+ of his level): next 10 starts 50.7 / 50.5 against 49.2 buying at the
  return (band +0.6 to +2.4 / +0.3 to +2.3), which is the plan's gate; but simply buying after the same 2 or 3 starts gives
  50.2 / 50.7, and the players it shows had scored 50.8 from their return. The gain is the wait, not the desk's test. The 56-75
  it never shows played at 91-95% of their old level. Isco: Nov 2025 return (12 games out, 75.5 before, 54.6 after) never shown;
  Dec 2024 (17 out) shown from 2 Feb 2025, 68.1 after.
- **H v2, cheap starters, passed and built (9 Dec 2026).** `h2_replay.py` / `h2_replay.json`: every LaLiga outfield start from 2024
  on, with his last 10 appearances; his cap cost is their average (his L10). A substitute-kind player (6+ of the 10 off the bench)
  beats it when he starts by +5.2 [4.3, 6.1], +5.1 [4.2, 6.0] and +7.3 [5.2, 9.3] (2024/25, 2025/26, 2026/27; 1,000 player
  resamples), regular starters by +0.4, +0.2 and +0.4. Calling a gem when his level as a starter (own starts pulled to the
  position's starter level by 4 starts' worth) is 5+ above the L10: +6.7 [5.6, 7.9] on 473 starts, +7.2 [5.9, 8.4] on 395,
  +9.2 [6.7, 11.6] on 99 (10+ above cost in 32%, 34%, 43%). Requiring 3+ own starts changes nothing (+6.6, +7.0, +7.9). Built:
  `app/sorare/scouting.py` (block `scouting`, R2 only, the timelines job; Sorare's L10 added to the player desk), Stats' **Gems**
  view (each gem as his card with his L10 against his level as a starter, his last ten appearances, Futbol Fantasy's start chance
  and his price; most likely to start first) and a gem mark on his card in Play's lineups that count L10 (a cap or an average
  bonus). On today's kept games: 34 gems.
- **H v3, a gem is a cheap card that scores well if he starts (9 Dec 2026).** The owner: H v2's list showed no gems (34, mostly
  bench players with a 1-25% start chance, and the level of a player with no starts was simply his position's); a gem need not have
  started 6 games, "under 5 euros is cheap", and Costa's early starts and bench points per minute are the evidence. `h3_replay.py` /
  `h3_replay.json`: every LaLiga outfield start from 2024 with 5+ appearances before it. A score is exactly 35 + his decisive bonus
  + his all-around points, so his level as a starter = 35 + decisive bonus a game (pulled to his position's by 20 games) + all-around
  a minute over every minute, bench included (pulled by 150 minutes), times a starter's minutes; weights set on 2024/25. Error on
  his next start: 13.5 / 14.4 against 13.7 / 14.5 for H v2's level and 13.8 / 14.9 for the L10 (2025/26, 2026/27). Gems (level 8+
  above the L10 and at least the position's usual starter score): +9.5 [7.7, 11.5] on 253 starts, +9.1 [5.7, 12.7] on 51, against
  +1.4 and +1.9 for every start; a 5-point gap passes too (+6.5, +9.6) but on today's games adds regulars on a dip (Natan, Tárrega),
  so 8. The live store has no all-around field: it is read from each window's stat totals in the score timeline (`totalScore` of
  stats with points; a goal, assist, clean sheet or error shows with no points and moves the level). Then only cards under 5 euros
  (Squads' price query: cheapest listed in-season Limited, else the market value). Today: 10 before the price, 7 under 5 euros
  (Óscar Valentín 0.42, André Almeida 0.96, Akhomach 1.42, Carreras 2.00, Freeman 3.97, Zakharyan 0.65, Gnangoro 0.90); Ceballos,
  Marc Santos and Adeyemi cost more. Costa reads 67 as a starter today, but at 12 euros he is no longer cheap; after his first start
  in the store (64.8) the rule had him at 49.9, below the bar, so the store's three months saw him too late.
- **I v2, the card's price on the way back, passed as a buying moment and built (9 Dec 2026).** `i_prices.py` fetched the Limited
  sales around every return (Sorare's public `tokenPrices`, 1,133 dates); `i_price_replay.py` / `i_price_replay.json`. A price
  is the median of the first 8 sales in 10 days of that date's in-season card. While a regular is out his card loses 8.6% on
  average [−14.8, −2.3] (median 17.6%; 184 returns), 41% after 16+ games out. Bought at the return it holds (60 days later
  −5% [−14, +4]); bought at the desk's moment (2-3 good starts) it loses 21% [−28.5, −13.6] in 60 days, and points per euro do
  not improve (+7.8% [−0.6, +17.3]). With the curve (back at 97-103% from the first start) the best version is to buy on the way
  back. Built: Stats' **Comebacks** view ("Buy them on the way back": regulars back in their club's last 6 games with their
  share of the old level, their starts since against it and their card's price now against before the break; regulars still out
  below) and one line on the player page ("Back 2 starts, 125% of his old level", "Out 9 games, 68 a start before", or the gem's
  numbers). The store keeps three months, so "6 starts in the 10 games before" becomes the same share of the games kept when
  fewer than 10 are; club games count the league and Europe.
- **J1, card prices kept (10 Dec 2026).** `app/jobs/price_history.py`, a step of the daily LaLiga games job (`games-export.yml`,
  with the key): every player with a LaLiga game from 2024/25 on, each season he played, the Limited sales of that season's card
  (`tokenPrices(season:)`) kept as one median a day and the number of sales, in the job's Actions cache and on R2
  (`prices/laliga-es.json.gz`). A card season closes on the next 1 September. A cold store fills over a few runs; the J and R
  replays (`j_points.py`, `j_prices.py` kept for the record) read it once it holds 2024-2026. The keyless fetch was stopped: Sorare
  limits it per IP, which made sorare.com refuse the owner's browser during a live gameweek.
- **D part 2, the team goals he is part of (10 Dec 2026), data.** `app/sorare/goal_share.py`, published by the timelines job as
  `goal_share` (R2): for every LaLiga player this season, his minutes on the pitch, his team's goals in them and the ones he scored
  or set up (games whose goals do not add up are left out, a game without his timeline is not recorded). First figures: Yamal
  part of 15 of the 27 goals Barcelona scored with him on (3.3 a 90), Mbappé 13 of 27, Oyarzabal 2 of 8. On the Team page (owner's canvas comment, 10 Dec).
- **J, the verdict; D part 2 on the Team page; M, the game dialog (10 Dec 2026), built from the approved canvas.** Verdict
  (`app/sorare/verdict.py`, block `verdicts`, written by the Sorare step): his expected points a gameweek (mean xS of his next five
  LaLiga games times his start chance) per euro of his cheapest Limited card, against his position's median; regulars (start 60%+)
  ranked: top 15% Very good buy, next 25% Good buy, next 30% Maybe, bottom 30% Sell; a cap gem at least at the Good buy cut is a Gem.
  These are first bands, not the replay's: the 2024-2026 sales replay and R wait for the price store to fill. On the player page: the
  label, why, his position's regulars as dots with his card, his 30-day price line (`card_prices:<letter>`, days with two sales or
  more, from the daily price job), and every labelled player in a dialog by label and position. Team page: "Who X's goals come from"
  (`goal_share.web` in `team_dynamics:<CODE>`): the three most often part of a goal, then every goal by who scored, set up or was on,
  newest in view. Game dialog (`app/sorare/game_preview.py`, block `game_previews`, LaLiga games of the next 14 days): opened from
  Recap's round and Season's rows; who leads minute by minute from the board's xG (a Poisson count to each minute: B failed, so goals
  are spread evenly), the likeliest scores, each side's three cards the game suits, penalty taker and who usually goes off early (off
  in more than half his starts, median before 75'). Tests: `test_verdict.py`, `test_game_preview.py`, `test_goal_share.py`,
  `verdict.test.ts`, `gamePreview.test.ts`, `player.e2e.ts`, `team.e2e.ts`, `board.e2e.ts`.
