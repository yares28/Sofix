"use client";

import { useState, type CSSProperties } from "react";
import Link from "../navigation/NavigationLink";
import { competitionName } from "../../lib/audit";
import { SOURCE_NAME, SOURCE_SHORT } from "../../lib/play";
import type { BestGame, BestPlayer, Slot, Start } from "../../lib/teamBest";
import { Card, ClubCrest, clubName, day, nameOf, shortName, type Mode, type People } from "./bits";
import { versus } from "../../lib/venue";

const SLOT: Record<Slot, string> = { GK: "Goalkeeper", DEF: "Defender", MID: "Midfielder", FWD: "Forward", EX: "Extra" };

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

/**
 * The club's best Sorare five for each game ahead, by Sofix's xS if he starts (never weighed by his chance of starting): pick a
 * game, see the five cards with each one's start % beside it and the next best two under each slot. Follows the board's
 * LaLiga / Europe / Both switch.
 */
export default function TeamBest({ games, people, mode }: { games: BestGame[]; people: People; mode: Mode }) {
  const [picked, setPicked] = useState<string | null>(null);
  const shown = games.filter((g) => mode === "B" || (mode === "E") === g.europe);
  const game = shown.find((g) => g.kickoff === picked) ?? shown[0];
  if (!game) return null;
  return (
    <section className="tp-panel tp-five" aria-labelledby="tp-five-title">
      <header className="tp-five-head">
        <h2 id="tp-five-title">Best five</h2>
        <p className="tp-five-total" aria-live="polite">
          <b className="tp-big">{Math.round(game.total)}</b>
          <span>xS if all five start</span>
        </p>
      </header>
      <div className="tp-five-games" role="group" aria-label="Game">
        {shown.map((g) => (
          <button
            key={g.kickoff}
            type="button"
            aria-pressed={g === game}
            onClick={() => setPicked(g.kickoff)}
            title={`${versus(g.venue === "H", g.opp.name)} · ${competitionName(g.competition)}`}
          >
            <span className={`tp-ring tp-b${g.bucket ?? 3}`}>
              <ClubCrest club={g.opp} size={18} />
            </span>
            <span className="tp-five-when">
              <b>
                {versus(g.venue === "H", clubName(g.opp.name))}
              </b>
              <span>
                {day(g.kickoff)}
                {g.europe && (
                  <>
                    <i className="tp-eu-dot" aria-hidden="true" />
                    <span className="visually-hidden">{competitionName(g.competition)}</span>
                  </>
                )}
              </span>
            </span>
          </button>
        ))}
      </div>
      <ol className="tp-five-five" key={game.kickoff}>
        {game.slots.map((s, i) => (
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
              </Link>
            ) : (
              <span className="tp-five-pick">
                <span className="tp-five-card">
                  <span className="tp-card tp-card-none">–</span>
                </span>
                <span className="tp-five-name">No {SLOT[s.slot].toLowerCase()} with an xS</span>
              </span>
            )}
            {s.alts.length > 0 && (
              <ul className="tp-five-alts" aria-label={`Next best ${SLOT[s.slot].toLowerCase()}`}>
                {s.alts.map((a) => (
                  <Alt key={a.slug} player={a} people={people} />
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
