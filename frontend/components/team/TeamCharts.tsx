"use client";

import type { CSSProperties } from "react";
import type { CompView, Fixture, Race } from "../../lib/teamPage";
import { ClubCrest, day, fmt, ordinal } from "./bits";
import { versus } from "../../lib/venue";

const POINTS = { W: 3, D: 1, L: 0 } as const;
const OUT = { W: "tp-w", D: "tp-d", L: "tp-l" } as const;

/** Points won so far and Sofix's expected points for the games still to come, one node a game, crests along the bottom. */
export function SeasonChart({ title, games, wide, europe }: { title: string; games: Fixture[]; wide?: boolean; europe?: boolean }) {
  let run = 0;
  const pts = games.map((g) => (run += g.played ? POINTS[g.outcome!] : (g.xp ?? 0)));
  const played = games.filter((g) => g.played).length;
  const sofar = played ? pts[played - 1]! : 0;
  const end = pts[pts.length - 1] ?? 0;
  const top = end < 12 ? Math.max(5, Math.ceil((end + 1) / 5) * 5) : Math.ceil((end + 2) / 10) * 10;
  const step = top > 40 ? 20 : top <= 5 ? 1 : top <= 10 ? 2 : 10;
  const n = games.length;
  const x = (i: number) => ((i + 0.5) / n) * 100;
  const y = (v: number) => 100 - (v / top) * 100;
  const line = (from: number, to: number) => pts.slice(from, to).map((v, i) => `${x(i + from)},${y(v)}`).join(" ");
  const ticks = Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step);
  const nowX = played && played < n ? (x(played - 1) + x(played)) / 2 : null;
  return (
    <section className={`tp-panel tp-season ${wide ? "tp-season-wide" : ""}`} aria-label={`${title}: ${sofar} points so far, ${Math.round(end)} on course`}>
      <header className="tp-season-head">
        <h2>
          {europe && <span className="tp-eu-dot" aria-hidden="true" />}
          {title}
        </h2>
        <div className="tp-season-fig">
          <span className={`tp-huge ${europe ? "tp-eu-ink" : ""}`}>{Math.round(end)}</span>
          <span>
            <b>points on course</b>
            <br />
            {sofar} so far, {n - played} {europe ? `left of ${n}` : "games left"}
          </span>
        </div>
        {wide && (
          <ul className="tp-legend" aria-hidden="true">
            <li><i className="tp-w" />won</li>
            <li><i className="tp-d" />drew</li>
            <li><i className="tp-l" />lost</li>
            <li><i className="tp-dash" />forecast</li>
            <li><i className="tp-scale" />to come, easy to hard</li>
          </ul>
        )}
      </header>
      <div className="tp-chart">
        <div className="tp-chart-y" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} style={{ top: `${y(t)}%` }}>{t}</span>
          ))}
        </div>
        <div className="tp-chart-plot">
          {ticks.map((t) => (
            <span key={t} className="tp-grid-line" style={{ top: `${y(t)}%` }} />
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {played > 0 && (
              <polygon className={europe ? "tp-area-eu" : "tp-area"} points={`${x(0)},100 ${line(0, played)} ${x(played - 1)},100`} />
            )}
            {played > 0 && <polyline className={europe ? "tp-line-eu" : "tp-line"} points={line(0, played)} vectorEffect="non-scaling-stroke" />}
            {played < n && <polyline className="tp-line-fc" points={line(Math.max(0, played - 1), n)} vectorEffect="non-scaling-stroke" />}
          </svg>
          {nowX !== null && (
            <span className="tp-now" style={{ left: `${nowX}%` }}>
              <b>Now</b>
            </span>
          )}
          {games.map((g, i) => (
            <span
              key={i}
              className={`tp-node ${g.played ? OUT[g.outcome!] : `tp-fc tp-b${g.bucket ?? 3}`}`}
              style={{ left: `${x(i)}%`, top: `${y(pts[i]!)}%`, "--d": `${i * 18}ms` } as CSSProperties}
              title={`${versus(g.venue === "H", g.opp.name)}: ${g.played ? `${g.gf}–${g.ga}` : `${fmt(g.xp ?? 0)} expected points`}`}
            />
          ))}
        </div>
        <ol className="tp-axis" style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}>
          {games.map((g, i) => (
            <li key={i} title={versus(g.venue === "H", g.opp.name)}>
              <ClubCrest club={g.opp} size={europe ? 24 : 18} />
              <span className={g.played ? `tp-axis-res ${OUT[g.outcome!]}` : `tp-axis-fc tp-b${g.bucket ?? 3}`}>{g.played ? `${g.gf}–${g.ga}` : fmt(g.xp ?? 0)}</span>
              {europe && <span className="tp-axis-day">{day(g.kickoff)}</span>}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

const ZONE = { r16: ["Round of 16", "1st–8th"], po: ["Knockout play-off", "9th–24th"], out: ["Out", "25th–36th"] } as const;

/** The league phase cut into its three zones, the clubs around the play-off cut with their games left, the knockout path. */
export function EuropePhase({ view, name }: { view: CompView & { race: Race }; name: string }) {
  const r = view.race;
  const counts = (["r16", "po", "out"] as const).map((z) => ({ z, n: r.zones.filter((x) => x.zone === z).length }));
  const verdict = r.pos <= 24 ? (r.pos <= 8 ? "Round of 16" : "In the play-off places") : r.canReach ? "Still possible" : "Out of reach";
  const stages = ["Knockout play-off", "Round of 16", "Quarter-finals", "Semi-finals", "Final"];
  return (
    <section className="tp-panel tp-phase">
      <header className="tp-phase-head">
        <h2>League phase</h2>
        <span className={`tp-verdict ${r.pos > 24 && !r.canReach ? "tp-verdict-bad" : ""}`}>{verdict}</span>
      </header>
      <p className="tp-phase-line">
        <b className="tp-lg">{ordinal(r.pos)}</b> on <b>{r.pts}</b> pts
        {r.cut && (
          <>
            {" "}· {ordinal(r.cut.pos)}, the last play-off place, has <b>{r.cut.pts}</b>
          </>
        )}
      </p>
      {r.left > 0 && (
        <p className="tp-sub">
          {r.left} {r.left === 1 ? "game" : "games"} left: {name} can reach <b>{r.max}</b>
        </p>
      )}
      <div className="tp-zones" role="img" aria-label={`${ordinal(r.pos)} of ${r.size}`}>
        {r.zones.map((z, i) => (
          <span key={z.code} className={`tp-zone tp-z-${z.zone} ${z.me ? "tp-me" : ""}`} style={{ "--d": `${i * 12}ms` } as CSSProperties} title={`${z.pos}. ${z.code}`} />
        ))}
      </div>
      <div className="tp-zone-key" style={{ gridTemplateColumns: counts.map((c) => `${c.n}fr`).join(" ") }}>
        {counts.map(({ z }) => (
          <div key={z} className={`tp-zk-${z}`}>
            <b>{ZONE[z][0]}</b>
            <span>{ZONE[z][1]}</span>
          </div>
        ))}
      </div>
      <ol className="tp-race">
        {r.rows.map((row) => (
          <li key={row.club.code} className={`${row.me ? "tp-me" : ""} ${row.pos === 24 ? "tp-cut" : ""}`}>
            <span className={`tp-race-pos tp-zk-${row.pos <= 8 ? "r16" : row.pos <= 24 ? "po" : "out"}`}>{row.pos}</span>
            <ClubCrest club={row.club} size={20} />
            <span className="tp-race-name">{row.club.name}</span>
            <span className="tp-race-pts">
              <b>{row.pts}</b> pts
            </span>
            <span className="tp-race-max">max {row.max}</span>
            <span className="tp-race-left">
              {row.left.map((g, i) => (
                <span key={i} className={`tp-ring tp-b${g.bucket ?? 3}`} title={versus(g.venue === "H", g.opp.name)}>
                  <ClubCrest club={g.opp} size={18} />
                </span>
              ))}
            </span>
          </li>
        ))}
      </ol>
      <div className="tp-label">After the league phase</div>
      <ol className="tp-stages">
        {stages.map((s, i) => {
          const played = r.knockout.filter((g) => (g.round ?? "").toLowerCase().includes(s.toLowerCase().split(" ")[0]!.slice(0, 5)));
          return (
            <li key={s}>
              <span className="tp-stage-n">{i + 1}</span>
              <b>{s}</b>
              {i === 0 && <span>9th–24th</span>}
              {i === 1 && <span>1st–8th join</span>}
              {played.map((g, j) => (
                <span key={j} className="tp-stage-game">
                  <ClubCrest club={g.opp} size={16} /> {g.played ? `${g.gf}–${g.ga}` : day(g.kickoff)}
                </span>
              ))}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
