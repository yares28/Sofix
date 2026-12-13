"use client";

import Link from "next/link";
import { useEffect, useRef, type CSSProperties, type RefObject } from "react";
import { scoreColour } from "../../lib/cards";
import { ROLE_NAME } from "../../lib/playerDesk";
import { day, eur, outText, type Fixture, type Out, type SquadPlayer } from "../../lib/squads";
import { placeText, type SquadPlayerSummary, type StatRank } from "../../lib/squadPlayers";
import CardArt from "../cards/CardArt";
import SorareImage from "../play/SorareImage";
import FixtureRun from "./FixtureRun";

const band = (n: number): CSSProperties => ({ background: scoreColour(n).fill, color: scoreColour(n).ink });
export const signed = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(1)}`;

export function Hex({ value, className = "", label }: { value: number; className?: string; label?: string }) {
  return <span className={`pd-hx ${className}`} style={band(value)} aria-label={label}>{Math.round(value)}</span>;
}

export function RankChip({ r }: { r: StatRank }) {
  return <em className="sq-rk" data-tone={r.tone}>{placeText(r.place)}</em>;
}

export type SheetPlayer = { slug: string; name: string; art: string | null; club: string | null; crest: string | null; summary: SquadPlayerSummary | null; out: Out | null; price: Pick<SquadPlayer, "eur" | "listed" | "classic">;
  /** My team: his card there is a classic one; his club's next games */ cl?: boolean; run?: Fixture[] };
/** What can be done with him from his sheet. */
export type SheetAction = { label: string; go: () => void };

/** A dialog opened by what it shows; a click outside it closes it, as Escape does. */
export function useSheet(dialog: RefObject<HTMLDialogElement | null>, open: boolean, onClose: () => void) {
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [dialog, open]);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    const outside = (event: MouseEvent) => { if (event.target === node) onClose(); };
    node.addEventListener("click", outside);
    return () => node.removeEventListener("click", outside);
  }, [dialog, onClose]);
}

/** A tapped card's player: his form, last starts, what he is best and worst at among his position, his roles and card positions. */
export default function SquadPlayerSheet({ player, onClose, onSwap, actions = [] }: { player: SheetPlayer | null; onClose: () => void; onSwap?: () => void; actions?: SheetAction[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useSheet(dialog, player !== null, onClose);
  return (
    <dialog ref={dialog} className="pl-scrim sq-ps-scrim" aria-labelledby="sq-ps-h" onClose={onClose}>
      {player ? <Body key={player.slug} p={player} onClose={onClose} actions={onSwap ? [{ label: "Swap him", go: onSwap }] : actions} /> : null}
    </dialog>
  );
}

function Body({ p, onClose, actions }: { p: SheetPlayer; onClose: () => void; actions: SheetAction[] }) {
  const s = p.summary;
  const [l5, l15, l40] = s?.form ?? [null, null, null];
  const form = ([["L5", l5], ["L15", l15], ["L40", l40]] as [string, number | null][]).flatMap(([name, v]) => (v === null ? [] : [[name, v] as const]));
  const last = s?.last ?? [];
  return (
    <div className="sq-ps">
      <aside className="sq-ps-side">
        <span className="sq-ps-card"><CardArt src={p.art} name={p.name} /></span>
        <div className="sq-ps-prices">
          <div><b>{eur(p.price.eur)}</b><span>{p.cl ? (p.price.listed ? "lowest classic" : "classic, est.") : p.price.listed ? "lowest in-season" : "in-season, est."}</span></div>
          {p.price.classic !== null ? <div><b>{eur(p.price.classic)}</b><span>lowest classic</span></div> : null}
        </div>
        <div className="sq-ps-acts">
          <Link className="sq-ps-open" href={`/players/${p.slug}`} prefetch={false}>Open player page</Link>
          {actions.map((a) => <button key={a.label} type="button" className="sq-ps-swap" onClick={a.go}>{a.label}</button>)}
        </div>
      </aside>
      <div className="sq-ps-main">
        <header className="sq-ps-head">
          <div>
            <h2 id="sq-ps-h">{p.name}</h2>
            <p className="sq-ps-facts">
              {p.club ? <span>{p.crest ? <SorareImage src={p.crest} width={20} height={20} /> : null}{p.club}</span> : null}
              {s?.role ? <span className="sq-role" title={ROLE_NAME[s.role] ?? s.role}>{s.role}</span> : null}
              {s?.age ? <span>{s.age} years</span> : null}
              {s?.nation ? <span>{s.nation}</span> : null}
            </p>
          </div>
          <button type="button" className="sq-ps-close" onClick={onClose}>Close</button>
        </header>
        {p.out ? <p className="sq-ps-out"><i aria-hidden="true">+</i>{outText(p.out)}<small>Sorare</small></p> : null}
        {!s ? <p className="sq-ps-none">Sofix has no games of his saved yet.</p> : null}
        {form.length || s?.aa != null ? (
          <div className="sq-ps-form">
            {form.map(([name, v]) => <figure key={name}><Hex value={v} label={`${name} ${Math.round(v)}`} /><figcaption>{name}</figcaption></figure>)}
            {s?.aa != null ? <div className="sq-ps-aa" data-tone={s.aa >= 0 ? "good" : "bad"}><b>{signed(s.aa)}</b><span>all-around a start</span></div> : null}
          </div>
        ) : null}
        {last.length ? (
          <section className="pd-past sq-ps-past" aria-labelledby="sq-ps-last">
            <h3 id="sq-ps-last">Last {last.length} starts<small>{day(`${last[0]![0]}T12:00:00Z`)} to {day(`${last.at(-1)![0]}T12:00:00Z`)}</small></h3>
            <ol className="pd-tm-row" style={{ "--n": last.length } as CSSProperties}>
              {last.map(([date, opponent, crest, score], i) => (
                <li className="pd-tm" key={i}>
                  <Hex value={score} label={`${Math.round(score)} against ${opponent}`} />
                  {crest ? <SorareImage src={crest} alt={opponent} width={22} height={22} /> : <span className="pd-shield" role="img" aria-label={opponent} style={{ width: 19, height: 22 }} />}
                  <small>{day(`${date}T12:00:00Z`)}</small>
                </li>
              ))}
            </ol>
          </section>
        ) : null}
        {p.run ? <FixtureRun run={p.run} /> : null}
        {s && (s.best.length || s.weak || s.roles.length || s.positions.length) ? (
          <div className="sq-ps-two">
            {s.best.length || s.weak ? (
              <section aria-labelledby="sq-ps-best">
                <h3 id="sq-ps-best">{s.best.length ? "Best at" : "Weakest at"}<small>among {s.of} {s.group}</small></h3>
                <ol className="sq-ps-ranks">
                  {s.best.map((r) => <li key={r.name}><span>{r.name}</span><b>{r.value}</b><RankChip r={r} /></li>)}
                  {s.weak ? <li className={s.best.length ? "weak" : undefined}><span>{s.weak.name}</span><b>{s.weak.value}</b><RankChip r={s.weak} /></li> : null}
                </ol>
              </section>
            ) : null}
            {s.roles.length || s.positions.length ? (
              <section aria-labelledby="sq-ps-roles">
                {s.roles.length ? (
                  <>
                    <h3 id="sq-ps-roles">Where he plays<small>all-around per 90</small></h3>
                    <ul className="sq-ps-roles">
                      {s.roles.slice(0, 3).map(([role, n, aa, norm]) => (
                        <li key={role}>
                          <i title={ROLE_NAME[role] ?? role}>{role}</i>
                          <span><b>{n} start{n === 1 ? "" : "s"}</b>{norm !== null ? `usual for the role ${norm.toFixed(1)}` : ROLE_NAME[role] ?? role}</span>
                          <strong>{aa.toFixed(1)}</strong>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
                {s.positions.length ? (
                  <>
                    <h3 className="sq-ps-cp-h" id={s.roles.length ? undefined : "sq-ps-roles"}>Sorare scores him as<small>last 8 games</small></h3>
                    <ul className="sq-ps-cp">
                      {s.positions.map(([pos, v]) => <li key={pos}><Hex value={v} label={`${v} as ${pos}`} /><span>{pos}</span></li>)}
                    </ul>
                  </>
                ) : null}
              </section>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
