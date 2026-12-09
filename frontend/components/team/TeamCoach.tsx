"use client";

import { useState, type CSSProperties } from "react";
import type { Coach, KeptGame } from "../../lib/teamDynamics";
import { Card, Segmented, SorareCrest, clubName, day, minuteLabel, nameOf, pct, shortName, type People } from "./bits";

const PER_PAGE = 8;
const AXIS = [0, 15, 30, 46, 60, 75, 90];
const at = (m: number) => (Math.min(Math.max(m, 0), 95) / 95) * 100;
const outcome = (g: KeptGame) => (g.for > g.against ? "tp-w" : g.for < g.against ? "tp-l" : "tp-d");

/** Every game's score, goal minutes and changes, eight games a page. */
export function Changes({ games, coach, people, name }: { games: KeptGame[]; coach: Coach; people: People; name: string }) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(games.length / PER_PAGE));
  const p = Math.min(page, pages - 1);
  const shown = games.slice(p * PER_PAGE, p * PER_PAGE + PER_PAGE);
  const first = coach.first?.median;
  return (
    <section className="tp-panel tp-dark tp-changes">
      <header className="tp-changes-head">
        <div>
          <h2>Changes, game by game</h2>
          <div className="tp-changes-hero">
            <span className="tp-huge">{first === undefined ? "–" : minuteLabel(first)}</span>
            <span>
              <b>first change</b>
              {first !== undefined && (first === 45 || first === 46) && (
                <>
                  <br />
                  in {coach.atBreak} of {coach.games} games
                </>
              )}
            </span>
          </div>
        </div>
        <dl className="tp-changes-figs">
          <div>
            <dt>changes a game</dt>
            <dd>{coach.games ? (coach.changes / coach.games).toFixed(1) : "–"}</dd>
          </div>
          <div>
            <dt>before the hour</dt>
            <dd>{coach.beforeHour}</dd>
          </div>
          <div>
            <dt>while behind</dt>
            <dd className="tp-amber">{coach.states.behind.changes ?? 0}</dd>
          </div>
        </dl>
        {pages > 1 && (
          <Segmented
            dark
            label="Games"
            value={p}
            onChange={setPage}
            options={Array.from({ length: pages }, (_, i) => ({ value: i, label: i === 0 ? "Latest" : pages === 2 ? "Earlier" : String(i + 1) }))}
          />
        )}
      </header>
      <div className="tp-tl">
        <div className="tp-tl-axis" aria-hidden="true">
          {AXIS.map((m) => (
            <span key={m} style={{ left: `${at(m)}%` }}>{m === 46 ? "HT" : `${m}′`}</span>
          ))}
        </div>
        <ol>
          {shown.map((g, i) => (
            <li key={`${g.date}-${g.vs}`} className="tp-tl-row">
              <div className="tp-tl-game">
                <span className="tp-tl-date">
                  {day(`${g.date}T12:00:00Z`)}
                  {g.comp !== "laliga-es" && <b>Europe</b>}
                </span>
                <SorareCrest src={g.crest} name={g.vs ?? ""} size={20} />
                <span className="tp-tl-vs">
                  {clubName(g.vs ?? "")} <span>{g.home ? "H" : "A"}</span>
                </span>
                <span className={`tp-score ${outcome(g)}`}>
                  {g.for}–{g.against}
                </span>
              </div>
              <div className="tp-tl-track" role="img" aria-label={`${g.changes.length} changes${g.goals ? `, ${g.goals.length} goals` : ""}`}>
                <i className="tp-tl-ht" style={{ left: `${at(46)}%` }} />
                {(g.goals ?? []).map(([m, mine], j) => (
                  <span key={`g${j}`} className={`tp-tl-goal ${mine ? "tp-tl-for" : "tp-tl-ag"}`} style={{ left: `${at(m)}%` }} title={`${mine ? `${name} goal` : "Goal against"} ${m}′`} />
                ))}
                {g.changes.map(([m, slug], j) => {
                  const stack = g.changes.slice(0, j).filter(([x]) => x === m).length;
                  return (
                    <span
                      key={`c${j}`}
                      className="tp-tl-change"
                      style={{ left: `calc(${at(m)}% - 13px + ${stack * 9}px)`, zIndex: 2 + stack, "--d": `${i * 60 + m * 3}ms` } as CSSProperties}
                      title={`${nameOf(people, slug)} on, ${m === 46 || m === 45 ? "half-time" : `${m}′`}`}
                    >
                      <Card slug={slug} people={people} className="tp-card-mini" />
                    </span>
                  );
                })}
              </div>
            </li>
          ))}
        </ol>
      </div>
      <ul className="tp-legend tp-legend-dark">
        <li><i className="tp-w" />{name} goal</li>
        <li><i className="tp-l" />goal against</li>
        <li><i className="tp-sq" />player on, at his minute</li>
      </ul>
    </section>
  );
}

function exitOf(coach: Coach, slug: string) {
  const p = coach.players.find((x) => x.slug === slug);
  return p?.off?.median ?? null;
}

/** The usual eleven on the pitch, each with the minute he usually comes off; the bench players most used. */
export function UsualEleven({ coach, people }: { coach: Coach; people: People }) {
  const xi = coach.xi;
  const byPlayer = new Map(coach.players.map((p) => [p.slug, p]));
  const bench = coach.players
    .filter((p) => p.on && !xi?.lines.flat().some((s) => s.slug === p.slug))
    .sort((a, b) => b.on!.n - a.on!.n || a.on!.median - b.on!.median)
    .slice(0, 7);
  const fallback = xi?.lines.flat().slice().sort((a, b) => (byPlayer.get(b.slug)?.off?.n ?? 0) - (byPlayer.get(a.slug)?.off?.n ?? 0))[0]?.slug ?? null;
  const [pick, setPick] = useState<string | null>(fallback);
  if (!xi) return null;
  const me = pick ? byPlayer.get(pick) : undefined;
  const lines = xi.lines.length;
  const depthOf = new Map((coach.depth ?? []).map((d) => [d.slug, d]));
  const mine = pick ? depthOf.get(pick) : undefined;
  return (
    <section className="tp-panel tp-xi">
      <header className="tp-head">
        <h2>Usual eleven</h2>
        <span className="tp-pill">{xi.formation}</span>
        <span className="tp-head-sub">{xi.games} games · badge: when he usually comes off · tap a player for who starts when he is out</span>
      </header>
      <div className="tp-xi-body">
        <div className="tp-pitch" role="group" aria-label={`Usual ${xi.formation}`}>
          <span className="tp-pitch-mark" aria-hidden="true" />
          {xi.lines.map((line, li) =>
            line.map((s, j) => {
              const off = exitOf(coach, s.slug);
              const along = ((j + 0.5) / line.length) * 100;
              const depth = lines > 1 ? 8 + (li / (lines - 1)) * 80 : 50;
              const tone = off === null ? "tp-chip-full" : off <= 60 ? "tp-chip-early" : "";
              const next = depthOf.get(s.slug)?.stood[0]?.[0];
              return (
                <button
                  key={s.slug}
                  type="button"
                  className="tp-xi-p"
                  style={{ "--along": `${100 - along}%`, "--depth": `${depth}%`, "--d": `${li * 90 + j * 40}ms` } as CSSProperties}
                  aria-pressed={pick === s.slug}
                  aria-label={`${nameOf(people, s.slug)}, ${s.role ?? ""}, usually off ${off === null ? "never" : minuteLabel(off)}${next ? `, when out: ${nameOf(people, next)}` : ""}`}
                  onClick={() => setPick(s.slug)}
                >
                  {next && (
                    <span className="tp-xi-next" aria-hidden="true">
                      <Card slug={next} people={people} />
                    </span>
                  )}
                  <Card slug={s.slug} people={people} />
                  <span className={`tp-chip ${tone}`}>{off === null ? "90′" : minuteLabel(off)}</span>
                </button>
              );
            }),
          )}
        </div>
        {me && (
          <div className="tp-xi-detail" aria-live="polite">
            <Card slug={me.slug} people={people} className="tp-card-lg" />
            {me.role && <span className="tp-pill">{me.role}</span>}
            <h3>{nameOf(people, me.slug)}</h3>
            <div className="tp-xi-big">
              <span className="tp-huge">{me.off ? minuteLabel(me.off.median) : me.starts ? "90′" : "Sub"}</span>
              <span>{me.off ? "usual exit" : me.starts ? "plays it out" : "comes on"}</span>
            </div>
            <dl className="tp-xi-figs">
              <div><dt>starts</dt><dd>{me.starts}</dd></div>
              <div><dt>taken off</dt><dd>{me.offs.length}</dd></div>
              <div><dt>came on</dt><dd className="tp-good">{me.ons.length}</dd></div>
            </dl>
            <div className="tp-xi-ticks" aria-hidden="true">
              {me.offs.map((m, i) => (
                <i key={`o${i}`} className="tp-tick-off" style={{ left: `${(Math.min(m, 90) / 90) * 100}%`, top: me.offs.slice(0, i).filter((x) => x === m).length * 6 }} />
              ))}
              {me.ons.map((m, i) => (
                <i key={`n${i}`} className="tp-tick-on" style={{ left: `${(Math.min(m, 90) / 90) * 100}%` }} />
              ))}
              <span style={{ left: 0 }}>0′</span>
              <span style={{ left: "50%" }}>HT</span>
              <span style={{ left: "100%" }}>90′</span>
            </div>
            <ul className="tp-legend">
              <li><i className="tp-ink" />off</li>
              <li><i className="tp-w" />on</li>
            </ul>
            {mine && <Depth d={mine} people={people} />}
          </div>
        )}
      </div>
      {bench.length > 0 && (
        <div className="tp-bench">
          <div>
            <b>Bench</b>
            <span className="tp-sub">most used</span>
          </div>
          <ol>
            {bench.map((b) => (
              <li key={b.slug}>
                <button type="button" aria-pressed={pick === b.slug} onClick={() => setPick(b.slug)} aria-label={`${nameOf(people, b.slug)}: on ${b.on!.n} times, usually ${minuteLabel(b.on!.median)}`}>
                  <Card slug={b.slug} people={people} />
                  <span className="tp-chip tp-chip-full">
                    {minuteLabel(b.on!.median)} ×{b.on!.n}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}

const STATE_LABEL = { behind: "Behind", level: "Level", ahead: "Ahead" } as const;

/** What the coach does behind, level and ahead; booked players at the break; starters changed from one LaLiga game to the next. */
export function Situations({ coach, games, europe }: { coach: Coach; games: KeptGame[]; europe: string | null }) {
  const s = coach.states;
  const behind = s.behind.changes ?? 0;
  const goFor = behind ? Math.round(((s.behind.attack ?? 0) / behind) * 100) : 0;
  const [bookedN, bookedOff] = coach.booked.booked;
  const [othersN, othersOff] = coach.booked.others;
  const crest = new Map(games.filter((g) => g.comp === "laliga-es").map((g) => [g.date, g]));
  const avg = (r: { games: number; changed: number }) => (r.games ? (r.changed / r.games).toFixed(1) : "–");
  return (
    <section className="tp-panel tp-sit">
      <div>
        <h3 className="tp-label">When behind</h3>
        <div className="tp-sit-big">
          <span className="tp-huge">{goFor}%</span>
          <span>of changes go for it</span>
        </div>
        {(["behind", "level", "ahead"] as const).map((k) => {
          const c = s[k];
          const n = c.changes ?? 0;
          const a = c.attack ?? 0, l = c.same ?? 0, d = c.defend ?? 0;
          const cells = [...Array(a).fill("tp-sq-att"), ...Array(l).fill("tp-sq-same"), ...Array(d).fill("tp-sq-def"), ...Array(Math.max(0, n - a - l - d)).fill("tp-sq-multi")];
          return (
            <div key={k} className={`tp-waffle tp-waffle-${k}`}>
              <span>
                <b>{STATE_LABEL[k]}</b> {n}
              </span>
              <span className="tp-waffle-cells" role="img" aria-label={`${STATE_LABEL[k]}: ${n} changes, ${a} more attacking, ${l} same position, ${d} more defensive`}>
                {cells.map((c, i) => (
                  <i key={i} className={c} />
                ))}
              </span>
            </div>
          );
        })}
        <ul className="tp-legend">
          <li><i className="tp-sq-att" />more attacking player on</li>
          <li><i className="tp-sq-same" />same position</li>
          <li><i className="tp-sq-def" />more defensive</li>
          <li><i className="tp-sq-multi" />several at once</li>
        </ul>
      </div>
      <div>
        <h3 className="tp-label">Booked before the break</h3>
        <div className="tp-sit-big">
          <span className="tp-huge">{bookedN ? Math.round((bookedOff / bookedN) * 100) : 0}%</span>
          <span>taken off at half-time</span>
        </div>
        <div className="tp-yellows" aria-hidden="true">
          {Array.from({ length: bookedN }, (_, i) => (
            <i key={i} className={i < bookedOff ? "tp-yellow-off" : ""} />
          ))}
        </div>
        <dl className="tp-booked">
          <div>
            <dt>Booked</dt>
            <dd className="tp-track"><span className="tp-ink" style={{ width: `${bookedN ? (bookedOff / bookedN) * 100 : 0}%` }} /></dd>
            <dd>{bookedOff} of {bookedN}</dd>
          </div>
          <div>
            <dt>Not booked</dt>
            <dd className="tp-track"><span className="tp-grey" style={{ width: `${othersN ? (othersOff / othersN) * 100 : 0}%` }} /></dd>
            <dd>{othersOff} of {othersN}</dd>
          </div>
        </dl>
      </div>
      <div>
        <h3 className="tp-label">New starters each LaLiga game</h3>
        <div className="tp-sit-two">
          {europe && (
            <span>
              <span className="tp-huge">{avg(coach.rotation.europe)}</span>
              <b>after a {europe} game</b>
            </span>
          )}
          <span className="tp-sit-rest">
            <span className="tp-huge">{avg(coach.rotation.rest)}</span>
            <b>{europe ? "with a free week before" : "a game"}</b>
          </span>
        </div>
        <ol className="tp-rot">
          {coach.rotationGames
            .slice()
            .reverse()
            .slice(0, 10)
            .map((r) => {
              const g = crest.get(r.date);
              return (
                <li key={r.date}>
                  <SorareCrest src={g?.crest} name={g?.vs ?? ""} size={16} />
                  <span className="tp-rot-date">{day(`${r.date}T12:00:00Z`)}</span>
                  {r.europe && <b className="tp-eu-ink">after Europe</b>}
                  <span className="tp-rot-dots" role="img" aria-label={`${r.changed} of 11 new`}>
                    {Array.from({ length: 11 }, (_, k) => (
                      <i key={k} className={k < r.changed ? (r.europe ? "tp-rot-new tp-rot-eu" : "tp-rot-new") : ""} />
                    ))}
                  </span>
                  <b>{r.changed}</b>
                </li>
              );
            })}
        </ol>
        <p className="tp-foot">each dot a starter; filled: new since the last game</p>
      </div>
    </section>
  );
}

/** Feature Q: who started in his role when he was out (with his share of those games), and who came on for him. */
function Depth({ d, people }: { d: NonNullable<Coach["depth"]>[number]; people: People }) {
  const games = d.starts + d.out;
  return (
    <div className="tp-depth">
      <div className="tp-depth-head">
        <b>When he is out</b>
        <span className="tp-sub">{d.out ? `${d.out} of ${games} games` : `started all ${games}`}</span>
      </div>
      {d.out > 0 &&
        (d.stood.length ? (
          <ol className="tp-depth-list">
            {d.stood.map(([slug, n], i) => (
              <li key={slug} style={{ "--d": `${i * 50}ms`, "--w": `${(n / d.out) * 100}%` } as CSSProperties}>
                <Card slug={slug} people={people} className="tp-card-xs" />
                <span className="tp-depth-name">{shortName(nameOf(people, slug))}</span>
                <span className="tp-depth-bar" aria-hidden="true" />
                <b>{pct(n / d.out)}</b>
              </li>
            ))}
          </ol>
        ) : (
          <span className="tp-sub">another shape each time</span>
        ))}
      {d.on.length > 0 && (
        <>
          <div className="tp-depth-head">
            <b>Comes on for him</b>
          </div>
          <ol className="tp-depth-on">
            {d.on.map(([slug, n]) => (
              <li key={slug} title={`${nameOf(people, slug)}, ${n} times`}>
                <Card slug={slug} people={people} className="tp-card-xs" />
                <span>
                  {shortName(nameOf(people, slug))} <b>×{n}</b>
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
