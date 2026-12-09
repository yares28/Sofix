"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import type { Comeback, Gem, Scouting } from "../../lib/scouting";
import CardArt from "../cards/CardArt";
import Link from "../navigation/NavigationLink";
import SorareImage from "../play/SorareImage";

/** What a tile draws of a player, from the Sorare market (his card, club, price and start chance) and your cards. */
export type Face = { name: string; pic: string | null; crest: string | null; eur: number | null; start: number | null; mine: boolean };

const PAGE = 12;
const POSITIONS = [
  { key: "", label: "everyone" }, { key: "FWD", label: "forwards" }, { key: "MID", label: "midfielders" }, { key: "DEF", label: "defenders" },
];
const ORDERS = [
  { key: "gap", label: "biggest gap" }, { key: "start", label: "most likely to start" }, { key: "cheap", label: "cheapest card" }, { key: "level", label: "best as a starter" },
] as const;
type Order = (typeof ORDERS)[number]["key"];
const cap = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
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

/** His last ten appearances, oldest first: a bar per game as tall as his score, a start filled, a game off the bench light;
 * the lead also prints each score and his minutes. */
function Strip({ gem, big }: { gem: Gem; big?: boolean }) {
  const label = gem.last.map(([kind, score, mins]) => `${kind === "S" ? "start" : "bench"} ${score}${mins !== undefined ? ` in ${mins} min` : ""}`).join(", ");
  return (
    <span className={`sk-strip${big ? " sk-strip--big" : ""}`} role="img" aria-label={`Last ten: ${label}`}>
      {gem.last.map(([kind, score, mins], i) => (
        <span key={i} className={kind === "S" ? "on" : undefined}>
          {big ? <small>{score}</small> : null}
          <i style={{ "--h": Math.max(score, 4) / 100, "--i": i } as CSSProperties} />
          {big && mins !== undefined ? <small className="sk-mins">{mins}&apos;</small> : null}
        </span>
      ))}
    </span>
  );
}

/** What deciding to buy needs first: his chance to start and his cheapest card. */
function Buy({ gem, face }: { gem: Gem; face: Face }) {
  const eur = gem.eur ?? face.eur;
  return (
    <span className="sk-buy">
      <span>
        <b>{face.start === null ? "–" : `${Math.round(face.start * 100)}%`}</b>
        <small>{face.start === null ? "no game" : "to start"}</small>
      </span>
      {eur ? (
        <span className="sk-eur">
          <b>€{eur.toFixed(2)}</b>
          <small>{gem.listed === false || gem.eur === undefined ? "market value" : "cheapest card"}</small>
        </span>
      ) : null}
    </span>
  );
}

/** A word in the sentence that opens a short list of choices (a listbox), by mouse or keyboard. */
function Choice<K extends string>({ label, value, options, change }: { label: string; value: K; options: readonly { key: K; label: string }[]; change: (key: K) => void }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const box = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const current = options.find((o) => o.key === value) ?? options[0]!;
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    list.current?.focus();
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  const show = () => { setAt(Math.max(0, options.findIndex((o) => o.key === value))); setOpen(true); };
  const pick = (key: K) => { change(key); setOpen(false); box.current?.querySelector("button")?.focus(); };
  const keys = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setAt((i) => Math.min(options.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setAt((i) => Math.max(0, i - 1)); }
    else if (e.key === "Home") { e.preventDefault(); setAt(0); }
    else if (e.key === "End") { e.preventDefault(); setAt(options.length - 1); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(options[at]!.key); }
    else if (e.key === "Escape" || e.key === "Tab") { setOpen(false); if (e.key === "Escape") box.current?.querySelector("button")?.focus(); }
  };
  return (
    <span className="sk-choice" ref={box}>
      <button type="button" className="sk-pick" aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined} aria-label={`${label}: ${current.label}`}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); show(); } }}>
        {current.label}
        <i aria-hidden="true" />
      </button>
      {open ? (
        <ul className="sk-menu" role="listbox" id={id} ref={list} tabIndex={-1} aria-label={label} aria-activedescendant={`${id}-${at}`} onKeyDown={keys}>
          {options.map((o, i) => (
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- the listbox owns the keys (arrows, Home, End, Enter, Escape) through aria-activedescendant
            <li key={o.key} id={`${id}-${i}`} role="option" aria-selected={o.key === value} className={i === at ? "at" : undefined}
              onPointerEnter={() => setAt(i)} onClick={() => pick(o.key)}>
              {cap(o.label)}
            </li>
          ))}
        </ul>
      ) : null}
    </span>
  );
}

function Pager({ page, total, change }: { page: number; total: number; change: (page: number) => void }) {
  if (total <= PAGE) return null;
  const pages = Math.ceil(total / PAGE);
  return (
    <nav className="sk-pages" aria-label="Pages">
      <button type="button" className="sk-arrow" aria-label="Previous page" disabled={page === 0} onClick={() => change(page - 1)}>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M10 3L5 8l5 5" /></svg>
      </button>
      <span className="sk-nums">
        {Array.from({ length: pages }, (_, n) => (
          <button key={n} type="button" aria-current={n === page ? "page" : undefined} aria-label={`Page ${n + 1}`} onClick={() => change(n)}>
            {n + 1}
          </button>
        ))}
      </span>
      <button type="button" className="sk-arrow" aria-label="Next page" disabled={page + 1 >= pages} onClick={() => change(page + 1)}>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M6 3l5 5-5 5" /></svg>
      </button>
      <span className="sk-range">
        {page * PAGE + 1}–{Math.min(total, (page + 1) * PAGE)} of {total}
      </span>
    </nav>
  );
}

function Gems({ scouting, faces }: { scouting: Scouting; faces: Record<string, Face> }) {
  const [pos, setPos] = useState("");
  const [order, setOrder] = useState<Order>("gap");
  const [page, setPage] = useState(0);
  const face = (slug: string) => faces[slug] ?? fallback(slug);
  const chance = (gem: Gem) => face(gem.slug).start ?? -1;
  const price = (gem: Gem) => gem.eur ?? face(gem.slug).eur ?? Infinity;
  // the biggest gap first as the job sorts them, or by start chance, price or level; the gap breaks a tie
  const by: Record<Order, (a: Gem, b: Gem) => number> = {
    gap: () => 0, start: (a, b) => chance(b) - chance(a), cheap: (a, b) => price(a) - price(b), level: (a, b) => b.level - a.level,
  };
  const list = scouting.gems.filter((g) => !pos || g.pos === pos).sort((a, b) => by[order](a, b) || b.gap - a.gap);
  const [top, ...rest] = list;
  const shown = rest.slice(page * PAGE, (page + 1) * PAGE);
  const [low, high] = scouting.record.gems.edge;
  return (
    <>
      <section className="sx-hero">
        <h1 className="sk-title">Starters at a bench price</h1>
        <div className="sx-sub">
          <span>Gems among</span>
          <Choice label="Who is shown" value={pos} options={POSITIONS} change={(key) => { setPos(key); setPage(0); }} />
          <Choice label="Order" value={order} options={ORDERS} change={(key) => { setOrder(key); setPage(0); }} />
        </div>
        <p className="sk-proof" title={scouting.record.gems.every ? `Replayed on ${scouting.record.gems.seasons}: every start beat its L10 by ${scouting.record.gems.every[0]} to ${scouting.record.gems.every[1]}` : undefined}>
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
              <Buy gem={top} face={face(top.slug)} />
              <Meter gem={top} />
              <Strip gem={top} big />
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
                    <Buy gem={gem} face={face(gem.slug)} />
                    <Meter gem={gem} />
                    <Strip gem={gem} />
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
                <span className="sk-away">
                  <b>
                    {c.missed}
                    <small>games out</small>
                  </b>
                  {c.out ? <span>since {day(c.out)}</span> : null}
                  <b className="sk-before">
                    {Math.round(c.level)}
                    <small>a start before</small>
                  </b>
                </span>
                <Price c={c} />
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
