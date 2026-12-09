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
  const [{ grid, meta, error }, system, dyn, cup] = await Promise.all([loadGrid(league), loadSystem(), dynamics, europe]);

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
      return (
        <>
          <SiteNav meta={meta} system={system} />
          <main className="team-page tp-page">
            <Link href={back} className="back-link">
              ← All fixtures
            </Link>
            {boardNote(meta) && <p className="footnote" role="note">{boardNote(meta)}</p>}
            <TeamBoard view={view} dyn={dyn} />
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
