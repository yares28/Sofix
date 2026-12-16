"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { scoreColour } from "../../lib/cards";
import { average, chartHeight, layout, nearest, seasonName, splitSeasons, type ChartGame, type Col } from "../../lib/gamesChart";
import Crest from "./ClubCrest";
import Hex from "./Hex";
import { versus } from "../../lib/venue";

const madrid = (iso: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", ...options }).format(new Date(iso)).replace(/,/g, "");
const when = (g: ChartGame) => madrid(g.date, g.kind === "next" ? { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" } : { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const against = (g: ChartGame) => versus(g.venue === "H", g.opponent);
const KIND = { start: "started", on: "came on", out: "did not play", played: "start not read", unread: "result not read" } as const;
const range = (g: ChartGame) => (g.low != null && g.high != null ? `${g.low} to ${g.high}` : null);
const num = (v: number | null | undefined) => (v == null ? "–" : `${Math.round(v)}`);

function say(g: ChartGame): string {
  if (g.kind === "next") return `${when(g)}, ${against(g)}: ${num(g.score)} if he starts${range(g) ? `, lands between ${g.low} and ${g.high}, 8 times in 10` : ""}${g.fdr ? `, ${g.fdr.label}` : ""}`;
  return `${when(g)}, ${against(g)}: ${KIND[g.kind]}${g.score !== null ? `, scored ${num(g.score)}` : ""}${g.sofix != null ? `, Sofix ${num(g.sofix)}` : ""}${g.sorare != null ? `, Sorare ${num(g.sorare)}` : ""}`;
}

/** A bar wide enough to carry its score. */
const numbered = (c: Col) => c.open || c.bar >= 18;

/** The chosen game: who, when, and what was said and done. */
function Readout({ g, crest }: { g: ChartGame; crest: string | undefined }) {
  const played = g.kind === "start" || g.kind === "on" || g.kind === "played";
  const figures: [ReactNode, string, string?][] = g.kind === "next"
    ? [
        ...(g.fdr ? [[<><i className="gc-tick" style={{ background: `var(--fdr${g.fdr.band}-strong)` }} />{g.fdr.label}</>, "FDR"] as [ReactNode, string]] : []),
        [range(g) ?? "–", "8 times in 10"],
        [g.chance ? `${g.chance.pct}%` : "–", g.chance ? `chance of ${g.chance.score}` : "decisive chance"],
      ]
    : [
        [<>{played && g.mins != null ? `${g.mins} min` : "–"}{g.yellow ? <i className="gc-card" role="img" aria-label={`${g.yellow} yellow`} /> : null}{g.red ? <i className="gc-card gc-card--red" role="img" aria-label="Red card" /> : null}</>, KIND[g.kind]],
        [num(g.sofix), "Sofix said", "His score if he starts"],
        [num(g.sorare), "Sorare said", "His score if he starts"],
        [g.ff == null ? "–" : `${Math.round(g.ff * 100)}%`, "FF's start"],
      ];
  const sub = [when(g), g.competition, g.review ? "score under review" : "", played && (g.yellow == null || g.red == null) ? "cards not read" : ""].filter(Boolean).join(" · ");
  return (
    <div className="gc-read" data-testid="game-readout">
      {g.score !== null ? <Hex value={g.score} ring={g.kind === "next"} label={g.kind === "next" ? `xS ${num(g.score)}` : `Scored ${num(g.score)}`} /> : <span className="pd-hx pd-hx--m pd-hx--none" aria-hidden>–</span>}
      <span className="gc-crest"><Crest src={crest} name="" size={32} /></span>
      <p className="gc-who"><b>{against(g)}</b><small><time dateTime={g.date}>{sub}</time></small></p>
      <dl className="gc-figs">{figures.map(([value, label, title]) => <div key={label} title={title}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </div>
  );
}

/**
 * His games (owner, 14 Dec 2026): this season's bars up, last season's down, each over the whole width, the latest and next games opened up with their
 * crest (the next outlined in their FDR colour), and a smooth line of his form through both. A pointer, a finger or the arrow keys walk through the games; the line above says the one chosen.
 */
export default function GamesChart({ games, crests, note, readAt }: { games: ChartGame[]; crests: Record<string, string>; note: string | null; readAt: string | null }) {
  const latest = games.findLastIndex((g) => g.kind !== "next");
  // It opens on the last game he has a score in, not on one he missed.
  const scored = games.findLastIndex((g) => g.kind !== "next" && g.score !== null);
  const [picked, setPicked] = useState(scored >= 0 ? scored : Math.max(0, latest));
  const [width, setWidth] = useState(0);
  const plot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!plot.current) return;
    const watch = new ResizeObserver(([box]) => setWidth(box!.contentRect.width));
    watch.observe(plot.current);
    return () => watch.disconnect();
  }, []);
  const chart = useMemo(() => (width ? layout(games, width) : null), [games, width]);
  const { year, up, down } = useMemo(() => splitSeasons(games), [games]);
  if (!games.length) return note ? <div className="gc"><p className="gc-note">{note}</p></div> : null;

  const g = games[picked]!;
  const at = chart?.cols.find((c) => c.i === picked);
  const cols = chart ? [...chart.cols].sort((a, b) => a.i - b.i) : [];
  const point = (e: PointerEvent<HTMLDivElement>) => {
    if (!chart) return;
    const box = e.currentTarget.getBoundingClientRect();
    setPicked(nearest(chart.cols, e.clientX - box.left, e.clientY - box.top));
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const place = cols.findIndex((c) => c.i === picked);
    const to = { ArrowLeft: place - 1, ArrowRight: place + 1, Home: 0, End: cols.length - 1 }[e.key];
    const col = to === undefined ? undefined : cols[to];
    if (to === undefined) return;
    e.preventDefault();
    if (!col) return;
    setPicked(col.i);
    plot.current?.querySelector<HTMLElement>(`[data-i="${col.i}"]`)?.focus();
  };
  const season = (name: string, ids: number[], side: "up" | "down") => {
    const avg = average(ids.map((i) => games[i]!));
    return <p className={`gc-avg gc-avg--${side}`}><span>{name}</span><b>{avg ?? "–"}</b><span>average</span></p>;
  };
  const has = (kind: ChartGame["kind"]) => games.some((one) => one.kind === kind);

  return (
    <div className="gc" data-testid="games-chart">
      <Readout g={g} crest={crests[g.opponent]} />
      <div className="gc-box">
        {season(seasonName(year), up, "up")}
        <div
          className="gc-plot" ref={plot} role="toolbar" aria-label="His games, oldest first" onPointerMove={point} onPointerDown={point} onKeyDown={key}
          style={{ "--h": `${chartHeight(games, false)}px`, "--hp": `${chartHeight(games, true)}px` } as CSSProperties}
        >
          {chart ? <>
            {at ? <i className="gc-on" style={{ left: at.x - 2, width: at.w + 4, top: at.top, height: at.bottom - at.top }} /> : null}
            {chart.lines.map((y) => <i key={y} className="gc-base" style={{ top: y }} />)}
            {chart.today ? <i className="gc-today" style={{ left: chart.today.x, top: chart.today.top, height: chart.today.height }} /> : null}
            {cols.map((c, order) => {
              const one = games[c.i]!;
              const next = one.kind === "next";
              const h = one.score === null ? 0 : Math.max(2, one.score * c.k);
              const colour = scoreColour(one.score);
              const fill = next ? (one.fdr ? `var(--fdr${one.fdr.band}-strong)` : "var(--ink-3)") : colour.fill; // a game to come wears its difficulty
              const left = (c.w - c.bar) / 2;
              const inside = h >= 16;
              const y = (v: number) => c.base - c.top - v; // from the top of the button, for a bar that stands up
              return (
                <button
                  key={one.id} type="button" className="gc-col" data-i={c.i} aria-pressed={c.i === picked} aria-label={say(one)} tabIndex={c.i === picked ? 0 : -1} onClick={() => setPicked(c.i)}
                  style={{ left: c.x, width: c.w, top: c.top, height: c.bottom - c.top, "--d": `${Math.min(700, order * 7)}ms` } as CSSProperties}
                >
                  {one.score === null
                    ? <i className={`gc-none${one.kind === "unread" ? " gc-none--unread" : ""}`} style={{ top: y(0) + (c.dir === 1 ? -7 : 3) }} />
                    : <>
                        <i
                          className={`gc-bar${c.dir === 1 ? "" : " gc-bar--down"}${one.kind === "on" ? " gc-bar--on" : ""}${next ? " gc-bar--next" : ""}`}
                          style={{ left, width: c.bar, top: c.dir === 1 ? y(h) : y(0), height: h, "--r": `${Math.min(4, c.bar / 2)}px`, "--c": fill } as CSSProperties}
                        />
                        {range(one) ? <i className="gc-range" style={{ left, width: c.bar, top: y(one.high! * c.k), height: (one.high! - one.low!) * c.k, background: fill }} /> : null}
                        {numbered(c) ? <b className="gc-n" style={{ top: c.dir === -1 ? (inside ? 3 : h + 2) : y(inside ? 0 : h) - 16, color: inside && !next && one.kind !== "on" ? colour.ink : undefined }}>{num(one.score)}</b> : null}
                      </>}
                  {c.open ? <>
                    <span className="gc-c" style={{ top: y(0) + 6 }}><Crest src={crests[one.opponent]} name="" size={chart.crest} /></span>
                    <small style={{ top: y(0) + chart.crest + 8 }}>{madrid(one.date, { day: "numeric" })}</small>
                  </> : null}
                </button>
              );
            })}
            {chart.months.map((m) => <small key={`${m.text}${m.x}${m.y}`} aria-hidden className={`gc-month${m.mid ? " gc-month--mid" : ""}`} style={{ left: m.x, top: m.y }}>{m.text}</small>)}
            <svg className="gc-line" width={width} height={chart.height} aria-hidden>
              {chart.curves.map((c, i) => <g key={i} className={c.down ? "down" : undefined}><path d={c.d} pathLength={1} className="halo" /><path d={c.d} pathLength={1} /></g>)}
              {chart.end ? <circle cx={chart.end[0]} cy={chart.end[1]} r={5.5} /> : null}
            </svg>
            {at && !numbered(at) && g.score !== null ? <b className="gc-tag" style={{ left: Math.min(width - 13, Math.max(13, at.x + at.w / 2)), top: at.base - at.dir * g.score * at.k + (at.dir === 1 ? -24 : 5) }}>{num(g.score)}</b> : null}
          </> : null}
        </div>
        {down.length ? season(seasonName(year - 1), down, "down") : null}
      </div>
      <p className="gc-key">
        {has("start") ? <span><u className="gc-bar" />started</span> : null}
        {has("on") ? <span><u className="gc-bar gc-bar--on" />came on</span> : null}
        {has("out") ? <span><u className="gc-none" />did not play</span> : null}
        {has("unread") ? <span><u className="gc-none gc-none--unread" />not read</span> : null}
        {has("next") ? <span><u className="gc-bar gc-bar--next" />xS if he starts, FDR colour</span> : null}
        {games.some(range) ? <span><u className="gc-range" />8 times in 10</span> : null}
        {scored >= 0 ? <span><u className="gc-avg-k" />his form</span> : null}
        {readAt ? <span className="gc-read-at">Last read {madrid(readAt, { day: "numeric", month: "short" })}</span> : null}
      </p>
      {note ? <p className="gc-note">{note}</p> : null}
    </div>
  );
}
