import type { Metadata } from "next";
import Link from "../../../components/navigation/NavigationLink";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import Crest from "../../../components/Crest";
import SiteNav from "../../../components/SiteNav";
import TeamSeason from "../../../components/TeamSeason";
import { loadGrid } from "../../../lib/api";
import { loadSystem } from "../../../lib/system";
import { findTeam } from "../../../lib/team";
import { boardNote, competitionOf, leagueName } from "../../../lib/competitions";
import TeamBoard from "../../../components/team/TeamBoard";
import { EUROPE_GRID } from "../../../lib/teamDynamics";
import { loadTeamDynamics } from "../../../lib/teamDynamicsData";
import { teamView } from "../../../lib/teamPage";
import { loadXsAhead } from "../../../lib/xsAhead";
import { loadSorareMarket } from "../../../lib/playData";
import { bestFives, startsOf, type BestFixture } from "../../../lib/teamBest";
import { insightsFor, loadMatchInsights } from "../../../lib/matchInsights";
import type { TeamDynamics } from "../../../lib/teamDynamics";

/** Everyone in the club's kept squads, with his Sorare positions (the squad's one position when Sorare's are not on file). */
const squadOf = (d: TeamDynamics) => {
  const seen = new Map<string, string[]>();
  for (const comp of Object.values(d.page.comps)) for (const p of comp?.squad ?? []) if (!seen.has(p.slug)) seen.set(p.slug, d.page.people[p.slug]?.pos ?? [p.pos]);
  return [...seen].map(([slug, pos]) => ({ slug, pos }));
};

type Params = Promise<{ code: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ params, searchParams }: { params: Params; searchParams: Search }): Promise<Metadata> {
  const [{ code }, { grid }] = await Promise.all([params, searchParams.then(p => loadGrid(competitionOf(p.league)))]);
  const team = grid ? findTeam(grid, code) : null;
  return { title: team ? `${team.name} fixtures · Sofix` : "Team · Sofix" };
}

export default async function TeamPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  await connection();
  const [{ code }, search] = await Promise.all([params, searchParams]);
  const league = competitionOf(search.league);
  const valid = /^[A-Za-z0-9]{2,8}$/.test(code);
  // A LaLiga club gets its full page: the kept games' block is read beside the grid, its European cup's grid once the block names it.
  const dynamics = league === "PD" && valid ? loadTeamDynamics(code.toUpperCase()) : Promise.resolve(null);
  const europe = dynamics.then((d) => (d?.page.europe && EUROPE_GRID[d.page.europe] ? loadGrid(EUROPE_GRID[d.page.europe]) : null));
  // The best five reads Sofix's xS ahead for the squad (LaLiga's block) and Sorare's start chances, beside the rest.
  const ahead = dynamics.then((d) => (d ? loadXsAhead(squadOf(d).map((p) => p.slug), ["LL"]) : null));
  const market = league === "PD" && valid ? loadSorareMarket() : Promise.resolve([]);
  const facts = league === "PD" && valid ? loadMatchInsights() : Promise.resolve(null);
  const [{ grid, meta, error }, system, dyn, cup, xsAhead, marketPlayers, insights] = await Promise.all([
    loadGrid(league), loadSystem(), dynamics, europe, ahead, market, facts,
  ]);

  if (!grid) {
    return (
      <>
        <SiteNav meta={meta} system={system} />
        <main>
          <section className="card empty-state">
            <h1>Team</h1>
            <p>{error}</p>
          </section>
        </main>
      </>
    );
  }
  const team = valid ? findTeam(grid, code) : null;
  if (!team) notFound();
  const back = `/difficulty?${new URLSearchParams(Object.entries(search).filter((entry): entry is [string, string] => typeof entry[1] === "string"))}`;
  if (league === "PD") {
    const cupGrid = cup?.grid ?? null;
    const view = teamView(grid, cupGrid, cupGrid ? leagueName(cupGrid) : null, team.code);
    if (view) {
      const squad = dyn ? squadOf(dyn) : [];
      const soon = Date.now() - 2 * 3_600_000;
      const fixtures: BestFixture[] = [
        ...view.league.season.map((f) => ({ ...f, europe: false })),
        ...(view.europe?.season ?? []).map((f) => ({ ...f, europe: true })),
      ]
        .filter((f) => !f.played && Date.parse(f.kickoff) > soon)
        .map(({ kickoff, venue, opp, bucket, europe }) => ({ kickoff, venue, opp, bucket, europe }));
      // Each game carries only its own slice of the insights block, so the page sends no other club's facts.
      const best = (xsAhead ? bestFives(fixtures, squad, xsAhead, startsOf(marketPlayers, new Set(squad.map((p) => p.slug)))) : []).map((g) => ({
        ...g,
        insights: insights
          ? insightsFor(insights, {
              club: team.code, opp: g.opp.code, home: g.venue === "H", europe: g.europe,
              five: g.slots.flatMap((s) => (s.pick ? [s.pick.slug] : [])),
            })
          : null,
      }));
      return (
        <>
          <SiteNav meta={meta} system={system} />
          <main className="team-page tp-page">
            <Link href={back} className="back-link">
              ← All fixtures
            </Link>
            {boardNote(meta) && <p className="footnote" role="note">{boardNote(meta)}</p>}
            <TeamBoard view={view} dyn={dyn} best={best} />
          </main>
        </>
      );
    }
  }

  return (
    <>
      <SiteNav meta={meta} system={system} />
      <main className="team-page">
        <Link href={back} className="back-link">
          ← All fixtures
        </Link>
        <section className="team-hero">
          <Crest team={team} size={52} />
          <div>
            <div className="eyebrow">{leagueName(grid)} · Season {grid.season}</div>
            <h1>{team.name}</h1>
          </div>
        </section>
        {boardNote(meta) && <p className="footnote" role="note">{boardNote(meta)}</p>}
        <TeamSeason grid={grid} team={team} />
      </main>
    </>
  );
}
