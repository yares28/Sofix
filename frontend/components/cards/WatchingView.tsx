"use client";

import { useSearchParams } from "next/navigation";
import { useState, type CSSProperties } from "react";
import { QrMark } from "../QrMark";
import { useTelegram, useWatches } from "../../hooks/usePriceWatch";
import { searchPlayerHref } from "../../lib/playerSearch";
import { keyOf, offsets, PAGE, price, rowsOf, seasonName, shortPrice, STALE_MS, stepOf, type Row, type Watch, type WatchState } from "../../lib/priceWatch";
import Crest from "../players/ClubCrest";
import Link from "../navigation/NavigationLink";
import { PlayerPicker, useAway } from "../PlayerSearch";
import PriceIcon from "../PriceIcon";
import CardArt from "./CardArt";
import PricesSwitch from "./PricesSwitch";

const clock = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit" }).format(Date.parse(iso));
const onSale = (row: Row) => (row.kind === "unread" ? "Not read yet" : row.kind === "none" ? "None on sale" : price(row.seen!.now!));

/**
 * Prices, Watching: every watched card by how far the cheapest one on sale is from the price set for it: under the line it costs less,
 * over it more, and green once it is past the price the way he asked. The picked one's price moves in the strip below; the clock reads Sorare every five minutes (clock/src/prices.js).
 */
export default function WatchingView({ initial, state, now, card }: { initial: Watch[]; state: WatchState; now: number; card?: string }) {
  const { watches, set, remove, error, retry } = useWatches(initial);
  const telegram = useTelegram(state);
  const [order] = useState(() => rowsOf(initial, state).map(keyOf)); // a price moved in the strip never moves its card along the line
  const rows = rowsOf(watches, state).sort((a, b) => order.indexOf(keyOf(a)) - order.indexOf(keyOf(b)));
  const [picked, setPicked] = useState(card && order.includes(card) ? card : order[0]);
  const [page, setPage] = useState(Math.floor(Math.max(0, order.indexOf(picked ?? "")) / PAGE));
  const [adding, setAdding] = useState(false);
  const [stopped, setStopped] = useState<Watch | null>(null);
  const box = useAway<HTMLDivElement>(adding, () => setAdding(false));
  const search = useSearchParams();
  const alertPage = (slug: string, alert = "1") => {
    const to = searchPlayerHref(slug, search);
    return `${to}${to.includes("?") ? "&" : "?"}alert=${alert}`;
  };

  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const at = Math.min(page, pages - 1);
  const shown = rows.slice(at * PAGE, (at + 1) * PAGE);
  const row = shown.find((r) => keyOf(r) === picked) ?? shown[0];
  const hits = rows.filter((r) => r.hit).length;
  const late = !!state.checkedAt && now - Date.parse(state.checkedAt) > STALE_MS;
  const stop = (gone: Row) => {
    const i = rows.indexOf(gone), next = rows[i + 1] ?? rows[i - 1];
    setStopped(gone);
    remove(gone);
    if (next) setPicked(keyOf(next));
  };

  return (
    <div className={`px wa${hits ? " px-up" : ""}`}>
      <section className="px-hero">
        <div className="px-top">
          <PricesSwitch show="watching" />
          {rows.length ? (
            <div className="wa-top" ref={box}>
              <button type="button" className="wa-add" aria-expanded={adding} onClick={() => setAdding(!adding)}><PriceIcon name="plus" size={16} />Watch a player</button>
              {adding ? <div className="nav-search-pop"><PlayerPicker focused href={(slug) => alertPage(slug)} onDone={() => setAdding(false)} /></div> : null}
            </div>
          ) : null}
        </div>
        <h1>{rows.length ? <><span>{hits} of {rows.length}</span> <b className="px-total">hit your price</b></> : <span>Nothing watched yet</span>}</h1>
        {rows.length ? (
          <p className="px-sub wa-sub">
            {telegram.link === "on" ? <span className="wa-tg"><PriceIcon name="telegram" size={20} />Telegram on</span> : null}
            {state.checkedAt ? <span className={late ? "late" : undefined}>{late ? "last checked" : "checked"} <b>{clock(state.checkedAt)}</b></span> : <span>not checked yet</span>}
          </p>
        ) : null}
      </section>
      {error ? <p className="px-sub" role="alert">{error} <button type="button" className="wa-undo" onClick={retry}>Try again</button></p> : null}
      {stopped ? (
        <p className="px-sub" role="status">
          Stopped watching {stopped.name}.{" "}
          <button type="button" className="wa-undo" onClick={() => { set(stopped); setPicked(keyOf(stopped)); setStopped(null); }}>Undo</button>
        </p>
      ) : null}

      {rows.length ? (
        <figure className={`wa-fig wa-fig--c${pages > 1 ? " paged" : ""}`} aria-label="Every card you watch, by how far it is from your price">
          <p className="wa-key">your price</p>
          <ol key={at} style={{ "--n": shown.length } as CSSProperties}>
            {shown.map((r, i) => {
              const { down, side } = offsets(r.kind, r.seen?.now ?? null, r.limit);
              return (
                <li key={keyOf(r)} className={`wa-i ${r.kind}${r.hit ? " hit" : ""}`} style={{ "--down": `${down}px`, "--side": `${side}px`, "--i": i } as CSSProperties}>
                  <button type="button" aria-pressed={r === row} onClick={() => setPicked(keyOf(r))}>
                    <b className="wa-now">{onSale(r)}</b>
                    <span className="wa-pic" aria-hidden="true"><CardArt src={r.seen?.pic ?? r.pic} name="" /></span>
                    <span className="wa-stem" aria-hidden="true" />
                    <span className="wa-name">{r.name}{r.season === "cla" ? <i>classic</i> : null}</span>
                    <span className="wa-pill"><span className="visually-hidden">tell me {r.side} </span><i aria-hidden="true">{r.side === "above" ? "↑" : "↓"}</i>{shortPrice(r.limit)}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          {pages > 1 ? (
            <nav className="board-pagination" aria-label="Watched cards">
              <span aria-live="polite">{at * PAGE + 1}–{Math.min((at + 1) * PAGE, rows.length)} of {rows.length}</span>
              <button type="button" disabled={at === 0} onClick={() => setPage(at - 1)} aria-label="Previous page">←</button>
              <button type="button" disabled={at + 1 >= pages} onClick={() => setPage(at + 1)} aria-label="Next page">→</button>
            </nav>
          ) : null}
        </figure>
      ) : (
        <div className="wa-fig wa-fig--e">
          <i className="wa-dash" />
          <div className="wa-find"><label htmlFor="watch-who">Watch a player</label><PlayerPicker id="watch-who" pop href={(slug) => alertPage(slug)} /></div>
        </div>
      )}

      {row ? (
        <Strip key={keyOf(row)} row={row} usual={state.usual[row.slug]?.[row.season] ?? null} href={alertPage(row.slug, keyOf(row))} move={(limit) => set({ ...row, limit }, 700)} stop={() => stop(row)} />
      ) : null}

      {telegram.link === "on" ? null : (
        <section className="wa-conn" aria-label="Telegram">
          {telegram.scan ? <span className="tg-scan"><QrMark qr={telegram.scan.qr} label="QR code that opens the bot in Telegram" /></span> : <PriceIcon name="telegram" size={36} />}
          <div>
            <b>{telegram.scan ? "Scan with your phone" : "Get the message on your phone"}</b>
            <small role="status">
              {telegram.link === "nobot"
                ? "Telegram has no bot yet. Make one with @BotFather, then give its token to the clock."
                : telegram.failed ? "Not saved. Try again."
                : telegram.waiting ? "Press Start in Telegram. It is on within a minute." : "Press Start in Telegram once and it is on."}
            </small>
          </div>
          {telegram.scan ? <a className="wa-here" href={telegram.scan.url} target="_blank" rel="noopener">Open on this computer</a>
            : telegram.link === "off" ? <button type="button" className="wa-buy" onClick={telegram.connect}>Connect Telegram</button> : null}
        </section>
      )}
    </div>
  );
}

function Strip({ row, usual, href, move, stop }: { row: Row; usual: number | null; href: string; move: (limit: number) => void; stop: () => void }) {
  const step = stepOf(row.limit);
  return (
    <section className="wa-sel" aria-label="The card you picked">
      <span className="wa-sel-art" aria-hidden="true"><CardArt src={row.seen?.pic ?? row.pic} name="" /></span>
      <div className="wa-sel-who">
        <Link href={href} prefetch={false}>{row.name}</Link>
        <small>{row.crest ? <Crest src={row.crest} name="" size={16} /> : null}{seasonName(row.season)}</small>
      </div>
      <div className="wa-sel-n"><b className={row.hit ? "hit" : row.kind}>{onSale(row)}</b><small>on sale now</small></div>
      <div className="wa-sel-n"><b>{usual === null ? "–" : price(usual)}</b><small>usual sale, 30 days</small></div>
      <div className="wa-sel-lim">
        <button type="button" className="wp-step" aria-label="Lower" disabled={row.limit <= step} onClick={() => move((Math.ceil(row.limit / step) - 1) * step)}><PriceIcon name="minus" /></button>
        <span><output>{price(row.limit)}</output><small>tell me {row.side}</small></span>
        <button type="button" className="wp-step" aria-label="Higher" onClick={() => move((Math.floor(row.limit / step) + 1) * step)}><PriceIcon name="plus" /></button>
      </div>
      <a className="wa-buy" href={row.seen?.card ? `https://sorare.com/football/cards/${row.seen.card}` : `https://sorare.com/football/players/${row.slug}`} target="_blank" rel="noreferrer">
        Open on Sorare<PriceIcon name="arrow" size={16} />
      </a>
      <button type="button" className="wa-stop" aria-label={`Stop watching ${row.name}`} onClick={stop}><PriceIcon name="x" size={16} /></button>
    </section>
  );
}
