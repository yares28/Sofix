"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { REFRESH_HEADER } from "../../lib/refresh";
import { eur, shortName, type Period, type Season } from "../../lib/squads";
import {
  asClub, baseOf, canBeClassic, championPool, clubName, floorOf, homesOf, LABEL, LEAGUE, leaguePool, lastStarts, list, mergeTeams, ONE, oneMore, plural, POS, readableTeams,
  replayOf, shapeOf, split, scored, TEAM_LEAGUES, versusOf, withNewcomers, type Base, type Home, type Pool, type Pooled, type PoolWire, type Pos, type Row, type SavedTeam, type TeamLeague,
} from "../../lib/squadTeam";
import CardArt from "../cards/CardArt";
import SorareImage from "../play/SorareImage";
import SegmentedControl from "../SegmentedControl";
import MyTeamAdd, { type Adding } from "./MyTeamAdd";
import MyTeamSaved from "./MyTeamSaved";
import SquadCard, { CardBuy, cardPrice, CardWeeks } from "./SquadCard";
import SquadPlayerSheet, { useSheet, type SheetAction, type SheetPlayer } from "./SquadPlayerSheet";
import { Replay, useCents, WhoPlayed } from "./SquadsView";
import StepCurve from "./StepCurve";

const LOCAL = "sofix-squad-teams";
/** What a league's pool turned out to be: none when it is not written yet, failed when it could not be read. */
type Got = PoolWire | "none" | "failed";
const isWire = (g: Got | undefined): g is PoolWire => typeof g === "object";
const local = (): SavedTeam[] => { try { return readableTeams(JSON.parse(localStorage.getItem(LOCAL) ?? "null")); } catch { return []; } };
const keep = (teams: SavedTeam[]) => { try { localStorage.setItem(LOCAL, JSON.stringify({ teams })); } catch { /* private window: the server still has them */ } };
const inTeam = (p: Pooled) => ({ slug: p.slug, name: p.name });

/** A league's logo; Champion's is the five leagues' together. */
export function LeagueLogo({ league, size }: { league: TeamLeague; size: number }) {
  return (
    <span className="tb-lg" data-n={homesOf(league).length} style={{ "--lg": `${size}px` } as CSSProperties} aria-hidden="true">
      {homesOf(league).map((h) => <SorareImage key={h} src={LEAGUE[h].logo} width={size} height={size} />)}
    </span>
  );
}
const stroke = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
/** Duplicate and delete, in the hero and in each saved team's row. */
export function TeamActs({ name, onCopy, onDrop }: { name: string; onCopy: () => void; onDrop: () => void }) {
  return (
    <span className="tb-acts">
      <button type="button" className="tb-ico" aria-label={`Duplicate ${name}`} title="Duplicate" onClick={onCopy}>
        <svg {...stroke} width="17" height="17" strokeWidth="1.8"><rect x="8.5" y="8.5" width="12" height="12" rx="3" /><path d="M15.5 8.5v-2a3 3 0 0 0-3-3h-6a3 3 0 0 0-3 3v6a3 3 0 0 0 3 3h2" /></svg>
      </button>
      <button type="button" className="tb-ico" aria-label={`Delete ${name}`} title="Delete" onClick={onDrop}>
        <svg {...stroke} width="17" height="17" strokeWidth="1.8"><path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10.2 11v5M13.8 11v5" /></svg>
      </button>
    </span>
  );
}
const Plus = () => <svg {...stroke} width="18" height="18" strokeWidth="1.6"><path d="M12 5v14M5 12h14" /></svg>;

/**
 * Squads' My team (the owner, 12 Dec 2026): a team of any cards he picks, shown as the published teams are, with a search to find players
 * and the teams he saved. Every league's players are fetched once (/api/squads-pool); each change is worked out in the browser.
 */
export default function MyTeam({ saved, league: firstLeague, season: firstSeason, mine: firstMine, played, open: firstOpen, copy }: {
  saved: SavedTeam[]; league: TeamLeague; season: Season; mine: boolean; played: Period; open: string | null;
  /** "Copy to My team": the cards of a published team, made a team of his once the league's players are here */ copy: { name: string; slugs: string[] } | null;
}) {
  const router = useRouter();
  const [teams, setTeams] = useState(saved);
  const [league, setLeague] = useState(firstLeague);
  const [season, setSeason] = useState<Season>(firstLeague === "CH" ? "now" : firstSeason);
  const [mine, setMine] = useState(firstMine);
  const [period, setPeriod] = useState<Period>(firstLeague === "CH" && played === "last" ? "season" : played);
  const [open, setOpen] = useState(firstOpen);
  const [copying, setCopying] = useState(copy);
  const [undo, setUndo] = useState<{ label: string; team: SavedTeam } | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [adding, setAdding] = useState<Adding | null>(null);
  const [who, setWho] = useState<Pooled | null>(null);

  // ---- saving: on the device at once, in the app a moment later; two copies of a team keep the one changed last ----
  const [unsaved, setUnsaved] = useState(false);
  const waiting = useRef(new Map<string, SavedTeam>()), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const send = useCallback(async () => {
    clearTimeout(timer.current);
    const batch = [...waiting.current.values()];
    if (!batch.length) return;
    try {
      const res = await fetch("/api/squad-teams", {
        method: "POST", keepalive: true, headers: { "content-type": "application/json", [REFRESH_HEADER]: "1" }, body: JSON.stringify({ teams: batch }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as { data?: unknown };
      for (const t of batch) if (waiting.current.get(t.id) === t) waiting.current.delete(t.id);
      setTeams((now) => { const all = mergeTeams(now, readableTeams(body.data)); keep(all); return all; });
      setUnsaved(false);
    } catch {
      setUnsaved(true); // kept on this device; the next change or Try again sends it
    }
  }, []);
  const put = useCallback((changed: SavedTeam[]) => {
    setTeams((now) => {
      const all = [...changed.filter((c) => !now.some((t) => t.id === c.id)), ...now.map((t) => changed.find((c) => c.id === t.id) ?? t)];
      keep(all);
      return all;
    });
    for (const t of changed) waiting.current.set(t.id, t);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void send(), 800);
  }, [send]);
  useEffect(() => {
    const here = local(), ahead = here.filter((t) => { const s = saved.find((x) => x.id === t.id); return !s || t.at > s.at; });
    setTeams((now) => mergeTeams(now, here));
    if (ahead.length) put(ahead);
    const leave = () => void send();
    window.addEventListener("pagehide", leave);
    return () => { window.removeEventListener("pagehide", leave); leave(); };
  }, [saved, put, send]);

  const live = useMemo(() => teams.filter((t) => !t.gone), [teams]);
  const current = live.find((t) => t.id === open && t.league === league) ?? live.find((t) => t.league === league) ?? null;

  // ---- the leagues' players ----
  const [got, setGot] = useState<Record<string, Got>>({});
  const asked = useRef(new Set<string>());
  const wanted = [...new Set([league, ...live.map((t) => t.league)].flatMap((l) => homesOf(l).flatMap((h) => [`${h}:now`, ...(l !== "CH" && season === "start" ? [`${h}:start`] : [])])))];
  if (period === "last" && league !== "CH") wanted.push(`${league}:start`);
  const wantedKey = [...new Set(wanted)].join(" ");
  const read = useCallback(async (key: string) => {
    asked.current.add(key);
    const [home, when] = key.split(":");
    let answer: Got;
    try {
      const res = await fetch(`/api/squads-pool/${home}?season=${when}&v=2`);
      answer = res.ok ? ((await res.json()) as PoolWire) : res.status === 404 ? "none" : "failed";
    } catch { answer = "failed"; }
    setGot((g) => ({ ...g, [key]: answer }));
  }, []);
  useEffect(() => { for (const key of wantedKey.split(" ")) if (!asked.current.has(key)) void read(key); }, [wantedKey, read]);
  const again = () => {
    const failed = Object.keys(got).filter((k) => got[k] === "failed");
    setGot((g) => Object.fromEntries(Object.entries(g).filter(([, v]) => v !== "failed")));
    failed.forEach((k) => void read(k));
  };
  /** undefined while it loads, null when the league has nothing to show */
  const pools = useMemo(() => {
    const out: Partial<Record<TeamLeague, Pool | null>> = {};
    for (const l of TEAM_LEAGUES) {
      const now = homesOf(l).map((h) => got[`${h}:now`]);
      if (now.some((g) => g === undefined)) continue;
      const wires = now.filter(isWire);
      if (l === "CH") { out.CH = wires.length ? championPool(wires) : null; continue; }
      if (season === "now") { out[l] = wires[0] ? leaguePool(wires[0]) : null; continue; }
      const start = got[`${l}:start`];
      if (start !== undefined) out[l] = isWire(start) ? leaguePool(wires[0] ? withNewcomers(start, wires[0]) : start) : null;
    }
    return out;
  }, [got, season]);
  const pool = pools[league];
  const failed = homesOf(league).some((h) => got[`${h}:now`] === "failed" || (season === "start" && got[`${h}:start`] === "failed"));
  const absent = homesOf(league).filter((h): h is Home => got[`${h}:now`] === "none");

  // ---- the team on the page ----
  const cards = current?.cards, pick = current?.classic;
  const team = useMemo(() => (pool && cards ? cards.flatMap((c) => pool.by.get(c.slug) ?? []) : []), [pool, cards]);
  const lost = pool && cards ? cards.filter((c) => !pool.by.has(c.slug)) : [];
  const base = useMemo(() => (pool ? baseOf(team, pool, mine, pick) : null), [team, pool, mine, pick]);
  const rows = useMemo(() => live.map((t): Row | { t: SavedTeam; pool: null | undefined } => {
    const p = pools[t.league];
    return p ? { t, pool: p, ...baseOf(t.cards.flatMap((c) => p.by.get(c.slug) ?? []), p, mine, t.classic) } : { t, pool: p };
  }), [live, pools, mine]);

  const change = (t: SavedTeam, next: Partial<SavedTeam>, label: string | null = null) => {
    put([{ ...t, ...next, at: Date.now() }]);
    setUndo(label ? { label, team: t } : null);
  };
  const create = useCallback((l: TeamLeague, name: string, its: SavedTeam["cards"], classic?: SavedTeam["classic"]) => {
    const id = crypto.randomUUID();
    put([{ id, league: l, name, cards: its, classic, at: Date.now(), gone: false }]);
    setUndo(null); setOpen(id); setLeague(l); setChoosing(false);
    if (l === "CH") { setSeason("now"); setPeriod((p) => (p === "last" ? "season" : p)); }
  }, [put]);
  const toLeague = (l: TeamLeague) => {
    setLeague(l); setUndo(null);
    if (l === "CH") { setSeason("now"); if (period === "last") setPeriod("season"); }
  };
  const show = (t: SavedTeam) => {
    toLeague(t.league); setOpen(t.id);
    window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const drop = (t: SavedTeam) => change(t, { gone: true }, `Bring ${t.name || "the team"} back`);
  const double = (t: SavedTeam) => create(t.league, `${t.name} copy`.slice(0, 60), t.cards, t.classic);
  const copied = useRef(false);
  useEffect(() => {
    if (!copying || !pool || copied.current) return;
    copied.current = true;
    create(league, copying.name.slice(0, 60), copying.slugs.flatMap((s) => { const p = pool.by.get(s); return p ? [inTeam(p)] : []; }));
    setCopying(null);
  }, [copying, pool, league, create]);

  const openId = current?.id;
  useEffect(() => {
    if (copying) return; // the address keeps what to copy until it is a team
    const q = new URLSearchParams({ team: "mine", league });
    if (!mine) q.set("mine", "0");
    if (season === "start") q.set("season", "start");
    if (period !== "season") q.set("played", period);
    if (openId) q.set("open", openId);
    window.history.replaceState(null, "", `/squads?${q}`);
  }, [copying, league, mine, season, period, openId]);

  // ---- a tapped player ----
  const shape = shapeOf(league);
  const find = useCallback((week: number) => setAdding({ lock: null, out: null, week }), []);
  const closeWho = useCallback(() => setWho(null), []), closeAdd = useCallback(() => setAdding(null), []);
  const gone = adding?.out ?? null;
  const take = (picks: Pooled[]) => {
    if (!current) return;
    const fresh = picks.map(inTeam);
    change(current, { cards: gone ? current.cards.flatMap((c) => (c.slug === gone.slug ? fresh : [c])) : [...current.cards, ...fresh] }, gone ? `Bring ${shortName(gone.name)} back` : null);
    setAdding(null); setWho(null);
  };
  const remove = (p: Pooled) => { if (current) change(current, { cards: current.cards.filter((c) => c.slug !== p.slug) }, `Bring ${shortName(p.name)} back`); };
  /** Plays him as the team's one classic card, or in-season when he is it. */
  const turn = (p: Pooled) => { if (current && base) change(current, { classic: base.w.classic === p ? null : p.slug }); };
  const actions = ((): SheetAction[] => {
    if (!who || !current || !base) return [];
    const his = inTeam(who), rest = current.cards.filter((c) => c.slug !== who.slug);
    if (!team.includes(who)) return [{ label: gone ? `Swap him in for ${shortName(gone.name)}` : "Add to my team", go: () => take([who]) }];
    const move = (to: SavedTeam["cards"], label: string | null = null) => () => { change(current, { cards: to }, label); setWho(null); };
    const others = team.filter((p) => p !== who), main = base.split.main.includes(who);
    return [
      { label: "Replace him", go: () => { setWho(null); setAdding({ lock: who.pos, out: who, week: null }); } },
      ...(main && split([...others, who], shape).subs.includes(who) ? [{ label: "Make him a substitute", go: move([...rest, his]) }] : []),
      ...(main ? [] : [{ label: `Put him in the ${shape.word}`, go: move([his, ...rest]) }]),
      ...(canBeClassic(who) ? [{ label: base.w.classic === who ? "Play his in-season card" : "Play his classic card", go: () => { turn(who); setWho(null); } }] : []),
      { label: "Remove", go: move(rest, `Bring ${shortName(who.name)} back`) },
    ];
  })();
  const sheet: SheetPlayer | null = who && pool ? {
    slug: who.slug, name: who.name, art: who.art, club: clubName(pool, who), crest: pool.clubs[who.club]!.crest, out: who.out, cl: who.cl, run: pool.clubs[who.club]!.run,
    summary: who.sheet && { ...who.sheet, last: lastStarts(pool, who) }, price: { eur: who.eur, listed: who.listed, classic: who.classic },
  } : null;

  const name = LEAGUE[league].name;
  const undoRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (undo && document.activeElement === document.body) undoRef.current?.focus({ preventScroll: true }); }, [undo]); // the button pressed left with its card
  const bringBack = undo ? <button type="button" ref={undoRef} className="sq-undo" onClick={() => { put([{ ...undo.team, at: Date.now() }]); setLeague(undo.team.league); setOpen(undo.team.id); setUndo(null); }}>{undo.label}</button> : null;
  return (
    <div className="sq-page tb">
      <form className="sq-filters" aria-label="Filters" onSubmit={(e) => e.preventDefault()}>
        <div className="sq-field">
          <span>Team</span>
          <SegmentedControl label="Team" value="mine" options={[{ value: "one", label: "One club" }, { value: "two", label: "Two clubs" }, { value: "any", label: "Any clubs" }, { value: "mine", label: "My team" }]}
            onChange={(v) => {
              const q = new URLSearchParams({ league: league === "CH" ? "LALIGA" : league, ...(v === "one" ? {} : { team: v }), ...(mine ? {} : { mine: "0" }), ...(season === "start" ? { season } : {}) });
              if (v !== "mine") router.push(`/squads?${q}`);
            }} />
        </div>
        {league === "CH" ? null : (
          <div className="sq-field">
            <span>Season</span>
            <SegmentedControl label="Season" value={season} options={[{ value: "now", label: "Now" }, { value: "start", label: "Start of season" }]}
              onChange={(v) => { setSeason(v as Season); if (period === "last") setPeriod("season"); }} />
          </div>
        )}
        <label className="sq-field">
          <span>League</span>
          <select name="league" value={league} onChange={(e) => toLeague(e.target.value as TeamLeague)}>
            {TEAM_LEAGUES.map((l) => <option key={l} value={l}>{LEAGUE[l].name}</option>)}
          </select>
        </label>
        <button type="button" role="switch" aria-checked={mine} className="sq-switch" onClick={() => setMine(!mine)}><span aria-hidden="true" /> Count my cards</button>
        <button type="button" className="sq-cta tb-new" onClick={() => setChoosing(true)}>New team</button>
      </form>

      {pool === null ? (
        <section className="sq-card tb-say" role="status">
          <h2>{failed ? `${name}'s players did not load` : season === "start" ? `No ${name} games from last season` : `${name}'s players are not here yet`}</h2>
          {failed ? <button type="button" className="sq-cta" onClick={again}>Try again</button>
            : <p>{season === "start" ? "The start of season picks from last season's games, and Sofix keeps none for this league." : "They appear after the next refresh works them out, once a day."}</p>}
        </section>
      ) : copying || (current && !pool) ? <Waiting league={league} name={current?.name ?? copying?.name ?? ""} />
        : !current || !pool || !base ? (
          <section className="sq-card tb-say">
            <h2>No {name} team yet</h2>
            <span className="tb-say-acts"><button type="button" className="sq-cta" onClick={() => create(league, "New team", [])}>New team</button>{bringBack}</span>
          </section>
        ) : (
          <>
            <Hero t={current} pool={pool} base={base} mine={mine} absent={absent} onName={(v) => put([{ ...current, name: v, at: Date.now() }])}
              onCopy={() => double(current)} onDrop={() => drop(current)} onWho={setWho} />
            <section className="sq-card sq-team tb-team" aria-labelledby="tb-team-h">
              <div className="sq-team-head"><h2 id="tb-team-h">The team</h2>{bringBack}
                {pick === null || team.some((p) => p.slug === pick) ? <button type="button" className="sq-undo" onClick={() => change(current, { classic: undefined })}>Cheapest classic</button> : null}
              </div>
              {lost.length ? (
                <p className="tb-need">Not in {name}&apos;s list today: {list(lost.map((c) => c.name))}.{" "}
                  <button type="button" className="tb-link" onClick={() => change(current, { cards: current.cards.filter((c) => pool.by.has(c.slug)) }, "Bring them back")}>Take {lost.length === 1 ? "him" : "them"} out</button>
                </p>
              ) : null}
              <Shelves pool={pool} base={base} onWho={setWho} onRemove={remove} onTurn={turn} onAdd={(lock) => setAdding({ lock, out: null, week: null })} />
            </section>
            {team.length ? <Rounds pool={pool} base={base} mine={mine} period={period} onPeriod={setPeriod} last={period === "last" ? got[`${league}:start`] : undefined} onFind={find} /> : null}
          </>
        )}

      {live.length ? <MyTeamSaved rows={rows} current={current?.id ?? null} mine={mine} unsaved={unsaved} onRetry={() => void send()} onOpen={show} onCopy={double} onDrop={drop} /> : null}

      <MyTeamAdd adding={pool && current ? adding : null} pool={pool ?? null} team={team} pick={pick} mine={mine} onWho={setWho} onTake={take} onClose={closeAdd} />
      <SquadPlayerSheet player={sheet} actions={actions} onClose={closeWho} />
      <Choose open={choosing} at={league} pools={pools} onPick={(l) => create(l, "New team", [])} onClose={() => setChoosing(false)} />
    </div>
  );
}

function Hero({ t, pool, base, mine, absent, onName, onCopy, onDrop, onWho }: {
  t: SavedTeam; pool: Pool; base: Base; mine: boolean; absent: Home[]; onName: (v: string) => void; onCopy: () => void; onDrop: () => void; onWho: (p: Pooled) => void;
}) {
  const { team, split: s, w } = base, { shape } = pool;
  const floor = pool.league === "CH" ? null : floorOf(pool); // Champion plays seven and two substitutes, not the best seven of all the cards: its chart counts the paid weeks
  const price = useCents(w.toBuy);
  const more = useMemo(() => (s.full ? oneMore(team, pool, mine, w) : []), [s.full, team, pool, mine, w]);
  const weeks = plural(pool.rounds.length, shape.week);
  return (
    <section className="sq-card sq-hero" data-wide={more.length > 1 ? undefined : ""} aria-label="Price">
      <div className="sq-hero-main">
        <div className="sq-club">
          <LeagueLogo league={pool.league} size={pool.league === "CH" ? 26 : 52} />
          <div className="tb-title">
            <input className="tb-name" name="team-name" aria-label="Team name" autoComplete="off" spellCheck={false} maxLength={60} value={t.name} onChange={(e) => onName(e.target.value)} />
            <p>{pool.league === "CH" ? `Top five leagues, any season, ${weeks}` : `${LEAGUE[pool.league].name}, ${weeks}${pool.season === "start" ? " last season" : ""}`}</p>
          </div>
          <TeamActs name={t.name || "this team"} onCopy={onCopy} onDrop={onDrop} />
        </div>
        <div className="sq-price-row">
          <p className="sq-price">{eur(price)}</p>
          <div className="sq-price-side">
            <b>{plural(team.length, "card")}</b>
            {team.length ? <span>{mine ? `to complete · ${eur(w.full)} for all` : "for all"}{mine && w.own ? <> <em>you own {w.own}</em></> : null}</span> : null}
          </div>
        </div>
        {w.five ? (
          <dl className="sq-stats">
            <div><dt>{shape.week}s with a full {shape.word}</dt><dd>{w.five} of {w.rounds}</dd></div>
            <div><dt>points a {shape.week}</dt><dd>{Math.round(w.mean)}</dd></div>
            {floor === null ? null : <div><dt>over {Math.round(floor)}</dt><dd className={w.over * 2 >= w.rounds ? "good" : undefined}>{w.over} of {w.rounds}</dd></div>}
          </dl>
        ) : null}
        {team.length && !s.full ? <p className="tb-need">Still needs {s.need}</p> : null}
        {absent.length ? <p className="tb-need">{list(absent.map((h) => LEAGUE[h].name))} {absent.length === 1 ? "joins" : "join"} after the next nightly read.</p> : null}
      </div>
      {more.length > 1 ? (
        <StepCurve title="What one more card buys" unit={`points a ${shape.week}`} label="The best single card to add at each price"
          points={more.map(({ p, x, y }) => ({
            key: p?.slug ?? "now", x, y, on: p === null, label: p ? `${p.name}: ${eur(x)} in all, ${Math.round(y)} a ${shape.week}` : `Your team: ${eur(x)}, ${Math.round(y)} a ${shape.week}`,
            pick: () => { if (p) onWho(p); },
          }))} />
      ) : null}
    </section>
  );
}

/** The lineup by position with a place for each card it still lacks, and the substitutes under it. */
function Shelves({ pool, base, onWho, onRemove, onTurn, onAdd }: { pool: Pool; base: Base; onWho: (p: Pooled) => void; onRemove: (p: Pooled) => void; onTurn: (p: Pooled) => void; onAdd: (lock: Pos | null) => void }) {
  const { split: s, w } = base, all = pool.rounds.map((_, i) => i), names = pool.rounds.map((r) => r.name);
  const club = useMemo(() => asClub(pool, base.team), [pool, base.team]);
  const priced = (p: Pooled) => ({ price: cardPrice(p, w.classic === p), yours: w.classic === p ? p.ownedClassic : p.owned });
  const over = (p: Pooled) => {
    const is = w.classic === p, name = shortName(p.name);
    return (
      <>
        <button type="button" className="tb-x" aria-label={`Remove ${p.name}`} title="Remove" onClick={() => onRemove(p)}><svg {...stroke} width="12" height="12" strokeWidth="2.6"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
        {canBeClassic(p) ? (
          <button type="button" className="tb-kind" data-on={is ? "" : undefined} onClick={() => onTurn(p)}
            aria-label={is ? `Classic: play ${name}'s in-season card` : `In-season: play ${name}'s classic card`} title={is ? "Play his in-season card" : `Play his classic card${p.ownedClassic ? ", yours" : `, ${eur(p.classic!)}`}`}>{is ? "Classic" : "In-season"}</button>
        ) : p.cl ? <span className="sq-classic">Classic</span> : null}
      </>
    );
  };
  const shelves = POS.map((pos) => {
    const cards = s.main.filter((p) => p.pos === pos), lack = Math.max(0, pool.shape[pos] - cards.length);
    return { pos, cards, lack, fr: cards.length + (lack || 0.32) };
  });
  const stands = (p: Pooled) => w.weeks.filter((x, i) => x?.five.includes(p) && s.main.some((m) => !scored(m, i))).length;
  const times = (n: number) => (n === 0 ? "never needed so far" : `stands in ${n === 1 ? "once" : n === 2 ? "twice" : `${n} times`}`);
  return (
    <>
      <div className="sq-shelves" style={{ gridTemplateColumns: shelves.map((x) => `minmax(0, ${x.fr}fr)`).join(" "), maxWidth: Math.round(shelves.reduce((a, x) => a + x.fr, 0) * 196 + 78) }}>
        {shelves.map(({ pos, cards, lack }) => (
          <div key={pos} className="sq-shelf">
            <h3>{LABEL[pos]}{cards.length > 1 ? ` · ${cards.length}` : ""}</h3>
            <ul style={{ gridTemplateColumns: [...cards.map(() => "minmax(0, 1fr)"), ...(lack ? Array<string>(lack).fill("minmax(0, 1fr)") : ["46px"])].join(" ") }}>
              {cards.map((p) => (
                <li key={p.slug}>
                  <SquadCard p={club.players[p.slug]!} crest={pool.clubs[p.club]!.crest} from={clubName(pool, p)} classic={p.cl || w.classic === p} {...priced(p)}
                    role={p.sheet?.role ?? null} sheet={p.sheet} weeks={all} names={names} onOpen={() => onWho(p)} over={over(p)} />
                </li>
              ))}
              {Array.from({ length: lack || 1 }, (_, k) => (
                <li key={k} className="tb-slot" data-big={lack ? "" : undefined} data-odd={cards.length % 2 ? "" : undefined}>
                  <button type="button" className="tb-empty" aria-label={`Add a ${ONE[pos]}`} title={`Add a ${ONE[pos]}`} onClick={() => onAdd(pos)}><Plus /><span>Add a {ONE[pos]}</span></button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {s.full || s.subs.length ? (
        <div className="tb-bench">
          <h3>Substitutes{s.subs.length ? ` · ${s.subs.length}` : ""}</h3>
          <ul>
            {s.subs.map((p) => {
              const n = stands(p);
              return (
                <li key={p.slug}>
                  <span className="tb-face"><button type="button" className="sq-art" aria-haspopup="dialog" aria-label={p.name} onClick={() => onWho(p)}><CardArt src={p.art} name={p.name} /></button>{over(p)}</span>
                  <div>
                    <span className="sq-id"><b className="sq-name">{shortName(p.name)}</b><span className="sq-role">{p.sheet?.role ?? p.pos}</span></span>
                    <span className="sq-from tb-from"><SorareImage src={pool.clubs[p.club]!.crest} width={16} height={16} /><span>{clubName(pool, p)}</span></span>
                    <CardBuy {...priced(p)} avg={p.avg} />
                    <CardWeeks p={p} weeks={all} starts={p.starts} names={names} />
                    <span className="tb-line" data-good={n ? "" : undefined}>{times(n)}</span>
                  </div>
                </li>
              );
            })}
            <li className="tb-slot"><button type="button" className="tb-empty" onClick={() => onAdd(null)}><Plus /><span>Add any position</span></button></li>
          </ul>
        </div>
      ) : null}
    </>
  );
}

/** The page's own Who played and replay, reading this team as they read a club. */
function Rounds({ pool, base, mine, period, onPeriod, last, onFind }: {
  pool: Pool; base: Base; mine: boolean; period: Period; onPeriod: (p: Period) => void; last: Got | undefined; onFind: (week: number) => void;
}) {
  const { team, split: s, w } = base;
  const club = useMemo(() => asClub(pool, team), [pool, team]);
  const then = useMemo(() => (isWire(last) ? leaguePool(last) : null), [last]);
  const before = useMemo(() => (last === undefined ? undefined : then && asClub(then, team.flatMap((p) => then.by.get(p.slug) ?? []))), [last, then, team]);
  const played = useMemo(() => replayOf(pool, base, mine), [pool, base, mine]);
  const own = useMemo(() => ({
    xs: played.xs, champion: pool.league === "CH" ? { classics: new Set(team.filter((p) => p.cl).map((p) => p.slug)), club: (slug: string) => pool.by.get(slug)?.club ?? -1, apart: pool.apart } : undefined,
  }), [played, pool, team]);
  const who = useMemo(() => ({
    word: pool.shape.word, has: (i: number) => !!w.weeks[i], find: s.full ? onFind : null, subs: new Set(s.subs.map((p) => p.slug)), noLast: pool.league === "CH",
    versus: (slug: string, at: number | string) => versusOf(period === "last" && then ? then : pool, slug, at),
  }), [pool, w, s, onFind, period, then]);
  return (
    <>
      <WhoPlayed club={club} cards={[...s.main, ...s.subs].map((p) => p.slug)} period={period} onPeriod={onPeriod} last={before} start={pool.season === "start"} own={who} />
      {played.team || played.seven ? (
        <Replay key={`${pool.league}:${pool.season}`} data={{ team: "mine", captain: pool.captain, seasonBonus: pool.seasonBonus, board: pool.board, arenaLines: pool.lines }}
          club={club} team={played.team} seven={played.seven} initial={played.team ? "pro" : "arena"} mine={mine} own={own} />
      ) : null}
    </>
  );
}

/** What a new team is for: one league's five, or Champion's seven. */
function Choose({ open, at, pools, onPick, onClose }: { open: boolean; at: TeamLeague; pools: Partial<Record<TeamLeague, Pool | null>>; onPick: (l: TeamLeague) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useSheet(dialog, open, onClose);
  const plays = (l: TeamLeague) => { const p = pools[l]; return l === "CH" ? "The top five leagues together, any season" : p ? (p.lines.length ? "Pro and Arena" : "Pro") : null; };
  return (
    <dialog ref={dialog} className="pl-scrim sq-ps-scrim" aria-labelledby="tb-choose-h" onClose={onClose}>
      {open ? (
        <div className="tb-choose">
          <header><h2 id="tb-choose-h">New team</h2><button type="button" className="sq-ps-close" onClick={onClose}>Close</button></header>
          <ul>
            {TEAM_LEAGUES.map((l) => (
              <li key={l} data-big={l === "CH" ? "" : undefined}>
                <button type="button" aria-current={l === at ? "true" : undefined} onClick={() => onPick(l)}>
                  <LeagueLogo league={l} size={l === "CH" ? 30 : 36} /><b>{LEAGUE[l].name}</b><em>{l === "CH" ? "Seven cards" : "Five cards"}</em>{plays(l) ? <small>{plays(l)}</small> : null}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </dialog>
  );
}

/** The hero and the team while the league's players load: the same cards, in the same places. */
function Waiting({ league, name }: { league: TeamLeague; name: string }) {
  const shape = shapeOf(league);
  const line = (width: string, height: number) => <span className="skeleton" style={{ display: "block", width, height }} />;
  return (
    <>
      <section className="sq-card sq-hero" role="status" aria-label="Loading your team">
        <div className="sq-hero-main">
          <div className="sq-club"><LeagueLogo league={league} size={league === "CH" ? 26 : 52} /><div className="tb-title"><b className="tb-name">{name}</b><p>{LEAGUE[league].name}</p></div></div>
          <div className="sq-price-row">{line("min(360px, 80%)", 94)}</div>
          {line("min(520px, 100%)", 24)}
        </div>
        <span className="skeleton tb-wait-curve" />
      </section>
      <section className="sq-card sq-team tb-team" aria-hidden="true">
        <div className="sq-team-head"><h2>The team</h2></div>
        <div className="sq-shelves" style={{ gridTemplateColumns: POS.map((p) => `minmax(0, ${shape[p] + 0.32}fr)`).join(" "), maxWidth: (shape.size + 0.28) * 196 + 78 }}>
          {POS.map((pos) => (
            <div key={pos} className="sq-shelf">
              <h3>{LABEL[pos]}</h3>
              <ul>{Array.from({ length: shape[pos] }, (_, k) => <li key={k}><span className="sq-art skeleton" />{line("70%", 18)}{line("50%", 14)}{line("100%", 33)}{line("100%", 76)}{line("100%", 44)}{line("60%", 14)}</li>)}</ul>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
