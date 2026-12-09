"use client";

import { useState, type CSSProperties } from "react";
import type { Comeback, Gem, Scouting } from "../../lib/scouting";
import CardArt from "../cards/CardArt";
import Link from "../navigation/NavigationLink";
import SorareImage from "../play/SorareImage";

/** What a tile draws of a player, from the Sorare market (his card, club, price and start chance) and your cards. */
export type Face = { name: string; pic: string | null; crest: string | null; eur: number | null; start: number | null; mine: boolean };

const PAGE = 12;
const POSITIONS = [
  { key: "", label: "everyone" }, { key: "DEF", label: "defenders" }, { key: "MID", label: "midfielders" }, { key: "FWD", label: "forwards" },
];
const LOW = 0;
const HIGH = 90;
const at = (value: number) => `${Math.max(0, Math.min(100, ((value - LOW) / (HIGH - LOW)) * 100))}%`;
const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/Madrid" });
const fallback = (slug: string): Face => ({ name: slug.split("-").slice(0, 2).map((w) => w[0]!.toUpperCase() + w.slice(1)).join(" "), pic: null, crest: null, eur: null, start: null, mine: false });

function Name({ slug, face }: { slug: string; face: Face }) {
  return (
    <span className="sk-name">
      {face.crest ? <SorareImage className="sx-crest" src={face.crest} width={16} height={16} /> : <span className="sx-crest sx-shield" aria-hidden="true" />}
      <Link href={`/players/${slug}`} prefetch={false}>
        {face.name}
      </Link>
      {face.mine ? <span className="sx-yours">Yours</span> : null}
    </span>
  );
}

/** His card, opening his page. */
function Art({ slug, face, dim }: { slug: string; face: Face; dim?: boolean }) {
  return (
    <Link className={`art${dim ? " sk-dim" : ""}`} href={`/players/${slug}`} prefetch={false} aria-label={`${face.name}: open his page`}>
      <CardArt src={face.pic} name={face.name} />
    </Link>
  );
}

/** His L10 and his level as a starter on one scale: the stretch between them is what a cap does not charge for. */
function Meter({ gem }: { gem: Gem }) {
  return (
    <span className="sk-meter" role="img" aria-label={`L10 ${Math.round(gem.cost)}, ${Math.round(gem.level)} as a starter`}>
      <i className="sk-gap" style={{ left: at(gem.cost), right: `calc(100% - ${at(gem.level)})` }} />
      <b className="sk-cost" style={{ left: at(gem.cost) }}>
        {Math.round(gem.cost)}
      </b>
      <b className="sk-level" style={{ left: at(gem.level) }}>
        {Math.round(gem.level)}
      </b>
    </span>
  );
}

/** His last ten appearances, oldest first: a filled dot for a start, a ring for a game off the bench. */
function Dots({ gem }: { gem: Gem }) {
  const starts = gem.last.filter(([kind]) => kind === "S").length;
  return (
    <span className="sk-dots" role="img" aria-label={`Last ten: ${starts} starts, ${gem.last.length - starts} off the bench`}>
      {gem.last.map(([kind, score], i) => (
        <i key={i} className={kind === "S" ? "on" : undefined} title={`${kind === "S" ? "Start" : "Off the bench"}, ${score}`} />
      ))}
    </span>
  );
}

function Facts({ face }: { face: Face }) {
  return (
    <span className="sk-facts">
      <span>{face.start === null ? "No game" : `Starts ${Math.round(face.start * 100)}%`}</span>
      {face.eur ? <span>€{face.eur.toFixed(2)}</span> : null}
    </span>
  );
}

function Pager({ page, total, change }: { page: number; total: number; change: (page: number) => void }) {
  if (total <= PAGE) return null;
  return (
    <nav className="sk-pages" aria-label="Pages">
      <button type="button" disabled={page === 0} onClick={() => change(page - 1)}>
        Previous
      </button>
      <span>
        {page * PAGE + 1}–{Math.min(total, (page + 1) * PAGE)} of {total}
      </span>
      <button type="button" disabled={(page + 1) * PAGE >= total} onClick={() => change(page + 1)}>
        Next
      </button>
    </nav>
  );
}

function Gems({ scouting, faces }: { scouting: Scouting; faces: Record<string, Face> }) {
  const [pos, setPos] = useState("");
  const [order, setOrder] = useState<"start" | "gap">("start");
  const [page, setPage] = useState(0);
  const face = (slug: string) => faces[slug] ?? fallback(slug);
  const chance = (gem: Gem) => face(gem.slug).start ?? -1;
  // most likely to start first (his gap breaks a tie), or the biggest gap first as the job sorts them
  const list = scouting.gems
    .filter((g) => !pos || g.pos === pos)
    .sort((a, b) => (order === "start" ? chance(b) - chance(a) : 0) || b.gap - a.gap);
  const [top, ...rest] = list;
  const shown = rest.slice(page * PAGE, (page + 1) * PAGE);
  const [low, high] = scouting.record.gems.edge;
  return (
    <>
      <section className="sx-hero">
        <h1 className="sk-title">Starters at a bench price</h1>
        <p className="sx-sub">
          <span>Gems among</span>
          <select className="sx-word" aria-label="Who is shown" value={pos} onChange={(e) => { setPos(e.target.value); setPage(0); }}>
            {POSITIONS.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
          <select className="sx-word" aria-label="Order" value={order} onChange={(e) => { setOrder(e.target.value as "start" | "gap"); setPage(0); }}>
            <option value="start">most likely to start first</option>
            <option value="gap">biggest gap first</option>
          </select>
        </p>
        <p className="sk-proof" title={`Replayed on ${scouting.record.gems.seasons}: regular starters beat their L10 by ${scouting.record.gems.regular[0]} to ${scouting.record.gems.regular[1]}`}>
          Their starts beat their L10 by {low} to {high} points ({scouting.record.gems.seasons})
        </p>
      </section>
      {top ? (
        <>
          <article className="sk-lead" key={`${pos}-${order}-${top.slug}`}>
            <Art slug={top.slug} face={face(top.slug)} />
            <div className="sk-lead-body">
              <Name slug={top.slug} face={face(top.slug)} />
              <p className="sk-big">
                +{top.gap.toFixed(1)}
                <small>a start over his L10</small>
              </p>
              <Meter gem={top} />
              <span className="sk-legend">His L10, and his level as a starter</span>
              <Dots gem={top} />
              <Facts face={face(top.slug)} />
            </div>
          </article>
          {rest.length ? (
            <>
              <h2 className="sx-next">
                More gems <span>{rest.length}</span>
              </h2>
              <ol className="sk-grid" key={`${pos}-${order}-${page}`}>
                {shown.map((gem, i) => (
                  <li key={gem.slug} className="sk-tile" style={{ "--i": i } as CSSProperties}>
                    <Art slug={gem.slug} face={face(gem.slug)} />
                    <b className="sk-badge">+{gem.gap.toFixed(1)}</b>
                    <Name slug={gem.slug} face={face(gem.slug)} />
                    <Meter gem={gem} />
                    <Dots gem={gem} />
                    <Facts face={face(gem.slug)} />
                  </li>
                ))}
              </ol>
              <Pager page={page} total={rest.length} change={setPage} />
            </>
          ) : null}
        </>
      ) : (
        <p className="s5-empty" role="status">
          No {pos ? POSITIONS.find((p) => p.key === pos)!.label.slice(0, -1) : "player"} is a gem today.
        </p>
      )}
    </>
  );
}

/** His starts since he came back as bars against a dashed line at his level before. */
function Since({ back }: { back: Comeback }) {
  const top = Math.max(back.level, ...back.since) * 1.1;
  return (
    <span className="sk-since" style={{ "--lv": back.level / top } as CSSProperties} role="img" aria-label={`Starts back: ${back.since.join(", ")}; ${Math.round(back.level)} a start before`}>
      {back.since.map((score, i) => (
        <i key={i} className={score >= back.level ? "up" : undefined} style={{ "--h": score / top } as CSSProperties} />
      ))}
    </span>
  );
}

/** His in-season card's price now, and how far it moved since his last game before the break. */
function Price({ c }: { c: Comeback }) {
  if (!c.price) return null;
  const { before, now, change } = c.price;
  return (
    <span className="sk-price" title={`€${before.toFixed(2)} after his last game before the break, €${now.toFixed(2)} now`}>
      <b>€{now.toFixed(2)}</b>
      <span className={change < 0 ? "down" : "up"}>
        {change > 0 ? "+" : ""}
        {change}% since the break
      </span>
    </span>
  );
}

function Comebacks({ scouting, faces }: { scouting: Scouting; faces: Record<string, Face> }) {
  const [page, setPage] = useState(0);
  const face = (slug: string) => faces[slug] ?? fallback(slug);
  const back = scouting.comebacks.filter((c) => c.back !== null);
  const out = scouting.comebacks.filter((c) => c.back === null);
  const shown = back.slice(page * PAGE, (page + 1) * PAGE);
  const record = scouting.record.comebacks;
  const [low, high] = record.level;
  return (
    <>
      <section className="sx-hero">
        <h1 className="sk-title">Buy them on the way back</h1>
        <p className="sx-sub">
          <span>Regulars out for four games or more</span>
        </p>
        <p className="sk-proof">
          Back, they scored {low}–{high}% of their old level from the first start
          {record.afterProof !== undefined ? `; a card bought after a few good starts lost ${-record.afterProof}% in 60 days` : ""} ({record.seasons})
        </p>
      </section>
      {back.length ? (
        <>
          <ol className="sk-grid sk-back" key={page}>
            {shown.map((c, i) => (
              <li key={c.slug} className="sk-tile" style={{ "--i": i } as CSSProperties}>
                <Art slug={c.slug} face={face(c.slug)} />
                <Name slug={c.slug} face={face(c.slug)} />
                <p className="sk-share">{c.share === null ? <small>No start yet</small> : <>{c.share}%<small> of his old level</small></>}</p>
                {c.since.length ? <Since back={c} /> : null}
                <Price c={c} />
                <span className="sk-facts">
                  <span>Out {c.missed}, back {day(c.back!)}</span>
                  <span>{Math.round(c.level)} before</span>
                </span>
              </li>
            ))}
          </ol>
          <Pager page={page} total={back.length} change={setPage} />
        </>
      ) : (
        <p className="s5-empty" role="status">
          No regular came back in his club&apos;s last six games.
        </p>
      )}
      {out.length ? (
        <>
          <h2 className="sx-next">
            Still out <span>{out.length}</span>
          </h2>
          <ol className="sk-grid sk-out">
            {out.slice(0, PAGE).map((c, i) => (
              <li key={c.slug} className="sk-tile" style={{ "--i": i } as CSSProperties}>
                <Art slug={c.slug} face={face(c.slug)} dim />
                <Name slug={c.slug} face={face(c.slug)} />
                <Price c={c} />
                <span className="sk-facts">
                  <span>Out {c.missed} games{c.out ? ` since ${day(c.out)}` : ""}</span>
                  <span>{Math.round(c.level)} a start before</span>
                </span>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </>
  );
}

/** The Stats page's scouting views: cap gems, and regulars back from (or still in) a break. */
export default function ScoutView({ view, scouting, faces }: { view: "gems" | "comebacks"; scouting: Scouting; faces: Record<string, Face> }) {
  return (
    <div className={`sx sk sk-${view}`}>{view === "gems" ? <Gems scouting={scouting} faces={faces} /> : <Comebacks scouting={scouting} faces={faces} />}</div>
  );
}
