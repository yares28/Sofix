"use client";

import SorareImage from "./play/SorareImage";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Crest from "./Crest";
import { COMPETITIONS } from "../lib/competitions";
import { curve, likeliest, minutes, offGroups, offLanes, type GamePreviews, type PreviewSide } from "../lib/gamePreview";
import type { WeekGame } from "../lib/recap";

/**
 * A game, opened from wherever it is clickable (plans/score-timelines.md Feature M, as the canvas drew it): who is likelier to lead
 * at each minute and for how long, the likeliest scores, and each side's people (the cards the game suits, the penalty taker, who
 * usually goes off early). The chances come from the board's expected goals; the people from block `game_previews`.
 */
export type Preview = GamePreviews["games"][string];
const LABEL_AT = 84; // the minute the band labels sit at, where the bands are widest
const madrid = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", weekday: "short", day: "numeric", month: "short" });
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const pct = (p: number) => `${Math.round(p * 100)}%`;
const crestOf = (s: WeekGame["home"]) => ({ code: s.code, color: s.color ?? "#8e8e93", crest_url: s.crest });
const last = (name: string) => name.split(" ").at(-1) ?? name;

function River({ g }: { g: WeekGame & { xg: [number, number] } }) {
  const c = curve(g.xg[0], g.xg[1]);
  const [ahead, level, behind] = minutes(c);
  const W = 960, H = 250, X = (t: number) => (t / 90) * W, Y = (p: number) => H - p * H;
  const pts = (f: (x: [number, number, number]) => number, from: number, to: number) => {
    const step = from < to ? 1 : -1, out: string[] = [];
    for (let t = from; t !== to + step; t += step) out.push(`${X(t).toFixed(1)},${Y(f(c[t]!)).toFixed(1)}`);
    return out.join(" L");
  };
  const home = `M0,${H} L${pts((x) => x[0], 0, 90)} L${W},${H} Z`;
  const lvl = `M${pts((x) => x[0] + x[1], 0, 90)} L${pts((x) => x[0], 90, 0)} Z`;
  const away = `M0,0 L${W},0 L${pts((x) => x[0] + x[1], 90, 0)} Z`;
  const [a, l] = c[LABEL_AT]!;
  // Each label sits in the middle of its band; a band too thin to hold it gets a chip, and the labels keep apart from top to bottom.
  const bands = [
    { key: "behind", text: `${g.away.name} ahead`, m: behind, top: (1 - a - l) / 2, size: 1 - a - l },
    { key: "level", text: "Level", m: level, top: 1 - a - l / 2, size: l },
    { key: "ahead", text: `${g.home.name} ahead`, m: ahead, top: 1 - a / 2, size: a },
  ];
  const GAP = 0.16, tops = bands.map((b) => b.top);
  for (let i = 0; i < 3; i++) tops[i] = Math.max(tops[i]!, i ? tops[i - 1]! + GAP : 0.1);
  for (let i = 2; i >= 0; i--) tops[i] = Math.min(tops[i]!, i < 2 ? tops[i + 1]! - GAP : 0.9);
  const labels = bands.map((b, i) => ({ ...b, top: tops[i]!, chip: b.size < 0.18 }));
  return (
    <div className="gd-river">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
        aria-label={`Through the 90 minutes, ${g.home.name} expect to lead for ${Math.round(ahead)} minutes, level for ${Math.round(level)}, ${g.away.name} to lead for ${Math.round(behind)}`}>
        <path d={away} className="gd-away" />
        <path d={lvl} className="gd-level" />
        <path d={home} className="gd-home" />
        {[15, 30, 45, 60, 75].map((t) => <line key={t} x1={X(t)} x2={X(t)} y1={0} y2={H} className="gd-tick" vectorEffect="non-scaling-stroke" />)}
      </svg>
      {labels.map((b) => (
        <span key={b.key} className={`gd-band gd-band--${b.key}${b.chip ? " gd-band--chip" : ""}`} style={{ top: `${b.top * 100}%`, right: `${(2 / 90) * 100}%` }} aria-hidden>
          <span>{b.text}</span><b>{Math.round(b.m)}&apos;</b>
        </span>
      ))}
    </div>
  );
}

function OffMarks({ side, code, up }: { side: PreviewSide | undefined; code: string; up: boolean }) {
  const groups = offGroups(side?.early ?? []);
  const box = useRef<HTMLDivElement>(null);
  const [lanes, setLanes] = useState<number[]>([]);
  // Labels are measured where they are drawn (their width depends on the names and the sheet's width), then stacked into rows.
  useLayoutEffect(() => {
    const node = box.current;
    if (!node) return;
    const place = () => {
      const next = offLanes([...node.children].map((el) => el.getBoundingClientRect()));
      setLanes((was) => (was.join() === next.join() ? was : next));
    };
    const watch = new ResizeObserver(place);
    watch.observe(node);
    return () => watch.disconnect();
  }, []);
  if (!groups.length) return null;
  const rows = Math.max(0, ...lanes) + 1;
  return (
    <div ref={box} className={`gd-offs ${up ? "gd-offs--up" : ""}`} style={{ "--lanes": rows } as CSSProperties} aria-hidden>
      {groups.map((grp, i) => {
        const lo = grp[0]!.off, hi = grp.at(-1)!.off;
        return (
          <span key={`${code}-${lo}`} className="gd-off" style={{ left: `${(lo / 90) * 100}%`, "--lane": lanes[i] ?? 0 } as CSSProperties}>
            <span className="gd-hand">
              {grp.map((p) => (p.pic ? <SorareImage key={p.slug} src={p.pic} width={240} height={390} /> : <i key={p.slug} />))}
            </span>
            <span className="gd-offtxt"><b>usually off ~{lo}{hi !== lo ? `–${hi}` : ""}&apos;</b>{grp.map((p) => (grp.length > 1 ? last(p.name) : p.name)).join(", ")}</span>
          </span>
        );
      })}
    </div>
  );
}

function Person({ pic, children }: { pic: string | null | undefined; children: ReactNode }) {
  return (
    <span className="gd-person">
      {pic ? <SorareImage src={pic} width={240} height={390} /> : <i aria-hidden />}
      <span>{children}</span>
    </span>
  );
}

function SideColumn({ team, side }: { team: WeekGame["home"]; side: PreviewSide | undefined }) {
  return (
    <section className="gd-side" aria-label={team.name}>
      <h3><Crest team={crestOf(team)} size={28} />{team.name}</h3>
      {side ? (
        <>
          <p className="gd-eyebrow">The game suits</p>
          <ol className="gd-suits">
            {side.suits.map((p) => (
              <li key={p.slug}>
                {p.pic ? <SorareImage src={p.pic} width={240} height={390} /> : <i aria-hidden />}
                <b>{p.name}</b>
                <small>xS {p.xs}{p.role ? ` · ${p.role}` : ""}</small>
              </li>
            ))}
          </ol>
          <div className="gd-pair">
            <div>
              <p className="gd-eyebrow">Penalties</p>
              {side.pen ? (
                <Person pic={side.pen.pic}><b>{side.pen.name}</b><small>{side.pen.scored} of {side.pen.pens} scored</small></Person>
              ) : <small className="gd-none">No penalty taken in the kept games</small>}
            </div>
            <div>
              <p className="gd-eyebrow">Likely off early</p>
              {side.early.length ? (
                <ul className="gd-early">
                  {side.early.map((p) => (
                    <li key={p.slug}><Person pic={p.pic}><b>{p.name}</b><small>off in {p.of} of {p.starts} starts</small></Person><span>~{p.off}&apos;</span></li>
                  ))}
                </ul>
              ) : <small className="gd-none">No regular usually off before 75&apos;</small>}
            </div>
          </div>
        </>
      ) : <small className="gd-none">No kept games of theirs yet</small>}
    </section>
  );
}

function Body({ g, preview, onClose }: { g: WeekGame; preview: Preview | null; onClose: () => void }) {
  const when = g.confirmed ? `${madrid.format(new Date(g.kickoff))} · ${clock.format(new Date(g.kickoff))}` : "Date TBC";
  const scores = g.xg ? likeliest(g.xg[0], g.xg[1]) : [];
  const top = scores[0]?.p ?? 1;
  const home = preview?.sides[g.home.code], away = preview?.sides[g.away.code];
  return (
    <div className="gd-sheet">
      <header className="gd-head">
        <Crest team={crestOf(g.home)} size={52} />
        <div className="gd-title">
          <span className="gd-meta">{COMPETITIONS[g.comp]} · {when}</span>
          <h2>{g.home.name} {g.score ?? "v"} {g.away.name}</h2>
          {g.win !== null && g.draw !== null && g.loss !== null ? (
            <span className="gd-odds">
              <b className="gd-win">{pct(g.win)}</b>
              <span className="gd-tri" aria-hidden><i style={{ flex: g.win }} className="gd-home" /><i style={{ flex: g.draw }} className="gd-level" /><i style={{ flex: g.loss }} className="gd-away" /></span>
              <b className="gd-loss">{pct(g.loss)}</b>
              <span>draw {pct(g.draw)}{g.xg ? ` · xG ${g.xg[0].toFixed(2)}–${g.xg[1].toFixed(2)}` : ""}</span>
            </span>
          ) : <span className="gd-meta">No forecast</span>}
        </div>
        <Crest team={crestOf(g.away)} size={52} />
        <button type="button" className="gd-x" aria-label="Close" onClick={onClose}>
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden><path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
        </button>
      </header>
      {g.xg ? (
        <>
          <section className="gd-block" aria-labelledby="gd-mbm">
            <p className="gd-eyebrow" id="gd-mbm">Minute by minute</p>
            <div className="gd-chart">
              <OffMarks side={away} code={g.away.code} up />
              <River g={{ ...g, xg: g.xg }} />
              <div className="gd-axis" aria-hidden>{[0, 15, 30, 45, 60, 75, 90].map((t) => <span key={t} style={{ left: `${(t / 90) * 100}%` }}>{t}&apos;</span>)}</div>
              <OffMarks side={home} code={g.home.code} up={false} />
            </div>
          </section>
          <section className="gd-block" aria-labelledby="gd-sc">
            <p className="gd-eyebrow" id="gd-sc">Likeliest scores</p>
            <ol className="gd-scores">
              {scores.map((s) => {
                const [h = 0, a = 0] = s.score.split("–").map(Number);
                return (
                  <li key={s.score} className={`gd-sc--${h > a ? "home" : h < a ? "away" : "level"}`} style={{ "--h": s.p / top } as CSSProperties}>
                    <b>{s.score}</b><i aria-hidden /><small>{pct(s.p)}</small>
                  </li>
                );
              })}
            </ol>
          </section>
        </>
      ) : null}
      {preview ? (
        <div className="gd-sides">
          <SideColumn team={g.home} side={home} />
          <SideColumn team={g.away} side={away} />
        </div>
      ) : null}
    </div>
  );
}

/** A game's middle (its time or score) as a button that opens its dialog, for lists drawn on the server. */
export function GameButton({ game, preview, className, children }: { game: WeekGame; preview: Preview | null; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} aria-haspopup="dialog" aria-label={`Open ${game.home.name} v ${game.away.name}`} onClick={() => setOpen(true)}>{children}</button>
      <GameDialog game={open ? game : null} preview={preview} onClose={() => setOpen(false)} />
    </>
  );
}

/** The dialog itself; the caller keeps which game is open (null: closed). */
export default function GameDialog({ game, preview, onClose }: { game: WeekGame | null; preview: Preview | null; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (game && !node.open) node.showModal();
    if (!game && node.open) node.close();
  }, [game]);
  // A click on the dark area around the sheet closes it (the dialog itself fills the screen).
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    const outside = (event: MouseEvent) => { if (event.target === node) onClose(); };
    node.addEventListener("click", outside);
    return () => node.removeEventListener("click", outside);
  }, [onClose]);
  return (
    <dialog ref={dialog} className="pl-scrim gd-scrim" aria-label={game ? `${game.home.name} v ${game.away.name}` : "Game"} onClose={onClose}>
      {game ? <Body key={game.id} g={game} preview={preview} onClose={onClose} /> : null}
    </dialog>
  );
}
