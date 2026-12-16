"use client";

import { useState, type CSSProperties } from "react";
import type { CompFigures, SquadEntry } from "../../lib/teamDynamics";
import type { RunInRow } from "../../lib/teamPage";
import { Card, ClubCrest, Segmented, fmt, nameOf, pct, shortName, signed, type People } from "./bits";
import { versus } from "../../lib/venue";

const TIERS = [
  ["Star", "85%+ of minutes"],
  ["Key", "65–85%"],
  ["Important", "45–65%"],
  ["Rotation", "20–45%"],
  ["Fringe", "under 20%"],
  ["Reserves", "no minutes yet"],
] as const;

function Player({ p, people, rank, big }: { p: SquadEntry; people: People; rank: number; big: boolean }) {
  const name = nameOf(people, p.slug);
  const label = `${name}, ${p.pos}, ${pct(p.share)} of minutes${p.avg !== null ? `, usual ${Math.round(p.avg)}` : ""}`;
  if (!big) {
    return (
      <li className="tp-pl tp-pl-small" aria-label={label}>
        <Card slug={p.slug} people={people} />
        <b>{shortName(name)}</b>
        <span className="tp-sub">{p.mins ? `${pct(p.share)} · ` : ""}{p.pos}</span>
      </li>
    );
  }
  return (
    <li className="tp-pl" aria-label={label}>
      <span className="tp-pl-rank">{rank}</span>
      {p.move !== null && (
        <span className={`tp-pl-move ${p.move > 0 ? "tp-up" : p.move < 0 ? "tp-down" : ""}`} title="places gained or lost over the last five">
          {p.move > 0 ? `▲${p.move}` : p.move < 0 ? `▼${-p.move}` : "–"}
        </span>
      )}
      <Card slug={p.slug} people={people} />
      <div className="tp-pl-name">
        <b>{shortName(name)}</b>
        <span>{p.pos}</span>
      </div>
      <div className="tp-pl-share" aria-hidden="true">
        <span style={{ width: `${p.share * 100}%` }} />
        <i style={{ left: `calc(${p.last5 * 100}% - 1px)` }} title="last five games" />
      </div>
      <div className="tp-pl-figs">
        <span>{pct(p.share)}</span>
        {p.avg !== null && (
          <span>
            <b>{Math.round(p.avg)}</b> {p.lo}–{p.hi}
          </span>
        )}
      </div>
      <div className={`tp-pl-ga ${p.goals || p.assists ? "tp-good" : ""}`}>
        {p.goals}G {p.assists}A
      </div>
    </li>
  );
}

/** Every player of the club by share of minutes, in six tiers; the first three big. */
export function WhoPlays({ comp, people }: { comp: CompFigures; people: People }) {
  const rank = new Map(comp.squad.map((p, i) => [p.slug, i + 1]));
  return (
    <section className="tp-panel tp-who">
      <header className="tp-head">
        <h2>Who plays</h2>
        <span className="tp-head-sub">all {comp.squad.length} players, by share of minutes · arrow: places gained or lost over the last five</span>
      </header>
      {[TIERS.slice(0, 3), TIERS.slice(3, 5), TIERS.slice(5)].map((band, b) => (
        <div key={b} className={`tp-band tp-band-${b}`}>
          {band.map(([tier, range]) => {
            const members = comp.squad.filter((p) => p.tier === tier);
            if (!members.length) return null;
            return (
              <div key={tier} className="tp-tier" style={{ "--n": members.length } as CSSProperties}>
                <h3>
                  {tier} <span>{range}</span>
                  <span className="tp-tier-n">{members.length}</span>
                </h3>
                <ol>
                  {members.map((p) => (
                    <Player key={p.slug} p={p} people={people} rank={rank.get(p.slug)!} big={b === 0} />
                  ))}
                </ol>
              </div>
            );
          })}
        </div>
      ))}
    </section>
  );
}

/** Sorare points of a usual start for each euro of an in-season Limited card. */
export function CardPicks({ comp, people }: { comp: CompFigures; people: People }) {
  const rows = comp.picks.rows;
  const top = Math.max(1, ...rows.map((r) => r.ppe));
  const bySlug = new Map(comp.squad.map((p) => [p.slug, p]));
  return (
    <section className="tp-panel tp-picks">
      <header className="tp-head">
        <h2>Card picks</h2>
        <span className="tp-head-sub">
          Sorare points for each euro of his lowest Limited price · {comp.picks.priced} of {comp.picks.of} players priced
        </span>
      </header>
      {rows.length === 0 ? (
        <p className="tp-sub">No in-season Limited price for a player who starts.</p>
      ) : (
        <ol className="tp-picks-row">
          {rows.map((r, i) => {
            const p = bySlug.get(r.slug);
            const positions = people[r.slug]?.pos;
            return (
              <li key={r.slug} className={i === 0 ? "tp-best" : ""}>
                <Card slug={r.slug} people={people} />
                <div className="tp-pick-name">
                  <b>{shortName(nameOf(people, r.slug))}</b>
                  <span>{positions?.length ? positions.join("/") : p?.pos}</span>
                </div>
                <div className="tp-pick-ppe">
                  <b>{fmt(r.ppe)}</b> pts per €
                </div>
                <div className="tp-track" aria-hidden="true">
                  <span className="tp-w" style={{ width: `${(r.ppe / top) * 100}%` }} />
                </div>
                <p className="tp-sub">
                  €{r.eur.toFixed(2)} · averages {p?.avg !== null && p?.avg !== undefined ? Math.round(p.avg) : "–"} · plays {p ? pct(p.share) : "–"}
                </p>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

/** The club and the two clubs above and below it, each with its next five LaLiga games. */
export function RunIn({ rows }: { rows: RunInRow[] }) {
  const top = Math.max(1, ...rows.map((r) => r.xp));
  return (
    <section className="tp-panel tp-runin">
      <h2>Run-in</h2>
      <p className="tp-head-sub">the two clubs above and below, next five LaLiga games, expected points</p>
      <ol>
        {rows.map((r, i) => (
          <li key={r.club.code} className={r.me ? "tp-me" : ""} style={{ "--d": `${i * 60}ms` } as CSSProperties}>
            <span className="tp-runin-club" title={r.club.name}>
              <ClubCrest club={r.club} size={22} />
              <span>{r.pos}</span>
            </span>
            <span className="tp-runin-games">
              {r.games.map((g, j) => (
                <span key={j} className={`tp-ring tp-b${g.bucket ?? 3}`} title={`${versus(g.venue === "H", g.opp.name)}${g.win !== null ? `: ${pct(g.win)} to win` : ""}`}>
                  <ClubCrest club={g.opp} size={18} />
                </span>
              ))}
            </span>
            <b className="tp-runin-xp">{fmt(r.xp)}</b>
            <span className="tp-runin-bar" aria-hidden="true">
              <span style={{ width: `${(r.xp / top) * 100}%` }} />
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function SetPieces({ comp, people }: { comp: CompFigures; people: People }) {
  const sp = comp.setPieces;
  const fk = (t: { setPieces: number; corners: number }) => t.setPieces - t.corners;
  const teamFk = fk(sp.team);
  const maxC = Math.max(1, ...sp.takers.map((t) => t.corners));
  const maxF = Math.max(1, ...sp.takers.map(fk));
  return (
    <section className="tp-panel tp-set">
      <header className="tp-head">
        <h2>Set pieces</h2>
        <span className="tp-head-sub">
          {sp.team.corners} corners, {teamFk} free kicks, {sp.team.pens} {sp.team.pens === 1 ? "penalty" : "penalties"} in {sp.games} games
        </span>
      </header>
      {sp.games === 0 ? (
        <p className="tp-sub">Waiting for the set pieces of the kept games.</p>
      ) : (
        <table className="tp-set-table">
          <thead>
            <tr>
              <th scope="col"><span className="visually-hidden">Player</span></th>
              <th scope="col">Corners</th>
              <th scope="col">Free kicks</th>
              <th scope="col">Shots</th>
              <th scope="col">Penalties</th>
            </tr>
          </thead>
          <tbody>
            {sp.takers.map((t) => (
              <tr key={t.slug}>
                <th scope="row">
                  <span className="tp-set-who">
                    <Card slug={t.slug} people={people} className="tp-card-xs" />
                    {shortName(nameOf(people, t.slug))}
                  </span>
                </th>
                <td>
                  <div className="tp-set-cell">
                    <b>{t.corners}</b>
                    <span>{sp.team.corners ? pct(t.corners / sp.team.corners) : "–"}</span>
                  </div>
                  <div className="tp-track" aria-hidden="true">
                    <span className="tp-ink" style={{ width: `${(t.corners / maxC) * 100}%` }} />
                  </div>
                </td>
                <td>
                  <div className="tp-set-cell">
                    <b>{fk(t)}</b>
                    <span>{teamFk ? pct(fk(t) / teamFk) : "–"}</span>
                  </div>
                  <div className="tp-track" aria-hidden="true">
                    <span className="tp-teal" style={{ width: `${(fk(t) / maxF) * 100}%` }} />
                  </div>
                </td>
                <td className="tp-num">{t.freeKickShots}</td>
                <td className="tp-num">{t.pens ? `${t.pensIn}/${t.pens}` : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="tp-foot">Shots: direct free kicks at goal · penalties: scored of taken</p>
    </section>
  );
}

/** Goal difference a game with each player on the pitch and without him (270 minutes on, 180 off at least). */
export function WithWithout({ comp, people }: { comp: CompFigures; people: People }) {
  const [side, setSide] = useState(0);
  const all = comp.withWithout;
  const up = all.filter((r) => r.diff > 0.05);
  const down = all.filter((r) => r.diff <= 0.05).reverse();
  const list = (side === 0 ? up : down).slice(0, 12);
  const max = Math.max(1, ...all.map((r) => Math.max(Math.abs(r.on), Math.abs(r.off))));
  const x = (v: number) => 50 + (v / max) * 46;
  return (
    <section className="tp-panel tp-ww">
      <header className="tp-ww-head">
        <div>
          <h2>With and without him</h2>
          <p className="tp-head-sub">goal difference a game</p>
        </div>
        {all.length > 0 && (
          <Segmented
            label="Players"
            value={side}
            onChange={setSide}
            options={[
              { value: 0, label: "Better with", n: up.length },
              { value: 1, label: "Better without", n: down.length },
            ]}
          />
        )}
      </header>
      {all.length === 0 ? (
        <p className="tp-sub">No player has 270 minutes on the pitch and 180 off it yet.</p>
      ) : (
        <>
          <ul className="tp-legend">
            <li><i className="tp-dot-on" />with him</li>
            <li><i className="tp-dot-off" />without him</li>
          </ul>
          <ol className="tp-ww-rows">
            {list.map((r) => {
              const a = x(r.on), o = x(r.off);
              return (
                <li key={r.slug}>
                  <Card slug={r.slug} people={people} className="tp-card-xs" />
                  <span className="tp-ww-name">
                    <b>{shortName(nameOf(people, r.slug))}</b>
                    <span>
                      {signed(r.on)} / {signed(r.off)}
                    </span>
                  </span>
                  <span className="tp-ww-track" aria-hidden="true">
                    <i className="tp-ww-zero" />
                    <span className={r.diff > 0 ? "tp-ww-seg-up" : "tp-ww-seg-down"} style={{ left: `${Math.min(a, o)}%`, width: `${Math.abs(a - o)}%` }} />
                    <span className="tp-dot-off" style={{ left: `${o}%` }} />
                    <span className="tp-dot-on" style={{ left: `${a}%` }} />
                  </span>
                  <b className={`tp-ww-diff ${r.diff > 0.05 ? "tp-good" : r.diff < -0.05 ? "tp-bad" : ""}`}>{signed(r.diff)}</b>
                </li>
              );
            })}
          </ol>
        </>
      )}
      <p className="tp-foot">players with 270 minutes on the pitch and 180 off it · the gap: his difference</p>
    </section>
  );
}
