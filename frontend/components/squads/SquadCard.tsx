"use client";

import type { CSSProperties, ReactNode } from "react";
import { scoreColour } from "../../lib/cards";
import { eur, outText, shortName, type Out, type SquadPlayer } from "../../lib/squads";
import type { StatRank } from "../../lib/squadPlayers";
import CardArt from "../cards/CardArt";
import SorareImage from "../play/SorareImage";
import { Hex, RankChip } from "./SquadPlayerSheet";

export type CardPrice = { value: number; est: boolean; note: string };
/** What a card costs now: the lowest price on the market, "est." when none is listed; the team's one classic card at the lowest
 *  classic price. */
export function cardPrice(p: Pick<SquadPlayer, "eur" | "listed" | "classic">, classic: boolean): CardPrice {
  if (classic && p.classic !== null) return { value: p.classic, est: false, note: "Lowest price, classic" };
  return p.listed ? { value: p.eur, est: false, note: "Lowest price" } : { value: p.eur, est: true, note: "None listed now: an estimate" };
}

/** Sorare's open injury or ban, on the card's art: the player stays in the pick (owner, 10 Dec 2026), marked. */
export function OutPill({ out }: { out: Out }) {
  return <span className="sq-out" title={outText(out)}><i aria-hidden="true">+</i>{out.why === "Suspended" ? "Suspended" : "Injured"}</span>;
}

/** His price, struck through when the card is yours, and his average a start. */
export function CardBuy({ price, yours, avg }: { price: CardPrice; yours: boolean; avg: number | null }) {
  return (
    <span className="sq-buy">
      <s data-owned={yours ? "" : undefined} title={price.note}>{eur(price.value)}{price.est ? <small> est.</small> : null}</s>
      {avg !== null ? <Hex value={avg} className="sq-hx" label={`${Math.round(avg)} a start in these gameweeks`} /> : <span className="pd-hx sq-hx sq-hx--none" aria-label="no start in these gameweeks">-</span>}
    </span>
  );
}

/** The two stats his position is judged on, ranked. */
export function CardStats({ stats }: { stats: StatRank[] }) {
  return stats.length ? (
    <span className="sq-pos-stats">
      {stats.map((st) => <span key={st.name} className="sq-pos-stat"><b>{st.value}</b><span>{st.name.toLowerCase()}</span><RankChip r={st} /></span>)}
    </span>
  ) : null;
}

/** A bar a gameweek in his score's colour, outlined when he came on; `hot` marks the weeks a team is looking for a starter in. */
export function CardWeeks({ p, weeks, starts, hot }: { p: Pick<SquadPlayer, "played" | "scores">; weeks: number[]; starts: number; hot?: Set<number> }) {
  return (
    <span className="sq-weeks" style={{ "--w": weeks.length } as CSSProperties} role="img" aria-label={`Started ${starts} of ${weeks.length} gameweeks`}>
      {weeks.map((i, k) => (
        <i key={k} data-on={p.played[i] === "B" ? "" : undefined} data-hot={hot ? (hot.has(i) ? "1" : "0") : undefined}
          style={p.played[i] === "S" ? { background: scoreColour(p.scores[i] ?? 0).fill } : undefined} />
      ))}
    </span>
  );
}

/** A card of a Squads team: its art, his role, price and average a start, his position's two stats and a bar a gameweek. */
export default function SquadCard({ p, crest, from, classic, yours, price, role, stats, weeks, onOpen, over }: {
  p: SquadPlayer; /** undefined: a one-club team needs no badge */ crest: string | null | undefined; from: string | null; classic: boolean; yours: boolean;
  price: CardPrice; role: string | null; stats: StatRank[]; weeks: number[]; onOpen: () => void;
  /** My team: buttons laid over the art, which say what kind of card it is; the crest then stands beside the club's name */ over?: ReactNode;
}) {
  const on = weeks.filter((i) => p.played[i] === "S"), out = p.out ?? null; // a cached club from before 10 Dec has no `out`
  const avg = on.length ? on.reduce((a, i) => a + (p.scores[i] ?? 0), 0) / on.length : null;
  const art = (
      <button type="button" className="sq-art" aria-haspopup="dialog" aria-label={p.name} onClick={onOpen}>
        <CardArt src={p.art} name={p.name} />
        {out ? <OutPill out={out} /> : null}
        {crest !== undefined && !over ? <span className="sq-badge"><SorareImage src={crest} width={20} height={20} /></span> : null}
        {yours ? <span className="sq-own">Yours</span> : null}
        {classic && !over ? <span className="sq-classic" title="An older season's card: Sorare lets a lineup take one">Classic</span> : null}
      </button>
  );
  return (
    <>
      {over ? <span className="tb-face">{art}{over}</span> : art}
      <span className="sq-id">
        <b className="sq-name" title={from ? `${p.name}, ${from}` : p.name}>{shortName(p.name)}</b>
        {role ? <span className="sq-role">{role}</span> : null}
      </span>
      {!from ? null : over ? <span className="sq-from tb-from">{crest ? <SorareImage src={crest} width={16} height={16} /> : null}<span>{from}</span></span> : <span className="sq-from">{from}</span>}
      <CardBuy price={price} yours={yours} avg={avg} />
      <CardStats stats={stats} />
      <CardWeeks p={p} weeks={weeks} starts={on.length} />
      <small className="sq-started">started {on.length} of {weeks.length}</small>
      {out ? <small className="sq-out-line">{outText(out)}</small> : null}
    </>
  );
}
