"use client";

import { useDeferredValue, useMemo, useRef, useState } from "react";
import { day, eur, oppCode, shortName } from "../../lib/squads";
import {
  baseOf, BINS, FINDS, flagsOf, gains, gapText, HOMES, LABEL, LEAGUE, list, matches, NO_FILTERS, ONE, plural, POS, priceRange, roleOf, sortPlayers, usedFilters,
  type Filters, type Find, type ClassicPick, type Pool, type Pooled, type Pos,
} from "../../lib/squadTeam";
import CardArt from "../cards/CardArt";
import SorareImage from "../play/SorareImage";
import SegmentedControl from "../SegmentedControl";
import { CardBuy, cardPrice, CardStats, CardWeeks, OutPill } from "./SquadCard";
import { signed, useSheet } from "./SquadPlayerSheet";

/** What is being looked for: one position or any, someone for `out`, someone with a score in round `week`. */
export type Adding = { lock: Pos | null; out: Pooled | null; week: number | null };
type Props = { pool: Pool; team: Pooled[]; pick: ClassicPick; mine: boolean; onWho: (p: Pooled) => void; onTake: (picks: Pooled[]) => void; onClose: () => void };

const PAGE = 12;
const AVERAGES = [0, 45, 50, 55, 60], SHARES = [0, 0.5, 0.75, 0.9];
const toggled = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);

/** Finding players for a team: search, filters, and what each one does for it. */
export default function MyTeamAdd({ adding, pool, ...rest }: Omit<Props, "pool"> & { adding: Adding | null; pool: Pool | null }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useSheet(dialog, adding !== null, rest.onClose);
  return (
    <dialog ref={dialog} className="pl-scrim sq-ps-scrim tb-ad-scrim" aria-labelledby="tb-ad-h"
      onClose={(e) => { if (!e.currentTarget.open) rest.onClose(); }} /* the last search closing must not shut the next one */>
      {adding && pool ? <Finder key={`${adding.lock}:${adding.out?.slug}:${adding.week}`} adding={adding} pool={pool} {...rest} /> : null}
    </dialog>
  );
}

function Finder({ adding: { lock, out, week }, pool, team, pick, mine, onWho, onTake, onClose }: Props & { adding: Adding }) {
  const start: Filters = { ...NO_FILTERS, weeks: week === null ? [] : [week] };
  const [f, setF] = useState(start);
  const [sort, setSort] = useState<Find>("fit");
  const [page, setPage] = useState(0);
  const [picks, setPicks] = useState<Pooled[]>([]);
  const [rail, setRail] = useState(false);
  const set = (next: Partial<Filters>) => { setF((was) => ({ ...was, ...next })); setPage(0); };
  const { shape } = pool, ch = pool.league === "CH";

  const base = useMemo(() => baseOf(team.filter((p) => p !== out), pool, mine, pick), [team, out, pool, mine, pick]);
  const from = useMemo(() => pool.players.filter((p) => !team.includes(p) && (!lock || p.pos === lock)), [pool, team, lock]);
  const rate = useMemo(() => gains(pool, base, from, mine), [pool, base, from, mine]);
  const asked = useDeferredValue(f); // typing stays ahead of the search
  const { bins, hits } = useMemo(() => matches(pool, from, asked, mine), [pool, from, asked, mine]);
  const sorted = useMemo(() => sortPlayers(hits, sort, pool, base, rate, mine), [hits, sort, pool, base, rate, mine]);
  const pages = Math.max(1, Math.ceil(sorted.length / PAGE)), at = Math.min(page, pages - 1), high = Math.max(1, ...bins);
  const roles = useMemo(() => {
    const of = new Map(from.filter((p) => !f.pos || p.pos === f.pos).map((p) => [roleOf(p), p.pos]));
    return [...of].sort((a, z) => POS.indexOf(a[1]) - POS.indexOf(z[1]) || a[0].localeCompare(z[0])).map(([r]) => r);
  }, [from, f.pos]);

  const grown = useMemo(() => baseOf(out ? team.flatMap((p) => (p === out ? picks : [p])) : [...team, ...picks], pool, mine, pick), [team, out, picks, pool, mine, pick]);
  const gaps = base.split.full ? base.w.gaps : [], hot = new Set(gaps), weeks = [...new Set([...gaps, ...f.weeks])].sort((a, z) => a - z);
  const used = usedFilters(f), all = pool.rounds.map((_, i) => i), names = pool.rounds.map((r) => r.name), clear = () => { setF(NO_FILTERS); setPage(0); };
  const title = out ? `Someone for ${shortName(out.name)}` : lock ? `Add a ${ONE[lock]}` : "Add a player";
  const says = (p: Pooled) => (sort === "next"
    ? `next ${pool.clubs[p.club]!.run.slice(0, 3).map((g) => oppCode(g.opponent)).join(", ") || "none yet"}`
    : gapText(rate.get(p)!, base));
  const clubs = pool.clubs.map((c, i) => ({ c, i })).filter(({ c, i }) => !ch || c.home === f.home || f.clubs.includes(i)).sort((a, z) => a.c.name.localeCompare(z.c.name));
  return (
    <div className="tb-ad">
      <header className="tb-ad-head"><h2 id="tb-ad-h">{title}</h2><button type="button" className="sq-ps-close" onClick={onClose}>Close</button></header>
      <div className="tb-ad-tools">
        <label className="tb-q">
          <span className="sq-sr">Search players or clubs</span>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input name="player-search" type="search" autoComplete="off" spellCheck={false} placeholder={lock ? `${LABEL[lock].replace(/r$/, "rs")} or clubs…` : "Players or clubs…"} value={f.q} onChange={(e) => set({ q: e.target.value })} />
        </label>
        {lock ? null : (
          <SegmentedControl label="Position" value={f.pos} options={[{ value: "", label: "All" }, ...POS.map((p) => ({ value: p, label: p }))]} onChange={(v) => set({ pos: v as Pos | "", roles: [] })} />
        )}
        <button type="button" className="sq-undo tb-rail-btn" aria-expanded={rail} aria-controls="tb-rail" onClick={() => setRail(!rail)}>Filters{used ? ` (${used})` : ""}</button>
        <select className="sq-sort" aria-label="Sort" value={sort} onChange={(e) => { setSort(e.target.value as Find); setPage(0); }}>
          {FINDS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
      </div>

      <div className="tb-ad-body">
        <aside id="tb-rail" className="tb-rail" data-open={rail ? "" : undefined} aria-label="Filters">
          <div className="tb-rail-top">
            <b aria-live="polite">{plural(sorted.length, lock ? ONE[lock] : "player")}</b>
            {used ? <button type="button" className="tb-link" onClick={clear}>Clear {plural(used, "filter")}</button> : null}
          </div>
          {weeks.length ? (
            <div className="tb-f"><h3>Played when you had no {shape.word}</h3>
              <div className="tb-chips">
                {weeks.map((i) => <button key={i} type="button" aria-pressed={f.weeks.includes(i)} onClick={() => set({ weeks: toggled(f.weeks, i) })}><b>{pool.rounds[i]!.tag}</b> {day(pool.rounds[i]!.date)}</button>)}
              </div>
            </div>
          ) : null}
          {ch ? (
            <div className="tb-f"><h3>League</h3>
              <div className="tb-homes">
                {HOMES.filter((h) => pool.wires[h]).map((h) => (
                  <button key={h} type="button" aria-pressed={f.home === h} aria-label={LEAGUE[h].name} title={LEAGUE[h].name} onClick={() => set({ home: f.home === h ? "" : h, clubs: [], roles: [] })}>
                    <SorareImage src={LEAGUE[h].logo} width={28} height={28} />
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {clubs.length ? (
            <div className="tb-f"><h3>Clubs</h3>
              <div className="tb-crests">
                {clubs.map(({ c, i }) => (
                  <button key={i} type="button" aria-pressed={f.clubs.includes(i)} aria-label={c.name} title={c.name} onClick={() => set({ clubs: toggled(f.clubs, i) })}><SorareImage src={c.crest} width={26} height={26} /></button>
                ))}
              </div>
            </div>
          ) : null}
          <div className="tb-f"><h3>Price <span>{priceRange(f.lo, f.hi)}</span></h3>
            <div className="tb-hist" aria-hidden="true">{bins.map((n, i) => <i key={i} data-on={i >= f.lo && i < f.hi ? "" : undefined} style={{ height: Math.max(n ? 4 : 1, Math.round((n / high) * 44)) }} />)}</div>
            <div className="tb-range">
              <span style={{ left: `${(f.lo / BINS) * 100}%`, right: `${100 - (f.hi / BINS) * 100}%` }} />
              <input type="range" min={0} max={BINS} aria-label="Lowest price" aria-valuetext={priceRange(f.lo, BINS)} value={f.lo} onChange={(e) => set({ lo: Math.min(Number(e.target.value), f.hi - 1) })} />
              <input type="range" min={0} max={BINS} aria-label="Highest price" aria-valuetext={priceRange(0, f.hi)} value={f.hi} onChange={(e) => set({ hi: Math.max(Number(e.target.value), f.lo + 1) })} />
            </div>
          </div>
          <div className="tb-f"><h3>Average a start</h3>
            <SegmentedControl label="Average a start" value={String(f.avg)} options={AVERAGES.map((v) => ({ value: String(v), label: v ? `${v}+` : "Any" }))} onChange={(v) => set({ avg: Number(v) })} />
          </div>
          <div className="tb-f"><h3>Starts</h3>
            <SegmentedControl label="Share of games started" value={String(f.starts)} options={SHARES.map((v) => ({ value: String(v), label: v ? `${v * 100}%` : "Any" }))} onChange={(v) => set({ starts: Number(v) })} />
          </div>
          {roles.length > 1 ? (
            <div className="tb-f"><h3>Role</h3>
              <div className="tb-chips">{roles.map((r) => <button key={r} type="button" aria-pressed={f.roles.includes(r)} onClick={() => set({ roles: toggled(f.roles, r) })}>{r}</button>)}</div>
            </div>
          ) : null}
          <div className="tb-f tb-flags">
            {flagsOf(pool.league).map(([k, label]) => <button key={k} type="button" role="switch" aria-checked={f.flags.includes(k)} onClick={() => set({ flags: toggled(f.flags, k) })}>{label}<i aria-hidden="true" /></button>)}
          </div>
        </aside>

        <div className="tb-list">
          {sorted.length ? (
            <ul className="tb-grid">
              {sorted.slice(at * PAGE, at * PAGE + PAGE).map((p) => {
                const on = picks.includes(p), line = says(p), crest = pool.clubs[p.club]!.crest;
                return (
                  <li key={p.slug} data-on={on ? "" : undefined} onContextMenu={(e) => { e.preventDefault(); onWho(p); }}>
                    <button type="button" className="sq-art" aria-pressed={on} aria-label={`Choose ${p.name}`} onClick={() => setPicks(out ? (on ? [] : [p]) : toggled(picks, p))}>
                      <CardArt src={p.art} name={p.name} />
                      {p.out ? <OutPill out={p.out} /> : null}
                      <span className="sq-badge"><SorareImage src={crest} width={18} height={18} /></span>
                      {p.owned ? <span className="sq-own">Yours</span> : null}
                      {p.cl ? <span className="sq-classic">Classic</span> : null}
                      <span className="tb-tick" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg></span>
                    </button>
                    <button type="button" className="sq-id tb-who" aria-haspopup="dialog" aria-label={`${p.name}: his games and stats`} onClick={() => onWho(p)}><b className="sq-name">{shortName(p.name)}</b><span className="sq-role">{roleOf(p)}</span></button>
                    <CardBuy price={cardPrice(p, false)} yours={p.owned} avg={p.avg} />
                    <CardStats of={p.sheet} />
                    <CardWeeks p={p} weeks={all} starts={p.starts} names={names} hot={gaps.length ? hot : undefined} />
                    <span className="tb-line" title="All-around a start, this season and last">
                      <b>{p.sheet?.aa != null ? signed(p.sheet.aa) : "-"}</b> AA a game{line ? <em data-good={sort === "next" ? undefined : ""}>{line}</em> : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : <div className="tb-none"><b>Nobody fits all of these</b><button type="button" className="sq-undo" onClick={clear}>Clear the filters</button></div>}
        </div>
      </div>

      <footer className="tb-ad-foot">
        {picks.length ? (
          <span className="tb-picked">
            {picks.slice(-8).map((p) => <button key={p.slug} type="button" aria-label={`Take out ${p.name}`} title={`Take out ${p.name}`} onClick={() => setPicks(picks.filter((x) => x !== p))}><CardArt src={p.art} name={p.name} /></button>)}
          </span>
        ) : null}
        <span className="tb-sum" aria-live="polite">
          <b>{picks.length > 3 ? `With ${picks.length} more players` : picks.length ? `With ${list(picks.map((p) => shortName(p.name)))}` : out ? `Without ${shortName(out.name)}` : "Your team now"}{grown.team.length ? <em>{eur(grown.w.toBuy)}</em> : null}</b>
          <span>{!grown.team.length ? "No cards yet" : grown.split.full ? `a full ${shape.word} in ${grown.w.five} of ${grown.w.rounds} ${shape.week}s, ${Math.round(grown.w.mean)} points each` : `still needs ${grown.split.need}`}</span>
        </span>
        {pages > 1 ? (
          <nav className="sq-pager" aria-label="Pages of players">
            <span>{at + 1} of {pages}</span>
            <button type="button" aria-label="Previous players" disabled={at === 0} onClick={() => setPage(at - 1)}>‹</button>
            <button type="button" aria-label="More players" disabled={at === pages - 1} onClick={() => setPage(at + 1)}>›</button>
          </nav>
        ) : null}
        <button type="button" className="sq-cta" disabled={!picks.length} onClick={() => onTake(picks)}>{out ? "Swap" : picks.length > 1 ? `Add ${picks.length} players` : "Add"}</button>
      </footer>
    </div>
  );
}
