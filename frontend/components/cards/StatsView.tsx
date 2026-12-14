"use client";

import Link from "../navigation/NavigationLink";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { Position } from "../../lib/playerSheet";
import { SPELLS, STARTS_ONLY, fieldAverage, leaders, playedLine, statGroups, statOf, statSentence, statShown, type Ranked, type Spell, type StatPlayer } from "../../lib/statLeaders";
import SorareImage from "../play/SorareImage";
import CardArt from "./CardArt";

const POSITIONS: { key: Position | ""; label: string }[] = [
  { key: "", label: "everyone" }, { key: "GK", label: "goalkeepers" }, { key: "DEF", label: "defenders" }, { key: "MID", label: "midfielders" }, { key: "FWD", label: "forwards" },
];
const PODIUM = 5;
const CLOSE = 10;
/** Each group's colour: the stat word, the steps and the cards' numbers wear it, so a switch of group shows at once. */
const ACCENT: Record<string, string> = {
  Points: "#5b45c9", Attacking: "#c2412a", Passing: "#1f5fc4", Defending: "#18734c", Goalkeeping: "#9a5b00", Bonuses: "#0d7480", "Mistakes and cards": "#b42318",
};
const accent = (group: string) => ({ "--sx-accent": ACCENT[group] ?? "#5e5e63" }) as CSSProperties;
const UNIT: Record<string, string> = { aa90: "per 90", score90: "per 90", aa90eur: "a 90 per €" };
const euros = (value: number) => `€${value.toFixed(2)}`;

/** Under a points number: the minutes it rests on, and for per € the two numbers it is made of; for the decisive share, its bar. */
function PointsLine({ player, keys, stat, spell }: { player: Ranked; keys: string[]; stat: string; spell: Spell }) {
  if (stat === "aa90eur") {
    return (
      <span className="sx-chips">
        <span>{statShown("aa90", statOf(player, keys, "aa90", spell) ?? 0)} a 90</span>
        <span className="sx-price">{euros(player.eur ?? 0)}</span>
      </span>
    );
  }
  if (stat === "decShare") {
    return (
      <span className="sx-share" role="img" aria-label={`${statShown(stat, player.value)} of his score from decisive actions`}>
        <i style={{ width: `${Math.max(0, Math.min(100, player.value * 100))}%` }} />
      </span>
    );
  }
  return null;
}

/** What the number rests on; for the decisive share, his all-around points too. */
const restsOn = (player: Ranked, keys: string[], stat: string) =>
  stat === "decShare" ? `${statShown("aa90", statOf(player, keys, "aa90", "start") ?? 0)} all-around a 90 · ${player.starts} starts` : playedLine(player);

function ClubMark({ player }: { player: StatPlayer }) {
  return player.crest ? <SorareImage className="sx-crest" src={player.crest} width={16} height={16} /> : <span className="sx-crest sx-shield" aria-hidden="true" />;
}

/** The leader's number counts up from nought each time the stat changes (at once under reduced motion). */
function CountUp({ value, stat }: { value: number; stat: string }) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setShown(value);
    let frame = 0;
    const from = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - from) / 700);
      setShown(value * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{statShown(stat, shown)}</>;
}

/** A card that opens the player's page, with his rank, his number and a mark when it is yours. */
function Card({ player, rank, order, stat, played = false }: { player: Ranked; rank: number; order: number; stat: string; played?: boolean }) {
  return (
    <li className="sx-tile" style={{ "--i": Math.min(order, 30) } as CSSProperties}>
      <Link className="art" href={`/players/${player.slug}`} prefetch={false} aria-label={`${player.name}: open his page`}>
        <CardArt src={player.pic} name={player.name} />
        <b className="sx-value">{statShown(stat, player.value)}</b>
      </Link>
      <span className="sx-rank">{rank}</span>
      <span className="sx-name">
        <ClubMark player={player} />
        <Link href={`/players/${player.slug}`} prefetch={false} title={`${player.name}, ${playedLine(player)}`}>
          {player.name}
        </Link>
        {player.mine ? <span className="sx-yours">Yours</span> : null}
      </span>
      {played ? <small className="sx-played">{playedLine(player)}</small> : null}
    </li>
  );
}

/**
 * Stat leaders: a sentence picks the stat and who is ranked ("Most goals per 90, among forwards with 450+ minutes in total"), a staircase
 * holds the first five (1st on the left, each step as tall as his number against the leader's, a dashed line at the average),
 * big cards the next five, and a wall of cards ranks 11 to 50.
 */
export default function StatsView({ players, keys, initial }: { players: StatPlayer[]; keys: string[]; initial: { stat?: string; spell?: string; mins?: string; pos?: string } }) {
  const groups = useMemo(() => statGroups(players, keys), [players, keys]);
  const flat = useMemo(() => groups.flatMap((g) => g.stats.map((s) => ({ ...s, group: g.name }))), [groups]);
  const [stat, setStat] = useState(flat.some((s) => s.key === initial.stat) ? initial.stat! : flat[0]!.key);
  const [asked, setAsked] = useState<Spell>(SPELLS.find((s) => s.key === initial.spell)?.key ?? "all");
  // the first, second or third amount of minutes: it stays the same step when the minutes counted change
  const [tier, setTier] = useState(() => Math.max(0, SPELLS.find((s) => s.key === asked)!.floors.findIndex((n) => n === Number(initial.mins))));
  const [pos, setPos] = useState<Position | "">(POSITIONS.find((p) => p.key && p.key === initial.pos)?.key ?? "");
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState("");
  const picker = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const at = Math.max(0, flat.findIndex((s) => s.key === stat));
  const current = flat[at]!;
  // some stats are judged on starts alone, and totals from before bench minutes were kept hold nothing else
  const startsOnly = STARTS_ONLY.has(stat) || !players.some((p) => p.bench);
  const spell = SPELLS.find((s) => s.key === (startsOnly ? "start" : asked))!;
  const min = spell.floors[tier]!;
  const ask = useMemo(() => ({ key: stat, spell: spell.key, min, pos: pos || undefined }), [stat, spell.key, min, pos]);
  const ranked = useMemo(() => leaders(players, keys, ask), [players, keys, ask]);
  const average = useMemo(() => fieldAverage(players, keys, ask), [players, keys, ask]);
  const top = ranked[0]?.value || 1;
  const label = current.label.toLowerCase();
  const sentence = statSentence(stat, current.label);
  const who = POSITIONS.find((p) => p.key === pos)!.label;

  // the choice is kept in the address, so a stat can be bookmarked or sent
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set("stat", stat);
    url.searchParams.set("mins", String(SPELLS.find((s) => s.key === asked)!.floors[tier]));
    url.searchParams.delete("min"); // the starts asked for before 14 Dec 2026
    for (const [key, value] of [["from", asked === "all" ? "" : asked], ["pos", pos]] as const) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    window.history.replaceState(window.history.state, "", url);
  }, [stat, asked, tier, pos]);

  // the palette closes on a click anywhere else
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!picker.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  // closing the palette by a pick or Escape hands focus back to the stat word
  const shut = () => {
    setOpen(false);
    opener.current?.focus();
  };
  const pick = (key: string) => {
    setStat(key);
    setFind("");
    shut();
  };
  const close = (event: { key: string }) => event.key === "Escape" && shut();
  const step = (by: number) => setStat(flat[(at + by + flat.length) % flat.length]!.key);
  const q = find.trim().toLowerCase();
  const shown = groups.map((g) => ({ ...g, stats: g.stats.filter((s) => !q || s.label.toLowerCase().includes(q)) })).filter((g) => g.stats.length);
  const view = `${stat}-${spell.key}-${min}-${pos}`;

  return (
    <div className="sx" style={accent(current.group)}>
      <section className="sx-hero">
        <div className="sx-ask" ref={picker}>
          <h1>
            <span>{sentence.lead}</span>{" "}
            <button ref={opener} type="button" className="sx-stat" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
              <span aria-live="polite">{sentence.word}</span>
            </button>
            {sentence.per ? (
              <>
                {" "}
                <span className="sx-per">{sentence.per}</span>
              </>
            ) : null}
          </h1>
          <span className="sx-steps">
            <button type="button" className="sx-step" aria-label="Previous stat" onClick={() => step(-1)}>
              ‹
            </button>
            <button type="button" className="sx-step" aria-label="Next stat" onClick={() => step(1)}>
              ›
            </button>
          </span>
          {open ? (
            <span className="sx-palette" role="dialog" aria-label="Choose a stat">
              <label className="sx-find">
                <span className="visually-hidden">Find a stat</span>
                {/* eslint-disable-next-line jsx-a11y/no-autofocus -- the palette opens to be typed in */}
                <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a stat…" autoFocus autoComplete="off" onKeyDown={close} />
              </label>
              <span className="sx-groups">
                {shown.map((g) => (
                  <span key={g.name} role="group" aria-label={g.name} style={accent(g.name)}>
                    <b>{g.name}</b>
                    {g.stats.map((s) => (
                      <button key={s.key} type="button" aria-pressed={s.key === stat} onClick={() => pick(s.key)} onKeyDown={close}>
                        {s.label}
                      </button>
                    ))}
                  </span>
                ))}
                {shown.length ? null : <span className="sx-none">No stat by that name.</span>}
              </span>
            </span>
          ) : null}
        </div>
        <p className="sx-sub">
          <span className="sx-group">{current.group}</span>
          <span>among</span>
          <select className="sx-word" aria-label="Who is ranked" value={pos} onChange={(e) => setPos(e.target.value as Position | "")}>
            {POSITIONS.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
          <span>with</span>
          <select className="sx-word" aria-label="Fewest minutes" value={tier} onChange={(e) => setTier(Number(e.target.value))}>
            {spell.floors.map((n, i) => (
              <option key={n} value={i}>
                {n.toLocaleString("en-GB")}+ minutes
              </option>
            ))}
          </select>
          {startsOnly ? (
            <span>{spell.label}</span>
          ) : (
            <select className="sx-word" aria-label="Which minutes count" value={asked} onChange={(e) => setAsked(e.target.value as Spell)}>
              {SPELLS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          )}
          {average.players ? (
            <span className="sx-field" title="The average counts a player who never did it as none; the dashed line across the steps stands at it">
              {average.players} players{stat === "aa90eur" ? " with a price" : ""}, average {statShown(stat, average.mean)} <i className="sx-dash" aria-hidden="true" />
            </span>
          ) : null}
        </p>
      </section>

      {ranked.length === 0 ? (
        <p className="s5-empty" role="status">
          No {who === "everyone" ? "player" : who.slice(0, -1)} with {min.toLocaleString("en-GB")}+ minutes {spell.label} has a number for {label} yet.
        </p>
      ) : (
        <>
          <div className="sx-stage" key={view} style={{ "--avg": Math.min(1, average.mean / top) } as CSSProperties}>
            <ol className="sx-podium" aria-label={`Top ${Math.min(PODIUM, ranked.length)} in ${label}`}>
              {ranked.slice(0, PODIUM).map((player, i) => (
                // the step's height is his number against the leader's
                <li key={player.slug} data-rank={i + 1} style={{ "--r": player.value / top, animationDelay: `${i * 80}ms` } as CSSProperties}>
                  <Link className="art" href={`/players/${player.slug}`} prefetch={false} aria-label={`${player.name}: open his page`}>
                    <CardArt src={player.pic} name={player.name} />
                  </Link>
                  <span className="sx-plinth">
                    <em aria-hidden="true">{i + 1}</em>
                    <span className="sx-amount">
                      <b className="sx-value">{i === 0 ? <CountUp value={player.value} stat={stat} /> : statShown(stat, player.value)}</b>
                      {UNIT[stat] ? <small className="sx-unit">{UNIT[stat]}</small> : null}
                    </span>
                    <PointsLine player={player} keys={keys} stat={stat} spell={spell.key} />
                    <span className="sx-who">
                      <span className="sx-name">
                        <ClubMark player={player} />
                        <Link href={`/players/${player.slug}`} prefetch={false}>
                          {player.name}
                        </Link>
                        {player.mine ? <span className="sx-yours">Yours</span> : null}
                      </span>
                      <small>{restsOn(player, keys, stat)}</small>
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </div>

          {ranked.length > PODIUM ? (
            <>
              <h2 className="sx-next">
                Close behind <span>6 to {Math.min(CLOSE, ranked.length)}</span>
              </h2>
              <ol className="sx-close" start={PODIUM + 1} key={`close-${view}`}>
                {ranked.slice(PODIUM, CLOSE).map((player, i) => (
                  <Card key={player.slug} player={player} rank={i + PODIUM + 1} order={i} stat={stat} played />
                ))}
              </ol>
            </>
          ) : null}

          {ranked.length > CLOSE ? (
            <>
              <h2 className="sx-next">
                The rest of the top {ranked.length} <span>11 to {ranked.length}</span>
              </h2>
              <ol className="sx-list" start={CLOSE + 1} key={`wall-${view}`}>
                {ranked.slice(CLOSE).map((player, i) => (
                  <Card key={player.slug} player={player} rank={i + CLOSE + 1} order={i} stat={stat} />
                ))}
              </ol>
            </>
          ) : null}
        </>
      )}
    </div>
  );
}
