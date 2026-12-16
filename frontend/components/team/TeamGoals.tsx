"use client";

import { useState, type CSSProperties } from "react";
import type { AfterEffect, AfterGoalFigures, CompFigures, KeptGame, TeamDynamics } from "../../lib/teamDynamics";
import type { Standing, TeamView } from "../../lib/teamPage";
import { Card, Rank, Segmented, SorareCrest, clubName, fmt, nameOf, ordinal, pct, shortName, signed, type Mode, type People } from "./bits";
import { versus } from "../../lib/venue";

type Cell = { value: string; rank: number; of: number; kept?: boolean };
type RankRow = { label: string; L?: Cell; E?: Cell };

const per = (n: number, games: number) => (games ? n / games : 0);

/** Where the club ranks: the grid's figures (every played game) beside the kept games' (goal and card minutes). */
export function Ranks({ view, dyn, mode }: { view: TeamView; dyn: TeamDynamics | null; mode: Mode }) {
  const L = view.league;
  const E = view.europe;
  const kl = dyn?.page.comps.L.kept ?? null;
  const ke = dyn?.page.comps.E?.kept ?? null;
  const grid = (value: string, rank: number, of: number): Cell => ({ value, rank, of });
  const kept = (k: typeof kl, key: keyof NonNullable<typeof kl>["rank"], value: (t: NonNullable<typeof kl>["totals"]) => string): Cell | undefined =>
    k ? { value: value(k.totals), rank: k.rank[key], of: k.clubs, kept: true } : undefined;
  const me = L.me;
  const eu = E?.me;
  const ppg = (s: Standing, v: "home" | "away") => (s[v][1] ? fmt(s[v][0] / s[v][1], 2) : "–");
  const groups: { title: string; rows: RankRow[] }[] = [
    {
      title: "Scoring",
      rows: [
        { label: "Goals a game", L: grid(fmt(per(me.gf, me.played), 2), L.ranks.goals, L.clubs), E: E && eu ? grid(fmt(per(eu.gf, eu.played), 2), E.ranks.goals, E.clubs) : undefined },
        { label: "Expected before kick-off", L: grid(fmt(per(me.xgf, me.played), 2), L.ranks.xgf, L.clubs) },
        { label: "Games without a goal", L: grid(`${me.fts} of ${me.played}`, L.ranks.fts, L.clubs), E: E && eu ? grid(`${eu.fts} of ${eu.played}`, E.ranks.fts, E.clubs) : undefined },
        { label: "Scored first", L: kept(kl, "first", (t) => `${t.first} of ${t.timed}`), E: kept(ke, "first", (t) => `${t.first} of ${t.timed}`) },
        { label: "Goals after 75′", L: kept(kl, "late_for", (t) => String(t.late_for)), E: kept(ke, "late_for", (t) => String(t.late_for)) },
      ],
    },
    {
      title: "Defending",
      rows: [
        { label: "Conceded a game", L: grid(fmt(per(me.ga, me.played), 2), L.ranks.conceded, L.clubs), E: E && eu ? grid(fmt(per(eu.ga, eu.played), 2), E.ranks.conceded, E.clubs) : undefined },
        { label: "Expected before kick-off", L: grid(fmt(per(me.xga, me.played), 2), L.ranks.xga, L.clubs) },
        { label: "Clean sheets", L: grid(`${me.cs} of ${me.played}`, L.ranks.cs, L.clubs), E: E && eu ? grid(`${eu.cs} of ${eu.played}`, E.ranks.cs, E.clubs) : undefined },
        { label: "Conceded after 75′", L: kept(kl, "late_against", (t) => String(t.late_against)), E: kept(ke, "late_against", (t) => String(t.late_against)) },
      ],
    },
    {
      title: "Character",
      rows: [
        { label: "Points a game", E: E && eu ? grid(fmt(per(eu.pts, eu.played), 2), E.ranks.ppg, E.clubs) : undefined },
        { label: "Points from losing positions", L: kept(kl, "from_behind", (t) => String(t.from_behind)), E: kept(ke, "from_behind", (t) => String(t.from_behind)) },
        { label: "Points dropped from winning", L: kept(kl, "dropped", (t) => String(t.dropped)), E: kept(ke, "dropped", (t) => String(t.dropped)) },
        { label: `${view.club.name} v, points a game`, L: grid(ppg(me, "home"), L.ranks.home, L.clubs) },
        { label: `v ${view.club.name}, points a game`, L: grid(ppg(me, "away"), L.ranks.away, L.clubs) },
        { label: "Yellow cards a game", L: kept(kl, "yellow", (t) => fmt(per(t.yellow, t.games))), E: kept(ke, "yellow", (t) => fmt(per(t.yellow, t.games))) },
        { label: "Red cards", L: kept(kl, "red", (t) => String(t.red)), E: kept(ke, "red", (t) => String(t.red)) },
      ],
    },
  ];
  const main = mode === "E" ? "E" : "L";
  const twin = mode === "B" && E;
  const keptN = (main === "E" ? ke : kl)?.totals.timed;
  const scope = mode === "E" && E ? `among the ${E.clubs} ${E.name} clubs` : twin ? `in LaLiga, with the ${E.name} beside it` : `among the ${L.clubs} LaLiga clubs`;
  return (
    <section className="tp-panel tp-ranks">
      <header className="tp-head">
        <h2>Where {view.club.name} rank</h2>
        <span className="tp-head-sub">{scope}</span>
      </header>
      <div className="tp-ranks-cols">
        {groups.map((g) => (
          <div key={g.title}>
            <h3 className="tp-label tp-caps">{g.title}</h3>
            <dl>
              {g.rows
                .filter((r) => r[main])
                .map((r) => {
                  const c = r[main]!;
                  const o = twin ? r.E : undefined;
                  return (
                    <div key={r.label} className="tp-rank-row">
                      <dt>
                        {r.label}
                        {c.kept && <span className="tp-kept-dot" role="img" aria-label="from the kept games" />}
                      </dt>
                      <dd className="tp-rank-val">{c.value}</dd>
                      {twin && <dd className="tp-twin">{o ? <span title={`${o.value} in the ${E.name}`}>{ordinal(o.rank)}</span> : null}</dd>}
                      <dd>
                        <Rank rank={c.rank} of={c.of} />
                      </dd>
                    </div>
                  );
                })}
            </dl>
          </div>
        ))}
      </div>
      {keptN !== undefined && (
        <p className="tp-foot">
          <span className="tp-kept-dot" aria-hidden="true" /> from the {keptN} {main === "E" && E ? E.name : "LaLiga"} games kept minute by minute
          {twin && <> · <span className="tp-twin">teal</span>: the {E.name} place</>}
        </p>
      )}
    </section>
  );
}

/** What a starter of the club scores against every club of the competition, and how the club plays. */
export function Starters({ dyn, mode, name }: { dyn: TeamDynamics; mode: Mode; name: string }) {
  const key = mode === "E" ? "E" : "L";
  const comp = dyn.page.comps[key];
  const st = comp?.starters;
  if (!comp || !st) return null;
  const other = mode === "B" ? dyn.page.comps.E?.starters : null;
  const league = key === "E" ? "European" : "LaLiga";
  const n = st.range.length;
  const top = Math.max(...st.range.map((r) => r.hi)) * 1.04;
  const y = (v: number) => 100 - (v / top) * 100;
  const mean = (k: "avg" | "lo" | "hi") => st.range.reduce((s, r) => s + r[k], 0) / n;
  const lines = [mean("hi"), mean("avg"), mean("lo")];
  const meAt = st.range.findIndex((r) => r.slug === dyn.club.slug);
  const dense = n > 24;
  const cells = [
    ["Usual starter", fmt(st.avg), st.rank.avg],
    ["Bad day, 1 in 10", String(Math.round(st.lo)), st.rank.lo],
    ["Good day, 1 in 10", String(Math.round(st.hi)), st.rank.hi],
    ["All-around points", fmt(st.aa), st.rank.aa],
  ] as const;
  return (
    <section className="tp-panel tp-starters">
      <header className="tp-head">
        <h2>What {/^[AEIOUÁÉÍÓÚ]/i.test(name) ? "an" : "a"} {name} starter scores</h2>
        <span className="tp-head-sub">Sorare points, starters only, {comp.n} {key === "E" ? "European" : "LaLiga"} games kept</span>
      </header>
      <div className="tp-cells">
        {cells.map(([label, value, rank]) => (
          <div key={label} className="tp-cell">
            <div className="tp-label">{label}</div>
            <div className="tp-cell-row">
              <span className="tp-big">{value}</span>
              <span>
                <Rank rank={rank} of={st.clubs} />
                <span className="tp-of"> of {st.clubs}</span>
              </span>
            </div>
          </div>
        ))}
      </div>
      {other && (
        <p className="tp-eu-line">
          <span className="tp-eu-dot" aria-hidden="true" />
          European games: usual starter {fmt(other.avg)} ({ordinal(other.rank.avg)} of {other.clubs}), all-around {fmt(other.aa)} ({ordinal(other.rank.aa)})
        </p>
      )}
      <div className="tp-range-head">
        <h3>Bad day to good day, every club</h3>
        <span className="tp-head-sub">
          sorted by the usual score · bar: 8 in 10 starts land inside it · {clubName(name)} {ordinal(meAt + 1)} of {n}
        </span>
        <ul className="tp-legend" aria-hidden="true">
          <li><i className="tp-up" />above the {league} usual</li>
          <li><i className="tp-down" />below it</li>
          <li><i className="tp-dash" />{league} average</li>
        </ul>
      </div>
      <div className={`tp-range ${dense ? "tp-range-dense" : ""}`} role="img" aria-label={`${name}: bad day ${Math.round(st.lo)}, usual ${fmt(st.avg)}, good day ${Math.round(st.hi)}; ${ordinal(meAt + 1)} of ${n} by the usual score`}>
        <div className="tp-range-plot">
          {lines.map((v, i) => (
            <span key={i} className="tp-avg-line" style={{ top: `${y(v)}%` }}>
              <b>{Math.round(v)}</b>
            </span>
          ))}
          <div className="tp-range-cols" style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}>
            {st.range.map((r, i) => {
              const me = r.slug === dyn.club.slug;
              return (
                <div key={r.slug} className={`tp-range-col ${me ? "tp-me" : ""}`} title={`${i + 1}. ${r.name}: bad day ${Math.round(r.lo)}, usual ${Math.round(r.avg)}, good day ${Math.round(r.hi)}`}>
                  <span className="tp-range-hi" style={{ top: `calc(${y(r.hi)}% - 16px)` }}>{Math.round(r.hi)}</span>
                  <span
                    className={`tp-range-bar ${me ? "" : r.avg >= lines[1]! ? "tp-up" : "tp-down"}`}
                    style={{ top: `${y(r.hi)}%`, height: `${y(r.lo) - y(r.hi)}%`, "--d": `${i * 16}ms` } as CSSProperties}
                  />
                  <span className="tp-range-dot" style={{ top: `${y(r.avg)}%` }} />
                  <span className="tp-range-lo" style={{ top: `calc(${y(r.lo)}% + 3px)` }}>{Math.round(r.lo)}</span>
                </div>
              );
            })}
          </div>
        </div>
        <ol className="tp-range-axis" style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}>
          {st.range.map((r) => (
            <li key={r.slug} className={r.slug === dyn.club.slug ? "tp-me" : ""}>
              <SorareCrest src={r.crest} name={r.name} size={dense ? 16 : 20} />
              <span>{Math.round(r.avg)}</span>
            </li>
          ))}
        </ol>
      </div>
      <Style comp={comp} league={key === "E" ? "European" : "LaLiga"} />
    </section>
  );
}

function Style({ comp, league }: { comp: CompFigures; league: string }) {
  const st = comp.starters!;
  return (
    <div className="tp-style">
      <h3>
        How they play <span className="tp-head-sub">a game, against the {league} average · win {pct(st.duel)} of duels, <Rank rank={st.rank.duel} of={st.clubs} small /></span>
      </h3>
      <dl className="tp-style-rows">
        {st.style.map((s) => {
          const diff = s.avg ? (s.value / s.avg - 1) * 100 : 0;
          const d = Math.max(-60, Math.min(60, diff));
          const w = (Math.abs(d) / 60) * 50;
          return (
            <div key={s.label}>
              <dt>{s.label}</dt>
              <dd className="tp-style-v">{s.value < 20 ? fmt(s.value) : Math.round(s.value)}</dd>
              <dd className="tp-style-bar" aria-hidden="true">
                <span className={d >= 0 ? "tp-pos" : "tp-neg"} style={{ left: `${d >= 0 ? 50 : 50 - w}%`, width: `${Math.max(w, 1.5)}%` }} />
              </dd>
              <dd className="tp-style-d">{`${diff > 0.5 ? "+" : diff < -0.5 ? "−" : ""}${Math.abs(Math.round(diff))}%`}</dd>
              <dd>{s.good === null ? <span className="tp-rank">{ordinal(s.rank)}</span> : <Rank rank={s.rank} of={st.clubs} small />}</dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

const PERIODS = ["1–15′", "16–30′", "31–45′", "46–60′", "61–75′", "76–90′"];

export function GoalPeriods({ comp }: { comp: CompFigures }) {
  const max = Math.max(1, ...comp.bins.flat());
  return (
    <section className="tp-panel tp-periods">
      <h2>When the goals come</h2>
      <div
        className="tp-bins"
        role="img"
        aria-label={`Goals by period, scored and conceded: ${comp.bins.map(([f, a], i) => `${PERIODS[i]} ${f} scored ${a} conceded`).join("; ")}`}
      >
        {comp.bins.map(([f, a], i) => (
          <div key={i} className="tp-bin">
            <div className="tp-bin-up">
              <b>{f}</b>
              <span style={{ height: `${(f / max) * 100}%`, "--d": `${i * 50}ms` } as CSSProperties} />
            </div>
            <div className="tp-bin-down">
              <span style={{ height: `${(a / max) * 100}%`, "--d": `${i * 50}ms` } as CSSProperties} />
              <b>{a}</b>
            </div>
            <div className="tp-bin-label">{PERIODS[i]}</div>
          </div>
        ))}
      </div>
      <ul className="tp-legend">
        <li><i className="tp-w" />scored</li>
        <li><i className="tp-l" />conceded</li>
        <li>{comp.timed} games kept</li>
      </ul>
    </section>
  );
}

export function VsExpected({ row }: { row: Standing }) {
  const gap = row.gf - row.ga - (row.xgf - row.xga);
  const scale = Math.max(row.gf, row.ga, row.xgf, row.xga, 1) * 1.1;
  const bars = [
    ["Scored", row.gf, row.xgf, "tp-w"],
    ["Conceded", row.ga, row.xga, "tp-l"],
  ] as const;
  return (
    <section className="tp-panel tp-vs">
      <h2>
        Against expectations <span className="tp-head-sub">LaLiga</span>
      </h2>
      <div className="tp-vs-fig">
        <span className={`tp-huge ${gap < 0 ? "tp-bad" : "tp-good"}`}>{signed(gap)}</span>
        <span>
          <b>goal difference</b>
          <br />
          {gap < 0 ? "below" : "above"} what Sofix expected
        </span>
      </div>
      {bars.map(([label, actual, expected, tone]) => (
        <div key={label} className="tp-vs-bar">
          <div className="tp-vs-labels">
            <b>{label}</b>
            <span>
              <b>{actual}</b> v {fmt(expected)} expected
            </span>
          </div>
          <div className="tp-track" aria-hidden="true">
            <span className={tone} style={{ width: `${(actual / scale) * 100}%` }} />
            <i style={{ left: `${(expected / scale) * 100}%` }} />
          </div>
        </div>
      ))}
    </section>
  );
}

const KINDS = [
  ["assisted", "Set up by a team-mate"],
  ["solo", "No assist"],
  ["error", "From a mistake"],
  ["pen", "Penalty"],
  ["own", "Own goal"],
] as const;

export function GoalTypes({ comp, people, name }: { comp: CompFigures; people: People; name: string }) {
  const side = (which: "for" | "against", title: string) => {
    const k = comp.goalTypes[which];
    const n = KINDS.reduce((s, [key]) => s + k[key], 0);
    return (
      <div className={`tp-gt tp-gt-${which}`}>
        <div className="tp-gt-title">
          <span className={`tp-big ${which === "for" ? "tp-good" : "tp-bad"}`}>{n}</span> {title}
        </div>
        {n > 0 && (
          <div className="tp-gt-bar" role="img" aria-label={`${title}: ${KINDS.map(([key, label]) => `${label} ${k[key]}`).join(", ")}`}>
            {KINDS.filter(([key]) => k[key]).map(([key]) => (
              <span key={key} className={`tp-k-${key}`} style={{ flexGrow: k[key] }}>
                {k[key]}
              </span>
            ))}
          </div>
        )}
        <ul className="tp-legend">
          {KINDS.map(([key, label]) => (
            <li key={key} className={k[key] ? "" : "tp-none"}>
              <i className={`tp-k-${key}`} />
              {key === "error" ? (which === "for" ? "From the other side's mistake" : `From a ${clubName(name)} mistake`) : label} <b>{k[key]}</b>
            </li>
          ))}
        </ul>
      </div>
    );
  };
  return (
    <section className="tp-panel tp-goaltypes">
      <header className="tp-head">
        <h2>How the goals came</h2>
        <span className="tp-head-sub">{comp.n} games kept</span>
      </header>
      {side("for", "Scored")}
      {side("against", "Conceded")}
      {comp.goalTypes.pairs.length > 0 && (
        <div className="tp-pairs">
          <div className="tp-label">Who set up whom</div>
          <ul>
            {comp.goalTypes.pairs.map(([from, to, n]) => (
              <li key={`${from}-${to}`}>
                <Card slug={from} people={people} className="tp-card-xs" />
                <span aria-hidden="true">→</span>
                <Card slug={to} people={people} className="tp-card-xs" />
                <span>
                  <b>{shortName(nameOf(people, from))}</b>
                  <br />
                  to {shortName(nameOf(people, to))} <b>×{n}</b>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** The 15 minutes after each substitution moment (one moment however many came on), beside the club's usual pace. */
export function afterChange(games: KeptGame[]) {
  let moments = 0, gFor = 0, gAg = 0, allFor = 0, allAg = 0, timed = 0;
  const strip: { kind: "for" | "against" | "both" | "none"; title: string }[] = [];
  for (const g of games.slice().reverse()) {
    if (!g.goals) continue;
    timed += 1;
    allFor += g.goals.filter(([, mine]) => mine).length;
    allAg += g.goals.filter(([, mine]) => !mine).length;
    for (const m of [...new Set(g.changes.map(([minute]) => minute))].sort((a, b) => a - b)) {
      const inWindow = g.goals.filter(([at]) => at > m && at <= m + 15);
      const f = inWindow.filter(([, mine]) => mine).length;
      const a = inWindow.length - f;
      moments += 1;
      gFor += f;
      gAg += a;
      strip.push({
        kind: f && a ? "both" : f ? "for" : a ? "against" : "none",
        title: `${versus(g.home, g.vs ?? "?")}, ${g.date}, change at ${m === 46 || m === 45 ? "half-time" : `${m}′`}: ${f || a ? `${f} scored, ${a} conceded` : "no goal"}`,
      });
    }
  }
  const pace = (n: number) => (timed ? (n / (timed * 90)) * 15 * moments : 0);
  return { moments, gFor, gAg, usualFor: pace(allFor), usualAg: pace(allAg), strip, timed };
}

export function AfterChange({ games }: { games: KeptGame[] }) {
  const a = afterChange(games);
  const quiet = a.strip.filter((s) => s.kind === "none").length;
  return (
    <section className="tp-panel tp-after">
      <h2>After a change</h2>
      <p className="tp-head-sub">
        the 15 minutes after each substitution, {a.moments} changes in {a.timed} games
      </p>
      <div className="tp-after-cells">
        <div className="tp-cell">
          <div className="tp-label">Scored</div>
          <span className={`tp-big ${a.gFor >= a.usualFor ? "tp-good" : "tp-bad"}`}>{a.gFor}</span> <span className="tp-sub">usual pace {fmt(a.usualFor)}</span>
        </div>
        <div className="tp-cell">
          <div className="tp-label">Conceded</div>
          <span className={`tp-big ${a.gAg <= a.usualAg ? "tp-good" : "tp-bad"}`}>{a.gAg}</span> <span className="tp-sub">usual pace {fmt(a.usualAg)}</span>
        </div>
      </div>
      <ol className="tp-after-strip" aria-label="Each change, oldest first">
        {a.strip.map((s, i) => (
          <li key={i} className={`tp-a-${s.kind}`} title={s.title} style={{ "--d": `${i * 12}ms` } as CSSProperties}>
            <span className="visually-hidden">{s.title}</span>
          </li>
        ))}
      </ol>
      <ul className="tp-legend">
        <li><i className="tp-w" />scored</li>
        <li><i className="tp-l" />conceded</li>
        <li><i className="tp-none-sq" />no goal ({quiet})</li>
      </ul>
    </section>
  );
}

const LINE_NAMES: Record<string, string> = { GK: "Keepers", DEF: "Defenders", MID: "Midfielders", FWD: "Forwards" };
const PULSE_TICKS = ["−15′", "−10′", "−5′", "Goal", "+5′", "+10′", "+15′"];

const tone = (e: AfterEffect | null) => (!e?.clear ? "" : e.d > 0 ? "tp-good" : "tp-bad");
const share = (n: number, of: number) => (of ? n / of : null);

/** One figure on a shared scale: its likely range, the competition's figure as a tick, its own as a dot. */
function AfterTrack({ e, league, max }: { e: AfterEffect; league: number | null; max: number }) {
  const x = (v: number) => Math.min(98, Math.max(2, 50 + (v / max) * 46));
  return (
    <span className="tp-ag-track" aria-hidden="true">
      <i className="tp-ww-zero" />
      <span className="tp-ag-band" style={{ left: `${x(e.lo)}%`, width: `${x(e.hi) - x(e.lo)}%` }} />
      {league !== null && <i className="tp-ag-tick" style={{ left: `${x(league)}%` }} />}
      <span className="tp-ag-dot" style={{ left: `${x(e.d)}%` }} />
    </span>
  );
}

/** Points a 90 for each player on the pitch, five minutes at a time, from 15 minutes before a goal to 15 after it. */
function Pulse({ mine, league, pace, name, where }: { mine: (number | null)[]; league: (number | null)[]; pace: number | null; name: string; where: string }) {
  const values = [...mine, ...league, pace].filter((v): v is number => v !== null);
  const top = Math.max(10, ...values) * 1.18;
  const x = (i: number) => ((i * 5 + 2.5) / 30) * 100;
  const y = (v: number) => 100 - (v / top) * 100;
  const points = (list: (number | null)[]) =>
    list.flatMap((v, i) => (v === null ? [] : [`${x(i)},${y(v)}`])).join(" ");
  const drawn = mine.map((v, i) => ({ v, i })).filter((p): p is { v: number; i: number } => p.v !== null);
  const label = drawn.map((p) => `${PULSE_TICKS[p.i]} to ${PULSE_TICKS[p.i + 1]}: ${fmt(p.v)}`).join(", ");
  return (
    <div className="tp-ag-pulse">
      <ul className="tp-legend" aria-hidden="true">
        <li><i className="tp-ag-key-me" />{name}</li>
        <li><i className="tp-ag-key-league" />{where}</li>
        {pace !== null && <li><i className="tp-ag-key-pace" />own pace {fmt(pace, 0)}</li>}
      </ul>
      <div className="tp-ag-plot" role="img" aria-label={`${name}, points a 90 around the goal: ${label}`}>
        {pace !== null && (
          <span className="tp-ag-pace" style={{ top: `${y(pace)}%` }} />
        )}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {drawn.length > 1 && <polygon className="tp-ag-area" points={`${x(drawn[0]!.i)},100 ${points(mine)} ${x(drawn[drawn.length - 1]!.i)},100`} />}
          <polyline className="tp-ag-league" points={points(league)} vectorEffect="non-scaling-stroke" />
          <polyline className="tp-ag-line" points={points(mine)} vectorEffect="non-scaling-stroke" pathLength={1} />
        </svg>
        <span className="tp-ag-goal">
          <b>Goal</b>
        </span>
        {drawn.map(({ v, i }) => (
          <span key={i} className="tp-ag-node" style={{ left: `${x(i)}%`, top: `${y(v)}%`, "--d": `${200 + i * 60}ms` } as CSSProperties}>
            <b>{fmt(v, 0)}</b>
          </span>
        ))}
      </div>
      <div className="tp-ag-axis" aria-hidden="true">
        {PULSE_TICKS.map((t, i) => (
          <span key={t} style={{ left: `${(i / 6) * 100}%` }} className={i === 3 ? "tp-ag-axis-goal" : ""}>
            {t}
          </span>
        ))}
      </div>
    </div>
  );
}

function ReplyTile({ label, n, of, league, good, kind, where }: { label: string; n: number; of: number; league: number | null; good: boolean; kind: "reply" | "again"; where: string }) {
  return (
    <div className="tp-cell tp-ag-reply">
      <div className="tp-label">{label}</div>
      {of ? (
        <>
          <div className="tp-ag-reply-fig">
            <span className={`tp-big ${good ? "tp-good" : "tp-bad"}`}>{n}</span>
            <span className="tp-sub">of {of} conceded</span>
          </div>
          <ol className="tp-ag-dots" aria-hidden="true">
            {Array.from({ length: of }, (_, i) => (
              <li key={i} className={i < n ? `tp-ag-dot-${kind}` : ""} style={{ "--d": `${i * 25}ms` } as CSSProperties} />
            ))}
          </ol>
          <div className="tp-sub">{where} {league === null ? "–" : pct(league)}</div>
        </>
      ) : (
        <div className="tp-sub">no goal conceded before 75′</div>
      )}
    </div>
  );
}

export function AfterGoal({ after, people, where, name }: { after: AfterGoalFigures; people: People; where: string; name: string }) {
  const [side, setSide] = useState<"scored" | "conceded">("scored");
  const goals = side === "scored" ? after.goals[0] : after.goals[1];
  const team = after.team.find((r) => r.group === "all")?.[side] ?? null;
  const lines = after.team
    .filter((r) => r.group !== "all")
    .map((r) => ({ group: r.group, e: r[side], league: after.league[side][r.group]?.d ?? null }));
  const players = after.players
    .map((r) => ({ slug: r.group, e: r[side] }))
    .filter((r): r is { slug: string; e: AfterEffect } => r.e !== null)
    .sort((a, b) => b.e.d - a.e.d);
  const lineMax = Math.max(10, ...lines.flatMap(({ e, league }) => (e ? [Math.abs(e.lo), Math.abs(e.hi), Math.abs(league ?? 0)] : [])));
  const mine = after.replies;
  const them = after.leagueReplies;
  const replyRate = share(them.replied, them.of);
  const againRate = share(them.again, them.of);
  return (
    <section className="tp-panel tp-ag">
      <header className="tp-ww-head">
        <h2>After a goal</h2>
        <Segmented
          label="After"
          value={side}
          onChange={setSide}
          options={[
            { value: "scored", label: "They score", n: after.goals[0] },
            { value: "conceded", label: "They concede", n: after.goals[1] },
          ]}
        />
      </header>
      {goals === 0 ? (
        <p className="tp-sub tp-ag-none">{side === "scored" ? "No goal scored" : "No goal conceded"} in the kept games yet.</p>
      ) : (
        <div className="tp-ag-main" key={side}>
          <div className="tp-ag-hero">
            <div className="tp-ag-head">
              <span className={`tp-huge ${team?.clear ? tone(team) : "tp-ag-unclear"}`}>{team ? signed(team.d) : "–"}</span>
              <div>
                <b>Sorare points a 90 in the 15′ after</b>
                <span className="tp-sub">{team?.clear ? `against their own pace of ${fmt(team.base, 0)}` : "too few goals yet to tell from their own pace"}</span>
              </div>
            </div>
            <Pulse mine={after.pulse[side]} league={after.leaguePulse[side]} pace={after.pace} name={name} where={where} />
          </div>
          <ol className="tp-ag-lines" aria-label="By line">
            {lines.map(({ group, e, league }, i) => (
              <li key={group} className="tp-cell" style={{ "--d": `${i * 40}ms` } as CSSProperties}>
                <div className="tp-label">{LINE_NAMES[group] ?? group}</div>
                <span className={`tp-ag-fig ${tone(e)}`}>{e ? signed(e.d) : "–"}</span>
                {e && <AfterTrack e={e} league={league} max={lineMax} />}
                <span className="tp-sub">{!e ? "no minutes" : e.clear ? `own pace ${fmt(e.base, 0)}` : "too few goals yet"}</span>
              </li>
            ))}
          </ol>
          <ol className="tp-ag-cards" aria-label="Regulars">
            {players.map(({ slug, e }, i) => (
              <li key={slug} style={{ "--d": `${i * 35}ms` } as CSSProperties} title={e.clear ? `${e.n} games` : "too few goals yet"}>
                <Card slug={slug} people={people} className="tp-ag-card" />
                <b className="tp-ag-name">{shortName(nameOf(people, slug))}</b>
                <span className={`tp-ag-pill ${e.clear ? (e.d > 0 ? "tp-ag-pill-up" : "tp-ag-pill-down") : ""}`}>{signed(e.d)}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      <div className="tp-ag-replies">
        <ReplyTile label="Reply within 20′" n={mine.replied} of={mine.of} league={replyRate} good={(share(mine.replied, mine.of) ?? 0) >= (replyRate ?? 0)} kind="reply" where={where} />
        <ReplyTile label="Concede again within 20′" n={mine.again} of={mine.of} league={againRate} good={(share(mine.again, mine.of) ?? 0) <= (againRate ?? 0)} kind="again" where={where} />
      </div>
    </section>
  );
}
