"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ARCADE_BENCH_VERSION, ARCADE_EXTENSION_VERSION, ARCADE_NATION_VERSION, ARCADE_PLAN_VERSION, chanceOf, currentGames, gamesOf, keepArcade, lastArcade, sideIn, newerChances, outlookOf, pruneArcadeStorage, readArcade, setEnded, readArcadeBench, readArcadeExtras, usableArcade, walkArcade, loadArcadeSaved,
  type Arcade, type ArcadeBench, type ArcadeChances, type ArcadeExtras, type ArcadeLaLiga, type ArcadeLineup, type ArcadeRead, type ArcadeStep, type ArcadeWalk, type KeptArcade,
} from "../../lib/arcade";
import { readCopy, shareCopy } from "../../lib/chromeCopy";
import type { ArcadeRecords } from "../../lib/arcadeRecords";
import type { ArcadeAudit as AuditData, ChanceCheck } from "../../lib/arcadeLog";
import ArcadeAudit from "./ArcadeAudit";
import type { Outlook } from "../../lib/arcadePlan";
import { matchFixture, settleKickoffs, withClubs, type Club, type FdrFixture } from "../../lib/arcadeFdr";
import ArcadeLive, { SCORES_EVENT } from "./ArcadeLive";
import ArcadeCards from "./ArcadeCards";
import ArcadeAction from "./ArcadeAction";
import { FdrContext } from "./Fdr";
import ArcadeMissions from "./ArcadeMissions";
import ArcadePacks from "./ArcadePacks";
import ArcadePlanner, { ClimbWaiting, climbStep } from "./ArcadePlanner";
import ArcadeBatch from "./ArcadeBatch";
import SegmentedControl from "../SegmentedControl";
import { ARCADE_ELEVENS_VERSION, readArcadeElevens, type ArcadeElevens } from "../../lib/arcadeElevens";

/** Arcade views share their board readings; the last view chosen is remembered in this browser. */
type View = "play" | "packs" | "players" | "batch" | "audit";
const VIEWS: { value: View; label: string }[] = [{ value: "play", label: "Play now" }, { value: "packs", label: "Missions & packs" }, { value: "players", label: "Players" }, { value: "batch", label: "Batch" }, { value: "audit", label: "Audit" }];
const VIEW_KEY = "sofix-arcade-view";

/** A board copy older than this is marked as of its read time, and its games take Sofix's board times (step 4). */
const OLD_MS = 6 * 3_600_000;
/** The least time between two reads when you come back to the tab. */
const REREAD_MS = 3 * 60_000;
/** The board your Chrome read, kept on the dev server for a browser without the extension (lib/chromeCopy.ts). */
const COPY = "sofix-arcade-last";

const madrid = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/Madrid", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
const count = (value: number | null) => (value === null ? "—" : value.toLocaleString("en-GB"));
const WHY: Record<Exclude<ArcadeRead["state"], "ok" | "outdated" | "failed">, string> = {
  "no-extension": "This browser can't reach the Sofix extension. Open Arcade in the Chrome that has it.",
  "chrome-copy": "Copied from Arcade in your Chrome, which has the extension; it updates each time Arcade reads there.",
  "no-tab": "Open sorare.com in a tab of this Chrome, signed in, then read again.",
  "signed-out": "Sorare says no one is signed in on the open tab. Sign in there, then read again.",
  unreadable: "Sorare answered in a shape Sofix does not know yet, so nothing is shown rather than a wrong number.",
  "no-set": "No Arcade set is running on Sorare right now. The next one shows here as soon as Sorare opens it.",
};

function StepRow({ step, current }: { step: ArcadeStep; current: boolean }) {
  const lineups = step.lineups;
  const done = step.state === "CLAIMED" || step.state === "CLAIMABLE";
  return (
    <li className={`arc-step${current ? " is-current" : ""}${done ? " is-done" : ""}`} data-state={step.state} aria-current={current ? "step" : undefined}>
      <span className="arc-level">{done ? "✓" : step.number}</span>
      <strong>{step.target.toLocaleString("en-GB")} pts{step.originalTarget !== null && step.originalTarget !== step.target ? <s> {step.originalTarget}</s> : null}</strong>
      <span className="arc-reward">{step.rewards.length ? step.rewards.join(" + ") : "no reward"}</span>
      {current && lineups ? (
        <span className="arc-lives">
          <span aria-hidden="true">{"●".repeat(lineups.remaining)}{"○".repeat(Math.max(0, lineups.max - lineups.remaining))}</span> {lineups.remaining} of {lineups.max} lineups left{lineups.pending ? ` · ${lineups.pending} waiting` : ""}
        </span>
      ) : null}
    </li>
  );
}

const WALKED: Record<string, string> = {
  busy: "Sofix is already reading Sorare in another tab; try again in a minute.",
  "signed-out": "Sorare says no one is signed in. Sign in on sorare.com, then read again.",
  "no-page": "Sorare's Arcade lineup page did not open; nothing was read.",
  hidden: "Sorare's page stayed in the background and loaded nothing; keep Chrome in front and read again.",
  partial: "Sorare's page took too long; what it showed was saved.",
  "no-answer": "The extension did not answer.",
  error: "Reading Sorare's page failed; nothing more was saved.",
};

function Loaded({ arcade: board, old, fresh, unread, laliga, fdr, clubs, onReload, busy }: { arcade: Arcade; old: boolean; fresh: boolean; unread: string[]; laliga: ArcadeLaLiga; fdr: FdrFixture[]; clubs: Map<string, Club>; onReload: () => void; busy: boolean }) {
  // Games Sorare has not timed take the board's kick-off, else stay "Date TBC" and out of every timed plan (plans/arcade-trust.md step 2).
  // Games of an earlier day leave every view; today's finished ones stay for the missions' picks (step 3). Worked out once per read.
  const allGames = useMemo(() => (board.games ? currentGames(withClubs(settleKickoffs(board.games, fdr, old), clubs), Date.now()) : null), [board.games, fdr, old, clubs]);
  // Clubs as Sofix names them, with their crest where Sorare has none (step 13: "RCD Espanyol de Barcelona" is Espanyol).
  const cards = useMemo(() => board.cards.map((c) => {
    const club = c.teamSlug ? clubs.get(c.teamSlug) : undefined;
    return club ? { ...c, team: club.name, teamPicture: c.teamPicture ?? club.crest } : c;
  }), [board.cards, clubs]);
  const arcade = useMemo(() => ({ ...board, cards, games: allGames?.filter((g) => !g.tbc) ?? null }), [board, cards, allGames]);
  // Each game of a league with a Sofix board, matched to the board's fixture (kick-off and clubs).
  const boards = useMemo(() => new Map((arcade.games ?? []).flatMap((g) => { const f = matchFixture(g, fdr); return f ? [[g.id, f] as const] : []; })), [arcade.games, fdr]);
  // The same step as the plan everywhere on the page (header, captain bonus, start % read), never Sorare's raw step.
  const current = arcade.board?.current == null ? null : climbStep(arcade);
  const [showRead, setShowRead] = useState(false);
  const [chances, setChances] = useState<ArcadeChances | null>(null);
  const [walking, setWalking] = useState(false);
  const [walked, setWalked] = useState<ArcadeWalk | null>(null);
  const gameIds = useMemo(() => {
    return (arcade.games ?? []).filter((g) => arcade.cards.some((c) => sideIn(c, g) !== null)).map((g) => g.id);
  }, [arcade]);
  const players = useMemo(() => [...new Set(arcade.cards.map((c) => c.player))].sort(), [arcade.cards]);
  const [records, setRecords] = useState<ArcadeRecords | null>(null);
  const [check, setCheck] = useState<ChanceCheck | null>(null);
  const [audit, setAudit] = useState<AuditData | null | "reading">("reading");
  const [bench, setBench] = useState<ArcadeBench | "reading" | null>(null);
  const [elevens, setElevens] = useState<ArcadeElevens | null>(null);
  const benchStep = arcade.board?.steps.find((s) => s.number === climbStep(arcade)) ?? null;
  const refresh = useCallback(async (force = false) => {
    setBench("reading");
    const [{ chances: saved, records: ranked, check: checked, audit: audited }, read] = await Promise.all([
      loadArcadeSaved(gameIds, players, arcade.set.slug),
      benchStep ? readArcadeBench(benchStep.id, arcade.set.end, force) : null,
      readArcadeElevens(arcade.games ?? [], arcade.cards, force).then(setElevens),
    ]);
    setChances(read && Object.keys(read.chances).length ? newerChances(saved, read.chances) : saved);
    if (ranked) setRecords(ranked);
    if (checked) setCheck(checked);
    setAudit((was) => audited ?? (was === "reading" ? null : was));
    setBench(read);
  }, [gameIds, players, benchStep, arcade.set.end, arcade.set.slug, arcade.games, arcade.cards]);
  // Once per read, never on a timer; after the refresh button, past the saved copies too.
  const forced = useRef(false);
  useEffect(() => { void refresh(forced.current); forced.current = false; }, [refresh]);
  // One round button (canvas, 7 Dec 2026): the board and cards, then start % and confirmed elevens, and your lineups' scores.
  const benchRead = !!bench && bench !== "reading" && bench.state === "ok";
  const refreshAll = () => { forced.current = true; onReload(); window.dispatchEvent(new Event(SCORES_EVENT)); };
  const [extras, setExtras] = useState<ArcadeExtras | null | "reading">("reading");
  useEffect(() => { void readArcadeExtras(arcade).then(setExtras); }, [arcade]); // once per read
  // Saved data of ended sets and stale reads leave this browser once per set (9 Nov 2026: localStorage was full).
  useEffect(() => { try { pruneArcadeStorage(localStorage, arcade.set.slug, Date.now()); } catch { /* Storage blocked: nothing saved to clean. */ } }, [arcade.set.slug]);
  const ready = extras === "reading" ? null : extras;
  const [view, setView] = useState<View>(() => { try { return (VIEWS.find((v) => v.value === localStorage.getItem(VIEW_KEY))?.value) ?? "play"; } catch { return "play"; } });
  const pick = (next: View) => { setView(next); try { localStorage.setItem(VIEW_KEY, next); } catch { /* blocked: not remembered */ } };
  // Every card's outlook in each of its club's games, by game.
  const cardOutlooks = useMemo(() => {
    const out = new Map<string, Outlook[]>();
    for (const game of allGames ?? []) {
      const list = arcade.cards.filter((c) => sideIn(c, game) !== null).map((c) => outlookOf(c, game, ready, chances, laliga, elevens?.chances, records));
      if (list.length) out.set(game.id, list);
    }
    return out;
  }, [allGames, arcade.cards, ready, chances, laliga, elevens, records]);
  // Every plan works from timed games only; a "Date TBC" game shows on its cards, never in a window.
  const outlooks = useMemo(() => new Map([...cardOutlooks].filter(([id]) => !allGames?.find((g) => g.id === id)?.tbc)), [cardOutlooks, allGames]);
  // The plan and the mission picks are worked out once the start % read is done, not again for every answer on the way.
  const [planOutlooks, setPlanOutlooks] = useState<Map<string, Outlook[]> | null>(null);
  // Your lineups as Your lineups on Sorare last read them (every 2 minutes while one plays): the climb re-decides insurance on them (step O).
  const [liveEntered, setLiveEntered] = useState<{ at: number; steps: Map<string, ArcadeLineup[]> } | null>(null);
  useEffect(() => { if (elevens || (bench !== "reading" && (bench !== null || !benchStep))) setPlanOutlooks(outlooks); }, [outlooks, bench, benchStep, elevens]);
  const captainBonus = arcade.board?.steps.find((s) => s.number === current)?.captain ?? arcade.board?.steps[0]?.captain ?? 0;
  const step = arcade.board?.steps.find((s) => s.number === current) ?? arcade.board?.steps[0] ?? null;
  const read = async () => {
    setShowRead(true);
    if (!arcade.board?.config || !step) return;
    setWalking(true);
    setWalked(null);
    const answer = await walkArcade(arcade.board.config, step.id);
    setWalked(answer);
    await refresh();
    setWalking(false);
  };
  const withChance = arcade.cards.filter((c) => (arcade.games ? gamesOf(c, arcade.games) : []).some((g) => chanceOf(elevens?.chances ?? null, g.id, c.player) ?? chanceOf(chances, g.id, c.player))).length;
  return (
    <FdrContext.Provider value={boards}>
      <header className="arc-hero">
        <div className="arc-hero-top">
          <div className="arc-hero-title">
            {/* The set's end leads (owner, 10 Nov 2026: the end date is important). */}
            <p className="arc-ends">{arcade.set.name} · {setEnded(arcade) ? "ended" : "ends"} {madrid(arcade.set.end)}</p>
            <h1>{current === null ? "No step started" : `Step ${current}`}{step && current !== null ? <span> · {step.target.toLocaleString("en-GB")}</span> : null}</h1>
          </div>
          <div className="arc-hero-side">
            <dl className="arc-wallet">
              {step?.lineups && current !== null ? (
                <div><dt>Lives</dt><dd className="arc-lives-dots" aria-label={`${step.lineups.remaining} of ${step.lineups.max}`}>{Array.from({ length: step.lineups.max }, (_, i) => <i key={i} className={i < step.lineups!.remaining ? "is-on" : undefined} />)}</dd></div>
              ) : null}
              <div><dt>Gems</dt><dd>{count(arcade.gems)}</dd></div>
              <div><dt>Essence</dt><dd>{count(arcade.essence)}</dd></div>
              <div><dt title={`${arcade.set.name} commons`}>Commons</dt><dd>{arcade.cards.length.toLocaleString("en-GB")}{arcade.cardsCut ? "+" : ""}</dd></div>
            </dl>
            <div className="arc-actions" role="group" aria-label="Refresh Arcade data">
              {/* Start % never read here yet: reading them opens Sorare's page, so that stays its own button. */}
              {benchRead || !benchStep ? null : <ArcadeAction label="Read Arcade's start % (opens Sorare's page)" kind="start" busy={walking || bench === "reading"} onClick={() => void read()} />}
              <button type="button" className="arc-action arc-read-info" aria-label="Start percentage read details" title="Start percentage read details" aria-expanded={showRead} aria-controls="arc-start-details" onClick={() => setShowRead(!showRead)}>i</button>
              <button type="button" className={`arc-action arc-refresh${busy || bench === "reading" ? " is-reading" : ""}`} aria-label="Refresh board, cards, start % and scores" title="Refresh board, cards, start % and scores" aria-busy={busy || bench === "reading"} onClick={refreshAll}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></svg>
              </button>
            </div>
          </div>
        </div>
        {/* The tower in the plan shows the steps once predictions are read; until then, the plain ladder. */}
        {arcade.board ? (ready ? null : 
          <ol className="arc-steps" aria-label="Your board">
            {arcade.board.steps.map((s) => <StepRow key={s.id} step={s} current={s.number === current} />)}
          </ol>
        ) : <p className="arc-note">Sorare has no set board for this account yet.</p>}
      </header>
      <section id="arc-start-details" className="arc-read" aria-label="Sorare's start %" hidden={!showRead}>
        <p>
          {arcade.games === null ? "Sorare did not give the board's games, so start % cannot be matched to cards."
            : chances === null ? "Saved start % could not be read."
            : `Sorare's start % for ${withChance.toLocaleString("en-GB")} of ${arcade.cards.length.toLocaleString("en-GB")} cards, across ${arcade.games.length} games before the set ends.`}
        </p>
        {elevens?.games.length ? <p className="arc-read-note">Confirmed lineups for {elevens.games.length} game{elevens.games.length === 1 ? "" : "s"}: starters 100%, non-starters 0%.</p> : null}
        {elevens?.state === "ok" && elevens.checked > 0 && !elevens.games.length && !elevens.unread.length ? <p className="arc-read-note">No confirmed lineups returned for the next games yet.</p> : null}
        {elevens?.state === "outdated" ? <p className="arc-read-note" role="status">Confirmed lineups need extension {ARCADE_ELEVENS_VERSION}: reload Sofix on chrome://extensions.</p>
          : elevens?.state === "no-extension" ? <p className="arc-read-note" role="status">The extension could not be reached for confirmed lineups. The last valid reading is kept.</p>
          : elevens?.unread.length ? <p className="arc-read-note" role="status">Confirmed lineups could not be read for {elevens.unread.length} game{elevens.unread.length === 1 ? "" : "s"}. The last valid reading is kept.</p> : null}
        {bench === "reading" ? <p className="arc-read-note" role="status">Reading Sorare&apos;s start % from your Sorare tab, every day to the set&apos;s end…</p>
          : bench && bench.state === "ok" ? <p className="arc-read-note">Read from your Sorare tab at {new Date(bench.at).toLocaleTimeString("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit" })}; nothing opened.</p>
          : bench && bench.state === "outdated" ? <p className="arc-read-note">Start % without opening a page needs extension {ARCADE_BENCH_VERSION}: reload it on chrome://extensions.</p>
          : bench && bench.state === "refused" ? <p className="arc-read-note" role="status">Sorare refused the start-percentage read. The last saved percentages remain visible.</p> : null}
        {walking ? <p className="arc-read-note">Sorare&apos;s Arcade lineup page opens in a tab for about a minute, then closes. Nothing is picked or saved on Sorare.</p> : null}
        {walked ? (
          <p className="arc-read-note" role="status">
            {walked.state === "ok" ? `Read ${walked.players ?? 0} players in ${walked.games ?? 0} games.` : WALKED[walked.state] ?? `Stopped: ${walked.state}.`}
          </p>
        ) : null}
      </section>
      {unread.length ? <p className="arc-note is-warn" role="status">Not read this time: {unread.join(", ")}.</p> : null}
      {arcade.cards.length && arcade.cards.every((c) => c.nation === undefined) ? <p className="arc-note is-warn" role="status">National-team games need extension {ARCADE_NATION_VERSION}: reload it on chrome://extensions.</p> : null}
      <p className="arc-read-state" role="status">
        {extras === "reading" ? "Reading projections, past scores and club bonuses from Sorare…"
          : extras === null ? `Predictions need extension ${ARCADE_PLAN_VERSION}: reload it on chrome://extensions. Until then cards are scored on nothing.`
          : extras.unread.length ? `Not read this time: ${extras.unread.join(", ")}.` : null}
      </p>
      <div className="arc-views"><SegmentedControl<View> label="Arcade view" size="lg" value={view} onChange={pick} options={VIEWS} /></div>
      {/* Every view stays mounted (hidden, not removed), so a switch keeps its reads, picks and page. */}
      <div className="arc-view" hidden={view !== "play"}>
        {ready ? <ArcadeLive arcade={arcade} outlooks={outlooks} captainBonus={captainBonus} fresh={fresh} onRead={setLiveEntered} /> : null}
        {ready && planOutlooks ? <ArcadePlanner key={`${arcade.set.slug}:${arcade.board?.id}`} arcade={arcade} entered={liveEntered} outlooks={planOutlooks} captainBonus={captainBonus} status={ready.status ?? {}} check={check} lastLineup={audit && audit !== "reading" ? audit.postMortem ?? null : null} />
          : arcade.board && extras !== null ? <ClimbWaiting stage={ready ? 1 : 0} steps={arcade.board.steps.length} /> : null}
      </div>
      <div className="arc-view" hidden={view !== "packs"}>
        <ArcadeMissions arcade={arcade} outlooks={outlooks} />
        <ArcadePacks key={`${arcade.owner}:${arcade.set.slug}:${arcade.board?.id}:${arcade.board?.current}`} arcade={arcade} busy={busy} />
      </div>
      <div className="arc-view" hidden={view !== "players"}>
        <ArcadeCards cards={arcade.cards} games={allGames} outlooks={cardOutlooks} status={ready?.status ?? {}} form={ready?.form ?? {}} />
      </div>
      <div className="arc-view" hidden={view !== "audit"}>
        <ArcadeAudit audit={audit} arcade={arcade} />
      </div>
      <div className="arc-view" hidden={view !== "batch"}>
        {view === "batch" && ready && planOutlooks ? <ArcadeBatch key={`${arcade.set.slug}:${arcade.board?.id}`} arcade={arcade} outlooks={planOutlooks} /> : view === "batch" ? <p className="arc-read-state" role="status">Reading batch forecasts.</p> : null}
      </div>
    </FdrContext.Provider>
  );
}

/** Arcade, step 1: everything Sofix can read of your set board, shown as Sorare gives it, so it can be checked against Sorare's screen. */
const whyNot = (read: Exclude<ArcadeRead, { state: "ok" }>) =>
  read.state === "outdated" ? `Arcade needs extension ${ARCADE_EXTENSION_VERSION}; this Chrome has ${read.version}. Reload it on chrome://extensions.`
    : read.state === "failed" ? `Sorare refused part of the read (${read.detail}).`
    : WHY[read.state];

export default function ArcadeView({ laliga, fdr = [], clubs: clubList = [] }: { laliga: ArcadeLaLiga; fdr?: FdrFixture[]; clubs?: [string, Club][] }) {
  const clubs = useMemo(() => new Map(clubList), [clubList]);
  const [read, setRead] = useState<ArcadeRead | null>(null);
  // What is shown: the fresh read, or until then (or when Sorare cannot be read) the last one kept in this browser, with its time.
  const [board, setBoard] = useState<{ arcade: Arcade; unread: string[]; at: number | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const lastRead = useRef(0);
  const load = useCallback(async () => {
    lastRead.current = Date.now();
    setBusy(true);
    const fresh = await readArcade();
    setRead(fresh);
    if (fresh.state === "ok") {
      setBoard({ arcade: fresh.arcade, unread: fresh.unread, at: null });
      keepArcade(fresh.arcade, fresh.unread);
      shareCopy(COPY, { at: Date.now(), arcade: fresh.arcade, unread: fresh.unread });
    } else if (fresh.state === "no-extension") {
      // No extension here (the integrated browser): the last board your Chrome read on this dev server.
      const copy = usableArcade((await readCopy<KeptArcade>(COPY))?.value ?? null);
      if (copy) { setBoard(copy); setRead({ state: "chrome-copy" }); }
    }
    setBusy(false);
  }, []);
  useEffect(() => {
    const last = lastArcade();
    if (last) setBoard(last);
    void load();
  }, [load]); // once per visit
  // Back on this tab after opening packs on Sorare (owner, 29 Oct: lineups follow the players you get): read again, at most every
  // REREAD_MS and only while the tab is visible. The read goes to Sorare through the extension; the page itself asks Sofix once.
  useEffect(() => {
    const back = () => { if (document.visibilityState === "visible" && Date.now() - lastRead.current > REREAD_MS) void load(); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [load]);
  const at = board?.at != null ? madrid(new Date(board.at).toISOString()) : null;
  const ended = board ? setEnded(board.arcade) : false;
  // A copy read hours ago: its games take Sofix's board times, and the page says what is as of then (plans/arcade-trust.md step 4).
  const old = useMemo(() => board?.at != null && Date.now() - board.at > OLD_MS, [board]);

  return (
    <main className="arc-main" aria-busy={busy}>
      {board ? (
        <>
          {ended ? (
            <p className="arc-note" role="status">
              {board.arcade.set.name} has ended: your last board{at ? `, as read ${at}` : ""}. {read === null ? "Asking Sorare for the next set…" : read.state === "no-set" ? "The next set shows here as soon as Sorare opens it." : read.state === "ok" ? null : whyNot(read)}
            </p>
          ) : at && read && read.state !== "ok" && read.state !== "chrome-copy" ? (
            // Only a read that failed is worth a line; "as read at…" and "copied from your Chrome" said nothing to act on (owner, 10 Nov 2026).
            <p className="arc-note is-warn" role="status">Your board as read {at}. {whyNot(read)}</p>
          ) : null}
          {!ended && !at && read && read.state !== "ok" ? <p className="arc-note is-warn" role="status">{whyNot(read)} Showing the last successful read.</p> : null}
          {!ended && old && read?.state === "chrome-copy" ? (
            <p className="arc-note is-warn" role="status">Board, lives and lineups as read {at} in your Chrome; start %, forecasts and kick-offs are today&apos;s. Open Arcade there to read it again.</p>
          ) : null}
          <Loaded arcade={board.arcade} old={old} fresh={board.at === null} unread={board.unread} laliga={laliga} fdr={fdr} clubs={clubs} onReload={() => void load()} busy={busy} />
        </>
      ) : (
        <section className="arc-empty" role="status">
          <h1>Arcade</h1>
          <p>{read === null ? "Reading your board from Sorare…" : read.state === "ok" ? null : whyNot(read)}</p>
        </section>
      )}
      {!board ? <div className="arc-actions" role="group" aria-label="Refresh Arcade data"><ArcadeAction label="Refresh board and cards" kind="board" onClick={() => void load()} busy={busy} /></div> : null}
    </main>
  );
}
