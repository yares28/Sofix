# Plan · Everything still to do, in one order (from 2 Oct 2026)

This file merges every plan that still has steps left into one order:

- [plans/xscore.md](xscore.md): T1, the xScore, all of it.
- [plans/futbolfantasy.md](futbolfantasy.md): section 9's checks and section 7's questions.
- [plans/overlay.md](overlay.md): the live pass on your pages and what S7 left open.
- [docs/sorare_plan.md](../docs/sorare_plan.md): the open boxes of S4, S6, S7, S8 and S9.
- [TODO.md](../TODO.md): T3 to T7, the plan frozen at the lock, the calibration, SorareExt and the small things.
- The 1 Oct review's follow-ups ([plans/review-fixes.md](review-fixes.md)).

Those files keep the detail: what you said, the research and the designs. This file gives each step an order, a "done when"
and a check, so a session can work through it alone and stop only where you have to choose.

## Next up (the one queue: read this first, update it in the same commit when an item ships)

6 Dec, first: **score timelines** ([score-timelines.md](score-timelines.md), TODO.md "Score timelines"), in its §9 order: the
store at once (Sorare keeps 3 months; September's games are expiring), then points per 90 on Stats, the live chance with the minutes
left, roles (back three/five and every role), the Team page's team dynamics (*shipped 9 Dec 2026; after a goal (N) and the depth chart (Q) built 9 Dec*), minutes, goal share and game script in xS (*replayed against v3 9 Dec 2026: none passed, xS unchanged;
plans/score-timelines.md Results*), the player page's "how he scores" and its
buy/sell verdict (only if its 2024-2026 sales replay passes; *first bands built 10 Dec 2026 on the player page, the replay waits for the price store*), a Sorare points lens on Difficulty (*built 9 Dec 2026, every role*), cap gems and the comeback desk
(only if their 2023-2026 replays pass; *replayed 9 Dec 2026: neither passed; second versions passed and were built the same day, Stats' Gems and Comebacks views*), team goals on Stats (*built 10 Dec 2026 on the Team page, with the game dialog (M) on Recap and Season*); with them the live insurance call in Arcade, matchups (*research did not pass, 9 Dec 2026*), bad-luck dips in the verdict, tired legs in minutes, and the card position on the player page (where he scores more, which of his cards to buy).

20 Nov, first: **Arcade you can trust** ([plans/arcade-trust.md](arcade-trust.md), TODO.md "Arcade audit: every tab against the main
app"), in its §11 order: 1 every source ranked by accuracy with fallbacks (*built 20 Nov 2026, not pushed: the extension's dock needs
`configure.mjs` with it*), 2 Date TBC (*built 20 Nov 2026*), 3 finished games (*built 20 Nov 2026*),
4 stale copy (*built 20 Nov 2026*), 5 the move's heading (*built 20 Nov 2026*), 6 Surest by step (*built 20 Nov 2026*), 7-9 learning from real results (*7 built 20 Nov 2026, 8 and 9 on 21 Nov*), 10-12 the Arcade audit (*10 to 12 built 21 Nov 2026*), 13 the main app's words (*built 21 Nov 2026*),
14 layout.

16 Nov, first: **the overlay, feature by feature** ([TODO.md](../TODO.md) "The overlay, feature by feature"): delete the odds row and the
captain pick, then why parts sometimes do not appear, the team gauge and list bar, gallery prices, and the dock in Arcade.

10 Nov, first: **the review board's six fixes** ([TODO.md](../TODO.md) "Review board: six fixes"), in its order: C Missions History paginated, D Audit Rewards weeks closed and
paginated, E Team "Points per game" redesigned. *A (Stats charts: one `players(slugs:)` question, the last chart kept on a failure), B (Pick teams fills what it can, the rest empty) and F (notices: a dot line, only
for problems; the set's end in the wallet) done 10 Nov 2026.*

11 Nov, after the review board: **your lineups read after each game** ([TODO.md](../TODO.md) "Your lineups read after each game"):
the extension reads and saves your entered lineups after each of your games and after payout, with only Chrome open, so Recap,
Play and the phone never show a mid-week read. *Planned, not started.*

30 Oct owner priority: **two independent copies, each fast and responsive**
([current plan](independent-installs-performance.md), [setup](../docs/independent-install.md)). Each person has their own
Vercel/Neon/R2 and enters one Sorare username. The shared ten-account proposal is superseded. Explicit installation
identity and the first Table/round-table computation reductions are built; next publish the remaining forecast/hero/chart
results, reduce per-page data and cache football views. Keep all current controls and GW coverage.

**Fri 30 Oct 14:00 Madrid (Divination opens):** **check the Arcade rework on the live board** ([arcade-rework.md](arcade-rework.md) "Not confirmed"): tiers in pack odds, Sorare's starter word, collection missions, the cards read newest first and re-read after packs. **You:** Reload the extension (0.4.19).

**Next Arcade work:** moved into [arcade-trust.md](arcade-trust.md) (20 Nov 2026): phases B to F of [arcade-player-choice.md](arcade-player-choice.md) are its steps 7 to 12.

27 Oct, first (the account's Vercel CPU stood at 3 h 56 m of 4 h): **cacheable pages** ([cacheable-pages.md](cacheable-pages.md),
P0 to P5): every page served from Vercel's CDN and built only when its data changes or the week rolls, so a view costs no CPU.

26 Oct, first: **Neon write-mostly, for good** ([neon-write-mostly.md](neon-write-mostly.md)): a day measured by the Neon ledger
(built 26 Oct), then the readers moved to GitHub's cache and R2 with a byte budget per job; a free host without a transfer cap
researched as the fallback.

26 Oct owner priority: **the score engine, LaLiga first** ([score-engine.md](score-engine.md) §7, phases E0 to E7): every stat and
decisive action of a game simulated and scored with Sorare's own formula, the opponent's style per position, no Sorare projection as
an input. Then **the difficulty board tuned with the same data** for every league ([fdr-tuning.md](fdr-tuning.md), F0 to F7; two
calls of yours in its §5). Other leagues' xScore follows LaLiga's. **E0 built 26 Oct:** Sofix's LaLiga number no longer reads
Sorare's projection, every LaLiga game is kept daily (`games-export.yml`), and `app.jobs.engine_check` prints the rulers. **E1-E4 built 28 Oct** (`backend/app/sorare/engine/`), none switched on yet: E4 beats the shipped number for defenders and midfielders on the build window, with tonight's eleven; it waits for the eleven at near-lock (E3.3) and more held-out weeks (score-engine.md E4); since 12 Nov the live number is Sofix v1, judged on starts within ±7, where an expected score does not compete. E4's per-kind chances (X8) stay for the decisive research.

23 Oct owner priority: Conference is released as an explicitly provisional FDR/xScore model,
under [the owner-directed release contract](conference-release.md). All 36 clubs / 1,110 current players
and the full six-round calendar are published (automatic refresh 39967133628); real desktop/mobile
board, table, team and cold player-link checks passed. The fixed replacement's historical
averages improve (football RPS 0.22924 vs 0.23282; player RMSE 17.80 vs form 18.49), but independent
opponent-benefit gates remain unpassed. No retuning or relabelling of those gates. The prospective
recorder continues as monitoring; finishing the season is no longer a product release requirement.
CL/EL retain their independently validated models and automatic 36-club publication.

22 Oct owner priority completed: Ligue 1 FDR and independently validated xScore, all 18 clubs/520 players, complete recent history and bounded record caching. See [the delivery plan](ligue-1-fdr-xscore.md) and [validation evidence](../docs/ligue-1-validation.md).

Owner priority, 21 Oct: Premier League and Bundesliga regular-league FDR is implemented in [pl-bundesliga-fdr.md](pl-bundesliga-fdr.md), with independent models, full-season boards and automatic collection. Their independently validated xScore models are now published (22 Oct; see [pl-bundesliga-xscore.md](pl-bundesliga-xscore.md)). The broader multi-competition research remains separate; this release does not enable cups or European FDR.

Next owner request, 21 Oct: build Premier League/Bundesliga xScore, waiting for independently validated FDR-based models rather than releasing the history/Sorare fallback. [pl-bundesliga-xscore.md](pl-bundesliga-xscore.md) records the full-coverage contract, frozen evaluation and evidence. Both independent models passed the frozen retrospective gates and were enabled only after validation. Current coverage is all 20 PL and 18 Bundesliga squads (599/523 football players); league selection, global search and direct player pages preserve the selected GW. Future blind accuracy and playing-chance validation remain separate.

Work from the top. Each line points to its full text; "you" items wait for the owner.

AR. **Arcade, as planned** (superseded 29 Oct by [arcade-rework.md](arcade-rework.md)) (TODO.md "Arcade is not what was planned", [set.md](set.md) "Redo, 22 Oct"; the set ends 27 Oct 17:00):
   all built (climb plan, start % without a tab, cards kept, mission picks, FDR link, canvas look). **You:** Reload the extension (0.4.15)
   so start % without a tab and kept cards can be seen on your account; then this line moves to Results.

OB. **The overlay as a bridge** ([overlay-bridge.md](overlay-bridge.md), first by the owner, 21 Oct): fix the red backend CI, then
   B1 start % on your entered lineups, B2 worth now in your gallery, B3 Sofix's line on a player page, B4 the market's "LaLiga starters"
   switch, B5 search and B6 compare in the dock, B7 free competitions not entered yet; one extension release and Reload at the end.

L2. **Audit xScore: a fair yardstick** ([lineups-and-xscore.md](lineups-and-xscore.md) Phase 4), **research kept only if the replay says so** (Phase 5), **Pro levels** (Phase 6).

-2. **Neon: keep one free project enough** (AGENTS.md "Neon projects"): Sofix B burned ~750 MB a day from 14 to 19 Oct, so
   Sofix C was added on 19 Oct and the half-hourly score check now reads only its due time when nothing is due
   (`audit_game_checks_due`). The rest is planned in [neon-egress.md](neon-egress.md): count bytes, skip unchanged
   writes, the jobs' history from GitHub's cache, page blocks on Cloudflare R2 (**you:** the R2 account and tokens).
-1. **Sorare's starting % (A, B, C)** ([sorare-start-chances.md](sorare-start-chances.md)): built and shipped 12 Oct in
   extension 0.3.14, unproven on real Sorare pages. **You:** reload the extension, press "Read the round on Sorare" on
   Lineups. Then tick the plan's acceptance boxes from the saved rows, and feed the number to the plans and the Audit.
0. **Found 7 Oct in past sessions** (TODO.md "Forgotten"): **G**, the grey countdown on Play (your call). R, the form
   fallback's red-card ban, is fixed by data-keeping step 1. L, the daily league history, is done (Results).
3. **9.6 · The tile's big number follows his start chance** (TODO.md B): under 40% the "comes on" score, with his chance of coming on.
4. **9.10 · The overlay answers only for your account; an old extension says "Reload"** (TODO.md F).
5. **Play deep dive, what is left** (TODO.md "Play deep dive"): the frozen plans scored against the real cut-offs, the 439 KB `market`
   split out of the `sorare` read model, N5.
6. **10.6 rest · choosing the starters for the reward** (Batch 10), then **10.7 rest · the official-eleven check** an hour before kick-off.
7. **10.9 · The next five gameweeks and points per euro**, then **10.10 · parts 6, 7, 9 and 10 of P9**.
8. **Now · 9.11 · an outside clock: a Cloudflare Worker starts the jobs on time** (TODO.md C, "The outside clock"; chosen 27 Oct):
   needs from you one GitHub token and one `wrangler login`.

Waiting for data, not work: the Audit's Sorare vs Sofix figures (about 100 settled starts, from about 11 to 14 Oct) and 10.8, the
self-correcting numbers (100 cases per band). Paused by you: 0.1 (your Apply result, TODO.md E), batch 4 (Pro). Yours: the live Apply
acceptance test (TODO.md "Yours" 1), installing the PWA (3).
Owner check still open for data keeping: open Recap in signed-in Chrome to archive your first final weeks, then see them on Rewards.

## Where things stand (7 Oct)

- **The Play deep fix is on production** (PRs #62 to #64, [TODO.md](../TODO.md) "Play deep dive"): Sofix's and Sorare's plans side by
  side, your essence order, XP apart, Rooms only when they pay, and the Sorare vs Sofix record on the Audit (figures from about 11-14 Oct).
  Still open there: the frozen plans scored, the `market` split, the cut-off spread.
- **Missions:** today's picks, a log of every mission day scored on the Audit (10.7), and Sorare's mission day followed.
- **Lineups** shows Sofix's and Sorare's start chance for every LaLiga player, not only yours.
- **9.9 is done:** the three workflows run on `ubuntu-24.04` (7 Oct), ahead of the 19 Oct switch.

## Where things stood (3 Oct)

- **The live pass on your Sorare pages (0.2) is done** (Results): the overlay works, with three faults, fixed in release 0.3.2 (batch 9, merged
  3 Oct: the live Futbol Fantasy read, the Sofix tab's week, Celta's name) together with a real "comes on" score. **You reloaded the extension
  (v0.3.2 on Control) and the live look passed on 4 Oct** (Results, batch 9).
- **Your answers of 3 Oct:** the tile's big number follows his start chance (decision 1, step 9.6, after 9.4 which is done); "why didn't the
  near-lock refresh run?" is answered (Results, 2.2) and its fix is chosen (the extension and the app start it, step 9.8); pinning
  `ubuntu-24.04` is approved (9.9); the bench score is done (9.4) and the opponent is researched and **waits for your call** (9.5, [xscore.md](xscore.md)
  P8). The xScore's level fix, the Audit's other figures and the frozen plan scored are **paused by you** until data exists (steps 3.4, 5.2, 5.3 and
  5.4), and so is the Apply result (0.1). Pro stays paused.
- **The new xScore is planned** (your four requests of 3 Oct, evening; batch 10, [xscore.md](xscore.md) P9): the score added up the way
  Sorare adds it, the chance of a decisive action with a score with and without one, then his range and where this game puts him, from
  sixteen parts: form that knows the opponent, the app's difficulty, starting or coming on, his share of his side's attack, what the
  opponent gives his position, shots, minutes, Sorare's projection and grade, cards, the rest, his stat sheet, the bookmakers' goal
  markets, team news for both sides, chances not just goals, penalty and set-piece takers, and his role tonight. The planner picks lineups
  and captains on the real spread with linked scores; daily missions get their best cards, re-ranked when the official elevens are out;
  the chances correct themselves each Monday; the next five gameweeks go on the Players and Cards pages. Every number is written down and
  scored, and the Audit page shows a catalogue of twelve groups of figures with a decision scorecard. It takes in 9.5 (the opponent for
  keepers) and answers decision 4. **Started on your go (3 Oct, night):** the data is read (449 games, 29,094 player rows) and today's
  formula is scored on every LaLiga player (10.1 and 10.2a, Results); Futbol Fantasy's chance for every player is now kept at each lock
  (10.2b), which is the one input that cannot be read again afterwards. The goalkeepers' number built from their game is built too (10.3).

### As of 2 Oct

- **On production and checked:**
  - Futbol Fantasy's lineups and start % (T2, S1 to S8)
  - the 1 Oct review (R1 to R35)
  - the overlay (O1 to O11)
  - batch 1 of 29 Sep
- **Yours, done:**
  - The Refresh button: it shows on /control, so the GitHub key is in Vercel.
  - The extension reloaded and the Apply test, as you said on 2 Oct. The Apply result is written down in step 0.1.
- **In another session now:** "Don't call a removed Futbol Fantasy match a failed read", from the two HTTP 404s in refresh #42's log.

Two moves against the order you saw on 2 Oct (T1, T3, T7, T4/T5, then the small follow-ups):

- **The small follow-ups come first.** They are quick and they close checks that are still open.
- **Recording comes before everything else.** This is T1's first two phases and the plan frozen at the lock. What is not
  recorded at a lock is lost for good, and round 8 (locks Fri 9 Oct) is the first round planned with Futbol Fantasy's numbers,
  so it is the one the Audit page most needs.

## Your decisions

Collected here so the run stops less. My recommendation comes first in each.

1. **The big number on a card's tile.** *Decided 3 Oct:* it follows his chance of starting, Futbol Fantasy's when it has one, else
   Sorare's, else Sofix's. Under 40%: his score if he comes on from the bench; 40% or more: his score if he starts. Step 9.6, after
   9.4 (today's "benched" number is not a score yet).
2. **Sorare's projection or ours** (step 3.6): decided with the numbers in front of you. No longer a wait for 100 recorded players:
   Sorare keeps its past projections and grades (checked 3 Oct), so batch 10 measures it on two seasons. Until then (recommended):
   once the new xScore ships for a position, its number stays the big one and Sorare's sits beside it, instead of replacing it about
   two days before the lock as today. Say if you would rather keep today's switch.
3. **How much a player's national-team games count for a national-team game** (step 3.4): the backtest decides, unless you
   have a strong view.
4. **Read all LaLiga players' history** (about 500 free reads of Sorare's API, step 3.2), not only yours: only if the first
   results are too uncertain to tell changes apart. *Answered by your request of 3 Oct:* yes, because the new xScore needs what every
   position scores against each club (step 10.1). Two free questions per game return all its players (checked), so about 900 questions.
5. **Rebuild GW1 to GW16** (approximate: it uses the cards you own today, not the ones you owned then).
   - Recommended: no. The Audit starts from the weeks Sofix recorded.
6. **The Sofix panel on a Sorare player page** (designed in S7, never built): put it on the sorare.com canvas (step 6.1) as an
   option, or drop it.
7. **Retire the old SorareExt** (step 7.6): only on your go.
8. **Every design canvas is a Stop.** You choose before anything new is built: Pro on Play if it needs a new look, the Audit
   page, and the sorare.com sheet and numbers.
9. **A refresh near a lock that does not depend on GitHub’s clock** (step 9.8, TODO.md "C"). *Decided 3 Oct, option 1:* the extension and the
   app start a refresh when you open them in the last three hours before a lock and the numbers are over 25 minutes old.
10. **Pin `ubuntu-24.04` in the three workflows:** *yes, 3 Oct* (step 9.9, before 19 Oct).

## How the run works

- **One step at a time**, in the order below, broken things first:
  1. Read the code the step names.
  2. Write the test that fails first, make the smallest change and run that test.
  3. Run `node scripts/check.mjs`, plus the changed page's browser spec and a desktop and phone look for a visible change
     (AGENTS.md "Shipping").
- **The calendar comes first on its day.** A dated step in batch 2 that is due today is done before the next step in order.
- **Ship each step straight to `main`** (since 7 Oct; AGENTS.md "Shipping"): commit, push, `node scripts/check.mjs --live /<page>`,
  and give the owner the localhost and production links. No pull requests, no waiting for CI; a backend push starts the refresh
  itself. Write the result under Results (date, pass or fail, what was seen) and move the item off "Next up".
- **Production Neon is read-only** (`SELECT` only). A schema change is a **Stop**: you apply the migration (AGENTS.md: "manual
  production owner migrate"). A read model is used instead whenever it is enough.
- **Spend nothing.** No paid service, no new dependency without a reason, and Sorare's and Futbol Fantasy's reads stay inside
  their limits and throttles.
- **One change to the numbers per refresh.** A model change ships only if it clears the bar (AGENTS.md "Model rules"), never
  in the same refresh as another change to the numbers, so a shift can be blamed on one thing.
- **On sorare.com, read only.** Never press Sorare's buttons. Apply stays Check → Draft → Enter, pressed by you.
- **Keep the docs true:** update [docs/user_manual.md](../docs/user_manual.md), [docs/how_it_works.md](../docs/how_it_works.md)
  and the source plan of the step.
- **Stop and ask** only at a **Stop**, or for money, credentials, a destructive action, a migration or a choice that is not
  settled.

## Calendar

Fixed dates. These steps run on their day, between the others.

| When | Step |
|---|---|
| Tue 6 Oct, 14:00 UTC (GW20 locks) | The week being planned becomes GW21: your gallery's tiles appear, and the Sofix tab shows GW21's plan even before 9.2 |
| Wed 7 Oct, after 14:00 UTC | The Audit's first real rows: GW19 is settled, so Sofix's column goes from "Waiting for results" to counts (about 21 checked games, still under the 100 that gives a figure) and the live check's pairs begin |
| By Fri 9 Oct, 16:00 (GW21, round 8, locks) | Batch 1 live: the plan frozen at the lock, and the richer record |
| Thu 8 – Fri 9 Oct, once clubs publish their squad lists | 2.1 · the call-up chip, live |
| Fri 9 Oct, the three hours before the lock | 2.2 · near-lock runs; 2.3 · five numbers by eye |
| Fri 9 – Mon 12 Oct, during the games | 2.4 · a match that has kicked off |
| Sat 10 – Tue 13 Oct | 2.5 · round 9 replaces round 8 |
| Wed 14 Oct, after 14:00 UTC (a day after GW21 ends) | 2.6 · the starts settled; the first frozen plan beside its real scores; the Audit's Futbol Fantasy column shows its first checked games (round 8: up to 75 of your players), so the first figures can appear |
| Wed 14 – Thu 15 Oct | 2.7 · European games and the competition tabs |

---

## Batch 0 · Close what is open (now)

### 0.1 · Your part, written down

- **Apply.**
  - You tell me what happened at Check, Draft and Enter: anything Sorare refused, and what happened if a session had expired.
  - It is written into S6 of [docs/sorare_plan.md](../docs/sorare_plan.md) and into TODO.md.
  - If it passed, S6's last box is ticked and SorareExt's retirement is no longer blocked (7.6).
- **The Refresh button.** Press it once: a "Scheduled refresh" run starts in Actions, the button waits out its 10-minute
  cooldown, and the page updates when the run ends. This is the Futbol Fantasy plan's S6 "done when".
- **Done when** both are in Results.

### 0.2 · The overlay on your own Sorare pages

The extension is reloaded, so these can be read now. All of this happens in your Chrome on sorare.com, reading only:

- **R26:** the sheet shows every card or "+N"; the Futbol Fantasy row says "LaLiga only" outside LaLiga; no Spanish.
- **C18:** tiles with their mark (FF, SO or SF) and the amber or red row; the panel with the plan chip, Starts / Benched, the
  chance with "START · FF", and SOURCES folded; nothing over Sorare's own chips.
- **C19:** the panel says "FF live N min ago". The request rate is covered by the unit tests.
- **The old-week question:** on an old week's page, the popup's "Gameweek in the address" row says whether Sorare's addresses
  carry the week. If it says "none named", reading the week from the page itself becomes a step in batch 7.
- **Ranks:** #1 to #3 on a "Select your …" list.
- **G1 on the overlay:** five round-8 players show the same chance and source as on Lineups and Play.
- **Open from O6:** what Sorare's gold percentage on the compose card is, and whether the left band carries a badge.
- **Done when** each is pass or fail in Results. A failure becomes the next step of this batch.

### 0.3 · A removed Futbol Fantasy match is not a failed read

- The other session's change is merged.
- The next refresh's log names a removed match as removed, not as a failure, and `futbolfantasy.failed` stays empty.

### 0.4 · Play's lineup sheet while the card art loads (the rest of R29)

- **Where:** `frontend/components/play/Lineup.tsx`, `SheetCard`.
- **Change:** the card's picture area shows a quiet silhouette in the card's rarity until the art arrives, as Lineups does. The
  name is already printed under the card.
- **Test first:** an e2e with the art held back 3 s: the placeholder is visible, then the art alone.

### 0.5 · Write down the Futbol Fantasy checks that are already shown

- In [plans/futbolfantasy.md](futbolfantasy.md) section 9, under Results:
  - C8 and C14: Futbol Fantasy and its squad pages answer GitHub's runners.
  - C10: what is stored (read-only `SELECT`).
  - C15: the Lineups page.
  - C20: runs take 376–578 s against a 15-minute limit.
- Mark as overtaken:
  - C16: every card is Sorare art now.
  - C21: the alternatives come from Futbol Fantasy's own slots now.
- Bring section 3's status rows up to date: S4, S6 and S7 are on `main`.

### 0.6 · One order, in one place

- TODO.md and [docs/sorare_plan.md](../docs/sorare_plan.md) point here.
- In S9, tick "one Sorare GW across two LaLiga rounds" (done 28 Sep).
- Once the other session has finished with it, `plans/futbolfantasy.md` gets the same pointer.

## Batch 1 · Record before round 8 locks (by Fri 9 Oct, 16:00)

### 1.1 · T1, phase P0: why Giorgi 45 and Oyarzabal 43

- **What:** test leads L1 to L6 of [xscore.md](xscore.md) section 2:
  - whether a rare starter's "if he starts" is Sorare's projection passed straight through
  - the 54% that comes from his last five games, not from Sorare
  - two games treated as one
  - the club xG used for a national-team game
  - one spread for everyone
  - whether "best score chosen" means the best of the two games
- **Also settle:**
  - the names of Sorare's fields for the decisive and all-around scores
  - whether "started" and minutes are reliable for national-team games
- **How:** a local run, read-only, with the backend's own Sorare access. No change to the numbers.
- **Done when** each lead is marked confirmed or refuted, with its numbers, in xscore.md and TODO.md.

### 1.2 · The plan as it stood at the lock

- **Where:** the job's publish step, `backend/app/sorare/publish.py`.
- **Change:** the first run after a lock copies the plan as it stood into `sorare_plan:<slug>`. It holds:
  - the lineups, captains, expected totals and reward chances
  - each card's chance, source, score if he starts and score if he comes on
- It is a read model, so no migration.
- **Test first:**
  - a run after the lock writes it once and never overwrites it
  - a run before the lock writes nothing
- **Done when** the first lock after the merge has its row (`SELECT`), and GW21 is frozen at its lock on 9 Oct.

### 1.3 · T1, phase P1: record what the backtest will need

- **What, per player and game:**
  - Sorare's starter odds on their own
  - Sofix's chance he starts, chance he comes on, score if he starts and score if he comes on
  - each game's competition and opponent
  - once settled: started, minutes and each game's score
- **Changed from xscore.md:** this goes in a read model, like `start_chances`, instead of new columns in `sorare_forecasts`.
  It then needs no migration and starts recording before round 8. Columns follow only if phase P2 needs SQL over them, and
  that would be a **Stop**.
- **Done when** a run's record has these fields for every planned player, and a settled week has the actual figures.

### 1.4 · "2 games" on the tile, and both games in the panel

- Display only; no change to the numbers.
- **Where:** `frontend/lib/overlay.ts` and the extension's tile and panel.
- **Done when** the overlay e2e, the design check and the phone width pass, and a two-game player shows "2 games" with both
  kickoffs.

## Batch 2 · Round 8, live (dated; see the calendar)

Each result goes into Results here and into section 9 of [futbolfantasy.md](futbolfantasy.md). A failure becomes a fix step at
the head of the batch then under way.

- **2.1 · The call-up chip, live (R32).**
  - Once a club's squad list is out, its players called up by their country show the two letters, with the country named on hover.
  - Note where the page keeps the squad list and in what markup (Q5).
- **2.2 · Near-lock runs (C9).**
  - "Refresh near a lock" starts a refresh about every 30 minutes in the last 3 hours before GW21's lock.
  - Each run is followed by a "Scheduled refresh" run.
- **2.3 · Five numbers by eye (C5 to C7).**
  - For five of your players, the chance on Play, on Lineups and on the overlay equals Futbol Fantasy's at the read time.
  - Take one player Futbol Fantasy has out: he is in no lineup (C6).
- **2.4 · A match that has kicked off.**
  - Its game stops using Futbol Fantasy (C11).
  - Note what Futbol Fantasy's page shows after kickoff (Q1).
  - On Lineups the match shows its score and is marked as frozen.
- **2.5 · Round 9 replaces round 8 (Q2).** When Futbol Fantasy moves on, Lineups, its tabs and the Home tile move with it, and an
  address for a round-8 match says it is no longer on the site.
- **2.6 · Settled (C12).**
  - `python -m app.jobs.starts` shows settled rows for all three sources, with at least 30 for Futbol Fantasy.
  - GW21's frozen plan (1.2) can be put beside its real scores.
- **2.7 · European games (C13).**
  - A Europa League match is read and its players' game uses Futbol Fantasy.
  - Lineups shows its competition tabs.
  - Q3 (the cup's addresses) waits until the Copa del Rey reaches the LaLiga clubs.
- **2.8 · When they happen:** a Futbol Fantasy read that fails or is over a day old, and a postponed game. Each state reads as
  the manual says.

## Batch 3 · T1, the xScore model

- **3.1 · Phase P2: the backtest.**
  - Build `backend/app/sorare/backtest.py`, reusing `app/backtest/metrics.py`.
  - Export your players' game history for 2025/26 and this season: about 80 free reads, kept in a git-ignored file.
  - Tests first, with made-up histories.
  - Output: section 3 of [xscore.md](xscore.md), slice by slice, for today's model. Nothing on screen changes.
- **3.2 · The wider export:** only if decision 4 says yes.
- **3.2b · A week-level backtest** (added 2 Oct from 3.3's findings; **built and run 2 Oct**, see Results). The first backtest
  scores single games, which cannot test "the best of two". Rows per player and Sorare gameweek: the plan's expected score for the
  week against the best score he made in it. It needs each game's gameweek (Sorare's own, from `so5Fixtures`, not Monday to
  Sunday), so the export keeps their windows.
- **3.3 · Phase P3: rank the errors.**
  - Rank which slice is worst: national-team games, rare starters, two-game weeks, the bench.
  - Re-order 3.4 by what the ranking shows, and write it into xscore.md.
- **3.4 · Phase P4: one fix per refresh.** **Paused by you on 3 Oct:** the level fix (P4-1) waits until games from 1 Oct exist to test
  it on; your two new issues, the bench score and the opponent, go first as 9.4 and 9.5. Each one only ships if it beats today's numbers on the weeks held out (from 1 Oct
  2026), and "no change" is an acceptable result. Each goes through a failing test, then the change, then the tuning weeks,
  then the held-out weeks. The candidates, before re-ordering:
  1. Chances and scores kept apart by competition (club, national team), shrunk towards the position's norm: "with Spain he
     always does something".
  2. "If he starts" for a rare starter stops being Sorare's projection by default.
  3. **Off the bench, done properly:**
     - his own chance of coming on
     - if he comes on: 35 plus his all-around points per minute × the minutes he usually gets, with the floor rule
     - shown as "≈38 if he comes off the bench · 60% he comes on"
     - this replaces the flat 42 and the 30% / 2% guesses in `forecast.py`
  4. Two games: the expected best of the two, worked out per game.
  5. A national-team game's xG is not borrowed from his club: either a scaled number or "No xG".
  6. A spread by role, if it changes the reward chances enough to matter.
- **3.5 · What you see.**
  - Decision 1.
  - The pair "if he starts / if he comes on", and the competition beside the chance ("for Spain").
  - The panel names where each number came from.
  - The manual, how_it_works.md and S4 get the new baseline.
- **3.6 · Phase P6: Sorare's projection against ours,** slice by slice, once about 100 of your players are scored. Then
  decision 2.

## Batch 4 · T3, Pro in the best plan

**Shipped 20 Oct 2026, scope a + b** ([pro.md](pro.md)): Pro steps are planned against the Arena, cash at $1 = 300 essence; Play
and Recap show the step, the verdict and the board. Left: Apply for Pro (c), the value of later steps.

- **4.1 · Research (read-only).**
  - **From Sorare's help centre:** how Pro works:
    - the steps, the targets and the King's Step
    - the score a step needs and what it pays
    - which cards are allowed and how many lineups
    - how Pro sits beside the Classic competitions of the same gameweek
  - **From Sorare's API:** where a Pro competition, your level and your progress are found.
- **4.2 · What Sorare has that Sofix doesn't** (T6's first step). One table:
  - game modes (Pro)
  - Super Rare and Unique competitions (filtered out today)
  - levels and progress
  - anything else seen

  Each gap gets one line: build it, skip it, or later.
- **4.3 · Stop:** you read 4.1 and 4.2 and choose the scope.
- **4.4 · Pro reaches the planner.**
  - **Where:** `backend/app/sorare/sync.py`, `FIXTURES` and `_tracks`.
  - Pro gameweeks and competitions are read, tested on recorded answers.
- **4.5 · Your Pro level and progress,** read from your signed-in Sorare through the extension, read-only, as your entered
  lineups are.
- **4.6 · The planner values a Pro lineup:**
  - the chance of reaching the next step × what that step pays, against what the same cards win elsewhere
  - it says so plainly when the next step is out of reach
- **4.7 · Play shows Pro.** A canvas first if it needs a new look (**Stop**), then built and checked on production.

## Batch 5 · T7, the Audit page

**Started on 2 Oct, at your request.** You asked for the page, the xScore's success rate and who starts per source directly, so 5.1's
canvas Stop was not taken: the page follows the Control Center's look. What is built and what is left is in the Results.

**Paused by you on 3 Oct:** the rest of 5.2 and all of 5.3 and 5.4. They need settled games (GW19 from Wed 7 Oct, round 8 from Wed
14 Oct) and the plan frozen at GW21's lock to have been played. The page fills its existing figures by itself meanwhile. **The xScore's
figures move to batch 10 (10.2, your request of 3 Oct, evening):** every number the new xScore gives, for every LaLiga player, scored
after each gameweek, so they do not wait for your players' games alone.

- **5.1 · Design canvas for `/audit` (Stop).**
  - Each figure per gameweek and for the season, with how many cases stand behind it.
  - Under a floor it says "too few to tell" instead of a number.
- **5.2 · The figures that need nothing new.** Each is built test-first, with fixtures:
  - 1 · who starts, per source: right or wrong, how far off, whether 80% means 80%, split by competition, position and team,
    and the big misses
  - 2 · xScore precision
  - 8 · Sorare's projection against Sofix's
  - 9 · two-game weeks
  - 11 · Futbol Fantasy's doubles
  - 12 · the football board: its RPS against the 0.1947 baseline and the bookmakers, and clean sheets
  - 13 · coverage and freshness
- **5.3 · The frozen plan, scored.**
  - The frozen plan's lineups (1.2) are rebuilt from their saved cards and scored. This is the larger half of TODO's entry.
  - A kept week shows "Before the lock" beside the replay.
- **5.4 · The figures that need 5.3:**
  - 3 · plan team score
  - 4 · rewards guessed: whether "reward chance 30%" came true about 30% of the time, and whether picks in one lineup move
    together. This is the calibration the research report and S8 ask for.
  - 5 · best lineup guessed
  - 6 · captain
  - 7 · you against the plan
  - 10 · early plans
  - 14 · money

## Batch 6 · T4 and T5 on sorare.com

- **6.1 · One design canvas (Stop).** It covers:
  - "Your gameweek" sheet: its size, and what it lists (every lineup of the plan? what is already entered?)
  - Sofix's expected score beside each lineup on Sorare's lineups page
  - the expected total, captain included, while you compose a lineup
  - the player-page panel (decision 6)
- **6.2 · The sheet (T4),** built as chosen.
- **6.3 · Expected score on Sorare's lineups page (T5).** Reads what Sorare shows and adds Sofix's number; nothing is written to
  Sorare.
- **6.4 · The total while composing (T5),** updating as you swap cards.
- **6.5 · The player panel,** if chosen.
- **6.6 · Your pages, live:** the lineup, compose, gallery and player pages, signed out, and the switch off, each with a
  fixture e2e.

## Batch 7 · Hardening, then SorareExt

- **7.1 · Account matching.**
  - `whoami` reports both the nickname and the slug.
  - The overlay answers only for the owner's account.
  - Test both ways: a wrong account gets nothing, and your own overlay is never blanked by a wrong guess.
- **7.2 · Version agreement.** An extension older than the app's payload says "reload" instead of drawing wrong numbers.
- **7.3 · The board's `scoreColour()` steps match Sorare's** (they differed when measured on 29 Sep).
- **7.4 · A security and contract e2e for the extension:** what it may read and write, and the origins it refuses.
- **7.5 · Recovery written down** for:
  - Apply refused
  - a session expired
  - the extension disconnected
- **7.6 · Retire SorareExt (Stop, your go).**
  - Only after 0.1 passed and 7.1 to 7.5 are done.
  - With a note on how to bring it back.
- **Not a step:** check Sorare's and the image hosts' terms again before any use that is not private.

## Batch 8 · Small things

- **8.1 · A postponed game's early round** takes one of the refresh slots meant for the nearest rounds: order the slots by date.
- **8.2 · A fourth open Sorare week** gets no plan: plan it, or keep the note. Sorare opens about three at a time.
- **8.3 · The overlay may rank a stray gallery** of four or more cards under any "Select your" text: tighten what counts.
- **8.4 · Futbol Fantasy conditional requests (Q4).** If the site answers 304 to ETag or Last-Modified, read less.
- **8.5 · The weight of the card pictures.**
  - About 400 KB each, and Sorare serves no smaller size.
  - Only if the phone feels slow: list the options and their cost first.
- **8.6 · GW1 to GW16 rebuilt,** only if decision 5 says yes.
- **Yours, optional:** install the app (Chrome's address bar → install).

## Batch 9 · From the live pass and your answers of 3 Oct

Broken things first, then the model. Release 1 is one extension version (0.3.2) and one app deploy, so one last Reload by you; it
should be live before round 8 locks (Fri 9 Oct, 16:00 Madrid). Releases 2 and 3 change numbers, so each is one refresh on its own.

**State, 3 Oct evening:** 9.1, 9.2, 9.3 and 9.4 are merged (PR #30, extension 0.3.2; the live look waits for your Reload); 9.5 is researched and
waits for your call; 9.6 to 9.10 are the owner's TODO.md items B, A, C, D and F, not started. The bench score turned out to need no model change
(release 2 of the plan above was folded into release 1), so release 2 is now only the tile's rule (9.6).

**Release 1 · the extension and the app**

- **9.1 · Live Futbol Fantasy reads find nobody** (your item 1). Plan: [overlay.md](overlay.md) O12. The reader ignores capitals.
  *Done when* the panel says "FF live N min ago" on round 8's compose page (C19).
- **9.2 · The Sofix tab follows the week in the address** (item 2). Plan: overlay.md O13. *Done when* GW21's compose page shows "Your
  gameweek 21" with its cards or "+N" (the rest of R26).
- **9.3 · Celta's name** (item 3). Plan: overlay.md O14. *Done when* the Elche v Celta keepers show a difficulty on production.
- **9.7 · The extension updates itself** (item 4; TODO.md "A"). The worker reads its own `manifest.json` every minute (an alarm, no new
  permission) and calls `chrome.runtime.reload()` when the version on disk is newer than the one running. After a merge I pull your
  main folder and run `node extension/scripts/configure.mjs`. *Test first:* `lib/extensionBackground.test.ts`, a newer version on disk
  reloads once and an equal or older one never does. *Done when* a version bump reaches your Chrome without your Reload (from 0.3.3).
- **9.8 · A refresh near a lock that does not wait for GitHub's clock** (item 6; TODO.md "C"; decision 9). Decided 3 Oct: option 1, the extension and the app start it when you open them in the last three hours before a lock. *App half done 13 Oct:* `NearLockRefresh` in the layout asks `POST /api/refresh?near=1` at most every 10 min; the route reads Sorare's next lock and starts the refresh only inside the window and 25 min after the last start. *Extension half done 13 Oct (0.3.15):* with a sorare.com tab open the extension asks `POST /api/ext/near-lock` at most every 10 min; same rule, same 25-min gap. One Reload of the extension needed.
- **9.9 · Pin `ubuntu-24.04`** (*done 7 Oct*) in `ci.yml`, `refresh.yml` and `near-lock.yml` (item 7, approved). *Done when* CI and one refresh run on
  it, before 19 Oct.
- **9.10 · Your account only, and "reload" for an old extension** (item 9; TODO.md "F"): steps 7.1 and 7.2, moved here so they ship
  in the same version.
- **9.11 · An outside clock: a Cloudflare Worker starts the jobs** (added 7 Oct; chosen 27 Oct over cron-job.org; TODO.md "C"). GitHub
  starts runs you ask for at once but its own timer 4 to 7 hours late (20-26 Oct), so a free Worker on the existing Cloudflare account
  (`clock/`) checks `clock/timetable.json` every minute and starts each due workflow through GitHub's API, unless a run of it already
  started since that time. GitHub still runs the jobs. Near-lock, score checks and the daily jobs lose their GitHub timer (their late runs
  would double the Neon reads); the refresh keeps its timer as a backup, and its gate skips a late GitHub run within 3 hours of another.
  `check.mjs --live` fails when the clock has been silent over 45 minutes. *Done when* a day of runs started within two minutes of their
  times is seen in GitHub's run list, and a week after.

**Release 2 · the bench score** (one refresh)

- **9.4 · The score if he comes on from the bench** (your item 13). Plan: [xscore.md](xscore.md) P7: two scores, "if he starts" and "if
  he comes on", each with its chance; the backtest on the games he started and the games he came on, separately. *Done when* P7's
  "done when" is met.
- **9.6 · The tile's big number follows his start chance** (decision 1, item 5): under 40% the "comes on" score, from 40% the "starts"
  score, with his chance of coming on beside it under 40%. Display only, with 9.4.

**Release 3 · the opponent** (one refresh per position that clears the bar)

- **9.5 · The game in the score, keepers first** (your item 14). Plan: xscore.md P8. **Moved into batch 10 on 3 Oct:** your answer was the
  fuller model, and keepers are its first position (10.2).

**Paused by you on 3 Oct:** step 0.1 (your Apply result, and one press of Refresh; TODO.md "E"). Neither blocks batch 9.

## Batch 10 · The new xScore: the score added up the way Sorare adds it

Your four requests of 3 Oct, evening. Plan: [xscore.md](xscore.md) P9; TODO.md "G". **Started on your go of 3 Oct (night):** 10.1 and the
first part of 10.2 are done (Results). Each step that changes numbers is one refresh on its own and ships only if it clears the bar on
the held-out weeks (P9 "The bar").

- **10.1 · The data. Done 4 Oct** (Results). Two free questions per LaLiga game (`Game.playerGameScores`; one question is over Sorare's keyless limit), a third
  light one if the penalties and set pieces taken need it. The first: every player's score, decisive level and all-around points,
  started, minutes, Sorare's projection and grade, the teams and the result; the second: each score's 53 stats; the official elevens from
  `homeFormation` and `awayFormation`. For 2025/26 and 2026/27, about 900 to 1,350 questions two seconds apart, into a git-ignored file;
  each game joined to the football model's forecast from the Monday before, to football-data.co.uk's shots and to its over/under 2.5
  prices. Whether The Odds API's free plan has scorer prices for LaLiga is left for one read from the odds job (1 credit; the key lives only
  in GitHub's secrets), with part 12. *Test first:* made-up games for the reader and the joins. *Done when* every LaLiga game has its
  players, its stats, its forecast and its prices, and the counts are in P9.
- **10.2 · Tracking first** (P9 "Tracking"). Before each lock, every number Sofix gives for every LaLiga player is written down in a read
  model; a day after the gameweek ends each is scored; the Audit page shows the twelve groups of P9's tracking catalogue, headline figures
  first, each as "right N of M" or a miss in points, "too few to tell" under 100, with today's formula beside it from the two-season replay,
  and the decision scorecard. *Test first:* made-up predictions and results for each figure, including the band test of a chance and the
  "too few" floor. *Done when* the Audit shows today's formula on every figure, so each later step reads as a before and an after. In
  three parts:
  - **10.2a · today's formula replayed on every LaLiga player, and against Sorare's projection. Done 4 Oct** (Results; no change on screen).
  - **10.2b · what must be written down while it is still said: built 4 Oct** (Results; [xscore.md](xscore.md) P9 progress): Futbol Fantasy's
    start chance for every player of every match, kept at the lock and before the kick-off, in one read model (`ff_chances`), no migration.
    Everything else is read again afterwards from Sorare's games export and recomputed.
  - **10.2c · the Audit shows the league figures and the catalogue's first groups,** beside today's formula (the look needs 10.5's canvas).
- **10.3 · Keepers** (P8's groundwork). The chance of a clean sheet (their decisive action) and of a penalty save, the score with and
  without one, from parts 1 to 5, 8, 11, 12 and 13 of P9, each weighted on 2025/26; then the range. *Done when* the table against today's
  formula, the keepers' average and Sorare's projection is in P9 and, if it clears the bar, one refresh ships it.
  **Built 4 Oct** (Results; [xscore.md](xscore.md) P9 progress, X3): the table is in P9 (it clears the bar on the walk-forward) and the
  model is in `app/sorare/keeper.py`, on production since refresh #73 (4 Oct).
- **10.4 · Defenders, then midfielders and forwards.** The same with goals and assists as the decisive actions, and parts 14, 15 and 16; one
  refresh per position.
  **Done 4 Oct, on production** ([xscore.md](xscore.md) P9 progress, X4): all three clear the bar on the walk-forward and ship in one refresh (one shared
  callback); the goal-and-assist split and parts 14 to 16 wait for 10.5.
- **10.5 · On screen.** A design canvas first (decision 8, a **Stop**): the panel's chance of a decisive action with the score with and
  without one, the range and the reasons in points; each player's stat sheet and next five gameweeks on the Players page; the daily
  missions; the Audit's catalogue and scorecard. The tile keeps one big number (decision 1). *Done when* it is on production at desktop
  and phone width, and the manual and how_it_works.md describe the new score.
  **Canvas settled 4 Oct** (three rounds with you; [xscore.md](xscore.md) X5). **10.5a, the panel: built 4 Oct** (extension 0.3.3, the picture of his game and at most two reasons in
  points, the number and the chance larger). **10.5b, the Players page, built 4 Oct** (X5b). **10.5c, the Missions page, built 4 Oct** (X5c, extension 0.3.4; the official-eleven check is still 10.7). **10.2c, the Audit's league figures and new look, built 4 Oct** (X5d). The lineup, captain and missions figures wait for played weeks.
- **10.6 · Lineups and the captain on the real spread** (P9). The planner simulates each match once and scores every player from it, so
  linked scores (a keeper and his defenders, teammates up front) are counted; lineups are picked for the reward and the captain for his
  ceiling where that earns more. Its own refresh: the reward chances change. *Test first:* a keeper and a defender of the same side move
  together in the simulation; the captain choice on a made-up week. *Done when* the Audit's lineup figures show the chances honest.
  **Done 4 Oct, on production** (Results; [xscore.md](xscore.md) X6): linked scores and the captain for the ceiling; choosing the starters for the reward is next.
- **10.7 · Daily missions** (P9 "Daily missions"). The extension reads the missions running (`DecisivePlayerPickerTask`: DECISIVE or SCORE,
  the actions that count, how many picks, which cards) from your signed-in Sorare tab, read only. Sofix ranks your cards for each: the
  chance of a listed decisive action times the XP of his scarcity, or the chance he beats the average by the amount asked; a card goes to
  one mission at a time. From about an hour before each kick-off the extension checks the official eleven and flags a benched pick.
  *Test first:* two missions sharing cards, each card placed once; a pick dropped from the eleven is flagged. *Done when* each mission
  shows its best cards on production and the Audit counts how many suggested cards completed it.
  **6 Oct, part 1 (extension 0.3.6):** the page showed Sunday's Rare list as Tuesday's (Sorare had 1 mission, Sofix 3): a list now counts only
  if loaded since the 9:00 CET reset, never borrowed from another rarity; the page loads today's missions itself through the extension
  (`SofixMissions`, `currentUser.tasks(periodicity: DAILY)`, read only; your picks and Sorare's verdict come with it) and has a Load button;
  without today's list it shows none (missions are daily; the Load button never opens a tab); SCORE missions are listed, not ranked. **Part 2 (6 Oct):** the pick log (`missions_log:YYYY-MM`: the Decisive Picker every day, loaded missions too, every card of yours that day with its chance, frozen at kick-off; written at the extension's check-in, a load and each refresh), settled by the refresh a day after each game (`app/sorare/missions.py`), and Audit · Missions: a mission day is a success when Sofix's picks hold as many achievers as your cards allowed (the owner's rule).
  **Repair, 9 Oct:** extension 0.3.9 verifies complete task-group imports; a separate active-GW card/game pool and rolling evidence feed suggestions/scouting. Every unloaded date is an explicit Decisive Picker baseline. History retains imported picks even without a forecast, supports separate revisioned corrections/restoration, and reconciles dated archives. See [missions-repair.md](missions-repair.md) for evidence, limits and verification.

- **10.8 · Self-correcting numbers** (P9). Every Monday each chance is checked in its bands and, where it leans, corrected per position in
  its own refresh, once 100 cases stand behind it; Futbol Fantasy stays the first start source, only its lean is corrected. *Done when*
  the first correction is logged on the Audit page with whether the following weeks agreed.
- **10.9 · The next five gameweeks** (P9). Each player's xScore for each of his next five gameweeks and their sum, on the Players page,
  and the expected points per euro beside each card's price on the Cards page. *Done when* both are on production and the Audit tracks
  the forecasts by distance.
- **10.10 · Parts 6, 7, 9 and 10 of P9,** one at a time: shots, minutes, cards and errors, then two games, club or national team and a
  European game three days before.

---

## Results

14 Dec: **Stats per 90, substitutes included: built, live after the next push and daily run.** The list and the four charts count every
minute he played; the list can also be his starts or his spells off the bench alone.

14 Dec: **price alerts on Telegram: live** ([price-alerts.md](price-alerts.md)). A bell on the player's page, Prices → Watching and
the 5-minute check in the clock. A computer connects by a QR code the phone scans. Connected 14 Dec, first real alert the same day. An alert is for a price below or a price above, or both.

10 Nov: **Arcade, six fixes and features: done** ([TODO.md](../TODO.md) "Arcade: six fixes and features"). A to E on 9 Nov (FDR to the
set's end, national-team games everywhere, dates, one 100% Play | Hold bar, Pick teams starts empty). F: the chain's Fastest | Surest
switch. G: one FDR form, Teams to build around's next four days with games, Batch skips windows without your cards, one aim, the
ladder's next 7 days with each step's five likeliest lineups (your change), the start % note, Batch's empty text, one name per league,
ended sets' saved data cleared (0.5 M characters freed), and the hydration warning answered: it is Next 15.5.28's own metadata
wrapper on every page, not Arcade's. Each checked on your real board in Chrome; the Arcade spec passes 27 of 27.

2 Nov: **all Neon projects into one.** Sofix D (live) got 2,228 read models (newest write wins), 79 refresh runs and 837 player
games from Sofix C (20–25 Oct) and Sofix (12–14 Oct), all uploaded to R2; FDR and Sofix B held nothing more. The refresh's
`--move` run now merges any project left behind back into the live one (`neon_switch.merge_stranded`, 4b223ea). GW25's strategy
audit was rebuilt from the merged data: 10 strategies, both plans and your 8 lineups scored; two rewards wait on Sorare.

30 Oct: Arcade's % refresh reads announced elevens independently of cached forecast percentages. Confirmed starters become 100% and non-starters 0% for their exact game, overriding model forecasts; all recommendations use the same readings. Extension 0.4.21; nine focused source/cache cases, the full Arcade browser spec (19 cases) and the local gate pass. Real-source and remaining live-reload limits: [acceptance record](arcade-start-refresh.md).

- **30 Oct - Independent installations and unused simulation work:** one explicit Sorare username reaches refresh,
  replans, Pro and automatic reward checks; new copies have no original-owner fallback. Repository actions, usage checks
  and extension origins belong to their own installation. Actual table rows and Home/Fixtures' points-only tables skip
  unused simulations; Expected/Predicted retain their seeded calculations. [Contract and evidence](independent-installs-performance.md).

- **29 Oct - Performance audit and first bounded fixes:** Players no longer serializes unrelated weekly plans or
  prefetches its long result list; fixture navigation data fell 41.2%. R2 pending downloads coalesce beyond six blocks.
  Regression/local checks and fourteen relevant browser cases passed. A ten-client mock sample completed 1,800
  requests without errors. Ten separate accounts remain blocked by global identity/storage and repeated source/job
  work; the [audit](../docs/performance-audit.md) records measurements, limitations and the staged solution.

- **26 Oct — Card and read-control consistency:** larger Gallery cards with compact FDR/score and start/fixture/xD evidence, twelve-card pages, and historical/source/reward details on intent. Shared named icons replace scattered read/retry text across Home, Play, Missions, Lineups, Arcade and Control. Exact next-game evidence is prepared on the server; Gallery's local payload falls by 76%. [Contract and verification](card-and-refresh-consistency.md).

- **25 Oct — Actual prize projections and compact mission bars:** Play totals the real prize tier at each lineup’s projected score, hides zero winnings and reveals other attainable tiers/chances on hover, focus or tap. Available point/risk cohorts retain explicit denominators rather than blanking the hero. Mission bars move counts, full-house reward totals and successful rarities into accessible detail surfaces. The owner-approved complete pre-lock GW25 snapshot was restored and backed up on 25 October; all eight entered forecasts were verified. The approved Cloudflare copy was backed up, restored and verified on 26 October. [Contract and evidence](play-prizes-and-mission-tooltips.md).

- **25 Oct - Play reward results and mission reward charts:** both portfolios show projected cash, separate essence currencies, cards and XP beside received/counterfactual rewards. Public source checks start an hour after the last relevant observed finish, retry missing results and review corrections. Locked recommendations use the same pre-lock lineup identities as their result check. Removed the comparison verdict and rules disclosure. Mission Audit gains a taller plot and persistent reward/clue-type selector. [Contract and evidence](play-rewards-and-mission-chart.md).

- **25 Oct - Entered versus recommended Play:** a shared header compares your actual entered lineups with Sofix using expected paid lineups, average no-reward risk and average projected points, with real card previews and explicit saved/custom/unknown states. The job's whole-plan chance and expected essence/cash stay separate; drafts do not enter the comparison. The header reuses the existing exact-GW read and score map. [Contract and verification](mission-outcomes-and-play-comparison.md).

- **25 Oct — Mission selection outcomes:** current history verdicts drive the matched-mission race, action chart and two segmented pick bars. Known picks count despite incomplete eligible-card ceilings or an older published overview; reward units and rarities remain separate. Original forecast accuracy stays in its own disclosure. [Contract and evidence](mission-outcomes-and-play-comparison.md).

- **25 Oct — One Play recommendation:** the highest-expected-essence Sofix plan, with actual entered lineups above it and projected points/rewards visible. Other optimizer plans, Sorare projections, three strategy lenses and available hindsight live in Audit > Strategies > Plans; Results retains its podium/charts. Exact-GW navigation, old bookmarks, missing sources and readable phone choices are covered. [Contract and verification](single-play-plan.md).

- **25 Oct — Missions Audit:** a directly labelled chart of your picks, Sofix and the per-mission ceiling, reward equivalents in separate units/rarities, lifetime coverage with status filters and pagination, no 100-case gate. Own results survive absent forecasts; reconstructions stay outside accuracy. Automatic publication now settles missions, revisits corrected stats and checks uncopied legacy days. [Contract and verification](missions-audit-overview.md).

24 Oct - Strategies replaces weekly numeric grids with a Best strategies podium and three linked chart types:
connected scores against the best saved eligible replay, a points/rewards scatter plot and a reward-mix donut.
All strategies and ties remain selectable; one selection highlights the charts together. Missing/zero/pending
outcomes and separate currencies remain explicit. [Contract and checks](strategies-podium-charts.md).

24 Oct - Neon: automatic score and saved-result Audit workflows now share the history cache, and Audit reads versioned
blocks through R2/cache before Neon. The first automatic refresh succeeded: Audit 3.48 MB, whole refresh 32.9 MB;
standalone score-check totals remain to measure. Local read-only R2 settings restored; local TLS interception still
blocks its real read. Strategies adds an overall ranked chart against the best saved eligible hindsight replay,
point gaps and rewards together, plus rapid-filter preservation. Audit reads only collection/calendar where fixtures
are unused (69.8 kB vs 848.9 kB for its Sorare block); xScore keeps its fixture evidence. [Contract and evidence](neon-quota-recurrence.md).

24 Oct - Strategies now leads with who performed best on points, essence and reward frequency, each rule’s explanation,
explicit averages/units and the tradeoff between points and rewards. The fair ranking uses the same competition/GW
boards for every recorded strategy, preserves ties and unknown outcomes, and separates essence rarities and cash.
Bars are removed; GW/ranking selection, actual cards and full history remain. [Delivery and evidence](strategies-decision-board.md).

24 Oct - Strategies now includes You, Sofix plan 1, Sorare plan 1 and each saved strategy, with weighted season and
per-GW actual averages, counts and URL-restored week selection. Older owner-only weeks are included, unknown scores
stay pending, incomplete historical records stay unavailable, and late saved reads reopen the cache. The 14-day
settlement timeout is removed. Read-only proof reproduces 60 owner lineups / 18,325.03 points; the page response is
about 70% smaller. [Contract and verification](audit-strategies-weekly.md).

24 Oct - Who starts redesigned for all three sources and seven competitions, with connected dots, calibration and paired bars, shared filters and compact history/elevens. The owner removed the 100-case correction threshold. [Contract and checks](audit-starts-redesign.md).

24 Oct - Who starts source, competition and predicted-eleven percentages show from the first checked case, with
their counts. The 100-case forecast-correction threshold stays unchanged. [Contract and evidence](audit-starts-per-game.md).

24 Oct - Who starts checks each game's saved start/non-start immediately, including predicted elevens, with corrections
and future/missing guards. Full-GW score comparisons and Lineups retain their finalisation gates. No source-frequency
increase. [Contract and real-data proof](audit-starts-per-game.md).

24 Oct - Audit settlement: explicit Sorare DNPs without a start flag count as non-starts; idle score jobs publish at the
GW check boundary and daily history publishes its saved results. Lineups uses each source's own game map and retries
missing results and reward cuts after 14 days, rebuilding the earlier cache once. Competition counts say checked rather
than treating every unchecked game as future. Phone lineup comparisons stay inside their section. [Evidence](audit-settlement-phase3.md).

23 Oct — Arcade phase 2: larger common cards, compact FDR/xScore/edition overlays, start % and fixture crests beneath, decimal xD, combined start/FDR filters and sorting, 12-card pages and one refresh-icon toolbar beneath the wallet. [Contract and verification](arcade-cards-phase2.md). Existing mission odds remain conditional; xD follows its existing expected-value basis and needs a new published fixture payload.

**23 Oct 2026 — decisive missions, phase 1 ([contract and evidence](mission-picker-phase1.md), extension 0.4.17).** Decisive odds no longer multiply by start chance; the exact fixture model takes precedence over starter history. Arcade keeps your selection apart from five alternatives and shares L5/L10/L20/L40 evidence across missions. All 124 eligible players completed the automatic paged history read on the owner's 1,357-card collection. Real Chrome desktop/mobile and production-build navigation passed. New conditional forecasts retain their basis for later comparisons; earlier frozen forecasts remain intact. The card gallery redesign, refresh toolbar, broader Audit repair and single Play plan remain the next phases.

**21 Oct 2026 · Arcade, steps 3 to 7 ([set.md](set.md); extension 0.4.12 and 0.4.14).** `/arcade` predicts each common card's score
(projection or form × start % × Sorare's added bonuses, club bonus read per club), plans a day's lineups in settle order at the step each
lands on with the play-or-hold rule, builds the best lineup from games you pick, follows your entered lineups live (dead, cut losses), works
out the best pack from Sorare's odds, and sits in the top bar as Arcade, in white and Night. Checked: 27 unit tests for the rules, 8
browser tests, the page at 1440 and 390 px in both themes, and on your account: predictions and Pick a day (three step-1 lineups, 64 to
76%), your waiting lineup live (40% left), and (21 Oct evening) the best pack: Gold · Ligue 1, 3.6 new players, of 15 packs. Not seen: a
dead lineup or cut losses on a real game, and an edition bonus inside a real lineup (Sorare's adding is confirmed for club + captain only).
**Owner, the same evening: short of the plan and the canvas** (TODO.md); "AR" in Next up redoes it. **Climb plan (21 Oct, AR first
item):** Pick a day now plans every day left, play N or hold, with the chance to clear each step; it had planned nothing with step 2's
lives all waiting. Seen on his board: step 3 99%, step 4 69%, step 5 5%. 29 unit tests, 8 browser tests, 1440 and 390 px in both themes.

**20 Oct 2026 · Load from Sorare, step 1: Pro rebuilt on the announced elevens ([load-from-sorare.md](load-from-sorare.md); extension
0.4.2).** Play's Pro lineups get a "Load from Sorare" button: the app reads the elevens (Sorare's public API, 60 s cache) and starts
`pro-rebuild.yml`, which rebuilds the plan's Pro lineups from the saved forecasts with the bench rule and publishes `pro_rebuild`, shown
under Sofix's lineup with the swaps; the dock's Guide me rings its cards. Checked: tests for the bench rule, the elevens mapping and the
swaps, a read-only run of the rebuild on GW24's real data (191 KB from Neon; the boards need the job's Sorare key), the Play spec, and the
page at 1440 and 390 px. Not yet seen: a real run (its Neon bytes and seconds are printed and kept in `pro_rebuild.run`), and Guide me on
Sorare (needs your Reload).

**20 Oct 2026 · The dock's alarm, live score and lineup-page total (extension 0.4.1; plans/overlay.md O16 to O18).** A starter unlikely to
start turns the pill red and offers the swap (the app picks it); after the lock the pill and rows show what your entered lineups have
scored; on Sorare's lineup page the pill adds up the slots and compares them with the plan. Checked: unit tests (alarm rows, live
scores, the page's address and slot sum), the worker's new read-only step, 40 overlay browser tests, and Sorare's lineup page looked at
read only in your Chrome (slot and pick buttons, no captain on that page). Not seen: the new pill on a real page (needs your Reload), a
filled bench card's width, the plan's board slug against the page's address. The 50% alarm figure is an assumption.

**20 Oct 2026 · The dock on sorare.com (T4, batch 6.1 and 6.2; extension 0.4.0).** The drawer is replaced by a corner pill and a 400 px
panel: the plan's lineups (Enter in three presses from Sorare, Guide me) and today's missions (the swap Sofix would make, guided on
Sorare's missions page). Checked: unit tests for the app's rows and mission summary, the worker's `dock-step` and the helpers; 37 overlay
browser tests at desktop width with axe. Waits for your Reload and a live look on your own pages; batch 6.3 to 6.6 stay open.

- **13 Oct - Play strategies, sooner scoring, backtesting guide:** Play's plan switch now has Keeper with defender, 3 from 1 club and Highest
  ceiling beside Sofix and Sorare (`sorare_lens:<slug>:<strategy>`, one lighter plan each); Audit > Strategies and Lineups score a week as soon as
  its games are in (provisional for a day: "still being checked"), not a day later; `docs/backtesting.md` explains every replay and how to read it.

- **13 Oct - Audit week comparison (lineups-and-xscore.md Phase 3):** every week row on Audit > Strategies and Audit > Lineups opens to each
  competition with your lineup first, then Sofix's best plan and every strategy, with the cards, what each scored and the strategies yours
  fits. Strategies is always shown (no "too few to tell"). Sofix's and your own lineups join the table from GW21; strategy lineups from GW22.

- **13 Oct - strategy lab (lineups-and-xscore.md Phase 2):** ten ways of building a lineup are written down before each lock and scored after
  the games on Audit > Strategies, beside your own lineups, the best lineup in hindsight and a plain "numbers or luck" verdict;
  `python -m app.jobs.lineup_backtest` replays them on two seasons. Replay (1,000 pools): xScore 314, nothing beats it, keeper-with-defender
  and three-from-one-club are 7 to 9 points worse. Strategy lineups appear from the next refresh before a lock; the page fills as weeks finish.

- **13 Oct - Europe and everyone's Sorare % (TODO.md M4, M5):** on Lineups every player Sorare's page named for a game is tied by name
  (`nameLinks`), ties are remembered across runs (`lineup_ties`); the Europa League is read from each Spanish club's team page when the round
  page is stale or the match page has no eleven (`_from_team_pages`, at most every 3 h a club); Futbol Fantasy's Champions League pages carry
  no percentages (checked on the team and match pages); Audit > Who starts lists each source competition by competition.
- **13 Oct - Lineups, Scores and a mission (TODO.md M1 to M3):** a "Big Chance Missed" mission is a counted stat and gets its picks; the job ties every
  Futbol Fantasy match to its Sorare game and players (`sorare` on each match), so Sorare's saved start % and "Read the round on Sorare" show
  without the planned week's record; every match is kept by its day (`lineups_day:<date>`, merged inside Postgres), the week picked decides the
  games on Lineups and Scores, and the picker offers every week there.
- **13 Oct - GW22 plan (the owner's four points):** Sorare's European competitions are read (they were dropped as "no cards in this league":
  a card's games now say what he plays in, `Card.plays_in`); a free competition is filled with every team the cards make, after the teams
  with a real chance have their cards and substitutes; Sorare's starting chance as the extension saved it (`sorare_chances:<game>`, 76 games
  on 13 Oct) is the `sorare` source of the forecast, the plans and the start record. `tests/test_sorare_gw22.py`.
- **13 Oct - lineup building (lineups-and-xscore.md Phase 1):** no plan enters a fee-paying Room, an All Star lineup is built last (from the cards left), essence order LaLiga, Champion, All Star; start chances moved to
  what happened from 100 settled games per run of chances (shown on the Audit); no starter under 30% to play; a player's own league counts for his start chance.
  GW21 replanned: fees 0, best plan 651 essence expected and no fees (the frozen plan said 1,056 before 600 in fees, 456 net), no keeper under 30% in any lineup. Phases 2 to 6 wait for the owner's go.

- **9 Oct - data keeping step 8:** Control shows five dated dataset rows from one published health record, including known
  source failures and retained counts. All eight implementation steps are complete; migration and seed already ran.
  The owner Chrome archive check and accumulating 100 paired Audit cases remain. [Verification](data-keeping.md#results).

- **9 Oct - data keeping step 7:** permanent odds with CSV-first recovery, pre-kick-off match forecasts and paired live RPS on Audit, hidden below 100 matches. Real cached 2016/17–2026/27 prices reproduced the odds record exactly after simulated cache loss. See [data-keeping Results](data-keeping.md#results).

- **9 Oct - data keeping step 6:** final owner weeks are kept once, a day after their end, and reused on Recap, Play,
  Cards and Rewards without Chrome. Audit scores every plan kept at lock with its saved rules and actual games;
  unknown outcomes stay pending. Card figures are explicitly whole-lineup rewards. Owner Chrome check next;
  [data-keeping Results](data-keeping.md#results) records local, browser and deployment verification. Steps 7-8 remain.

- **9 Oct - data keeping steps 1-5:** the owner-approved single migration `3ce433a96bed` and historical seed completed
  on production (29,094 player-game rows, 1,020 players, 542 sheets). Local gate and real-data desktop/phone player
  inspection pass; integration with the concurrent daily missions repair is covered by failing-first regressions.
  [Data-keeping Results](data-keeping.md#results) records the browser and deployment checks. Next is step 6.

- **8 Oct - data keeping step 3 built locally:** Audit and mission results read the common game store; legacy overlap figures match without duplicate cases. FF/Sorare/Sofix predicted elevens are checked by week and club, with the 100-case floor. Local gate, Audit/mobile specs and real-data desktop/phone inspection pass ([details](data-keeping.md#results)). Owner Audit check next; deployment awaits the one migration.

- **8 Oct — data keeping step 2 built locally:** source statements for every player/game, FF's predicted eleven and the two score numbers update before lock and freeze afterwards. Missing sources retain their saved readings; legacy records continue for the Audit transition. Test-first cases and refresh wiring checked ([details](data-keeping.md#results)); deployment awaits the same single migration.

- **8 Oct — data keeping step 1 built locally:** permanent paged/incremental player games, teams, stats and season yellows; owner refresh and daily job share actual-only upserts. Red/five-yellow fallback bans leave a double week's second game available. Test-first regressions and the full local gate pass. One schema migration remains the deployment prerequisite; work continues locally ([details](data-keeping.md#results)).

- **8 Oct — data keeping schema prepared:** [plans/data-keeping.md](data-keeping.md), migration `3ce433a96bed` adds the four history tables; production migration awaits the owner before any schema-dependent code is pushed. Steps 1–8 remain in Next up.

### L · every LaLiga player's past games, read daily · 7 Oct 2026 · done

`69171db`: the League history workflow (05:30 Madrid, or by hand) replaced the 40 players a refresh. First run by hand: 618 of
618 players read in 6 min 40 s, 598 with their cards, 19 red cards found. After the next refresh every LaLiga player Futbol
Fantasy links has a Sofix % (0 without one, 71 before), including the seven you named (Vinícius, Renato Veiga, Sergi Cardona,
Sergio Gómez, Xavi Espart, Yoel Lago, Zaid Romero), and the three players with a red card in their last LaLiga game (Huijsen,
Orri, Redondo) are at 0%, the same three Futbol Fantasy lists as suspended. Control shows "Every player's past games: 618 of
618 read …" (checked at 1440 and 375 px).

### Batch 0 · 2 Oct 2026 · done except 0.1, which needs you (0.2 done 3 Oct)

Merged as #19 together with batch 1's backend steps; refresh #44 run by hand on `main` (5 min 16 s). Checked in your Chrome.

| Step | Result | What was seen |
|---|---|---|
| 0.1 | **paused by you, 3 Oct** | The Refresh button is on /control (the key is in Vercel). Pressing it once and what Check, Draft and Enter said are still to be written down. |
| 0.2 | **done 3 Oct: passes, with three faults** (batch 9) | Run by me in your Chrome after you reloaded the extension (Control: v0.3.1, online) and restored the window. Round 8's compose page ("Select your Goalkeeper", 12 cards), the Lineups page, an old week's page and your gallery; details in [overlay.md](overlay.md), "Second live pass". **R26:** "LaLiga only" on the FF row for a player outside LaLiga, no Spanish word anywhere: pass; the tab's "every card or +N" could not be seen, because the tab shows GW20, which has no plan (fault O13). **C18:** pass. **C19:** **fail**, the live FF read finds no player (fault O12). **Old week:** Sorare's addresses carry the week on its Lineups, board and compose pages, and an old week's page draws the kept numbers grey: no batch-7 step needed. **Ranks:** #1 to #3 on "Select your Goalkeeper": pass. **G1:** seven keepers on the overlay equal the database to the decimal (score, chance, source), and the Lineups page's three players of yours equal it too: pass. **O6:** Sorare's gold "+11%" is the card's bonus (XP 4 + season 5 + collection 2, its own tooltip); no badge on the left band. Also found: every Celta game shows "No odds" (fault O14). Not seen: the ×2 badge (no large card of a two-game player on any page that opens today); by design, your gallery has no tiles until GW20 locks on Tue 6 Oct. |
| 0.3 | pass | Refresh #44 log: no warning, `futbolfantasy` `matches` 10, `read` 10, `failed` absent (refresh #42: `read` 30 and 52 failed pages, two HTTP 404). The Sorare step took 243 s against 449 s, the run 5 min 16 s against 8 min 18 s. The cause was larger than the 404s: the Copa del Rey page's sidebar was read as its matches. |
| 0.4 | pass | Play's lineup sheet on production: 7 cards, 7 silhouettes behind the art. The e2e test holds the art back 3 s and sees the silhouette, then the picture over it. |
| 0.5 | pass | Section 9 of the Futbol Fantasy plan has its results (C1–C21), from refresh #42's log and read-only `SELECT`s. |
| 0.6 | pass | TODO.md, the xScore, overlay and Futbol Fantasy plans and the Sorare tracker point here; S9's "one Sorare GW across two LaLiga rounds" is ticked. |

**0.2 needed nothing more from you** once the window was in front: I read the page and the panels from your Chrome. The popup itself
cannot be opened by the tools (they open web pages only), so its two rows were answered from the page: every card on the list was
recognised, and the week came from the address.

### Batch 1 · 2 Oct 2026 · done (1.4 looked at on Sorare on 3 Oct)

1.2 and 1.3 were merged as #19; 1.4 came in the next pull request.

| Step | Result | What was seen |
|---|---|---|
| 1.1 P0 | **done** (L5 measured by the backtest, L6 answered by Sorare's own rule: `max`) | Findings in [xscore.md](xscore.md) ("P0 findings"): the page's numbers for Giorgi and Oyarzabal are rebuilt to the decimal from their game history; the "45 against 52" comes from a 75% cliff between two kinds of number (F1), club and country games are pooled (F2), Sorare publishes a projection for each game and the model uses one (F3), and the bench score is one or two appearances (F4). L5 (spread by role) was measured by the backtest (starters 52.1 with a spread of 19.1, substitute appearances 40.9 with 12.2); L6 (which of two games counts) is in Sorare's own rules: `multiGameScoreAggregator` is `max` on all 29 leaderboards of GW19, so the best game counts, as the model assumes. |
| 1.2 | **pass, first live freeze, 2 Oct** | GW19 locked at 14:00 UTC. The page it kept was built at 13:56:06 UTC by refresh #46 (corrected 3 Oct: it was the daily 07:17 UTC scheduled refresh, which GitHub started 6 h 38 min late, at 13:55 UTC, not the near-lock check, which never ran in those three hours; see 2.2 below); refresh #47, which I started at 14:01 UTC, wrote `sorare_plan:football-2-6-oct-2026` at 14:01:50 UTC (read-only `SELECT`): 26,592 bytes, 3 plans, 13 players, `builtAt` before the lock and `frozenAt` after it, the week's name and lock as the page had them. Before the lock I read the live page's weeks the same way and they carried the `gameweek.slug` and `lock` the freeze reads. |
| 1.3 | **pass, frozen at the lock** | Refresh #44: `starts` `{'written': 20, 'frozen': 0, 'noted': 14, 'settled': 0}`: the 14 players of GW19 carry their `model` and their games' `info`. After the lock the GW19 record has 15 players, and a sample (Abdul Mumin) still says `model.at` 13:56:06 UTC, the last run before the lock: refresh #47 did not touch it, as the rule says. Each player carries `model` (`mu`, `start`, `bench`, `pPlay`, `pStart`, `pOn`, `source`, `startSource`, `form`, `projection`) and each game its `info` (team, venue, kickoff, opponent, competition). The week after (7 to 9 Oct) is open with 3 players. |
| 1.4 | pass in tests, the look waits for you | A player with two games gets `fixtures` in the app's answer, a small **×2** off the tile's lower corner, "2 games this week, best score chosen" in the tile's name, and both games in the panel with their kickoff in your clock. Checked: unit tests for the answer and for the panel's lines, the overlay e2e on the fixture page (a one-game tile has neither), the design check (13 previews) and the whole browser suite at desktop and phone width (163 passed). Extension 0.3.1: Reload Sofix in `chrome://extensions`. On Sorare (3 Oct, extension 0.3.1): its words, "2 games this week, best score chosen", on three tiles of an old week's page; the badge itself is drawn only on large cards, and no large card of a two-game player is on any page that opens today, so its look is the e2e's. |

### Batch 2 · early finding, 2 Oct 2026

| Step | Result | What was seen |
|---|---|---|
| 2.2 (early) | **the near-lock runs mostly do not happen** | "Refresh near a lock" is written to run every 30 minutes. GitHub started it 6 times in 26 hours (1 Oct 08:21, 15:44, 21:17; 2 Oct 01:20, 04:26, 10:51), none in the three hours before today's 16:00 lock, and the 14:07 scheduled refresh did not run either (scheduled runs on a quiet public repo are delayed or dropped). The page the lock would have seen was the 10:30 one; I started a refresh by hand at 15:25. The 9 Oct check (2.2, C9) would fail the same way. |
| 2.2 (why, 3 Oct) | **GitHub did not start it; our check is not at fault** | You asked why it did not run at this lock. From GitHub's public record of the runs (read-only): "Refresh near a lock" is set for every 30 minutes, about 84 runs between its first one (1 Oct 06:21 UTC) and 2 Oct 23:56 UTC; GitHub started **9**, 3 to 7½ hours apart, and none between 08:51 and 15:24 UTC on 2 Oct, while the lock was at 14:00. None of the 9 fell inside a three-hour window, so each correctly did nothing. The regular refresh is no better: **every scheduled run since the first cloud run on 22 Sep started late, every day, the night run 2 to 3½ hours late and the daytime ones 2 to 8 hours late**, and none was lost. On 2 Oct the 12:07 UTC run meant to come "two hours before the lock" started at 17:49, after it; the 07:17 morning run started at 13:55, by luck five minutes before the lock, and with my run at 13:25 it is why GW19's frozen page was fresh. GitHub's documentation says scheduled runs are delayed at busy times and some are dropped; its status page logged "Actions Job Delays" on 1 Oct (14:47 to 17:56 UTC) and nothing on 2 Oct, so this is its normal service for a free public repository, with no guarantee. Anything that must happen before a lock cannot rely on GitHub's clock: step 9.8, decision 9. Until it ships I start a refresh by hand before round 8's lock and one after it. |
| 2.2b | **waits for your choice** | Free ways to get a refresh in the last hours: (a) press Refresh on /control before you lock (works today); (b) **recommended:** the extension asks the app to start the refresh when you open sorare.com within three hours of a lock and the page is older than 25 minutes: the one moment you need fresh numbers, using the same key the Refresh button uses; (c) accept the scheduled runs as they come. (b) is a small change to the extension and one route in the app. |

### Batch 3 · 2 Oct 2026 · in progress

| Step | Result | What was seen |
|---|---|---|
| 3.1 | done | The export, the backtest and the command that prints its report are written test first (38 tests on made-up histories; a player built to start for his country and come off the bench for his club shows the error today's model makes). The first export, asking about twice a second, was refused by Sorare's keyless limit after 14 players and then left every player after them out for want of waiting; it now asks once a second, waits out a refusal and asks the same question again, and stops if it is still refused after three waits. Sorare's limit is on the address, not the account, and it let through about 30 players in 14 minutes. The whole history is in: 84 players, 4,647 games, none failed. Numbers: [xscore.md](xscore.md), "Results of P2 and P3". Headline (by Sorare's own gameweeks, 116 of them): today's form formula is closer than his last five by squared error (-36.4 [-47.4, -26.0]) and slightly further by typical miss (+0.23 [+0.02, +0.44]), orders players no better, and says 2.9 points too little in every slice but national games. |
| 3.2b | done | The export now keeps Sorare's gameweek windows (686 of them, two keyless questions) and the backtest groups games by them, so a second game no longer sees the first and "games in the week" means what Sorare means. `walk_gameweeks` scores a gameweek's expected score against the best of his games in it. **Finding: two games in one gameweek are rare, 22 of 4,592 player-gameweeks (0.5%)**: Sorare opens a gameweek on a Tuesday and a Friday, so a Sunday game and the Tuesday one after are two gameweeks. The first run, by Monday weeks, had counted half the games as double. On the 22 the best-of-two rule says 10.7 too much (squared miss 30.4 against 28.1 for "one game"); too few to act on. Two-game weeks drop to a low priority. |
| 3.3 | done | Ranked by the squared error today's model would gain against the best simple baseline: the only loss is regular starters (24.8 against 24.7 for always 45); rare starters, the bench, national games and every position are not the problem. The level is: both the chance of playing (said 68%, was 71.5%) and the score when he plays (said 48.1, was 49.7) are low. **Tried on the tuning weeks: priors at the players' own level (about 70% and 49) beat today's by squared error (-7.1 [-11.3, -2.4] over 115 gameweeks) and lighter smoothing does not.** The new order of 3.4 is in xscore.md: the level first; two games last; the rest wait for Track B. Nothing ships before the held-out weeks have weeks in them. |

### Batch 4 · 2 Oct 2026 · research done, then paused by you

| Step | Result | What was seen |
|---|---|---|
| 4.1 | done | [pro.md](pro.md). Sorare's help centre is readable through its public Zendesk API (`sorare.zendesk.com/api/v2/help_center/...`), so no sorare.com page was scraped (sorare.com answered 429 to a browser while the history export was running, and its help pages are rendered by script). Pro is Hot Streaks: Anytime Entry, 4 lives and tries per step, a Step Clock of one league matchday, a Rare Reward Bonus, and cards shared with Arena. The "King's Step", the step count and each step's target and reward are not in the help centre; they are `CareerProStep` fields (`target`, `rewardConfigs`, `state`) for the signed-in owner. |
| 4.2 | done | The gap table is in pro.md: build Pro and its level, later for Super Rare and Unique, skip Rooms and Arcade, check Arena's automatic substitutes against the planner. |
| 4.3 | **paused by you, 2 Oct** | The three questions at the end of pro.md (the scope, which rarities you play in Pro, whether Play needs a new look) are not asked until you say to go on. 4.4 to 4.7 follow them. |

### Batch 5 · 2 Oct 2026 · started, at your request: the page, the one xScore figure and who starts per source

| Step | Result | What was seen |
|---|---|---|
| 5.1 | skipped at your request | You asked for the page and its first figures directly, so there was no canvas Stop. It follows the Control Center's look (its widgets, tokens and states) and the design checklist: one hero figure, aligned evidence, honest empty states, text never under 11 px on a desktop or 10 px on a phone. |
| 5.2 · 2, xScore precision | **the one figure is built** | **66.0%: of every pair of your players in one position and gameweek, the xScore rated the better one higher** (64.6% to 67.2%; 39,961 pairs in 99 Sorare gameweeks, your 84 players, 3 Aug 2025 to 1 Oct 2026). A coin flip is 50% and his last five games' average is 66.1%, so it is finding 3 of the backtest in one number. By position: goalkeepers 69%, defenders 66%, midfielders 64%, forwards 68%. Typical miss 19.5 points, runs 3 low. Explained, with a worked example and what it does not say, in [docs/xscore_success_rate.md](../docs/xscore_success_rate.md), which the page links. It is a replay of the form formula alone, so the page's second line, the live check, counts the same pairs on what was written before each lock; it shows a figure from 100 pairs, and one LaLiga round gives several hundred. Not built: the splits by role, competition and source of the chance. |
| 5.2 · 1, who starts | **built, without the splits and the big misses** | Futbol Fantasy, Sorare and Sofix side by side, each scored on the games it had a number for once they are settled: how often it was right, the error score, and how many of the players it put at 80% or more started. A source under 100 checked games says "Too few to tell" with how far along it is, "Waiting for results" or "Nothing yet" with the reason; it never shows a made-up figure. Sofix replayed on the past: right on 72.0% of 4,615 games (always saying he starts: 56.1%; error score 0.188 against 0.246 for saying the same every time; it says 51% on average and 56% started; where it said 80% or more, 87% started). **Today's record:** 24 games written down by Sofix in the two gameweeks recorded (international-break weeks: Nations League, Segunda División and Argentina, so 15 and 3 players), none settled. Sorare gave no start chance for any of your players (0 of 14 in GW19, 0 of 3 in GW20). Futbol Fantasy has none: it covers LaLiga only. **Round 8's Futbol Fantasy lineups name 75 of your players**, so Futbol Fantasy and Sofix should reach 100 checked games within about two LaLiga rounds; decision 4 (every LaLiga player) is not needed for this. |
| 5.2 · 13, coverage and freshness | first part | "Written down so far": for each gameweek, the games written down before its lock, how many have been checked and how many each source gave. Not built: how old Futbol Fantasy's number was at the lock, names not linked, reads that failed. |
| 5.2 · 8, 9, 11, 12 | not built | Sorare's projection against Sofix's needs 100 scored players with both; two-game weeks are 0.5% of the total; Futbol Fantasy's doubles and the football board's RPS are separate figures. |
| 5.3, 5.4 | not built | They need the plan frozen at the lock: GW19's is kept, and GW21's is frozen at the lock on 9 Oct. |
| Production | **checked** | Merged as PR #26; CI #109 was green (backend 1 min 12 s, frontend 43 s, 173 end-to-end tests). The new route needed the OpenAPI document and the generated types regenerated, which `app.openapi_export --check` would have caught in CI. Vercel deployed it; refresh #64 (started by hand, 19:03 UTC) wrote the `audit` read model (1,965 bytes, nothing failed). On https://sofix-yares.vercel.app/audit: the 66%, the three sources' states, the replay bands and the two recorded gameweeks as in the database; the stylesheet applied (the figure at 148 px, three source columns), "Audit" marked in the top bar, no sideways scroll, nothing under 11 px, no console error. Not seen: the page painted in your Chrome (the tab I drive is hidden, so its screenshots time out); the painted desktop and phone captures are from the local end-to-end run on the same payload (docs/images/audit.png). |
| Next | dated | Wed 7 Oct after 14:00 UTC: GW19 settles, so Sofix's column gets its first counts. Wed 14 Oct after 14:00 UTC: round 8 settles, so the first figures can appear. |

### Batch 6

_(none yet)_

### Batch 7 · 2 Oct 2026 · started

| Step | Result | What was seen |
|---|---|---|
| (found) | **for your decision** | Refresh #48's annotations say `ubuntu-latest` becomes Ubuntu 26 from **19 Oct 2026**, and that `actions/checkout@v4`, `actions/cache@v4` and `astral-sh/setup-uv@v6` are already forced onto Node 24. All three workflows (`ci.yml`, `refresh.yml`, `near-lock.yml`) use `ubuntu-latest`, so the refresh could change under us on that day. Pinning `ubuntu-24.04` keeps today's image and costs nothing; I have not changed it, because it is production configuration. |
| 7.4 | done | `lib/extensionBackground.test.ts` runs the worker as it is and now also covers what a web page may ask it. Only the app's own address (or a local development server over plain http) gets an answer, and no other address does: not a look-alike (`sofix.example.evil.example`), not plain http for the https app, not https on localhost, not sorare.com's own pages, not a bad URL, not a missing one. The app names a step, never a query: five steps, each turned into one fixed Sorare question (`SofixMyLineups`, `SofixFixtureLineups`, `SofixPreviewLineup`, `SofixSaveDraft`, `SofixConfirmLineups`); a step that is not in the table gets no answer and asks Sorare nothing, including names an object has by itself (`__proto__`, `constructor`, `toString`). No other address can start the two steps that write. A draft is always saved as a draft, and an input is cut to what a lineup can hold (12 slots, 8 lineups). Proved by breaking the worker twice (every address accepted: 2 tests fail; `in` instead of `Object.hasOwn`: 1 fails) and restoring it. Not done: a test in a real Chrome with the extension loaded. |
| 7.5 | done | The manual's "Reading freshness and errors" table (section 13) now has a row for each way Apply can stop, in the words the app uses ("sorare.com isn't open", "The tab needs a reload", "You're signed out of Sorare", "Sorare didn't answer", "That didn't go through", Sorare's own refusal in red) and for the extension gone ("not seen lately", SIGN IN or OFFLINE): what happened and what to do. Each says whether anything was saved: nothing was. Read from `lib/apply.ts` (`cannot`) and `lib/control.ts` (`chainOf`), not from memory. |
| 7.3 | pass, on production | `lib/cards.ts` now steps at 20/35/50/60/75 on the score as the hexagon draws it (rounded), six colours instead of eight, so a 76 to 79 is cyan on the board as it is on Sorare (it was green). `lib/overlayCore.test.ts` holds the band of every whole score from 0 to 100 equal to the overlay's `scoreLevel`, so the two cannot drift. Checked: 573 unit tests, typecheck, lint, the My cards browser tests, CI (#22). On production (2 Oct 16:02, 90 seconds after the merge): /cards draws 293 hexagons, every one in the colour of its band by the new rule (0 mismatches; 147 yellow, 101 lime, 21 green, 18 orange, 6 red; the page was drawing the old colours for 44 of them a minute earlier). No hexagon of yours is above 75, so the cyan band is checked by the unit tests only. |

### Batch 8 · 2 Oct 2026 · started

| Step | Result | What was seen |
|---|---|---|
| 8.1 | pass | `early.choose` counted "the next four rounds" by round number, so a postponed game (its old, low number, played later) took one of the six-hour slots from a round a week off. It now counts by date. A test with a round 5 played on 20 December fails before the change and passes after. Refresh #48 (after the merge, commit 325c45c) ran clean: no warning in the log, `planned` empty (every early plan was fresh), the Sorare step 154 s. No page changes until a round is postponed. |
| 8.2 | kept as a note | Sorare opens about three weeks at a time; a fourth open week gets no plan, by design, until one closes. Nothing to build unless you want a fourth planned. |
| 8.3 | waits for the live look | The rank on a pick list starts from any short text beginning "Select your". Tightening it to Sorare's real slot names needs the real headings, which nobody has read off a live page yet (S7 lists them as unchecked). Step 0.2 asks you whether #1 to #3 show on a "Select your …" list; if one does not, the exact heading text is what is wanted. |
| 8.4 | answered: not possible | Futbol Fantasy's round page sends no `ETag` and no `Last-Modified`, and `Cache-Control: no-cache, private` with `max-age=0` (two `HEAD` requests, four seconds apart). Nothing to ask conditionally; the reads stay as throttled as they are. Recorded as Q4 in [futbolfantasy.md](futbolfantasy.md). |

### Batch 9 · 3 Oct 2026 · release 0.3.2 merged; the live look waits for your Reload

PR #30, merged 3 Oct: CI #117 green (frontend 36 s, backend 55 s, 175 browser tests), Vercel deployed, refresh #53 started by hand on the merge commit
(`success`, about five minutes). Each new test was seen to fail for the right reason before the change (the reader returned `{}`, Celta's key did not match,
the plan was asked without a week); the two new browser tests fail on the old drawer.

| Step | Result | What was seen |
|---|---|---|
| 9.1 live FF reads | **done, seen live 4 Oct** | `ffPlayersOf` ignores case; the test uses text copied from the real page. Checked by hand on the real page of match 22493 before the change: 0 of 45 players; after, 45, and Oblak (player 1826) reads 0.95 as the app says. **Live, after your Reload (Control: v0.3.2), round 8's compose page, 01:27 Madrid:** the panel says "FF live just now (01:27)", and ten of the 11 tiles take their start chance from Futbol Fantasy ("He starts 95% of the time (FF)": 95, 95, 95, 95, 95, 95, 20, 5, 5, 70%); the eleventh is Sofix's (11%). |
| 9.2 the tab's week | **done, seen live 4 Oct** | The tab asks for the week the address names; the worker keeps one plan per week; the app answers "Sofix holds nothing on this gameweek." in words for a week it does not hold (the tab used to read that silence as "not reachable"). **Live:** the Sofix tab says "YOUR GAMEWEEK 21 · 2734 xScore · 9 lineups · reward chance 88% · essence expected ≈568 · cards used 66 of 98". |
| 9.3 Celta | **done, seen live 4 Oct** | One alias, and a test holding all 20 LaLiga club names Sorare uses. **Live:** all 11 tiles of round 8's goalkeepers show a difficulty (48, 91, 43, 53, 55, 28, 78, 55, 55, 53, 68) and none says "No odds". |
| 9.4 the "comes on" score | **done, seen live 4 Oct** | Refresh #53 wrote `on` for all 84 GW21 players (read-only `SELECT`): Soria 42.0, Oblak 42.0, Altay 40.3, beside the old `bench` (0.8, 0.8, 7.0), which stays for older payloads. The backtest ([xscore.md](xscore.md) P7): no candidate was clearly closer than today's substitute score on 712 appearances, so the number is unchanged; the panel's tab is "Comes on". **Live:** on a goalkeeper with a 20% chance of starting the panel's two tabs are "Starts" (42 if he starts, 20% START · FF) and "Comes on" (42 if he comes on, 1% COMES ON). |
| 9.5 the opponent, keepers | **researched; waits for your call** | 637 starts by 20 keepers. The strongest sides lower a keeper's score by 4 to 6 points; today's number is 4.0 too high against them; a better number (the keepers' average plus 35% of the game's effect plus his own level) is closer than today's by 31 points squared [-49, -14] over all starts, but it flattens keepers (Oblak 62 → 51, Dituro 35 → 49). Ship, wait, or leave as it is: [xscore.md](xscore.md) P8, "Results, keepers". Research script: `backend/reports/experiments/keeper_opponent.py`. |

**Done 4 Oct 2026:** you pressed Reload (Control says v0.3.2), and the four checks that were left were made on round 8's compose page in your Chrome, read only
(no Sorare button pressed): the panel says "FF live just now" (C19), the Sofix tab says "Your gameweek 21" (R26), every tile shows a difficulty instead of "No odds",
and the panel's second tab reads "Comes on" with a score of 42.

### Batch 10 · 4 Oct 2026 · 10.1 to 10.4 done (10.2c waits for 10.5) (the plan is merged; PR #34)

Your "push everything, make the app up to date, then start with the plan" of 3 Oct night. Before it: PR #34 (the ten upgrades) and PR #35
(your two unpushed lineups commits, with the one test their redesign broke: the visible "Read N min ago" line became an info icon's card)
were merged, your main folder was fast-forwarded to `main`, and production serves the new Lineups.

| Step | Result | What was seen |
|---|---|---|
| 10.1 the data | **done** | `app.jobs.export_games` (resumable, two keyless questions a game, pages of 35: 50 is over the limit) read **449 played LaLiga games since 1 Aug 2025, 29,094 player rows, 9,878 starts, 28,958 with Sorare's projection and grade, in about an hour, none failed**; `app.sorare.gamedata` joined each to the football model's forecast, football-data.co.uk's shots, cards and over/under prices and both official elevens: 449 of 449 each, no club unmatched. Findings (P9 progress): scoring version 7 in both seasons and the new all-around column in force (95 of 96 stats exact; a keeper's goal conceded is −5, not the picture's −3); an upcoming game lists its players but carries no projection; over/under is already in the odds read; a keeper almost never comes on (4 of 902). 19 tests. |
| 10.2a today's formula on every LaLiga player | **done** | `app.jobs.league_replay` → `backend/data/audit/replay_league.json` (numbers only). The tile's "if he starts" is within ±7 on **30%** of 9,878 starts (miss 14.5), "if he comes on" within ±7 on **60%** of 4,264 appearances (miss 7.9); Sorare's own projection is within ±7 on 33%, today's number is nearer in 45% of games, and the two are as good as each other (P6 answered on history). The league pair figure is 76% but counts unused players, so it is not the owner's 66%. P8 rerun on 829 starts by 33 keepers: the same conclusions, firmer. 7 tests. |
| 10.2b Futbol Fantasy's chances for every player | **done and checked on production (refreshes #70 and #71, 3 Oct night)** | `app/sorare/ff_chances.py`, and the Sorare step writes it beside the Lineups page. Read-only `SELECT`s after refresh #70 (run by hand on the merged code): `ff_chances` holds **10 matches, 36.8 KB**, each side 22 to 28 players with their chance and 2 to 6 absentees; the run's summary says `chances: written 10`, nothing failed. First version: `atLock` was empty, because round 8 belongs to GW21, not yet the planned week; now each match takes the gameweek its kick-off falls in (from every gameweek of the season in the snapshot), so the reading at the lock is kept from the first run. **Refresh #71** (by hand on the fix, 23:19 to 23:24 UTC): all 10 matches have `gw` = GW21 (`football-9-13-oct-2026`) and an `atLock` reading of 23 to 28 players a home side, `chances: written 10`, nothing failed; each refresh until the lock (Fri 9 Oct 14:00 UTC) replaces it, then it is frozen. 10 tests (both readings, the freezing at the lock and at the kick-off, a later gameweek, none, and that a failure here still publishes the page). |
| 10.3 keepers | **done and checked on production (PR #39, refresh #73 by hand, 4 Oct 12:15 to 12:20 UTC)** | `app/sorare/keeper.py`, fitted and tested by `python -m app.jobs.keeper_fit` (→ `artifacts/keeper_score.json`, `backend/data/audit/keeper_walk_forward.json`). Walk-forward over **738 keeper starts**, 43 gameweeks: the new number's squared miss is **29.4 below today's [−44.6, −13.3]** (typical miss 15.45 against 16.26), it puts the better of two keepers first **54.2%** of the time [51.6, 56.9] against today's **50.1%** (a coin flip) and Sorare's projection's 54.1%, and lands within ±7 on 25.7% (today 25.3%: a start swings between 75 and 35 on the luck of the game). Its chance of a decisive action is honest (said 26.9%, happened 27.0%) and its range holds 79.3% of scores. A keeper's own form and what keepers scored against that club added nothing over the game (P8 confirmed); the football model's raw clean-sheet chance ran 5 points high for keepers (29.7% said, 24.5% happened) and is corrected. 2026/27 alone (138 starts) points the same way but its interval includes zero; the held-out weeks hold no keeper start yet. 35 tests; 849 in all. **Production** (read-only `SELECT`s after the refresh, which succeeded, nothing under `failed`): round 8's keepers now read Soria at Barcelona **45.3** (52 before), Oblak 49.7 (62), Dituro 49.1 (35), Radu and Altay 48.7, Agirrezabala 47.7, Courtois 49.0, Ryan 49.8: the spread of 35 to 62 is now 45 to 50, the Barcelona game lowest of the regular starters; GW20's Oblak (a Scotland game) is untouched at 55.0, so the fallback for a game outside LaLiga works. |
| 10.4 defenders, midfielders, forwards | **done and checked on production (PR #41, refresh #74 by hand, 4 Oct 13:07 to 13:12 UTC; nothing failed)** | `app/sorare/outfield.py`, `scores.py`, `python -m app.jobs.outfield_fit`. Walk-forward over 8,452 starts: squared miss **−42.7 [−53.2, −31.8]** (DEF), **−27.2 [−36.7, −18.0]** (MID), **−30.2 [−39.6, −21.7]** (FWD) against today's; better of two **59.2% / 60.9% / 59.4%** against 54.2% / 57.2% / 55.5%; within ±7 about the same (a forward's 25.2% against 26.6%). 11 tests; 860 in all. **Production** (read-only `SELECT`s): round 8's starts now run 32 to 72 for defenders, 38 to 60 for forwards and 41 to 60 for midfielders (Güler at home to Villarreal 60.4, Mojica at Barcelona 32.3, the lowest); a player whose game is outside LaLiga keeps the old number. |
| 10.6 linked scores and the captain | **done and checked on production (PR #42, refresh #76 by hand, 4 Oct 14:18 to 14:22 UTC; nothing failed, the Sorare step 200 s against 176 s the run before)** | `app/sorare/links.py`, `planner.simulate` and `planner._captain`. Measured on every start: keeper and his defenders **+0.29**, keeper against the other side's forwards **−0.26**, defender and defender +0.16, forward and forward +0.10 (both seasons agree). On 738 lineups of a keeper, two of his defenders and the other side's forward, the real variance of the total miss was 1,469; the independent simulation said 1,306, the linked one 1,458. The captain is the starter (of the best three) that gives the best chance of a reward. 12 tests; 866 in all. **Production:** GW21 carries a plan with a LaLiga lineup at a 37% chance of a reward. |
| 10.5a the panel on Sorare | **done and checked on production (PR #43, refresh #64 by hand, 4 Oct 16:50 to 16:57 UTC; nothing failed).** 74 of your players carry `shape` and 75 `onShape` in the `sorare` read model. Soria for Barcelona: 5.7% chance of a clean sheet or a penalty saved, 75 with one and 44 without, lands between 28 and 62, "Barcelona −4" (the canvas had −8, a placeholder). Extension 0.3.3 waits for your Reload; 34 overlay browser tests green. |
| 10.5b the Players page | **done and checked on production (PR #44, Vercel deploy 4 Oct ~17:40 UTC; no refresh needed, the stat sheets ship with the app).** `/players/david-soria-solis` shows 45 if he starts, 95% to start, the picture (75 · 6% and 44 · 94%, lands between 28 and 62), the sheet with its picker, the dots, his 14 clean sheets of 45 and his next games. The search links to it. |
| 10.5c the Missions page | **built and live (PR #45, Vercel deploy 4 Oct); waits for your Reload of extension 0.3.4 to see data.** `/missions` answers 200 and, with no missions read yet, says to open Sorare's Missions page once with the extension on. Checked on Sorare's real Missions page (read only, 4 Oct): three pickers on the Limited tab (Decisive Picker 200 XP, Interception 2+ and Assist, 50 All-Star Essence each), their fields are what `core.collectMissions` keeps. The ranking is tested on made-up weeks; its first real mission list comes after your Reload. |
| 10.2c the Audit's league figures | **done and live (PR #46, Vercel deploy 4 Oct).** `/audit` leads with the new xScore per position against the old number (GK 54 vs 50, DEF 59 vs 54, MID 61 vs 57, FWD 59 vs 55), week by week (52% to 69%), how close (31% within 7 points; Sorare's projection 33%, the old number 30%), the goalkeepers' chances (27.0% said, 27.0% happened) and who starts, as charts. |
| 10.2c | not started | The Audit shows the league figures and the catalogue's first groups; waits for 10.5's canvas. |

### Housekeeping · 2 Oct 2026

- Your main folder is on `main` at the latest commit. Your old uncommitted drafts are in `git stash list`, named "2 Oct 2026: old drafts of
  work that is now on main"; an older stash ("T7/T8 build, not requested, unfinished") is untouched. `extension/scripts/configure.mjs` was
  run, so the extension's manifest says 0.3.1; Chrome runs 0.3.1 after you press Reload on Sofix in `chrome://extensions`.
- The remote branch `codex/s7-ux-integration-preview` (26 Sep, 188 commits behind `main`) was deleted at your request, with its local copy.
  No remote branch is unmerged now. `codex/s7-overlay` and `codex/ux2-board` exist only inside Codex's own worktrees.

## To start a run

Work through "Next up" from the top, one step at a time, following "How the run works":

1. Look at the calendar first: a dated step due today comes before the next step in order.
2. Ship each step to `main` as AGENTS.md "Shipping" says, write the Results and update "Next up".
3. Stop only at a **Stop**, or for money, credentials, a destructive action, a migration or a choice that is not settled.

Ligue 1, 22 October 2026: full 18-club FDR board and independently validated FDR-based xScore, with automatic current-squad coverage. Frozen 305 completed-match holdout passed both comparators; owner-approved source exceptions and release proof: [Ligue 1 plan](ligue-1-fdr-xscore.md).

**Squads, build your own team, 13 December 2026:** built as Squads' My team (leagues and Champion), from the canvas and your comments; docs/user_manual.md "Team: My team". Serie A for Champion arrives with the first nightly League history run after the push.
