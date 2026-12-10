"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { scoreColour } from "../../lib/cards";
import { absenceText } from "../../lib/absence";
import type { PlayerKind } from "../../lib/lineups";
import { seasonGames, type PlayerHistory as History, type SavedGame } from "../../lib/playerHistory";

const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Madrid" }).format(new Date(iso));
const short = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Europe/Madrid" }).format(new Date(iso));
const month = (iso: string) => new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "Europe/Madrid" }).format(new Date(iso));
const competition = (slug: string) => ({ "laliga-es": "LaLiga", "premier-league-gb": "Premier League", "premier-league-gb-eng": "Premier League", "bundesliga-de": "Bundesliga", "champions-league": "Champions League", "copa-del-rey": "Copa del Rey" }[slug] ?? slug.split("-").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" "));
function Score({ value, label }: { value: number | null; label: string }) {
  return <div><small>{label}</small><b className="sc-chip" style={value === null ? undefined : { background: scoreColour(value).fill, color: scoreColour(value).ink }}>{value === null ? "—" : Math.round(value)}</b></div>;
}

const appearance = (g: SavedGame) => (g.status !== "FINAL" || g.played === null ? "Result not read" : g.started === true ? "Started" : g.played === false ? "Did not play" : g.started === false ? "Came on" : "Start not read");

/**
 * The season as a chart (owner, 10 Dec 2026: a chart, not a list): one column a saved game, oldest on the left. The bar is what he scored, faded
 * when he came on; Sofix's forecast is the line across it and Sorare's the ring, both scores if he starts. Choosing a column shows the game.
 */
function SeasonChart({ games }: { games: SavedGame[] }) {
  const order = [...games].reverse();
  const [picked, setPicked] = useState(order.length - 1);
  const plot = useRef<HTMLOListElement>(null);
  useEffect(() => { if (plot.current) plot.current.scrollLeft = plot.current.scrollWidth; }, []);
  const g = order[Math.min(picked, order.length - 1)]!;
  const pct = (v: number) => `${Math.max(0, Math.min(100, v))}%`;
  return <>
    <div className="pd-sc">
      <div className="pd-sc-axis" aria-hidden><span>100</span><span>50</span><span>0</span></div>
      <ol className="pd-sc-plot" ref={plot} style={{ "--n": order.length } as CSSProperties} aria-label="Saved games, oldest first">
        {order.map((game, i) => {
          const real = game.status === "FINAL" && game.played === true ? game.score : null;
          const label = `${short(game.date)}, ${game.home ?? "?"} v ${game.away ?? "?"}: ${appearance(game)}${real !== null ? `, scored ${Math.round(real)}` : ""}${game.sofix_x !== null ? `, Sofix ${Math.round(game.sofix_x)}` : ""}${game.sorare_x !== null ? `, Sorare ${Math.round(game.sorare_x)}` : ""}`;
          const newMonth = i === 0 || month(order[i - 1]!.date) !== month(game.date);
          return <li key={game.game_id}>
            <button type="button" className="pd-sc-col" aria-pressed={i === picked} aria-label={label} title={label} onClick={() => setPicked(i)}>
              {real !== null ? <i className={`pd-sc-bar${game.started === false ? " pd-sc-bar--on" : ""}`} style={{ height: pct(real), background: scoreColour(real).fill }} /> : <i className="pd-sc-none" />}
              {game.sofix_x !== null ? <i className="pd-sc-sofix" style={{ bottom: pct(game.sofix_x) }} /> : null}
              {game.sorare_x !== null ? <i className="pd-sc-sorare" style={{ bottom: pct(game.sorare_x) }} /> : null}
            </button>
            <small className="pd-sc-month" aria-hidden>{newMonth ? month(game.date) : ""}</small>
          </li>;
        })}
      </ol>
    </div>
    <p className="pd-sc-key" aria-hidden><span><u className="pd-sc-k-bar" />scored</span><span><u className="pd-sc-k-bar pd-sc-bar--on" />came on</span><span><u className="pd-sc-k-sofix" />Sofix</span><span><u className="pd-sc-k-sorare" />Sorare</span></p>
    <div className="pd-saved-game" aria-live="polite">
      <div className="pd-history-fixture"><small><time dateTime={g.date}>{day(g.date)}</time> · {competition(g.competition)}</small><b>{g.home ?? "Home side not read"} v {g.away ?? "Away side not read"}</b></div>
      <div className="pd-history-appearance"><span>{appearance(g)}</span><small>{g.mins === null ? "Minutes not read" : `${g.mins} min`}{g.yellow ? ` · ${g.yellow} yellow` : ""}{g.red ? " · Red card" : ""}{g.ff_start != null ? ` · FF said ${Math.round(g.ff_start * 100)}%` : ""}{g.yellow === null || g.red === null ? " · Cards not read" : ""}</small></div>
      <div className="pd-history-scores"><Score value={g.status === "FINAL" ? g.score : null} label="Real" /><Score value={g.sofix_x} label="Sofix" /><Score value={g.sorare_x} label="Sorare" /></div>
    </div>
  </>;
}

export default function PlayerHistory({ history, now }: { history: History | null; now: string }) {
  const date = new Date(now);
  const games = seasonGames(history?.games ?? [], date);
  const readAt = history?.games.map(g => g.read_at).filter((v): v is string => !!v).sort().at(-1);
  return <>
    <section className="pd-card pd-history" aria-labelledby="saved-games-title">
      <h2 id="saved-games-title">This season <span className="sub">Every saved game</span></h2>
      {!history ? <p className="pd-foot">Saved games could not be read. Try again in a minute.</p> : !games.length ? <p className="pd-foot">No games saved for this season yet. They appear after the daily read.</p> : <>
        <SeasonChart games={games} />
        <p className="pd-foot">Latest saved game {day(games[0]!.date)}{readAt ? ` · last read ${day(readAt)}` : ""}. Saved forecasts are scores if he starts; mean miss checks starts only. A missing number means it was not read.</p>
      </>}
    </section>
    <section className="pd-card pd-absences" aria-labelledby="saved-absences-title">
      <h2 id="saved-absences-title">Injuries and suspensions</h2>
      {!history ? <p className="pd-foot">Saved absences could not be read. Try again in a minute.</p> : !history.absences.length ? <p className="pd-foot">No absence spells saved yet. This does not mean he has never been injured.</p> : <>
        <ol>{history.absences.map(a => {
          const text = absenceText({ name: "", kind: a.kind as PlayerKind, cause: a.cause ?? undefined }, null, date);
          return <li key={a.id}><div><b>{a.kind === "out" ? "Out" : a.kind === "doubt" ? "Doubtful" : "Suspended"}</b><span>First seen {day(a.first_seen)} · last seen {day(a.last_seen)}</span></div>{text.cause ? <p>{text.causeFf ? "FF’s words: " : ""}{text.cause}</p> : null}<p>{a.back ? `Returned by ${day(a.back)}` : `Still reported at the last reading, ${day(a.last_seen)}`}</p>{a.url ? <a href={a.url} target="_blank" rel="noreferrer">Futbol Fantasy</a> : <span>Futbol Fantasy</span>}</li>;
        })}</ol>
        <p className="pd-foot">Dates are when Sofix read the report, rather than a medical diagnosis. A failed read leaves the spell open.</p>
      </>}
    </section>
  </>;
}
