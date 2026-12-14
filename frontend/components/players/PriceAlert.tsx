"use client";

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { QrMark } from "../QrMark";
import { useTelegram, useWatches, type Scan } from "../../hooks/usePriceWatch";
import { kindOf, limitFor, price, scaleOf, seasonName, shortPrice, soldUnder, type PlayerSales, type Season, type Seen, type Watch } from "../../lib/priceWatch";
import { REFRESH_HEADER } from "../../lib/refresh";
import PriceIcon from "../PriceIcon";

export type AlertState = { watches: Watch[]; seen: Partial<Record<Season, Seen>>; bot: string | null; connected: boolean; open: boolean };
type Player = { slug: string; name: string; pic: string | null; crest: string | null };
type Reading = { at: number; sales: PlayerSales };

const SEASONS: [Season, string][] = [["in", "In-season"], ["cla", "Classic"]];
const DAYS = 30, SPAN = DAYS * 86_400_000;
const madrid = (ms: number, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", ...options }).format(ms);
const day = (ms: number) => madrid(ms, { day: "numeric", month: "short" });

/** The bell beside his price and the panel it opens: a price to be told under, read against every sale of the last 30 days (plans/price-alerts.md). */
export function usePriceAlert(player: Player, alert: AlertState) {
  const { watches, set, remove, error, retry } = useWatches(alert.watches);
  const telegram = useTelegram(alert);
  const [open, setOpen] = useState(alert.open);
  const [reading, setReading] = useState<Reading | "failed" | null>(null);

  const { slug } = player;
  const read = useCallback(() => {
    setReading(null);
    fetch(`/api/price-watch/sales/${slug}`, { headers: { [REFRESH_HEADER]: "1" } })
      .then((res) => (res.ok ? (res.json() as Promise<{ data: PlayerSales }>) : Promise.reject()))
      .then(({ data }) => setReading({ at: Date.now(), sales: data }), () => setReading("failed"));
  }, [slug]);
  useEffect(() => { if (open) read(); }, [open, read]);

  const nowOf = (season: Season) => (reading && reading !== "failed" ? { now: reading.sales[season].now, card: null, pic: null } : alert.seen[season]);
  const hit = watches.find((w) => kindOf(nowOf(w.season), w.limit) === "under");
  const told = hit ?? watches[0];
  const offer = telegram.link === "off" && !telegram.waiting && !open;

  const bell = offer ? (
    <button type="button" className="pd-bell link" aria-label="Connect Telegram for price alerts" onClick={() => { telegram.connect(); setOpen(true); }}>
      <PriceIcon name="telegram" size={20} /><b>Connect</b>
    </button>
  ) : (
    <button
      type="button"
      className={`pd-bell${open ? " open" : ""}${told ? " on" : ""}${hit ? " hit" : ""}`}
      aria-expanded={open}
      aria-label={told ? `Price alert under ${price(told.limit)}${hit ? ", one is on sale for less" : ""}` : "Tell me when his price drops"}
      onClick={() => setOpen(!open)}
    >
      <PriceIcon name={hit ? "ringing" : "bell"} size={20} />{told ? <b>{price(told.limit)}</b> : null}
    </button>
  );

  const panel = open ? (
    <Panel
      watches={watches} reading={reading} link={telegram.link} connecting={telegram.waiting} scan={telegram.scan} failed={telegram.failed} error={error} retry={retry} read={read}
      onSet={(season, limit, wait) => set({ ...player, name: player.name.slice(0, 80), season, limit }, wait)}
      onStop={(season) => remove({ slug, season })}
      connect={telegram.connect}
    />
  ) : null;
  return { bell, panel };
}

function Panel({ watches, reading, link, connecting, scan, failed, error, retry, read, onSet, onStop, connect }: {
  watches: Watch[]; reading: Reading | "failed" | null; link: "on" | "off" | "nobot"; connecting: boolean; scan: Scan | null; failed: boolean; error: string | null;
  retry: () => void; read: () => void; connect: () => void; onSet: (season: Season, limit: number, wait?: number) => void; onStop: (season: Season) => void;
}) {
  const [season, setSeason] = useState<Season>(watches[0]?.season ?? "in");
  const [drafts, setDrafts] = useState<Partial<Record<Season, number>>>({});
  const [base, setBase] = useState<Partial<Record<Season, number>>>({}); // the price the chart was drawn for: dragging never moves the chart
  const watch = watches.find((w) => w.season === season);
  const sales = reading && reading !== "failed" ? reading.sales[season] : null;
  const sold = useMemo(() => (sales?.sales ?? []).map(([, cents]) => cents), [sales]);
  const start = watch?.limit ?? (sales ? limitFor(sold, sales.now) : null);
  const limit = drafts[season] ?? start;
  const from = base[season] ?? start;
  const scale = useMemo(() => (sales && from !== null ? scaleOf(sold, sales.now, from) : null), [sales, sold, from]);

  const move = (next: number) => {
    if (!scale) return;
    const to = Math.max(Math.min(5, scale.step), next);
    if (from !== null && base[season] === undefined) setBase((b) => ({ ...b, [season]: from }));
    if (to < scale.min || to > scale.max) setBase((b) => ({ ...b, [season]: to }));
    setDrafts((d) => ({ ...d, [season]: to }));
    if (watch) onSet(season, to, 700);
  };
  const press = () => {
    if (watch) return onStop(season);
    if (limit === null) return;
    setDrafts((d) => ({ ...d, [season]: limit }));
    onSet(season, limit);
    if (link === "off" && !connecting) connect();
  };

  const told = sales && limit !== null ? soldUnder(sales.sales, limit) : null;
  const [euros, cents] = limit === null ? [] : (limit / 100).toFixed(2).split(".");
  const last = told?.last ? `Last one ${reading && reading !== "failed" && day(told.last) === day(reading.at) ? "today" : day(told.last)}, ${madrid(told.last, { hour: "2-digit", minute: "2-digit" })}` : null;

  return (
    <section className="wp" aria-label="Price alert" aria-busy={reading === null}>
      <div className="wp-set">
        <div className="wp-h">
          <h2>Tell me under</h2>
          <div className="s5-seg" role="group" aria-label="Season">
            {SEASONS.map(([key, label]) => <button key={key} type="button" aria-pressed={season === key} onClick={() => setSeason(key)}>{label}</button>)}
          </div>
        </div>
        <div className="wp-limit">
          <button type="button" className="wp-step" aria-label="Lower" disabled={!scale || limit === null || limit <= scale.step} onClick={() => move(limit! - scale!.step)}><PriceIcon name="minus" /></button>
          {limit === null ? <span className="wp-big"><i className={reading === "failed" ? "wp-none" : "skeleton"} /></span> : <output className="wp-big" style={{ "--n": euros!.length } as CSSProperties}>€{euros}<small>.{cents}</small></output>}
          <button type="button" className="wp-step" aria-label="Higher" disabled={!scale || limit === null} onClick={() => move(limit! + scale!.step)}><PriceIcon name="plus" /></button>
        </div>
        <p className="wp-fact">
          {told ? (
            told.total ? <><span><b>{told.under} of {told.total}</b> sold for less in 30 days</span><span>{last ?? "None sold that low"}</span></> : <span>No {seasonName(season)} card sold in 30 days</span>
          ) : reading === null ? <><i className="skeleton" /><i className="skeleton" /></> : null}
        </p>
        <button type="button" className={`wp-go${watch ? " on" : ""}`} aria-pressed={!!watch} disabled={limit === null} onClick={press}>
          <PriceIcon name="telegram" size={20} /><span>{watch ? "Watching, tap to stop" : "Tell me on Telegram"}</span>
        </button>
        {error ? <p className="wp-note" role="alert">{error} <button type="button" onClick={retry}>Try again</button></p>
          : scan ? (
            <div className="wp-scan" role="status">
              <span className="tg-scan"><QrMark qr={scan.qr} label="QR code that opens the bot in Telegram" /></span>
              <p><b>Scan with your phone</b>Then press Start in Telegram. <a href={scan.url} target="_blank" rel="noopener">Open on this computer</a></p>
            </div>
          ) : (watch || connecting || failed) && link !== "on" ? (
            <p className="wp-note" role="status">
              {link === "nobot" ? "Saved. Telegram has no bot yet, so no message comes." : connecting ? "Press Start in Telegram." : failed ? <>Telegram is not on yet. <button type="button" onClick={connect}>Try again</button></> : <>Saved. No message comes until Telegram is on. <button type="button" onClick={connect}>Connect Telegram</button></>}
            </p>
          ) : null}
      </div>
      {reading === "failed" ? (
        <div className="wp-failed" role="alert"><p>Sorare did not answer.</p><button type="button" onClick={read}>Try again</button></div>
      ) : !scale || !sales || limit === null ? (
        <div className="wp-chart" aria-hidden="true"><div className="wp-plot skeleton" /><div className="wp-days"><span>&nbsp;</span></div></div>
      ) : (
        <Chart sales={sales.sales} now={sales.now} at={(reading as Reading).at} scale={scale} limit={limit} onMove={move} />
      )}
    </section>
  );
}

function Chart({ sales, now, at, scale, limit, onMove }: {
  sales: [number, number][]; now: number | null; at: number; scale: ReturnType<typeof scaleOf>; limit: number; onMove: (cents: number) => void;
}) {
  const { min, max } = scale;
  // 22 px of room above and under, as the slider's own thumb leaves (app/price-watch.css)
  const y = (cents: number) => { const f = 1 - (Math.max(min, Math.min(cents, max)) - min) / (max - min); return `calc(22px + ${f.toFixed(4)} * (100% - 44px))`; };
  return (
    <div className="wp-chart" role="group" aria-label="Every sale of the last 30 days">
      <div className="wp-plot">
        {scale.ticks.map((t) => <span key={t} className="wp-tick" style={{ top: y(t) }}>{shortPrice(t)}</span>)}
        <div className="wp-dots" aria-hidden="true">
          {sales.map(([minute, cents], i) => (
            <i key={i} className={cents < limit ? "in" : undefined} style={{ left: `${Math.max(0, Math.min(100, 100 - ((at - minute * 60_000) / SPAN) * 100)).toFixed(1)}%`, top: y(cents) }} />
          ))}
        </div>
        <div className="wp-shade" style={{ top: y(limit) }} />
        <div className="wp-line" style={{ top: y(limit) }}><b>{price(limit)}</b></div>
        <input className="wp-range" type="range" aria-label="Your price" aria-valuetext={price(limit)} min={min} max={max} step={scale.step} value={limit} onChange={(e) => onMove(Number(e.target.value))} />
        <div className={`wp-now${now === null ? " none" : now < limit ? " hit" : ""}`} style={{ top: now === null ? "22px" : y(now) }}>
          <i /><span><b>{now === null ? "None" : price(now)}</b><small>on sale now</small></span>
        </div>
      </div>
      <div className="wp-days"><span>{day(at - SPAN)}</span><span>{day(at - SPAN / 2)}</span><span>Today</span></div>
    </div>
  );
}
