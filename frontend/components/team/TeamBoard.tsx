"use client";

import { useState } from "react";
import type { TeamDynamics } from "../../lib/teamDynamics";
import type { CompView, Fixture, NextGame, TeamView } from "../../lib/teamPage";
import { Card, ClubCrest, Form, Segmented, clubName, fmt, madrid, nameOf, ordinal, pct, shortName, type Mode } from "./bits";
import { EuropePhase, SeasonChart } from "./TeamCharts";
import { AfterChange, AfterGoal, GoalPeriods, GoalTypes, Ranks, Starters, VsExpected } from "./TeamGoals";
import { CardPicks, RunIn, SetPieces, WhoPlays, WithWithout } from "./TeamSquad";
import { Changes, Situations, UsualEleven } from "./TeamCoach";
import TeamGoalWeb from "./TeamGoalWeb";
import TeamBest from "./TeamBest";
import type { InsightGame } from "../../lib/matchInsights";

const POINTS = { W: 3, D: 1, L: 0 } as const;

function wdl(games: Fixture[]) {
  const played = games.filter((g) => g.played);
  return `${played.filter((g) => g.outcome === "W").length}–${played.filter((g) => g.outcome === "D").length}–${played.filter((g) => g.outcome === "L").length}`;
}

function ppg(games: Fixture[], venue: "H" | "A") {
  const these = games.filter((g) => g.played && g.venue === venue);
  return these.length ? these.reduce((s, g) => s + POINTS[g.outcome!], 0) / these.length : null;
}

function NextCard({ next }: { next: NextGame | null }) {
  if (!next) return <div className="tp-next tp-next-empty">No game on the calendar</div>;
  return (
    <div className="tp-next">
      <div className="tp-next-top">
        <span>Next · {next.comp}</span>
        <span>{madrid(next.kickoff)}</span>
      </div>
      <div className="tp-next-vs">
        {next.venue === "H" ? <span>v</span> : null}
        <ClubCrest club={next.opp} size={30} />
        <strong>{next.opp.name}</strong>
        {next.venue === "H" ? null : <span>v</span>}
      </div>
      <div className="tp-next-main">
        <div>
          <div className="tp-next-win">{pct(next.win)}</div>
          <div className="tp-next-label">to win · {next.label}</div>
        </div>
        <div className="tp-next-side">
          <div>
            draw <b>{pct(next.draw)}</b>
          </div>
          <div>
            lose <b>{pct(next.loss)}</b>
          </div>
          <div className="tp-next-market">{next.market === null ? "no bookmaker price" : `bookmakers ${pct(next.market)}`}</div>
        </div>
      </div>
      <dl className="tp-next-foot">
        <div>
          <dt>Expected goals</dt>
          <dd>{next.xgf !== null && next.xga !== null ? `${fmt(next.xgf)}–${fmt(next.xga)}` : "–"}</dd>
        </div>
        <div>
          <dt>Expected points</dt>
          <dd>{fmt(next.xp)}</dd>
        </div>
        <div>
          <dt>Clean sheet</dt>
          <dd>{next.cs === null ? "–" : pct(next.cs)}</dd>
        </div>
      </dl>
    </div>
  );
}

function Ladder({ view, code }: { view: CompView; code: string }) {
  const first = view.ladder[0]?.pos === 1;
  const last = view.ladder[view.ladder.length - 1]?.pos === view.clubs;
  const label = first ? `Top of ${view.name}` : last ? `Bottom of ${view.name}` : view.name;
  return (
    <div className="tp-ladder">
      <div className="tp-label">{label}</div>
      <ol>
        {view.ladder.map((r) => (
          <li key={r.club.code} className={r.club.code === code ? "tp-me" : ""} aria-current={r.club.code === code ? "true" : undefined}>
            <span className="tp-ladder-pos">{r.pos}</span>
            <ClubCrest club={r.club} size={20} />
            <span className="tp-ladder-code" title={r.club.name}>{r.club.code}</span>
            <span className="tp-ladder-pts">{r.pts}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Takers({ dyn, mode }: { dyn: TeamDynamics | null; mode: Mode }) {
  const comp = dyn ? (dyn.page.comps[mode] ?? dyn.page.comps.L) : null;
  if (!dyn || !comp) return null;
  const sp = comp.setPieces;
  const fk = (t: { setPieces: number; corners: number }) => t.setPieces - t.corners;
  const top = <T,>(list: T[], key: (t: T) => number) => list.slice().sort((a, b) => key(b) - key(a))[0];
  const corner = top(sp.takers, (t) => t.corners);
  const free = top(sp.takers, fk);
  const pen = top(sp.takers, (t) => t.pens);
  const teamFk = fk(sp.team);
  const items = [
    { kind: "Corners", slug: corner && corner.corners ? corner.slug : null, share: corner && sp.team.corners ? corner.corners / sp.team.corners : null, of: `${sp.team.corners} taken` },
    { kind: "Free kicks", slug: free && fk(free) ? free.slug : null, share: free && teamFk ? fk(free) / teamFk : null, of: `${teamFk} taken` },
    { kind: "Penalties", slug: pen && pen.pens ? pen.slug : null, share: null, of: sp.team.pens ? `${sp.team.pensIn} of ${sp.team.pens} scored` : `in ${sp.games} games` },
  ];
  if (!sp.games) return null;
  return (
    <>
      {items.map((t) => (
        <div key={t.kind} className="tp-taker">
          {t.slug ? <Card slug={t.slug} people={dyn.page.people} className="tp-card-xs" /> : <span className="tp-card tp-card-xs tp-card-none">–</span>}
          <div>
            <div className="tp-label">{t.kind}</div>
            <strong>{t.slug ? shortName(nameOf(dyn.page.people, t.slug)) : "None yet"}</strong>
            <div className="tp-sub">
              {t.share !== null && <b className="tp-good">{pct(t.share)} </b>}
              {t.of}
            </div>
          </div>
        </div>
      ))}
    </>
  );
}

function Hero({ view, dyn, mode, setMode }: { view: TeamView; dyn: TeamDynamics | null; mode: Mode; setMode: (m: Mode) => void }) {
  const eu = view.europe;
  const L = view.league;
  const main = mode === "E" && eu ? eu : L;
  const both = mode === "B" && eu;
  const all = both ? [...L.season, ...eu.season].sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff)) : main.season;
  const form = all.filter((g) => g.played).slice(-5).map((g) => g.outcome!);
  const next = both
    ? [L.next, eu.next].filter((n): n is NextGame => !!n).sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff))[0] ?? null
    : main.next;
  const home = ppg(all, "H");
  const away = ppg(all, "A");
  const ahead = all.filter((g) => !g.played && g.xp !== null).slice(0, 5);
  const gf = all.reduce((s, g) => s + (g.gf ?? 0), 0);
  const ga = all.reduce((s, g) => s + (g.ga ?? 0), 0);
  const strip: [string, string][] = [
    ["Goals", `${gf}–${ga}`],
    mode === "L" ? ["Expected before kick-off", `${fmt(L.me.xgf)}–${fmt(L.me.xga)}`] : ["Won, drawn, lost", wdl(all)],
    [`${view.club.name} v, points a game`, home === null ? "–" : fmt(home)],
    [`v ${view.club.name}, points a game`, away === null ? "–" : fmt(away)],
    [mode === "E" && ahead.length < 5 ? `Last ${ahead.length}, expected points` : "Next five, expected points", fmt(ahead.reduce((s, g) => s + g.xp!, 0))],
  ];
  const played = (v: CompView) => v.season.filter((g) => g.played).length;
  return (
    <section className="tp-hero tp-panel">
      <div className="tp-hero-top">
        <div className="tp-hero-id">
          <span className="tp-hero-crest">
            <ClubCrest club={view.club} size={96} />
          </span>
          <div>
            {eu && (
              <Segmented
                label="Competition"
                value={mode}
                onChange={setMode}
                options={[
                  { value: "L", label: "LaLiga", n: played(L) },
                  { value: "E", label: "Europe", n: played(eu) },
                  { value: "B", label: "Both", n: played(L) + played(eu) },
                ]}
              />
            )}
            <h1>{view.club.name}</h1>
          </div>
        </div>
        <div className="tp-hero-figs">
          <div>
            <div className="tp-label">{mode === "E" ? "League phase" : "Table"}</div>
            <div className="tp-big">{ordinal(main.me.pos)}</div>
          </div>
          <div>
            <div className="tp-label">Points · {main.me.played} played</div>
            <div className="tp-big">{main.me.pts}</div>
          </div>
          <div>
            <div className="tp-label">Last five</div>
            <Form form={form} />
          </div>
        </div>
        {both && (
          <p className="tp-second">
            <span className="tp-eu-dot" aria-hidden="true" />
            {ordinal(eu.me.pos)} of {eu.clubs} in the {eu.name}
          </p>
        )}
        <Ladder view={main} code={view.code} />
        <NextCard next={next} />
      </div>
      <div className="tp-strip">
        <dl>
          {strip.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <div className="tp-takers">
          <Takers dyn={dyn} mode={mode} />
        </div>
      </div>
    </section>
  );
}

export default function TeamBoard({ view, dyn, best = [] }: { view: TeamView; dyn: TeamDynamics | null; best?: InsightGame[] }) {
  const [mode, setMode] = useState<Mode>(view.europe ? "B" : "L");
  const eu = view.europe;
  const showLeague = mode !== "E";
  const showEurope = mode !== "L" && !!eu;
  const comp = dyn ? (mode === "E" ? dyn.page.comps.E : dyn.page.comps[mode]) ?? dyn.page.comps.L : null;
  const games = dyn ? dyn.page.games.filter((g) => mode === "B" || (mode === "E") === (g.comp !== "laliga-es")) : [];
  return (
    <div className="tp">
      <Hero view={view} dyn={dyn} mode={mode} setMode={setMode} />
      {showLeague && <SeasonChart title="LaLiga season" games={view.league.season} wide />}
      {showLeague && dyn?.page.goalWeb ? (
        <TeamGoalWeb web={dyn.page.goalWeb} people={dyn.page.people} club={clubName(view.club.name)} played={view.league.season.filter((f) => f.played).length} />
      ) : null}
      {showEurope && (
        <div className="tp-row tp-row-eu">
          <SeasonChart title={eu.name} games={eu.season} europe />
          <EuropePhase view={eu} name={view.club.name} />
        </div>
      )}
      <Ranks view={view} dyn={dyn} mode={mode} />
      {!dyn || !comp ? (
        <section className="tp-panel tp-waiting">
          <h2>From the kept games</h2>
          <p>Waiting for the score timelines of {view.club.name}&apos;s games.</p>
        </section>
      ) : (
        <>
          <Starters dyn={dyn} mode={mode} name={view.club.name} />
          <div className={`tp-row ${showLeague ? "" : "tp-row-one"}`}>
            <GoalPeriods comp={comp} />
            {showLeague && <VsExpected row={view.league.me} />}
          </div>
          <div className="tp-row">
            <GoalTypes comp={comp} people={dyn.page.people} name={view.club.name} />
            <AfterChange games={games} />
          </div>
          {comp.afterGoal && comp.afterGoal.games > 0 && (
            <AfterGoal after={comp.afterGoal} people={dyn.page.people} where={mode === "E" && eu ? "Europe" : mode === "B" ? "LaLiga and Europe" : "LaLiga"} name={clubName(view.club.name)} />
          )}
          <WhoPlays comp={comp} people={dyn.page.people} />
          <div className={`tp-row ${showLeague ? "tp-row-picks" : "tp-row-one"}`}>
            <CardPicks comp={comp} people={dyn.page.people} />
            {showLeague && <RunIn rows={view.league.runIn} />}
          </div>
          <div className="tp-row">
            <SetPieces comp={comp} people={dyn.page.people} />
            <WithWithout comp={comp} people={dyn.page.people} />
          </div>
          <Changes games={games} coach={dyn.coach} people={dyn.page.people} name={clubName(view.club.name)} />
          <UsualEleven coach={dyn.coach} people={dyn.page.people} />
          <Situations coach={dyn.coach} games={dyn.page.games} europe={eu?.name ?? null} />
          <TeamBest games={best} people={dyn.page.people} mode={mode} club={view.club} />
        </>
      )}
    </div>
  );
}
