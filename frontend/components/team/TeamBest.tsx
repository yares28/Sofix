"use client";

import { useState, type CSSProperties } from "react";
import Link from "../navigation/NavigationLink";
import { competitionName } from "../../lib/audit";
import { SOURCE_NAME, SOURCE_SHORT } from "../../lib/play";
import type { GameInsights, InsightCell, InsightFact, InsightGame } from "../../lib/matchInsights";
import type { BestPlayer, Slot, Start } from "../../lib/teamBest";
import type { Club } from "../../lib/teamPage";
import { Card, ClubCrest, clubName, day, nameOf, shortName, type Mode, type People } from "./bits";
import { versus } from "../../lib/venue";

const SLOT: Record<Slot, string> = { GK: "Goalkeeper", DEF: "Defender", MID: "Midfielder", FWD: "Forward", EX: "Extra" };
const GROUP = { GK: "Goalkeepers", DEF: "Defenders", MID: "Midfielders", FWD: "Forwards" } as const;
const SIDE_FACTS = 3; // a side column shows this many, then "N more"
const PAGE = 12; // a slot lists this many others, then "N more" (lists over 12 are paginated)
const NEAR = 0.1; // the strip calls a position "usual" within 10% of LaLiga's usual

/** His chance of starting this game, whose it is on hover; a dash for a game no source has spoken about yet. */
function StartChip({ start }: { start: Start | null }) {
  if (!start) {
    return (
      <span className="tp-five-p tp-five-p-none" title="No start % for this game yet">
        <span aria-hidden="true">–</span>
        <span className="visually-hidden">no start % for this game yet</span>
      </span>
    );
  }
  const percent = Math.round(start.p * 100);
  const tone = percent >= 70 ? "tp-five-p-hi" : percent < 40 ? "tp-five-p-lo" : "";
  return (
    <span className={`tp-five-p ${tone}`} title={`${percent}% to start · ${SOURCE_NAME[start.source]}`}>
      {percent}%<small aria-hidden="true">{SOURCE_SHORT[start.source]}</small>
      <span className="visually-hidden"> to start, {SOURCE_NAME[start.source]}</span>
    </span>
  );
}

function Alt({ player, people }: { player: BestPlayer; people: People }) {
  return (
    <li>
      <Link href={`/players/${player.slug}`} prefetch={false} className="tp-five-alt">
        <Card slug={player.slug} people={people} className="tp-card-xs" />
        <span className="tp-five-alt-name">{shortName(nameOf(people, player.slug))}</span>
        <b>{Math.round(player.xs)}</b>
        <StartChip start={player.start} />
      </Link>
    </li>
  );
}

/** The opponent's crest with "v" where the fixture reads it: "v Getafe" at home, "Getafe v" away. */
function Versus({ game }: { game: InsightGame }) {
  const home = game.venue === "H";
  return (
    <span className="tp-five-vs">
      {home && <i aria-hidden="true">v</i>}
      <span className={`tp-ring tp-b${game.bucket ?? 3}`}>
        <ClubCrest club={game.opp} size={30} />
      </span>
      {!home && <i aria-hidden="true">v</i>}
      <span className="visually-hidden">{versus(home, game.opp.name)}</span>
    </span>
  );
}

function Column({ crests, title, facts, all = false, open, toggle }: {
  crests: Club[];
  title: string;
  facts: InsightFact[];
  all?: boolean;
  open: boolean;
  toggle: () => void;
}) {
  const shown = all || open ? facts : facts.slice(0, SIDE_FACTS);
  return (
    <div className={`tp-ins-col${all ? " tp-ins-both" : ""}`}>
      <h3 className="tp-ins-head">
        <span className="tp-ins-crests">
          {crests.map((c) => (
            <ClubCrest key={c.code} club={c} size={26} />
          ))}
        </span>
        {title}
      </h3>
      <ul className="tp-ins-facts">
        {shown.map((f) => (
          <li key={f.f + f.t}>
            <b>{f.f}</b>
            <span>{f.t}</span>
          </li>
        ))}
      </ul>
      {!all && facts.length > SIDE_FACTS && (
        <button type="button" className="tp-ins-more" aria-expanded={open} onClick={toggle}>
          {open ? "Less" : `${facts.length - SIDE_FACTS} more`}
        </button>
      )}
    </div>
  );
}

/** One position's points a start facing the opponent: an arrow only when it is off its usual game after game. */
function Cell({ cell }: { cell: InsightCell }) {
  const off = cell.v / cell.u - 1;
  const d = cell.d;
  const pct = (x: number) => Math.round(Math.abs(x) * 100);
  const [tone, label, title] =
    d !== undefined
      ? [d > 0 ? "tp-ins-up" : "tp-ins-down", `${d > 0 ? "↑" : "↓"} ${pct(d)}%`, `${pct(d)}% ${d > 0 ? "above" : "below"} their own usual, game after game (${cell.n} games)`]
      : ["tp-ins-flat", Math.abs(off) < NEAR ? "usual" : `${off > 0 ? "+" : "−"}${pct(off)}%`, `LaLiga's usual ${Math.round(cell.u)}`];
  return (
    <li>
      <span>
        <small>{GROUP[cell.pos]}</small>
        <b>{Math.round(cell.v)}</b>
      </span>
      <em className={tone} title={title}>
        {label}
      </em>
    </li>
  );
}

/** What is unusual about this game: the club, the two together and the opponent, then how each position scores facing them. */
function Insights({ ins, club, opp }: { ins: GameInsights; club: Club; opp: Club }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const flip = (key: string) => () => setOpen((o) => ({ ...o, [key]: !o[key] }));
  const cols = [
    ins.mine.length > 0 && <Column key="mine" crests={[club]} title={clubName(club.name)} facts={ins.mine} open={!!open.mine} toggle={flip("mine")} />,
    ins.both.length > 0 && <Column key="both" crests={[club, opp]} title="Between them" facts={ins.both} all open toggle={flip("both")} />,
    ins.them.length > 0 && <Column key="them" crests={[opp]} title={clubName(opp.name)} facts={ins.them} open={!!open.them} toggle={flip("them")} />,
  ].filter(Boolean);
  return (
    <>
      {cols.length > 0 && (
        <div className={`tp-ins tp-ins-${cols.length}${ins.both.length && cols.length === 3 ? " tp-ins-mid" : ""}`}>{cols}</div>
      )}
      {ins.strip && (
        <div className="tp-ins-strip">
          <p>
            <ClubCrest club={opp} size={26} />
            <span>
              Sorare points a start facing {clubName(opp.name)} since {ins.strip.since}
            </span>
          </p>
          <ul>
            {ins.strip.cells.map((c) => (
              <Cell key={c.pos} cell={c} />
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

/** Every other player who fits the slot, best first; past 12 the rest open on a tap. */
function Alts({ slot, alts, people }: { slot: Slot; alts: BestPlayer[]; people: People }) {
  const [open, setOpen] = useState(false);
  const shown = open ? alts : alts.slice(0, PAGE);
  return (
    <>
      <ul className="tp-five-alts" aria-label={slot === "EX" ? "Other outfield players" : `Other ${GROUP[slot].toLowerCase()}`}>
        {shown.map((a) => (
          <Alt key={a.slug} player={a} people={people} />
        ))}
      </ul>
      {alts.length > PAGE && (
        <button type="button" className="tp-ins-more" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Less" : `${alts.length - PAGE} more`}
        </button>
      )}
    </>
  );
}

/**
 * The club's best Sorare five for each game ahead, by Sofix's xS if he starts (never weighed by his chance of starting): pick a
 * game, see what is unusual about it, then the five cards with each one's start % and every other player who fits the slot under it. Follows
 * the board's LaLiga / Europe / Both switch.
 */
export default function TeamBest({ games, people, mode, club }: { games: InsightGame[]; people: People; mode: Mode; club: Club }) {
  const [picked, setPicked] = useState<string | null>(null);
  const shown = games.filter((g) => mode === "B" || (mode === "E") === g.europe);
  const game = shown.find((g) => g.kickoff === picked) ?? shown[0];
  if (!game) return null;
  const vs = game.insights?.vs ?? {};
  const opp = clubName(game.opp.name);
  return (
    <section className="tp-panel tp-five" aria-labelledby="tp-five-title">
      <h2 id="tp-five-title">Best five</h2>
      <div className="tp-five-games" role="group" aria-label="Game">
        {shown.map((g) => (
          <button
            key={g.kickoff}
            type="button"
            className="tp-five-tile"
            aria-pressed={g === game}
            onClick={() => setPicked(g.kickoff)}
            title={`${versus(g.venue === "H", g.opp.name)} · ${competitionName(g.competition)}`}
          >
            <span className="tp-five-tile-top">
              <Versus game={g} />
              <span className="tp-five-tile-xs">
                <b>{Math.round(g.total)}</b>
                <small>xS</small>
                <span className="visually-hidden"> if all five start</span>
              </span>
            </span>
            <span className="tp-five-tile-when">
              {day(g.kickoff)}
              {g.europe && (
                <>
                  <i className="tp-eu-dot" aria-hidden="true" />
                  <span className="visually-hidden">{competitionName(g.competition)}</span>
                </>
              )}
            </span>
          </button>
        ))}
      </div>
      {game.insights && <Insights key={`ins-${game.kickoff}`} ins={game.insights} club={club} opp={game.opp} />}
      <ol className="tp-five-five" key={game.kickoff}>
        {game.slots.map((s, i) => {
          const record = s.pick ? vs[s.pick.slug] : undefined;
          return (
            <li key={s.slot} style={{ "--d": `${i * 70}ms` } as CSSProperties}>
              <span className="tp-five-slot">{SLOT[s.slot]}</span>
              {s.pick ? (
                <Link href={`/players/${s.pick.slug}`} prefetch={false} className="tp-five-pick">
                  <span className="tp-five-card">
                    <Card slug={s.pick.slug} people={people} />
                    <StartChip start={s.pick.start} />
                  </span>
                  <b className="tp-five-xs">{Math.round(s.pick.xs)}</b>
                  <span className="tp-five-name">{nameOf(people, s.pick.slug)}</span>
                  {record && (
                    <span className={`tp-five-rec ${record.v > record.u ? "tp-ins-up" : "tp-ins-down"}`} title={`Against ${opp}, usual ${Math.round(record.u)}`}>
                      {record.v > record.u ? "↑" : "↓"} {Math.round(record.v)} a start · {record.n} starts
                      <span className="visually-hidden">{` against ${opp}, usual ${Math.round(record.u)}`}</span>
                    </span>
                  )}
                </Link>
              ) : (
                <span className="tp-five-pick">
                  <span className="tp-five-card">
                    <span className="tp-card tp-card-none">–</span>
                  </span>
                  <span className="tp-five-name">No {SLOT[s.slot].toLowerCase()} with an xS</span>
                </span>
              )}
              {s.alts.length > 0 && <Alts slot={s.slot} alts={s.alts} people={people} />}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
