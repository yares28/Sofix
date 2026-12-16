"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { scoreColour } from "../../lib/cards";
import {
  SORTS, choice, customTeam, day, eur, laneKey, ladder, LEAGUES, oppCode, outText, prize, ranked, shortName, shortPrize, TARGETS, tier, within,
  type Out, type Period, periodWeeks, columnsOf, CUPS, type Season, type Settings, type Sort, type SquadClub, type TeamMode, type Tile, type SquadPlayer, type SquadsPage, type SquadSeven, type SquadTeam, type Target,
} from "../../lib/squads";
import { arenaLineup, proLineup, type Measure, type Rules } from "../../lib/squadLineup";
import type { Versus } from "../../lib/squadTeam";
import type { SquadPlayerSummary } from "../../lib/squadPlayers";
import CardArt from "../cards/CardArt";
import SorareImage from "../play/SorareImage";
import FixtureRun from "./FixtureRun";
import SquadCard, { cardPrice, OutPill } from "./SquadCard";
import SquadLineupSheet, { type LineupBar } from "./SquadLineupSheet";
import SquadPlayerSheet from "./SquadPlayerSheet";
import StepCurve from "./StepCurve";
import SegmentedControl from "../SegmentedControl";
import { versus } from "../../lib/venue";

const POSITIONS = [["GK", "Goalkeeper"], ["DEF", "Defenders"], ["MID", "Midfielders"], ["FWD", "Forwards"]] as const;
const PAGE = 12;
const CHART = 200; // px of bar height for the top of the scale

/** €12.34 counted up from 0 after mount, then from the last price; the final value on the server and under reduced motion. */
export function useCents(target: number): number {
  const [value, setValue] = useState(target);
  const was = useRef(0); // a changed team's price counts on from the last one
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { was.current = target; setValue(target); return; }
    let raf = 0;
    const start = performance.now(), from = was.current;
    was.current = target;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / 800);
      setValue(from + (target - from) * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return value;
}

/** The page's address: league, team (one club, or two and the pair), season, budget, target and your cards. */
function href(code: string, club: string | null, s: Settings, season: Season, team: TeamMode = "one", pair?: string, played: Period = "5") {
  const q = new URLSearchParams({ league: code, cover: String(Math.round(s.target * 100)) });
  if (s.budget !== null) q.set("budget", String(s.budget));
  if (s.sort && s.sort !== "best") q.set("sort", s.sort);
  if (team === "two") {
    q.set("team", "two");
    if (pair) q.set("pair", pair);
  } else if (team === "any" || team === "mine") q.set("team", team); // one team a league, or your own: no club in the address
  else if (club) q.set("club", club);
  if (!s.mine) q.set("mine", "0");
  if (season === "start") q.set("season", "start");
  if (played !== "5") q.set("played", played);
  return `/squads?${q}`;
}

export default function SquadsView({ data, settings: initial, people = {}, played: initialPlayed = "5", last }: {
  data: SquadsPage; settings: Settings; people?: Record<string, SquadPlayerSummary>; played?: Period;
  last?: SquadClub | null; // last season's club: undefined until asked for, null when the league keeps no last season
}) {
  const club = data.club!;
  const router = useRouter();
  const [budget, setBudget] = useState(initial.budget);
  const [draft, setDraft] = useState(initial.budget === null ? "" : String(initial.budget));
  const [target, setTarget] = useState<Target>(initial.target);
  const [mine, setMine] = useState(initial.mine);
  const [sort, setSort] = useState<Sort>(initial.sort ?? "best");
  const [page, setPage] = useState(0);
  const [played, setPlayed] = useState<Period>(initialPlayed);
  const settings = useMemo(() => ({ budget, target, mine, sort }), [budget, target, mine, sort]);

  useEffect(() => {
    const pairId = data.tiles.find((t) => t.club === club.club)?.pair?.id;
    const url = href(data.code, club.club, settings, data.season, data.team, pairId, played);
    // last season's games come from the start-of-season block: the server reads it once the address asks for them
    if (played === "last" && last === undefined) router.replace(url, { scroll: false });
    else window.history.replaceState(null, "", url); // shareable, no new render on the server
  }, [data.code, data.tiles, club.club, settings, data.season, data.team, played, last, router]);

  const order = useMemo(() => ranked(data.tiles, settings), [data.tiles, settings]);
  const mineTile = data.tiles.find((t) => t.club === club.club)!;
  const verdict = choice(mineTile, settings);
  const lane = mine ? "owned" : "full";
  // nothing at the target inside the budget: the best coverage below it the budget buys, its own lane on the curve too
  const laneShown = verdict.mode === "short" ? verdict.lane : laneKey(target);
  const proLane = club.pro[laneShown]?.[lane] ?? [];
  const proEntry = within(proLane, budget) ?? proLane[0] ?? null;
  const team = proEntry ? club.teams.find((t) => t.id === proEntry.id) ?? null : null;
  const arenaEntry = within(club.arena[lane], budget) ?? club.arena[lane]?.[0] ?? null;
  const seven = arenaEntry ? club.sevens.find((s) => s.id === arenaEntry.id) ?? null : null;
  const showArena = verdict.mode === "arena" && seven !== null;
  // Q6: swap a card of the Pro team; the page scores the new team as the backend scores its own (customTeam)
  const [swaps, setSwaps] = useState<Record<string, string>>({});
  const [swapAt, setSwapAt] = useState<string | null>(null);
  const baseKey = `${club.club}|${team?.id ?? ""}|${showArena}`;
  const [swapBase, setSwapBase] = useState(baseKey);
  if (swapBase !== baseKey) { setSwapBase(baseKey); setSwaps({}); setSwapAt(null); } // a new team: its own cards again
  const scoring = {
    captain: data.captain, season: data.seasonBonus, firstStep: data.board?.[0]?.target ?? null,
    measure: data.team === "any" ? ("median" as const) : ("best" as const),
  };
  const swapped = !showArena && team !== null && Object.keys(swaps).length > 0;
  const shown: SquadTeam | null = swapped && team
    ? { ...team, ...customTeam(club, team.cards.map((s) => swaps[s] ?? s), scoring), xsReal: [], xsExp: [], ladder: null, proof: null }
    : team;
  const cards = showArena && seven ? [seven.gk, ...seven.outs, ...[seven.gsub, seven.osub].filter((s): s is string => !!s)] : shown?.cards ?? [];
  const setBudgetFrom = (raw: string) => {
    setDraft(raw);
    if (!raw.trim()) { setBudget(null); setPage(0); return; } // empty: no budget
    const n = Math.round(Number(raw));
    if (Number.isFinite(n) && n >= 1 && n <= 5000) { setBudget(n); setPage(0); }
  };

  return (
    <div className="sq-page">
      <form className="sq-filters" aria-label="Filters" onSubmit={(e) => e.preventDefault()}>
        <div className="sq-field">
          <span>Team</span>
          <SegmentedControl label="Team" value={data.team}
            options={[{ value: "one", label: "One club" }, { value: "two", label: "Two clubs" }, { value: "any", label: "Any clubs" }, { value: "mine", label: "My team" }]}
            onChange={(v) => router.push(href(data.code, null, settings, data.season, v as TeamMode))} />
        </div>
        <div className="sq-field">
          <span>Season</span>
          <SegmentedControl label="Season" value={data.season}
            options={[{ value: "now", label: "Now" }, { value: "start", label: "Start of season" }]}
            onChange={(v) => router.push(href(data.code, data.team === "one" ? club.club : null, settings, v as Season, data.team, data.tiles.find((t) => t.club === club.club)?.pair?.id))} />
        </div>
        <label className="sq-field">
          <span>League</span>
          <select name="league" value={data.code} onChange={(e) => router.push(href(e.target.value, null, settings, data.season, data.team))}>
            {LEAGUES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
        </label>
        <label className="sq-field sq-budget">
          <span>Budget</span>
          <span className="sq-euro"><i aria-hidden="true">€</i><input name="budget" autoComplete="off" inputMode="numeric" placeholder="Any" value={draft} onChange={(e) => setBudgetFrom(e.target.value)} aria-label="Budget in euros" /></span>
        </label>
        <div className="sq-field">
          <span id="sq-cover">Five starters in</span>
          <SegmentedControl
            label="Five starters in this share of games"
            value={String(Math.round(target * 100))}
            options={TARGETS.map((t) => ({ value: String(Math.round(t * 100)), label: `${Math.round(t * 100)}%` }))}
            onChange={(v) => { setTarget(TARGETS.find((t) => Math.round(t * 100) === Number(v)) ?? 0.9); setPage(0); }}
          />
        </div>
        <button type="button" role="switch" aria-checked={mine} className="sq-switch" onClick={() => setMine(!mine)}>
          <span aria-hidden="true" /> Count my cards
        </button>
      </form>

      {data.team === "any" ? null : <Picker data={data} order={order} club={club.club} settings={settings} page={page} setPage={setPage} onSort={(v) => { setSort(v); setPage(0); }} />}

      <Hero data={data} club={club} verdict={verdict} team={shown} seven={seven} showArena={showArena} settings={settings} swapped={swapped}
        copy={cards.length ? `/squads?${new URLSearchParams({
          team: "mine", league: data.code, ...(mine ? {} : { mine: "0" }), ...(data.season === "start" ? { season: "start" } : {}),
          name: data.team === "any" ? "Any clubs" : club.club, copy: cards.join(","),
        })}` : null}
        onBudget={(n) => { setBudget(n); setDraft(String(n)); }} />

      {data.season === "start" && club.newcomers.length ? <Newcomers club={club} league={data.name} /> : null}

      <Team club={club} cards={cards} seven={showArena ? seven : null} people={people}
        classic={(showArena ? (mine ? seven?.classicToBuy : seven?.classic) : mine ? shown?.classicToBuy : shown?.classic) ?? null}
        swap={showArena || !shown ? null : {
          at: swapAt, open: setSwapAt, swapped: Object.values(swaps), mine, scoring, team: shown,
          apply: (out, into) => { const base = Object.entries(swaps).find(([, v]) => v === out)?.[0] ?? out; setSwaps({ ...swaps, [base]: into }); setSwapAt(null); },
          undo: swapped ? () => { setSwaps({}); setSwapAt(null); } : null,
        }} />

      <WhoPlayed club={club} cards={cards} period={played} last={last} start={data.season === "start"}
        onPeriod={setPlayed} />

      <Replay key={swapped ? JSON.stringify(swaps) : "published"} data={data} club={club} team={shown} seven={seven} initial={showArena ? "arena" : "pro"} mine={mine} />
    </div>
  );
}

function Picker({ data, order, club, settings, page, setPage, onSort }: {
  data: SquadsPage; order: ReturnType<typeof ranked>; club: string; settings: Settings; page: number; setPage: (n: number) => void;
  onSort: (s: Sort) => void;
}) {
  const pages = Math.max(1, Math.ceil(order.length / PAGE));
  const shown = order.slice(page * PAGE, page * PAGE + PAGE);
  const R = 24, C = 2 * Math.PI * R;
  return (
    <section className="sq-card sq-picker" aria-labelledby="sq-picker-h">
      <div className="sq-picker-head">
        <h2 id="sq-picker-h">{settings.budget === null ? "Clubs" : `Clubs for €${settings.budget}`}</h2>
        <select className="sq-sort" aria-label="Order clubs" value={settings.sort ?? "best"} onChange={(e) => onSort(e.target.value as Sort)}>
          {SORTS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        {pages > 1 ? (
          <nav className="sq-pager" aria-label="Clubs pages">
            <span aria-live="polite">{page + 1} of {pages}</span>
            <button type="button" aria-label="Previous clubs" disabled={page === 0} onClick={() => setPage(page - 1)}>‹</button>
            <button type="button" aria-label="More clubs" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>›</button>
          </nav>
        ) : null}
      </div>
      <ul className="sq-tiles">
        {shown.map(({ tile, choice: c }) => {
          const share = c.mode === "pro" || c.mode === "short" ? c.entry.over / (tile.games || 1) : 0;
          const tone = c.mode === "none" ? "off" : share >= 0.5 ? "good" : share >= 0.3 ? "mid" : "low";
          const games = data.season === "start" || tile.pair ? "rounds" : "games";
          const label = c.mode === "none"
            ? `${tile.club}, ${tile.promoted ? "new to the league, " : ""}${settings.budget === null ? "no team" : `no team inside €${settings.budget}`}${c.cheapest ? `, from ${eur(c.cheapest)}` : ""}`
            : c.mode === "short"
              ? `${tile.club}, ${eur(c.price)}: five starters in ${Math.round(c.entry.cov * 100)}% of ${data.season === "start" ? "last season's rounds" : `the ${games}`}`
              : `${tile.club}, ${eur(c.price)} in ${c.mode === "pro" ? "Pro" : "the Arena"}${c.mode === "pro" ? `, best five over the first step in ${c.entry.over} of ${tile.games} ${games}` : ""}`;
          return (
            <li key={tile.club}>
              <Link href={href(data.code, tile.club, settings, data.season, data.team, tile.pair?.id)} prefetch={false} className="sq-tile" data-tone={tone}
                aria-current={tile.club === club ? "true" : undefined} aria-label={label}>
                <span className="sq-ring">
                  <svg viewBox="0 0 56 56" aria-hidden="true">
                    <circle cx="28" cy="28" r={R} className="track" />
                    <circle cx="28" cy="28" r={R} className="arc" strokeDasharray={`${(C * share).toFixed(1)} ${C.toFixed(1)}`} />
                  </svg>
                  {tile.pair ? <PairCrests tile={tile} size={24} /> : <SorareImage src={tile.crest} width={30} height={30} />}
                </span>
                <span className="sq-tile-text">
                  <span className="sq-tile-top">
                    {tile.pair ? (
                      <span className="sq-tile-name sq-two"><span>{tile.pair.clubs[0]}</span><span>{tile.pair.clubs[1]}</span></span>
                    ) : <span className="sq-tile-name">{tile.club}</span>}
                    {c.mode !== "none" && (settings.sort === "points" || settings.sort === "value") ? (
                      <span className="sq-tile-metric">
                        {settings.sort === "points" ? `${Math.round(c.entry.mean)} pts` : `${(c.entry.mean / Math.max(c.price, 0.01)).toFixed(1)}/€`}
                      </span>
                    ) : null}
                  </span>
                  <span className="sq-tile-price">
                    <b>{c.mode === "none" ? (c.cheapest ? `€${Math.ceil(c.cheapest)}` : "—") : eur(c.price)}</b>
                    <span className="sq-pill" data-mode={c.mode === "none" && tile.promoted ? "new" : c.mode}>
                      {c.mode === "pro" ? "PRO" : c.mode === "arena" ? "ARENA" : c.mode === "short" ? `${Math.round(c.entry.cov * 100)}%` : tile.promoted ? "NEW" : "OVER"}
                    </span>
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Hero({ data, club, verdict, team, seven, showArena, settings, onBudget, swapped, copy }: {
  data: SquadsPage; club: SquadClub; verdict: ReturnType<typeof choice>; team: SquadTeam | null; seven: SquadSeven | null;
  showArena: boolean; settings: Settings; onBudget: (n: number) => void; swapped: boolean; copy: string | null;
}) {
  const n = club.games.length;
  const unit = showArena ? seven : team;
  const price = swapped && team ? (settings.mine ? team.toBuy : team.full) : verdict.mode === "none" ? 0 : verdict.price;
  const shown = useCents(price);
  const members = showArena && seven ? [seven.gk, ...seven.outs, seven.gsub, seven.osub].filter((s): s is string => !!s) : team?.cards ?? [];
  const owned = members.filter((s) => club.players[s]?.owned).length;
  const fives = team ? team.best.filter((v) => v !== null).length : 0;
  const first = data.board?.[0]?.target;
  const start = data.season === "start";
  const two = data.team === "two";
  const any = data.team === "any";
  const games = any ? "matchdays" : start || two ? "rounds" : "games";
  const pairTile = two ? data.tiles.find((t) => t.club === club.club) : undefined;
  const proof = start ? team?.proof ?? null : null;
  return (
    <section className="sq-card sq-hero" aria-labelledby="sq-club">
      <div className="sq-hero-main">
        <div className="sq-club">
          {pairTile ? <PairCrests tile={pairTile} size={40} /> : <SorareImage src={any ? data.logo : club.crest} width={52} height={52} />}
          <div>
            <h1 id="sq-club">{any ? `Any clubs, ${data.name}` : club.club}</h1>
            <p>{any ? `${start ? `picked from ${data.record}, ` : ""}${n} matchdays, any five of each in one lineup`
              : start && two ? `${data.name} · picked from last season, ${new Set(club.rounds).size} rounds, a try for each club`
              : start ? `${data.name} · picked from ${data.record}, ${n} rounds`
              : two ? `${data.name} · ${new Set(club.rounds).size} rounds, a try for each club's game`
              : `${data.name} · ${n} games this season`}</p>
          </div>
          <span className="sq-pill" data-mode={showArena ? "arena" : "pro"}>
            {data.logo ? <SorareImage src={data.logo} width={16} height={16} alt={data.name} /> : showArena ? null : `${data.name.toUpperCase()} `}
            {showArena ? "ARENA" : "PRO"}
          </span>
          {copy ? <Link href={copy} prefetch={false} className="sq-undo tb-copy">Copy to My team</Link> : null}
        </div>
        {verdict.mode === "none" ? (
          <div className="sq-none">
            <p className="sq-price">{settings.budget === null ? "No team to buy" : `No team inside €${settings.budget}`}</p>
            {verdict.cheapest && settings.budget !== null ? (
              <button type="button" className="sq-cta" onClick={() => onBudget(Math.ceil(verdict.cheapest!))}>
                Set €{Math.ceil(verdict.cheapest)}
              </button>
            ) : null}
          </div>
        ) : (
          <div className="sq-price-row">
            <span className="sq-price">€{shown.toFixed(2)}</span>
            <span className="sq-price-side">
              <b>{members.length} cards</b>
              <span>{settings.mine ? "to complete · " : ""}{eur(unit?.full ?? 0)} for all{owned ? <> · <em>you own {owned}</em></> : null}</span>
              {verdict.mode === "short" && !start ? (
                <span className="sq-note">Five starters in {Math.round(settings.target * 100)}% is out of reach: this team gets {Math.round(verdict.entry.cov * 100)}%</span>
              ) : null}
              {start && !data.cardsOut ? <span className="sq-note">This season&apos;s cards are not out yet: last season&apos;s prices</span> : null}
            </span>
          </div>
        )}
        {two && data.alone?.length ? <Alone tiles={data.alone} settings={settings} /> : null}
        {team ? (
          <dl className="sq-stats">
            <div><dt>{games} with five starters</dt><dd>{two ? `${Math.round(team.cov * new Set(club.rounds).size)} of ${new Set(club.rounds).size}` : `${fives} of ${n}`}</dd></div>
            <div><dt>a {any ? "matchday" : start || two ? "round" : "game"}, {any ? "median" : "best"} five</dt><dd>{Math.round(team.mean)}</dd></div>
            {first && !proof ? <div><dt>over {first}</dt><dd className="good">{team.over} of {two ? new Set(club.rounds).size : n}</dd></div> : null}
            {proof && proof.games ? (
              <div className="sq-proof"><dt>bought like this, this season</dt><dd>{Math.round(proof.mean ?? 0)} a game · {proof.five} of {proof.games} with five</dd></div>
            ) : null}
          </dl>
        ) : null}
        {club.clubs ? club.clubs.map((c) => <FixtureRun key={c.club} run={c.run} who={c.club} />) : <FixtureRun run={club.run} />}
      </div>
      <Curve club={club} settings={settings} laneKey={verdict.mode === "short" ? verdict.lane : laneKey(settings.target)} team={team} onBudget={onBudget} />
    </section>
  );
}

function Curve({ club, settings, laneKey: key, team, onBudget }: {
  club: SquadClub; settings: Settings; laneKey: string; team: SquadTeam | null; onBudget: (n: number) => void;
}) {
  const lane = club.pro[key]?.[settings.mine ? "owned" : "full"] ?? [];
  const points = lane.flatMap((e) => {
    const t = club.teams.find((x) => x.id === e.id);
    return t ? [{ x: settings.mine ? t.toBuy : t.full, y: t.mean, id: t.id, from: e.from }] : []; // a team is picked from its entry's budget, which can top its own price
  });
  if (points.length < 2) return null;
  return (
    <StepCurve title="What more money buys" unit="points a game" budget={settings.budget}
      label={`Best score a game for each budget: ${points.map((p) => `${eur(p.x)} gives ${Math.round(p.y)}`).join(", ")}`}
      points={points.map((p) => ({
        key: p.id, x: p.x, y: p.y, on: p.id === team?.id, label: `${eur(p.x)}, ${Math.round(p.y)} a game: show this team`, pick: () => onBudget(Math.ceil(p.from)),
      }))} />
  );
}

type Swap = {
  at: string | null; open: (slug: string | null) => void; apply: (out: string, into: string) => void; undo: (() => void) | null;
  swapped: string[]; mine: boolean; team: SquadTeam; scoring: { captain: number; season: number; firstStep: number | null; measure: "best" | "median" };
};

/** A round of a team from many clubs, by its tag: "round 5", or Champion's "gameweek 11". */
const roundName = (tag: string) => (tag.startsWith("GW") ? `gameweek ${tag.slice(2)}` : tag.startsWith("W") ? `weekend ${tag.slice(1)}` : `round ${tag.slice(1)}`);

/** One column a gameweek: two clubs play a round as two games, and each player's cell is his own club's game of it. */
function weeksOf(club: SquadClub): number[][] {
  return club.rounds
    ? [...new Set(club.rounds)].map((r) => club.rounds!.flatMap((x, i) => (x === r ? [i] : [])))
    : club.games.map((_, i) => [i]);
}
/** A game in a few words: "v Getafe", "at Getafe". */
const met = (club: SquadClub, i: number) => { const g = club.games[i]!; return versus(g.home, g.opponent); };
const hisGame = (p: SquadPlayer, w: number[]) => w.find((j) => p.played[j] !== "x") ?? w[0]!;

function Team({ club, cards, seven, classic, swap, people }: {
  club: SquadClub; cards: string[]; seven: SquadSeven | null; classic: string | null; swap: Swap | null; people: Record<string, SquadPlayerSummary>;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const weeks = weeksOf(club);
  const role = (s: string) => (seven ? (s === seven.gsub ? "GK sub" : s === seven.osub ? "Sub" : null) : null);
  const shelves = POSITIONS.map(([pos, label]) => ({ pos, label, players: cards.filter((s) => club.players[s]?.pos === pos) })).filter((s) => s.players.length);
  const shown = open ? club.players[open] : null;
  return (
    <section className="sq-card sq-team" aria-labelledby="sq-team-h">
      <div className="sq-team-head">
        <h2 id="sq-team-h">{seven ? "The seven" : "The team"}</h2>
        {swap?.undo ? <button type="button" className="sq-undo" onClick={swap.undo}>Back to the best team</button> : null}
      </div>
      <div className="sq-shelves" style={{ gridTemplateColumns: shelves.map((s) => `${s.players.length}fr`).join(" ") }}>
        {shelves.map((shelf) => (
          <div key={shelf.label} className="sq-shelf">
            <h3>{shelf.label} · {shelf.players.length}</h3>
            <ul>
              {shelf.players.map((slug) => {
                const p = club.players[slug]!;
                const sum = people[slug];
                const r = role(slug);
                const isClassic = slug === classic;
                return (
                  <li key={slug} data-sub={r ? "" : undefined} data-swapped={swap?.swapped.includes(slug) ? "" : undefined}
                    data-open={open === slug || swap?.at === slug ? "" : undefined}>
                    <SquadCard p={p} crest={club.clubs || p.crest ? p.crest ?? crestOf(club, p) : undefined} from={p.from ? (p.crest ? p.from : `from ${p.from}`) : null}
                      classic={isClassic} yours={isClassic ? p.ownedClassic : p.owned} price={cardPrice(p, isClassic)} role={r ?? sum?.role ?? null}
                      sheet={sum ?? null} weeks={weeks.map((w) => hisGame(p, w))} names={weeks.map((w) => met(club, hisGame(p, w)))} onOpen={() => setOpen(slug)} />
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      {swap?.at ? <SwapList club={club} swap={swap} out={swap.at} /> : null}
      <SquadPlayerSheet
        player={shown && open ? { slug: open, name: shown.name, art: shown.art, club: clubOf(club, shown), crest: shown.crest ?? crestOf(club, shown) ?? club.crest, summary: people[open] ?? null, out: shown.out ?? null, price: shown } : null}
        onClose={() => setOpen(null)}
        onSwap={swap && open ? () => { swap.open(open); setOpen(null); } : undefined}
      />
    </section>
  );
}

const versusText = (v: Versus) => `${v.home ? "home to" : "away at"} ${v.opponent}`;
/** The opponent's crest beside a "v", on the side it plays: home is at the left. */
function Vs({ v, size }: { v: Versus; size: number }) {
  const crest = v.crest ? <SorareImage src={v.crest} width={size} height={size} /> : <b>{oppCode(v.opponent)}</b>;
  return <em className="tb-vs" aria-hidden="true" title={versusText(v)} style={{ "--c": `${size}px` } as CSSProperties}>{v.home ? <>v{crest}</> : <>{crest}v</>}</em>;
}

/** One game of one player: started in his score's colours, came on outlined, did not play, or no game that week. */
function Cell({ s, score, mins, vs }: { s: string; score: number; mins: number; vs?: Versus | null }) {
  const c = scoreColour(score), met = vs ? `${versusText(vs)}: ` : "";
  if (s === "S") return <span className="cell" role="img" style={{ background: c.fill, color: c.ink }} aria-label={`${met}started, ${mins} minutes, ${Math.round(score)}`}><b>{Math.round(score)}</b><small>{mins}′</small></span>;
  if (s === "x") return <span className="cell off" role="img" aria-label="no game this week" />;
  if (s === "B") return <span className="cell on" role="img" style={{ borderColor: c.fill }} aria-label={`${met}came on for ${mins} minutes, ${Math.round(score)}`}><b>{Math.round(score)}</b><small>{mins}′</small></span>;
  return <span className="cell dnp" role="img" aria-label={`${met}did not play`} />;
}

const celled = (s: string, score: number, mins: number, v: Versus | null) => <><Cell s={s} score={score} mins={mins} vs={v} />{v && s !== "x" ? <Vs v={v} size={15} /> : null}</>;

function OutDot({ out }: { out: Out | null }) {
  return out ? <span className="sq-out-dot" role="img" aria-label={outText(out)} title={outText(out)}>+</span> : null;
}

/** The players who could take a card's place at his position, best first, with what each does to the team. */
function SwapList({ club, swap, out }: { club: SquadClub; swap: Swap; out: string }) {
  const p = club.players[out]!;
  const now = swap.team;
  const options = Object.entries(club.players)
    .filter(([s, q]) => q.pos === p.pos && !now.cards.includes(s))
    .map(([s, q]) => ({ s, q, t: customTeam(club, now.cards.map((c) => (c === out ? s : c)), swap.scoring) }))
    .sort((a, b) => b.t.mean - a.t.mean)
    .slice(0, 4);
  const price = (t: { toBuy: number; full: number }) => (swap.mine ? t.toBuy : t.full);
  const n = club.games.length;
  return (
    <div className="sq-swaps" role="region" aria-label={`Instead of ${p.name}`}>
      <h3>Instead of {shortName(p.name)}</h3>
      {options.length ? (
        <ul>
          {options.map(({ s, q, t }) => {
            const dMean = t.mean - now.mean, dPrice = price(t) - price(now);
            const cost = Math.abs(dPrice) < 0.005 ? "same price" : `${dPrice > 0 ? "+" : "−"}${eur(Math.abs(dPrice))}`;
            const starts = [...q.played].filter((x) => x === "S").length;
            return (
              <li key={s}>
                <button type="button" onClick={() => swap.apply(out, s)} aria-label={`Swap in ${q.name}: ${dMean >= 0 ? "+" : "−"}${Math.abs(dMean).toFixed(1)} a game, ${cost}`}>
                  <span className="sq-art"><CardArt src={q.art} name={q.name} />{q.out ? <OutPill out={q.out} /> : null}</span>
                  <b className="sq-name">{shortName(q.name)}</b>
                  <span className="sq-delta" data-tone={dMean >= 0 ? "good" : "bad"}>{dMean >= 0 ? "+" : "−"}{Math.abs(dMean).toFixed(1)} a game</span>
                  <span className="sq-delta">{cost} · {starts}/{n}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : <p>No other {p.pos === "GK" ? "keeper" : "player"} at his position played for the club.</p>}
    </div>
  );
}

/** Start of season: the players with no game in the league last season, so the team could not count them. */
function Newcomers({ club, league }: { club: SquadClub; league: string }) {
  return (
    <section className="sq-card sq-new" aria-labelledby="sq-new-h">
      <h2 id="sq-new-h">New to {league} <span>no games last season: not counted</span></h2>
      <ul>
        {club.newcomers.map((p) => (
          <li key={p.slug}>
            <span className="sq-art"><CardArt src={p.art} name={p.name} /></span>
            <b className="sq-name" title={p.name}>{shortName(p.name)}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Two clubs: what each club buys alone for the same budget and target, beside the pair. */
function Alone({ tiles, settings }: { tiles: Tile[]; settings: Settings }) {
  return (
    <ul className="sq-alone" aria-label="Each club alone">
      {tiles.map((t) => {
        const c = choice(t, settings);
        return (
          <li key={t.club}>
            <SorareImage src={t.crest} width={20} height={20} />
            <span>{t.club} alone</span>
            <b>{c.mode === "none" ? (settings.budget === null ? "no team" : `no team inside €${settings.budget}`) : `${eur(c.price)} · ${Math.round(c.entry.mean)} a game`}</b>
          </li>
        );
      })}
    </ul>
  );
}

/** A pair's two crests, the second over the first's corner. */
function PairCrests({ tile, size }: { tile: Tile; size: number }) {
  return (
    <span className="sq-pair" style={{ "--s": `${size}px` } as CSSProperties}>
      <SorareImage src={tile.pair!.crests[0]} width={size} height={size} />
      <SorareImage src={tile.pair!.crests[1]} width={size} height={size} />
    </span>
  );
}

/** A pair's player's club crest: the club of the first of his own games (not the clubs' game against each other). */
/** His club's name: two clubs, the one of his games; any clubs, the one he came with; else the club itself. */
function clubOf(club: SquadClub, p: SquadPlayer): string | null {
  if (club.clubs) return club.games[[...p.played].findIndex((c, j) => c !== "x" && club.games[j]?.club !== "both")]?.club ?? null;
  return p.crest ? p.from : club.club;
}

function crestOf(club: SquadClub, p: SquadPlayer): string | null {
  const i = [...p.played].findIndex((c, j) => c !== "x" && club.games[j]?.club !== "both");
  const name = i >= 0 ? club.games[i]?.club : undefined;
  return club.clubs?.find((c) => c.club === name)?.crest ?? null;
}

export function WhoPlayed({ club: now, cards, period, last, start, onPeriod, own }: {
  club: SquadClub; cards: string[]; period: Period; last: SquadClub | null | undefined; start: boolean; onPeriod: (p: Period) => void;
  /** My team: which rounds have a lineup, who is a substitute, who each card's club met (a round, or a European column's id), and a way to find who played the rounds without a lineup */
  own?: { word: string; has: (i: number) => boolean; find: ((i: number) => void) | null; subs: Set<string>; noLast: boolean; versus: (slug: string, at: number | string) => Versus | null };
}) {
  // last season: each of these players' own games last season, as the start-of-season view keeps them
  const club = period === "last" && last ? last : now;
  const players = cards.flatMap((s) => (club.players[s] ? [[s, club.players[s]!] as const] : []));
  const missing = cards.filter((s) => !club.players[s]).map((s) => now.players[s]?.name ?? s);
  const all = weeksOf(club);
  const weeks = periodWeeks(all, period);
  // the club's European games sit between its league weeks (owner, 10 Dec 2026); they never count for Pro or the Arena
  const cols = columnsOf(weeks.map((w) => ({ at: club.games[w[0]!]!.date, week: w })), club.europe, period === "season");
  const n = cols.length;
  const options: [Period, string][] = start || own?.noLast
    ? [["5", "Last 5"], ["10", "Last 10"], ["season", start ? "Last season" : "This season"]]
    : [["5", "Last 5"], ["10", "Last 10"], ["season", "This season"], ["last", "Last season"]];
  const fiveIn = (i: number) => {
    const on = players.filter(([, p]) => p.played[i] === "S" || (own && p.played[i] === "B")).map(([, p]) => p.pos);
    return on.includes("GK") && on.includes("DEF") && on.includes("MID") && on.includes("FWD") && on.filter((x) => x !== "GK").length >= 4;
  };
  // one club's cards share their games, so the gameweek's heading says who they met; cards of several clubs each say their own
  const one = own && players.length && new Set(players.map(([, p]) => p.from)).size === 1 ? players[0]![0] : null;
  const met = (slug: string, at: number | string) => (own && !one ? own.versus(slug, at) : null);
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => { const n = scroll.current; if (own && n) n.scrollLeft = n.scrollWidth; }, [own, period, n]); // the last gameweeks first where they do not all fit
  const crestOfClub = (name: string | undefined) => club.clubs?.find((c) => c.club === name)?.crest ?? null;
  return (
    <section className="sq-card sq-strip" aria-labelledby="sq-strip-h" style={{ "--n": n } as CSSProperties}>
      <div className="sq-strip-head">
        <h2 id="sq-strip-h">Who played</h2>
        <select className="sq-sort sq-period" aria-label="Gameweeks shown" value={period} onChange={(e) => onPeriod(e.target.value as Period)}>
          {options.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
        <ul className="sq-key" aria-hidden="true">
          <li><span className="bands">{[10, 30, 45, 55, 70, 80].map((v) => <i key={v} style={{ background: scoreColour(v).fill }} />)}</span>started</li>
          <li><i className="on" />came on</li>
          <li><i className="dnp" />did not play</li>
        </ul>
      </div>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a region that scrolls must be reachable by keyboard */}
      <div className="sq-scroll" role="region" aria-label="Who played, by gameweek" tabIndex={0} ref={scroll}>
        <table>
          <thead>
            <tr>
              <th scope="col"><span className="sq-sr">Player</span></th>
              {cols.map((col) => {
                if ("cup" in col) {
                  const g = club.europe[col.cup]!;
                  return (
                    <th scope="col" key={g.id} className="cup" aria-label={`${CUPS[g.comp]?.[0] ?? "Europe"}, ${g.opponent ? `${g.club && g.club !== "both" ? `${g.club} ` : ""}${g.home ? "home to" : "away at"} ${g.opponent}, ` : ""}${day(g.date)}`}>
                      <i className="sq-comp" data-comp={g.comp}>{CUPS[g.comp]?.[1] ?? "UEFA"}</i>
                      {!g.opponent ? null : g.crest ? <SorareImage src={g.crest} width={22} height={22} /> : <i className="sq-shield" aria-hidden="true" />}
                      <b>{g.opponent ? oppCode(g.opponent) : day(g.date)}</b>
                      {g.club ? <i className="sq-try">{g.club === "both" ? "Both" : shortName(g.club)}</i> : null}
                      {g.opponent ? <span>{g.home ? "H" : "A"} · {day(g.date)}</span> : null}
                    </th>
                  );
                }
                const w = col.week;
                const gs = w.map((i) => club.games[i]!), v = one ? own!.versus(one, w[0]!) : null;
                const label = v ? `${roundName(gs[0]!.id)}, ${versusText(v)}` : gs.map((g) => (g.opponent ? `${g.club && g.club !== "both" ? `${g.club} ` : ""}${g.home ? "home to" : "away at"} ${g.opponent}` : roundName(g.id))).join(" and ");
                return (
                  <th scope="col" key={gs[0]!.id} aria-label={`${label}, ${day(gs[0]!.date)}`}>
                    {gs.length > 1 ? (
                      gs.map((g) => (
                        <span key={g.id} className="sq-vs"><SorareImage src={crestOfClub(g.club)} width={14} height={14} /><SorareImage src={g.crest} width={18} height={18} /><b>{oppCode(g.opponent)}</b></span>
                      ))
                    ) : (
                      <>
                        {gs[0]!.opponent ? <SorareImage src={gs[0]!.crest} width={22} height={22} /> : null}
                        <b>{gs[0]!.opponent ? oppCode(gs[0]!.opponent) : gs[0]!.id}</b>
                        {v ? <Vs v={v} size={22} /> : null}
                        {gs[0]!.club ? <i className="sq-try">{gs[0]!.club === "both" ? "Both" : shortName(gs[0]!.club)}</i> : null}
                      </>
                    )}
                    <span>{gs.length === 1 && gs[0]!.opponent ? `${gs[0]!.home ? "H" : "A"} · ` : ""}{day(gs[0]!.date)}</span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            <tr className="sq-five">
              <th scope="row">{own ? `Full ${own.word}` : "Five starters"}</th>
              {cols.map((col, k) => {
                if ("cup" in col) return <td key={k} className="cup" />;
                const i = col.week[0]!, word = own?.word ?? "five";
                const ok = own && period !== "last" ? own.has(i) : col.week.some(fiveIn);
                if (!ok && own?.find && period !== "last") {
                  const label = `No ${word} in ${roundName(club.games[i]!.id)}: find who played`;
                  return <td key={k}><button type="button" className="tb-find" aria-label={label} title={label} onClick={() => own.find!(i)}>+</button></td>;
                }
                return <td key={k}><i role="img" data-ok={ok ? "" : undefined} aria-label={ok ? (own ? `a full ${word}` : "five starters") : `no ${word}`} /></td>;
              })}
            </tr>
            {POSITIONS.map(([pos, label]) => {
              const rows = players.filter(([, p]) => p.pos === pos);
              if (!rows.length) return null;
              return [
                <tr key={pos} className="sq-sec"><th scope="rowgroup" colSpan={n + 1}><span>{label}</span></th></tr>,
                ...rows.map(([slug, p]) => (
                  <tr key={slug}>
                    <th scope="row">{shortName(p.name)}{own?.subs.has(slug) ? <small className="tb-sub">sub</small> : null}<OutDot out={now.players[slug]?.out ?? null} /></th>
                    {cols.map((col, k) => {
                      if ("cup" in col) {
                        const j = col.cup;
                        return <td key={k} className="cup">{celled(p.eu?.played[j] ?? "-", p.eu?.scores[j] ?? 0, p.eu?.mins[j] ?? 0, met(slug, club.europe[j]!.id))}</td>;
                      }
                      const i = hisGame(p, col.week);
                      return <td key={k}>{celled(p.played[i] ?? "-", p.scores[i] ?? 0, p.mins[i] ?? 0, met(slug, i))}</td>;
                    })}
                  </tr>
                )),
              ];
            })}
          </tbody>
        </table>
      </div>
      {period === "last" && last === undefined ? <p className="sq-strip-note" role="status">Reading last season…</p>
        : period === "last" && last === null ? <p className="sq-strip-note" role="status">Sofix keeps no last season for this league yet.</p>
        : period === "last" && missing.length ? <p className="sq-strip-note">No league games last season: {missing.join(", ")}</p> : null}
    </section>
  );
}

type Mode = "pro" | "arena";
type Lens = "hind" | "xs";
type Score = "best" | "median" | "average" | "real" | "exp";

export function Replay({ data, club, team, seven, initial, mine, own }: {
  data: Pick<SquadsPage, "team" | "captain" | "seasonBonus" | "board" | "arenaLines">; club: SquadClub; team: SquadTeam | null; seven: SquadSeven | null;
  initial: Mode; mine: boolean;
  /** My team: nothing of it is published, so its scores are its lineups'; `champion` plays Sorare's Champion and nothing else */
  own?: { champion?: Rules["champion"]; xs: Record<Mode, boolean> };
}) {
  const champion = own?.champion;
  const [mode, setMode] = useState<Mode>(initial);
  const [pick, setPick] = useState<Lens>("hind");
  const [open, setOpen] = useState<number | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const [score, setScore] = useState<Score>(data.team === "any" ? "median" : "best"); // Any clubs is ranked on its median five
  const unit = mode === "arena" ? seven : team;
  const hasXs = own ? own.xs[mode] : !!unit && unit.xsReal.some((v) => v !== null);
  // a team with no xS numbers (last season's rounds) is replayed in hindsight, whatever was picked before
  const xs = pick === "xs" && hasXs;
  const shown = xs ? score : score === "real" || score === "exp" ? "best" : score;
  const key: Measure = xs ? (shown === "exp" ? "xsExp" : "xsReal") : (shown as "best" | "median" | "average");
  const lines = own ? data.arenaLines : arenaLines(data.arenaLines);
  // Champion pays eight scores: four are drawn, and a bar wears the colour of the last drawn one it passed
  const drawnLines = lines.length > 4 ? [0, 1, 2, 3].map((k) => Math.round((k * (lines.length - 1)) / 3)) : lines.map((_, i) => i);
  // two clubs: a column a round, a bar for each club's try in it (the Arena's seven plays once a round)
  const groups = useMemo(() => weeksOf(club), [club]);
  const none = own ? "no full five, not counted" : "no five starters, not counted";
  // the lineup behind each bar (owner, 12 Dec 2026): a team with someone who did not play shows its score too
  const lineups = useMemo(() => {
    if (!unit) return [];
    const rules = { captain: data.captain, season: data.seasonBonus, classic: unit.classicToBuy ?? unit.classic, blind: data.team === "any" || data.team === "mine", bench: data.team === "mine", champion };
    return groups.map((g) => (mode === "arena" ? [arenaLineup(club, seven!, g, key, rules)] : g.map((i) => proLineup(club, team!.cards, i, key, rules))));
  }, [unit, groups, mode, club, seven, team, key, data.captain, data.seasonBonus, data.team, champion]);
  const values = own ? lineups.map(([l]) => (l && (mode === "arena" || !l.dnp) ? l.value : null)) : unit ? (unit[key] as (number | null)[]) : [];
  const drawn = [...values, ...lineups.flat().map((l) => l?.value ?? null)].filter((v): v is number => v !== null);
  const top = Math.max(480, champion ? lines.at(-1)?.score ?? 0 : 0, ...drawn);
  const LO = Math.max(0, Math.min(150, Math.floor(Math.min(...drawn)) - 30)); // the lowest score still stands clear of the axis
  const h = (v: number) => `${Math.max(4, Math.round(((Math.min(v, top) - LO) / (top - LO)) * CHART))}px`;
  const heads = groups.map((g) => club.games[g[0]!]!);
  const n = groups.length;
  const dense = n > 20;
  let big = "", label = "", won: string | null = null, boardTop = 0;
  type Bar = { h: string; tone: string; label: string; aria: string; open: number | null };
  let cols: { bars: Bar[]; tick: number | null; mark: string; markTone: string }[] = [];
  const opened: LineupBar[] = []; // what each clickable bar shows, in order
  const bar = (r: number, j: number, v: number | null, tone: string, verdict: string): Bar => {
    const lineup = lineups[r]?.[j] ?? null;
    const game = club.games[groups[r]![mode === "arena" ? 0 : j]!]!;
    const value = v ?? lineup?.value ?? null;
    const name = `${club.rounds && mode === "pro" ? `${game.club === "both" ? club.clubs?.[0]?.club ?? "" : game.club} ` : ""}${game.opponent && !(club.rounds && mode === "arena") ? versus(game.home, game.opponent) : own ? roundName(game.id) : `round ${r + 1}`}, ${day(game.date)}`;
    return {
      h: value === null ? "4px" : h(value), tone: value === null ? "none" : tone, label: value === null || dense ? "" : String(Math.round(value)),
      aria: `${name}: ${value === null ? "no lineup" : `${Math.round(value)}, ${verdict}`}`,
      open: lineup ? opened.push({ lineup, game, round: r + 1, name: own ? roundName(game.id) : undefined, whole: !!club.rounds && mode === "arena", verdict, tone }) - 1 : null,
    };
  };
  if (mode === "pro" && unit && data.board) {
    const lad = ladder(groups.map((g) => g.map((i) => values[i] ?? null)), data.board);
    big = String(lad.clears); label = lad.clears === 1 ? "Pro step cleared" : "Pro steps cleared"; won = prize(lad.cash, lad.essence); boardTop = lad.top;
    cols = lad.rungs.map((rung, r) => {
      const vs = groups[r]!.map((i) => values[i] ?? null);
      const cleared = [...rung].reverse().find((x) => x.res === "clear");
      const last = rung[rung.length - 1]!;
      const missed = rung.some((x) => x.res === "miss");
      const bars = rung.map((x, j) => {
        const v = vs[j] ?? null;
        // a try needs five starters, as everywhere on this page: a score with someone missing is shown, never climbed with
        return bar(r, j, v, v === null ? "dnp" : x.res === "clear" ? "clear" : "miss",
          v === null ? none : x.res === "clear" ? `cleared ${x.target}, ${shortPrize(x.prize!)}` : `missed ${x.target}`);
      });
      const dnp = !cleared && !missed && bars.some((b) => b.tone === "dnp");
      return {
        bars,
        tick: rung[0]!.target,
        mark: cleared ? (dense ? "✓" : shortPrize(cleared.prize!)) : missed ? (last.back ? "↺" : "✕") : dnp ? "DNP" : "",
        markTone: cleared ? "good" : dnp ? "dnp" : "bad",
      };
    });
  } else if (unit) {
    let paid = 0, cash = 0, essence = 0, wonCards = 0;
    // the Arena's series is a round's already; a pair's Pro scores without a board: its round's best try
    const most = (g: number[]) => g.reduce((m, i, j) => ((values[i] ?? -1) > (values[g[m]!] ?? -1) ? j : m), 0);
    cols = groups.map((g, i) => {
      const j = mode === "arena" ? 0 : most(g);
      const v = (mode === "arena" ? values[i] : values[g[j]!]) ?? null;
      const t = mode === "arena" ? tier(v, lines) : -1;
      if (t >= 0) { paid += 1; cash += lines[t]!.cash; essence += lines[t]!.essence; wonCards += lines[t]!.card ? 1 : 0; }
      const sub = mode === "arena" && (own ? lineups[i]?.[0]?.seats.some((s) => s.sub) : seven?.subIn[i]);
      const dnp = mode === "arena" ? !!lineups[i]?.[0]?.dnp : v === null;
      return {
        bars: [bar(i, j, v, v === null ? "dnp" : t >= 0 ? `tier${drawnLines.filter((k) => k <= t).length - 1}` : "miss",
          mode === "pro" ? (v === null ? none : own ? "a full five" : "five starters")
            : `${t >= 0 ? `paid ${shortPrize(lines[t]!)}` : "no prize"}${sub ? ", a sub came in" : ""}`)],
        tick: null, mark: sub ? "SUB" : dnp ? "DNP" : "", markTone: sub ? "sub" : "dnp",
      };
    });
    const known = values.filter((v) => v !== null).length;
    big = mode === "arena" ? `${paid}/${known}` : String(Math.round(unit.mean)); label = champion ? "paid in Champion" : mode === "arena" ? "paid in the Arena" : "a game";
    won = mode === "arena" ? prize(cash, essence, wonCards) : null;
  }
  return (
    <section className="sq-card sq-replay" aria-label={champion ? "Champion, played all season" : "Pro or Arena, played all season"}>
      <div className="sq-replay-bar">
        {champion ? <div className="tb-comp"><span className="sq-pill" data-mode="arena">CHAMPION</span>{seven ? <b>{eur(mine ? seven.toBuy : seven.full)}</b> : null}</div> : <div className="sq-modes" role="group" aria-label="Mode">
          {([["pro", "PRO", team], ["arena", "ARENA", seven]] as const).map(([m, tag, u]) => (
            <button key={m} type="button" aria-pressed={mode === m} disabled={!u} onClick={() => setMode(m)}>
              <span className="sq-pill" data-mode={m}>{tag}</span>
              <b>{u ? eur(mine ? u.toBuy : u.full) : "none"}</b>
            </button>
          ))}
        </div>}
        {hasXs ? (
          <SegmentedControl label="Lineup" value={pick} onChange={(v) => { setPick(v); setScore(v === "xs" ? "real" : "best"); }}
            options={[{ value: "hind", label: "Hindsight" }, { value: "xs", label: "Sofix xS, before kickoff" }]} />
        ) : null}
        <SegmentedControl label="Score" value={shown} onChange={setScore}
          options={xs ? [{ value: "real", label: "What it scored" }, { value: "exp", label: "What xS said" }]
            : [{ value: "best", label: "Best" }, { value: "median", label: "Median" }, { value: "average", label: "Average" }]} />
      </div>
      <div className="sq-replay-body">
        <div className="sq-sum">
          <b>{big}</b>
          <span>{label}</span>
          {won ? <em>{won}</em> : null}
          {mode === "pro" && data.board ? (
            <ol className="sq-board" aria-label="The Pro board">
              {data.board.map((s) => <li key={s.target} data-on={boardTop >= s.target ? "" : undefined}><b>{s.target}</b><span>{shortPrize(s)}</span></li>).reverse()}
            </ol>
          ) : null}
          {mode === "arena" && seven ? (
            <ul className="sq-mini">
              {[seven.gk, ...seven.outs, seven.gsub, seven.osub].filter((s): s is string => !!s).map((s) => (
                <li key={s} data-sub={s === seven.gsub || s === seven.osub ? "" : undefined}><CardArt src={club.players[s]?.art} name={club.players[s]?.name ?? s} /></li>
              ))}
            </ul>
          ) : null}
        </div>
        <div className="sq-chart" style={{ "--n": n } as CSSProperties} data-dense={dense ? "" : undefined} data-ch={champion ? "" : undefined}>
          <div className="sq-plot">
            {mode === "arena" ? drawnLines.map((k, i) => (
              <div key={k} className="sq-line" data-tier={i} style={{ bottom: h(lines[k]!.score) }}><span>{Math.round(lines[k]!.score)} · {shortPrize(lines[k]!)}</span></div>
            )) : null}
            {cols.map((c, i) => (
              <div key={i} className="sq-col">
                {c.tick !== null ? <span className="sq-tick" style={{ bottom: h(c.tick) }} /> : null}
                {c.bars.map((b, j) => {
                  const drawnBar = (
                    <>
                      {b.label ? <span className="sq-bar-v" data-tone={b.tone}>{b.label}</span> : null}
                      <span className="sq-bar" data-tone={b.tone} style={{ height: b.h }} />
                    </>
                  );
                  return b.open === null ? <span key={j} className="sq-bar-wrap" role="img" aria-label={b.aria} title={b.aria}>{drawnBar}</span> : (
                    <button key={j} type="button" className="sq-bar-wrap" aria-haspopup="dialog" aria-label={b.aria} title={b.aria} onClick={() => setOpen(b.open)}>{drawnBar}</button>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="sq-axis">
            {heads.map((g, i) => (
              <span key={g.id}>
                {g.opponent ? <SorareImage src={g.crest} width={dense ? 14 : 20} height={dense ? 14 : 20} /> : own && !dense ? <small>{g.id}</small> : null}
                <b data-tone={cols[i]?.markTone}><span className="long">{cols[i]?.mark}</span><span className="short">{short(cols[i]?.mark ?? "")}</span></b>
              </span>
            ))}
          </div>
        </div>
      </div>
      <SquadLineupSheet bars={opened} at={open} club={club} measure={key} captain={data.captain} onMove={setOpen} onClose={close} />
    </section>
  );
}

/** A chart mark as one sign on a phone: the prize becomes a tick, SUB an S, DNP a dash. */
const short = (mark: string) => (!mark ? "" : mark === "SUB" ? "S" : mark === "DNP" ? "–" : mark === "↺" || mark === "✕" ? mark : "✓");

/** The Arena's prize lines worth drawing: the first three essence rungs and the first cash one. */
function arenaLines(lines: SquadsPage["arenaLines"]) {
  const essence = lines.filter((l) => !l.cash).slice(0, 3);
  const cash = lines.find((l) => l.cash);
  return [...essence, ...(cash ? [cash] : [])].sort((a, b) => a.score - b.score);
}
