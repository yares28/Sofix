"use client";

import SorareImage from "../play/SorareImage";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Link from "../navigation/NavigationLink";
import { change, LABELS, POSITIONS, type Dot, type Label, type Listed, type PricePoint, type Verdict as VerdictRow } from "../../lib/verdict";

/**
 * Sofix's verdict on the player page, as the canvas drew it (plans/score-timelines.md Feature J): the label and why, his position's
 * regulars on one line of points a euro with him drawn as his card, his card's price line; the button opens every player with the
 * same label in a dialog, by label and position, twelve a page.
 */
const KEY: Record<Label, string> = { Gem: "gem", "Very good buy": "vgood", "Good buy": "good", Maybe: "maybe", Sell: "sell" };
const W = 450, H = 176, BASE = H - 14, CARD = 46;
const euro = (v: number) => `€${v.toFixed(2)}`;
const plural = (label: Label) => `${label.toLowerCase()}s`;

function Strip({ dots, me, median, pos, pic, name }: { dots: Dot[]; me: number; median: number; pos: string; pic: string | null; name: string }) {
  const all = [...dots.map((d) => d.ppe), me, median].filter((v) => v > 0);
  const lo = Math.log(Math.min(...all) * 0.8), hi = Math.log(Math.max(...all) * 1.25);
  // Rounded: the server and the browser may differ in the last digit of a logarithm, which React reports as a mismatch.
  const x = (v: number) => Math.round((((Math.log(Math.max(v, 1e-3)) - lo) / (hi - lo)) * (W - 24) + 12) * 100) / 100;
  const sorted = [...dots].sort((a, b) => a.ppe - b.ppe);
  // a tinted zone behind each label's run of dots, split halfway between neighbours of different labels
  const zones: { label: Label; from: number; to: number }[] = [];
  sorted.forEach((d, i) => {
    const prev = sorted[i - 1];
    if (!prev || prev.label !== d.label) {
      const edge = prev ? (x(prev.ppe) + x(d.ppe)) / 2 : 0;
      if (zones.length) zones.at(-1)!.to = edge;
      zones.push({ label: d.label, from: edge, to: W });
    }
  });
  const stack = new Map<number, number>();
  const placed = sorted.map((d) => {
    const k = Math.round(x(d.ppe) / 9), n = stack.get(k) ?? 0;
    stack.set(k, n + 1);
    return { ...d, cx: x(d.ppe), cy: BASE - 6 - (n % 4) * 10 };
  });
  const low = sorted[0];
  const at = (px: number): CSSProperties => ({ left: `${(px / W) * 100}%` });
  return (
    <div className="vd-strip" role="img" aria-label={`${name}: ${me} points a euro; a usual ${POSITIONS[pos]?.[0] ?? "player"} ${median}`}>
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        {zones.map((z) => <rect key={z.from} className={`vd-zone vd-${KEY[z.label]}`} x={z.from} y={BASE - 46} width={Math.max(0, z.to - z.from)} height={58} />)}
        {placed.map((d, i) => <circle key={i} className={`vd-dot vd-${KEY[d.label]}`} cx={d.cx} cy={d.cy} r={4.5} />)}
        <line className="vd-median" x1={x(median)} x2={x(median)} y1={BASE - 52} y2={BASE + 14} />
        <line className="vd-him" x1={x(me)} x2={x(me)} y1={BASE - 54} y2={BASE - 6} />
        <circle className="vd-me" cx={x(me)} cy={BASE - 6} r={6} />
      </svg>
      {/* The lowest dot's number at the left, unless the usual player's line is there: its label then reads to the right of the line. */}
      {low && x(median) > W * 0.3 ? <span className="vd-tag vd-tag--low">{low.ppe}</span> : null}
      <span className={`vd-tag vd-tag--median${x(median) > W * 0.3 ? "" : " vd-tag--right"}`} style={at(x(median))}>usual {POSITIONS[pos]?.[0] ?? "player"} {median}</span>
      {pic ? (
        <span className="vd-card" style={{ ...at(x(me)), width: `${(CARD / W) * 100}%`, bottom: `${((H - BASE + 46 + 8) / H) * 100}%` }}>
          <SorareImage src={pic} width={240} height={390} />
        </span>
      ) : null}
    </div>
  );
}

function Price({ eur, line }: { eur: number; line: PricePoint[] }) {
  const moved = change(line);
  const w = 236, h = 92;
  const pts = line.map(([day, v]) => [Date.parse(`${day}T12:00:00Z`), v] as const);
  let path = "";
  if (pts.length >= 2) {
    const t0 = pts[0]![0], t1 = pts.at(-1)![0];
    const vs = pts.map((p) => p[1]), lo = Math.min(...vs) * 0.85, hi = Math.max(...vs) * 1.08;
    path = pts.map(([t, v], i) => `${i ? "L" : "M"}${(((t - t0) / (t1 - t0 || 1)) * (w - 10) + 5).toFixed(1)},${(h - 6 - ((v - lo) / (hi - lo || 1)) * (h - 14)).toFixed(1)}`).join(" ");
  }
  const end = path.split(" ").at(-1)?.slice(1).split(",") ?? [];
  return (
    <div className="vd-price">
      <p className="vd-eyebrow">His card</p>
      <p className="vd-eur">
        <b>{euro(eur)}</b>
        {moved !== null ? <span className={moved >= 0 ? "vd-up" : "vd-down"}>{moved >= 0 ? "+" : "−"}{Math.abs(moved)}% in 30 days</span> : null}
      </p>
      {path ? (
        <svg className="vd-line" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`His card's median sale a day, ${line.length} days with a sale`}>
          <path className="vd-area" d={`${path} L${end[0]},${h} L5,${h} Z`} />
          <path className="vd-stroke" d={path} />
          <circle className="vd-end" cx={end[0]} cy={end[1]} r={4.5} />
        </svg>
      ) : null}
      <p className="vd-note">{path ? "In-season Limited, median sale a day" : "Sales history not kept yet"}</p>
    </div>
  );
}

function Lists({ list, first, onClose }: { list: Listed[]; first: Label; onClose: () => void }) {
  const [label, setLabel] = useState<Label>(first);
  const [pos, setPos] = useState("all");
  const [page, setPage] = useState(0);
  const counts = useMemo(() => Object.fromEntries(LABELS.map((l) => [l, list.filter((r) => r.label === l && (pos === "all" || r.pos === pos)).length])), [list, pos]);
  const shown = list.filter((r) => r.label === label && (pos === "all" || r.pos === pos));
  const pages = Math.max(1, Math.ceil(shown.length / 12));
  const rows = shown.slice(page * 12, page * 12 + 12);
  return (
    <div className="vd-sheet">
      <div className="vd-sh-head">
        <div>
          <h2>{label === "Gem" ? "Gems" : `${label}s`}</h2>
          <p>{shown.length} regular{shown.length === 1 ? "" : "s"}, {label === "Sell" ? "dearest for their points first" : "best against their position first"}</p>
        </div>
        <button type="button" className="vd-x" aria-label="Close" onClick={onClose}>
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="m3 3 8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
        </button>
      </div>
      <div className="vd-controls">
        <div className="vd-tabs" role="group" aria-label="Verdict">
          {LABELS.filter((l) => l === label || list.some((r) => r.label === l)).map((l) => (
            <button key={l} type="button" aria-pressed={l === label} onClick={() => { setLabel(l); setPage(0); }}>
              {l}<small>{counts[l]}</small>
            </button>
          ))}
        </div>
        <label className="vd-pos">
          Position
          <select value={pos} onChange={(e) => { setPos(e.target.value); setPage(0); }}>
            <option value="all">All</option>
            {Object.entries(POSITIONS).map(([k, [, many]]) => <option key={k} value={k}>{many[0]!.toUpperCase() + many.slice(1)}</option>)}
          </select>
        </label>
      </div>
      {rows.length ? (
        <ol className="vd-grid" key={`${label}-${pos}-${page}`}>
          {rows.map((r, i) => (
            <li key={r.slug} style={{ animationDelay: `${i * 30}ms` }}>
              <Link href={`/players/${r.slug}`} prefetch={false} className="vd-tile">
                {r.pic ? <SorareImage src={r.pic} width={240} height={390} className="vd-tile-card" /> : <span className="vd-tile-card vd-tile-card--none" aria-hidden />}
                <span className="vd-tile-who">
                  <b>{r.name}</b>
                  <small>{r.crest ? <SorareImage src={r.crest} width={16} height={16} /> : null}{[r.club, r.pos].filter(Boolean).join(" · ")}</small>
                  <small>{euro(r.eur)} · {Math.round(r.exp)} a GW · starts {Math.round(r.p * 100)}%</small>
                </span>
                <span className={`vd-tile-num vd-${KEY[r.label!]}`}>
                  <b>{r.ppe.toFixed(1)}</b>
                  <small>{r.ratio.toFixed(1)}× usual</small>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      ) : (
        <p className="vd-empty" role="status">No {label === "Gem" ? "gems" : `${label.toLowerCase()}s`} {pos === "all" ? "" : `among ${POSITIONS[pos]![1]} `}today</p>
      )}
      <div className="vd-pager">
        <span>{shown.length ? `${page * 12 + 1}–${Math.min(shown.length, page * 12 + 12)} of ${shown.length}` : "0 of 0"}</span>
        <span>
          <button type="button" aria-label="Previous page" disabled={page === 0} onClick={() => setPage(page - 1)}>
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M8.5 3.5 5 7l3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          <button type="button" aria-label="Next page" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M5.5 3.5 9 7l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        </span>
      </div>
    </div>
  );
}

export default function Verdict({ verdict, name, pos, pic, dots, median, line, list }: {
  verdict: VerdictRow; name: string; pos: string; pic: string | null; dots: Dot[]; median: number; line: PricePoint[]; list: Listed[];
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    const outside = (event: MouseEvent) => { if (event.target === node) setOpen(false); };
    node.addEventListener("click", outside);
    return () => node.removeEventListener("click", outside);
  }, []);
  const label = verdict.label;
  const kind = POSITIONS[pos] ?? ["player", "players"];
  const count = label ? list.filter((r) => r.label === label).length : 0;
  const ppe = Math.round(verdict.ppe * 10) / 10;
  return (
    <section className={`vd${label ? ` vd--${KEY[label]}` : " vd--none"}`} aria-labelledby="vd-h">
      <div className="vd-say">
        <p className="vd-eyebrow" id="vd-h">Sofix&apos;s verdict</p>
        <p className="vd-label"><span aria-hidden />{label ?? "No verdict"}</p>
        <p className="vd-why">
          {label
            ? `${Math.round(verdict.exp)} points a gameweek for ${euro(verdict.eur)}: ${ppe} a euro, where a usual ${kind[0]} gets ${median}.`
            : `He starts ${Math.round(verdict.p * 100)}% of games; the labels rank regulars, who start 60% or more.`}
        </p>
        <p className="vd-chips"><span>Starts {Math.round(verdict.p * 100)}%</span><span>xS {Math.round(verdict.xs)} if he starts</span></p>
        {label ? (
          <button ref={button} type="button" className="vd-open" aria-haspopup="dialog" onClick={() => setOpen(true)}>
            All {count} {label === "Gem" ? "gems" : plural(label)}
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 7h8M7.5 3.5 11 7l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        ) : null}
      </div>
      <div className="vd-spread">
        <p className="vd-eyebrow">Points a euro, LaLiga&apos;s {dots.length + (label ? 1 : 0)} regular {kind[1]}</p>
        <Strip dots={dots} me={verdict.ppe} median={median} pos={pos} pic={pic} name={name} />
        <p className="vd-legend">
          {(["Very good buy", "Good buy", "Maybe", "Sell"] as const).map((l) => <span key={l} className={`vd-${KEY[l]}`}><i aria-hidden />{l}</span>)}
        </p>
      </div>
      <Price eur={verdict.eur} line={line} />
      {label ? (
        <dialog ref={dialog} className="pl-scrim vd-scrim" aria-label={`${label}s`} onClose={() => { setOpen(false); button.current?.focus(); }}>
          {open ? <Lists list={list} first={label} onClose={() => setOpen(false)} /> : null}
        </dialog>
      ) : null}
    </section>
  );
}
