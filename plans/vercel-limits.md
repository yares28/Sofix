# Vercel Hobby limits: how close the account is, and what to cut first (8 Dec 2026)

Read-only research. Sources: Vercel's docs (read 8 Dec 2026: [plans/hobby](https://vercel.com/docs/plans/hobby),
[limits](https://vercel.com/docs/limits), [functions/usage-and-pricing](https://vercel.com/docs/functions/usage-and-pricing),
[pricing](https://vercel.com/docs/pricing)), the dashboard's Usage page in the owner's Chrome, the usage API (30 days by day)
and the request-logs API (last hour, 13:00-14:00 UTC+1). Related: [cacheable-pages.md](cacheable-pages.md) (pages served from the CDN).

## Answer

**Not over today, but at risk.** Fluid Active CPU is **2 h 40 m of 4 h (67%)** for the 30 days to 8 Dec, whole account. On the
pace of the last 17 days it settles near **3 h 20 m**, about 40 minutes under the line: a stretch 20% busier than now (Arcade
weeks, a run of pushes, a long sorare.com session) crosses it. Every other Hobby allowance is far below its limit.

## The limits that can stop the account

The Hobby plan has **no billing cycle**: each limit counts the **last 30 days**, so a day's use stops counting 30 days later
(dashboard Usage page, 8 Dec). It does not reset on the 1st.

| Allowance (Hobby) | Limit | Account, 30 days to 8 Dec | Share |
|---|---|---|---|
| **Fluid Active CPU** | 4 h | **2 h 40 m** | **67%** |
| Fluid Provisioned Memory | 360 GB-h | 12.3 GB-h | 3% |
| Function invocations | 1,000,000 | 60.5K | 6% |
| CDN requests | 1,000,000 | 116K | 12% |
| Fast Data Transfer | 100 GB | 5.7 GB | 6% |
| Fast Origin Transfer | 10 GB | 0.82 GB | 8% |
| ISR reads / writes (Runtime Cache) | 1M / 200K | 57.2K / 51 | 6% / 0% |
| Image transformations / cache reads / writes | 5,000 / 300K / 100K | 59 / 1.8K / 371 | ~1% |
| Web Analytics events | 50,000 | 227 | 0% |
| Speed Insights events | 10,000 | 109 | 1% |
| Edge Middleware invocations | not stated for Hobby | 0 | |
| Deployments per day (rate limit, blocks deploys only) | 100 a day, 60 in 5 min, 1 build at a time | a busy day ~30 | |
| Function size / duration | 2 GB, 1 vCPU; 300 s max | | |

What happens when an allowance runs out (Vercel's words, functions/usage-and-pricing and plans/hobby):

- The **whole Hobby team is paused**: "all new and existing deployments will be paused" and answer `503 DEPLOYMENT_PAUSED`. That
  is Sofix, upv-cal, trakzi and folio2 together.
- The plan page says "you will have to wait until 30 days have passed before you can use the feature again"; the functions page
  adds that "a paused Hobby team doesn't resume on its own when that period ends". The ways back it names are **Contact Support**
  or **moving the projects to a paid Pro team**. Neither is free and certain, so the only safe course is never to reach 4 h.
- No warning threshold or email is documented. `node scripts/check.mjs --live` is the only early warning, and the Usage page.
- Deploy limits (100 a day) only refuse new deploys for a day; they do not pause anything.

## How Active CPU is counted, and why the `--live` line overstates it

Active CPU counts only the time code runs: "not during I/O operations (database queries...)", "pauses billing when your code is
waiting for external services". Provisioned Memory (GB-h) counts the whole instance lifetime, waits included.

`check.mjs --live`'s "Sofix last hour" line sums each call's **duration** (wall time). For Sofix the two differ about 8 to 1:
over 30 days ~50K Sofix calls used ~1 h 50 m of Active CPU (70% of 2 h 40 m), about **130 ms of CPU per call**, while the last
hour's calls averaged **1 s** of duration. So "131 s of
function time" in an hour is roughly 15-20 s of Active CPU. The line is still a fair alarm for *how much is called*; it is not
the CPU figure, and the route at its top is not necessarily the CPU cost.

## Current use

By day (usage API, whole account): ~600-1,300 function calls a day until 18 Nov, **2,300-3,300 a day since 20 Nov**;
Provisioned Memory 0.26-0.41 GB-h a day before, **0.23-0.88 (average 0.51) since 21 Nov**. Sofix ran 59-89% of the account's
function time on each day (75% on 7 Dec). Active CPU per GB-h over the 30 days: 2 h 40 m / 12.3 GB-h = 13 min, so the recent
0.51 GB-h a day is ~6.7 min of CPU a day, 3 h 20 m over 30 days (an estimate: CPU and memory need not move together).

Last hour (8 Dec, 130 calls, 131 s of duration):

| Route | Calls | Duration | Average | What it does on the server |
|---|---|---|---|---|
| POST /api/ext/chances | 34 | 71 s | 2.1 s (max 13 s) | per game: one Neon upsert, then one R2 PUT, one after another; `revalidateTag`; read `plan_watch` (762 B); GitHub only on news. **Almost all waiting**: little CPU |
| POST /api/ext/overlay | 27 | 20 s | 0.75 s | reads and parses ~10 MB of cached JSON per call (sorare 2 MB, 7 grids incl. the ALL board ~2.4 MB, 6 league markets up to 1.6 MB each; `missions_pool` 2.4 MB when the dock asks), then works out every card. **The CPU-heaviest extension call** |
| GET / | 5 | 13 s | 2.5 s | full server render (cacheable-pages P3) |
| POST /api/revalidate | 3 | 8 s | 2.7 s | tags, then `recordQuietly()` reads the missions log after each publish |
| POST /api/ext/checkin | 8 | 8 s | 0.95 s | 6 of them within 30 s at 12:56-12:57: extension reloads (`onInstalled` checks in with `force`) |
| POST /api/ext/arcade, near-lock, refresh, my-week, stat-charts, /stats | 10 | 10 s | | |
| 20 GET page loads at 13:18 (deploy screenshot of 5cb9f25) | 20+ | 1 s | 15-25 ms | already cheap |

The chances calls came in two bursts: **21 calls in 3 s at 13:11:56** (the dock's Arcade run, right after `/api/ext/arcade`) and
12 in 45 s at 12:57 (a Sorare page scrolled). Every Sorare GraphQL answer that carries start chances becomes its own POST.

### Active CPU per route, measured (Observability → Functions, the 12 hours to 14:30 on 8 Dec; Hobby shows no more than 12 h)

| Route | Calls | Active CPU | Per call |
|---|---|---|---|
| POST /api/revalidate | 28 | **20 s** | 0.7 s: `recordQuietly()` writes today's missions log after every publish (parses `sorare` 2 MB and `missions_pool` 2.4 MB, plans every mission three ways per rarity) |
| POST /api/ext/overlay | 27 | **13 s** | 0.5 s |
| GET / | 5 | 7 s | 1.4 s |
| POST /api/ext/chances | 34 | 3 s | 0.09 s: confirms it is waiting, not CPU |
| POST /api/ext/arcade | 1 | 2.6 s | |
| POST /api/ext/checkin | 8 | 2 s | 0.25 s (runs `recordQuietly()` too) |
| every other route and page | ~50 | ~3 s | the deploy screenshot's pages cost 20-240 ms each now |

Function P75 Active CPU 685 ms, CPU throttle P75 9%, cold starts 25%.

Local benchmark of one overlay call on the real blocks (Next's cache emulated as it serves a hit, 8 Dec): 120-170 ms, of which
70-120 ms is parsing 12.5-15.9 MB of cached JSON; with every cached value frozen, no path of the route changes them.

## Causes (extension → route)

| Caller | When it fires | Route |
|---|---|---|
| `bridge.js` `readAnswer` → `content.js` → `background.js` `chances-seen` → `sendChances` | **every** Sorare answer with a start % that this tab has not said in 5 min; no batching, no memory across tabs | /api/ext/chances |
| `background.js` `overlayNumbers` | cards a page shows that are not in `storage.session` (15 min; 3 min for "nothing on him"), in batches of 120, per gameweek/builder/game key | /api/ext/overlay |
| `overlay.js` live poll | every 5 min while a lineup page is visible (`LIVE_POLL_MS`) | /api/ext/overlay |
| `dock.js` | every 2 min while the dock is open (`STALE_MS`) | /api/ext/overlay (`plan`, `missions`) |
| `arcade-watch` alarm | every 5 min; asks the app at most every 10 min (`ARCADE_APP_MS`), only near kick-offs or with a sorare.com tab in front | /api/ext/arcade |
| `checkin` alarm | hourly, sends only on news or every 6 h; **always** on extension install/reload | /api/ext/checkin |
| refresh job publish | each refresh, incl. near-lock checks every 30 min in the last 3 h | /api/revalidate |

## Fixes, ranked by Active CPU saved

Estimates; the per-route Active CPU table (Observability → Functions) did not load in the hidden tab, so step 0 reads it.

| # | Fix | CPU saved (est.) | Also saves | Trade-off for the owner |
|---|---|---|---|---|
| 0 | Read Observability → Functions → Active CPU per route, 7 days, in the dashboard (free on Hobby) and write the top five here | measures 1-5 | | none |
| 1 | **Cacheable pages P1-P4** ([cacheable-pages.md](cacheable-pages.md)): a view comes from the CDN, a render only after a publish | the most: each render is 1-2.5 s of mostly CPU (React render) | invocations, memory | none planned (old links kept) |
| 2 | **Overlay reads one compact block.** The refresh publishes `overlay_index` (per player slug, only the fields `overlayNumbers` draws, all leagues) so a call parses ~1 MB, not ~10 MB, and does not rank every league's market per call. A cheaper first step: keep parsed blocks in the warm instance's memory keyed by R2 version (Fluid reuses instances), after checking that no loader mutates a payload | ~half or more of each overlay call (est. 0.3-0.5 s CPU), ~27 calls an hour while sorare.com is open | memory | none: same numbers; numbers change only when the job publishes, as now |
| 3 | **Batch start chances in `background.js`.** Gather `chances-seen` rows for 3-5 s (flush early at 500 rows or before "Read the round"/"Read Arcade's start %" finish, which already await `chanceSends`), drop rows whose value was sent in the last 5 min from any tab, then one POST. Server: run the per-game upserts and R2 PUTs together (`Promise.all`) and call `revalidateTag` once per batch (already) | small CPU (each call is mostly waiting), but **~90% of chances calls** (21 → 1-2 per burst) and most of their 71 s an hour | invocations, memory, Neon writes, R2 PUTs, page revalidations | none: every reading still reaches the app, at most 5 s later |
| 4 | `/api/revalidate`: the missions log (`recordQuietly()`) after every publish: measured the top route, 0.7 s a publish, ~40 s a day | ~40 s a day | Neon reads | see "Done" below: owner's choice |
| 5 | Check-in on reload only when the version or user changed (drop `force` from `onInstalled`; keep it for a real install) | small | 5-10 calls per release day | the app's "last seen" waits for the hourly alarm after a reload |
| 6 | `check.mjs --live`: read the budget as calls and duration, and say it is not CPU; add Provisioned Memory per day from the usage API as the CPU trend proxy (13 min of CPU per GB-h until re-measured) | 0 | a truthful alarm | none |

Also found (8 Dec, from another session's dev-server log): the `audit` block is 2.2-2.4 MB, over Next's 2 MB cache item, so
neither `cachedBlock` nor `cachedAudit` (`lib/auditData.ts`) stores it: every /audit render downloads it from R2 and parses it
again. Small CPU today (/audit cost 25 ms a call in the 12-hour table: it is rarely opened), so it waits behind the fixes above;
the fix is publishing it in pieces as `sorare` and score records are (`readModelAt`, AGENTS.md "Neon Free").

Not recommended: longer overlay/dock intervals (they would make numbers older on screen: a coverage cut the owner has to approve),
or turning the overlay off on some pages.

## Done on 8 Dec 2026 (committed locally, not pushed)

- **Fix 2, first step:** `/api/ext/overlay` keeps its fourteen parsed reads in the warm instance while the published `sorare` version
  is the same, at most 10 minutes; a failed read is never kept (`route.test.ts`). Saves the parse, 50-80% of a warm call's CPU.
  Numbers on screen change exactly as before: the extension already keeps each answer 15 minutes.
- **Fix 3:** `background.js` sends start chances once per 4 s window, one call for a burst from any tab, and skips a number the app
  got in the last 5 minutes (a failed send is sent again); `saveChances` writes each game in parallel (`extensionBackground.test.ts`).
  Takes effect after the push and `node extension/scripts/configure.mjs` in the main folder (the extension then reloads itself).
- **Fix 6:** `check.mjs --live` names the failure "Sofix function time" and says Active CPU is shown on the Usage page.

- **Fix 4 (owner's yes, 8 Dec):** after a publish the missions log is written at most once an hour, but on every publish while a
  game of the day's candidates kicks off within the hour (the last picks before kick-off are the ones graded) and always for a
  day not yet recorded. Postgres answers the check (`recordAfterPublish`, `lib/missionLog.ts`; the last write's time is
  `read_models` key `missions_recorded`), so a skipped publish parses nothing. Check-ins and your own mission loads still record
  every time. On 8 Dec the check found 10 of the day's candidate games in the next 12 hours, none within the hour.

Cacheable pages (fix 1) remain the largest saving for page views.

## Order

Next: cacheable pages P1 ([cacheable-pages.md](cacheable-pages.md)); the
compact `overlay_index` block (fix 2's second step) only if the overlay still leads the 12-hour table after the keep ships.
Each is measured after shipping with the Observability table above.
