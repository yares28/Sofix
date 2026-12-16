"use client";

import { useRef } from "react";
import { day, shortName, type SquadClub } from "../../lib/squads";
import type { Lineup, Seat } from "../../lib/squadLineup";
import CardArt from "../cards/CardArt";
import SorareImage from "../play/SorareImage";
import { Hex, useSheet } from "./SquadPlayerSheet";
import { versus, fixture } from "../../lib/venue";

type Game = SquadClub["games"][number];
export type LineupBar = {
  lineup: Lineup;
  game: Game;
  round: number;
  /** My team's round, as its league names it ("gameweek 11") */
  name?: string;
  /** the Arena over two clubs plays a round, not one game */
  whole: boolean;
  verdict: string;
  tone: string;
};

const signed = (n: number) => `+${Math.round(n)}`;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** A tapped bar of the chart (owner, 12 Dec 2026): the lineup that got that score, and the games before and after it. */
export default function SquadLineupSheet({ bars, at, club, measure, captain, onMove, onClose }: {
  bars: LineupBar[]; at: number | null; club: SquadClub; measure: "best" | "median" | "average" | "xsReal" | "xsExp"; captain: number;
  onMove: (at: number) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const bar = at === null ? null : bars[at] ?? null;
  useSheet(dialog, bar !== null, onClose);
  return (
    <dialog ref={dialog} className="pl-scrim sq-ps-scrim" aria-labelledby="sq-ln-h" onClose={onClose}>
      {bar && at !== null ? <Body bar={bar} at={at} of={bars.length} club={club} measure={measure} captain={captain} onMove={onMove} onClose={onClose} /> : null}
    </dialog>
  );
}

function Body({ bar, at, of, club, measure, captain, onMove, onClose }: {
  bar: LineupBar; at: number; of: number; club: SquadClub; measure: string; captain: number; onMove: (at: number) => void; onClose: () => void;
}) {
  const { lineup: l, game: g, whole } = bar;
  const named = !whole && !!g.opponent;
  const whose = named && club.clubs ? (g.club === "both" ? club.clubs[0]?.club : g.club) : null;
  const said = measure === "xsExp", xs = said || measure === "xsReal";
  const raw = sum(l.seats.map((s) => s.score));
  const cap = captain * (l.seats.find((s) => s.captain)?.score ?? 0);
  const near = (measure === "median" || measure === "average") && Math.round(l.total) !== Math.round(l.value);
  return (
    <div className="sq-ln">
      <header className="sq-ln-head">
        {named ? <SorareImage src={g.crest} width={44} height={44} /> : null}
        <div>
          <h2 id="sq-ln-h">{named ? (whose ? fixture(shortName(whose), g.opponent, g.home) : versus(g.home, g.opponent)) : bar.name ? `${bar.name[0]!.toUpperCase()}${bar.name.slice(1)}` : `Round ${bar.round}`}</h2>
          <p>{day(g.date)}</p>
        </div>
        <nav className="sq-pager" aria-label="Lineups">
          <button type="button" aria-label="Previous lineup" disabled={at === 0} onClick={() => onMove(at - 1)}>‹</button>
          <button type="button" aria-label="Next lineup" disabled={at + 1 >= of} onClick={() => onMove(at + 1)}>›</button>
        </nav>
        <button type="button" className="sq-ps-close" onClick={onClose}>Close</button>
      </header>
      <div className="sq-ln-score" aria-live="polite">
        <b>{Math.round(said ? l.expected ?? l.value : l.total)}</b>
        <div>
          <em data-tone={bar.tone}>{bar.verdict}</em>
          <dl>
            <div><dt>{l.seats.length > 5 ? "seven" : "five"}</dt><dd>{Math.round(raw)}</dd></div>
            <div><dt>captain</dt><dd>{signed(cap)}</dd></div>
            {Math.round(l.total - raw - cap) > 0 ? <div><dt>{l.seats.length > 5 ? "bonuses" : "in-season"}</dt><dd>{signed(l.total - raw - cap)}</dd></div> : null}
            {said ? <div><dt>scored</dt><dd>{Math.round(l.total)}</dd></div> : xs && l.expected !== null ? <div><dt>xS said</dt><dd>{Math.round(l.expected)}</dd></div> : null}
            {near ? <div><dt>{measure}</dt><dd>{Math.round(l.value)}</dd></div> : null}
          </dl>
        </div>
      </div>
      <ul className="sq-ln-five" data-n={l.seats.length} aria-label="The lineup">{l.seats.map((s) => <Seated key={s.slug} s={s} club={club} xs={xs} />)}</ul>
      {l.bench.length ? (
        <section className="sq-ln-bench" aria-labelledby="sq-ln-b">
          <h3 id="sq-ln-b">Not counted</h3>
          <ul>{l.bench.map((s) => <Seated key={s.slug} s={s} club={club} xs={false} />)}</ul>
        </section>
      ) : null}
    </div>
  );
}

function Seated({ s, club, xs }: { s: Seat; club: SquadClub; xs: boolean }) {
  const p = club.players[s.slug]!;
  return (
    <li data-state={s.state === "-" ? "dnp" : undefined}>
      <span className="sq-ln-art">
        <CardArt src={p.art} name={p.name} />
        {s.captain ? <i className="sq-ln-c" title="Captain"><span aria-hidden="true">C</span><span className="sq-sr">Captain</span></i> : null}
        {s.sub ? <span className="sq-ln-in">Sub in</span> : null}
      </span>
      {s.state === "-" ? <span className="pd-hx sq-ln-none">0</span> : <Hex value={s.score} label={`${Math.round(s.score)} points`} />}
      <b title={p.name}>{shortName(p.name)}</b>
      <small>{s.state === "-" ? "Did not play" : s.state === "B" ? `On for ${s.mins}′` : `${s.mins}′`}{xs && s.xs !== null ? ` · xS ${Math.round(s.xs)}` : ""}</small>
    </li>
  );
}
