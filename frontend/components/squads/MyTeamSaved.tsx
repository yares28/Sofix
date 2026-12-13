"use client";

import { useState } from "react";
import { eur } from "../../lib/squads";
import { clubName, LEAGUE, list, plural, SAVED_SORTS, savedRows, TEAM_LEAGUES, type Row, type SavedFilters, type SavedSort, type SavedTeam, type TeamLeague } from "../../lib/squadTeam";
import CardArt from "../cards/CardArt";
import SorareImage from "../play/SorareImage";
import { LeagueLogo, TeamActs } from "./MyTeam";

const PAGE = 12;
type Waiting = { t: SavedTeam; pool: null | undefined };

/** The teams he saved, at today's lowest prices: found by league, club, price and how many rounds they fill. */
export default function MyTeamSaved({ rows, current, mine, unsaved, onRetry, onOpen, onCopy, onDrop }: {
  rows: (Row | Waiting)[]; current: string | null; mine: boolean; unsaved: boolean; onRetry: () => void;
  onOpen: (t: SavedTeam) => void; onCopy: (t: SavedTeam) => void; onDrop: (t: SavedTeam) => void;
}) {
  const [f, setF] = useState<SavedFilters>({ league: "", club: "", max: "", five: "", sort: "recent" });
  const [page, setPage] = useState(0);
  const set = (next: Partial<SavedFilters>) => { setF((was) => ({ ...was, ...next })); setPage(0); };
  const ready = rows.filter((r): r is Row => !!r.pool);
  // a team whose league is still loading keeps its row; one that cannot be judged yet is hidden only by a filter it would need to be judged for
  const late = rows.filter((r): r is Waiting => !r.pool && (!f.league || r.t.league === f.league) && !f.club && !f.max && !f.five);
  const shown: (Row | Waiting)[] = [...savedRows(ready, f), ...late];
  const clubs = [...new Set(ready.filter((r) => !f.league || r.t.league === f.league).flatMap((r) => r.team.map((p) => clubName(r.pool, p))))].sort((a, z) => a.localeCompare(z));
  const pages = Math.max(1, Math.ceil(shown.length / PAGE)), at = Math.min(page, pages - 1);
  return (
    <section className="sq-card tb-saved" aria-labelledby="tb-saved-h">
      <div className="tb-saved-head">
        <h2 id="tb-saved-h">My teams</h2>
        {unsaved ? <p className="tb-unsaved" role="status">Saved on this device only <button type="button" className="tb-link" onClick={onRetry}>Try again</button></p> : null}
        <label className="sq-field"><span>League</span>
          <select name="saved-league" value={f.league} onChange={(e) => set({ league: e.target.value as TeamLeague | "", club: "" })}><option value="">All</option>{TEAM_LEAGUES.map((l) => <option key={l} value={l}>{LEAGUE[l].name}</option>)}</select></label>
        <label className="sq-field"><span>Club</span>
          <select name="saved-club" value={f.club} onChange={(e) => set({ club: e.target.value })}><option value="">All</option>{clubs.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
        <label className="sq-field"><span>Price up to</span>
          <span className="sq-euro"><i aria-hidden="true">€</i><input name="saved-max" autoComplete="off" inputMode="decimal" placeholder="Any" value={f.max} onChange={(e) => set({ max: e.target.value })} /></span></label>
        <label className="sq-field"><span>Full lineup in</span>
          <select name="saved-five" value={f.five} onChange={(e) => set({ five: e.target.value })}>
            <option value="">Any</option><option value="0.8">80% of games or more</option><option value="0.9">90% of games or more</option><option value="1">Every game</option>
          </select></label>
        <label className="sq-field"><span>Sort</span>
          <select name="saved-sort" value={f.sort} onChange={(e) => set({ sort: e.target.value as SavedSort })}>{SAVED_SORTS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select></label>
      </div>
      {shown.length ? (
        <ul className="tb-rows">
          {shown.slice(at * PAGE, at * PAGE + PAGE).map((r) => (
            <li key={r.t.id} data-cur={r.t.id === current ? "" : undefined}>
              <button type="button" className="tb-row-name" aria-current={r.t.id === current ? "true" : undefined} onClick={() => onOpen(r.t)}>
                <LeagueLogo league={r.t.league} size={r.t.league === "CH" ? 15 : 28} />
                <span><b>{r.t.name || "No name"}</b><small>{LEAGUE[r.t.league].name}</small>{r.pool ? <Clubs r={r as Row} /> : null}</span>
              </button>
              {r.pool ? <Numbers r={r as Row} mine={mine} /> : <Blank r={r as Waiting} />}
              <TeamActs name={r.t.name || "this team"} onCopy={() => onCopy(r.t)} onDrop={() => onDrop(r.t)} />
            </li>
          ))}
        </ul>
      ) : <p className="tb-need">No team matches these filters.</p>}
      {pages > 1 ? (
        <nav className="sq-pager" aria-label="Pages of teams">
          <span>{at + 1} of {pages}</span>
          <button type="button" aria-label="Previous teams" disabled={at === 0} onClick={() => setPage(at - 1)}>‹</button>
          <button type="button" aria-label="More teams" disabled={at === pages - 1} onClick={() => setPage(at + 1)}>›</button>
        </nav>
      ) : null}
    </section>
  );
}

/** The crests of the clubs its cards come from, the lineup's first. */
function Clubs({ r: { split: s, pool } }: { r: Row }) {
  const ids = [...new Set([...s.main, ...s.subs].map((p) => p.club))], shown = ids.slice(0, 8), names = ids.map((i) => pool.clubs[i]!.name);
  return ids.length ? (
    <span className="tb-clubs" role="img" aria-label={list(names)} title={list(names)}>
      {shown.map((i) => <SorareImage key={i} src={pool.clubs[i]!.crest} width={18} height={18} />)}{ids.length > shown.length ? <em>+{ids.length - shown.length}</em> : null}
    </span>
  ) : null;
}

function Numbers({ r: { split: s, w, team, pool }, mine }: { r: Row; mine: boolean }) {
  const { shape } = pool;
  return (
    <>
      <span className="tb-thumbs" aria-hidden="true">
        {[...s.main, ...s.subs].slice(0, 10).map((p) => <i key={p.slug} data-sub={s.subs.includes(p) ? "" : undefined} title={p.name}><CardArt src={p.art} name={p.name} /></i>)}
        {Array.from({ length: shape.size - s.main.length }, (_, k) => <i key={k} className="tb-blank" />)}
      </span>
      {s.full ? <span className="tb-num"><b>{w.five} of {w.rounds}</b><small>with a full {shape.word}</small></span> : <span className="tb-num"><b>{s.main.length} of {shape.size} cards</b><small>in the team</small></span>}
      <span className="tb-num">{s.full ? <><b>{Math.round(w.mean)}</b><small>a {shape.week}</small></> : null}</span>
      <span className="tb-num"><b>{eur(w.full)}</b><small>{mine && w.own ? `you own ${w.own} of ${team.length}` : plural(team.length, "card")}</small></span>
      <span className="tb-num tb-buy"><b>{eur(w.toBuy)}</b><small>to complete</small></span>
    </>
  );
}

/** A row whose league is still loading, or is not written yet. */
function Blank({ r }: { r: Waiting }) {
  const bone = (w: number) => <span className="tb-num"><span className="skeleton" style={{ width: w, height: 36 }} /></span>;
  return (
    <>
      <span className="tb-thumbs" aria-hidden="true">{r.t.cards.slice(0, 10).map((c) => <i key={c.slug} className={r.pool === undefined ? "skeleton" : undefined} title={c.name} />)}</span>
      {r.pool === undefined ? <>{bone(80)}{bone(60)}{bone(80)}<span className="tb-num tb-buy"><span className="skeleton" style={{ width: 80, height: 36 }} /></span></>
        : <span className="tb-num tb-off"><small>{LEAGUE[r.t.league].name}&apos;s prices are not here yet</small></span>}
    </>
  );
}
