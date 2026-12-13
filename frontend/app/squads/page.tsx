import type { Metadata } from "next";
import { connection } from "next/server";
import SiteNav from "../../components/SiteNav";
import MyTeam from "../../components/squads/MyTeam";
import SquadsView from "../../components/squads/SquadsView";
import { loadGrid } from "../../lib/api";
import { budgetOf, leagueOf, LEAGUES, periodOf, type SquadClub, ranked, seasonOf, sortOf, targetOf, teamOf } from "../../lib/squads";
import { loadSquadPlayers } from "../../lib/squadPlayersData";
import { loadSavedTeams } from "../../lib/squadPoolData";
import { loadSquads } from "../../lib/squadsData";
import { teamLeagueOf } from "../../lib/squadTeam";
import { loadSystem } from "../../lib/system";

export const metadata: Metadata = { title: "Squads · Sofix" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Last season's club as Who played draws it: its games and each player's, never its teams (the page sends what it draws). */
const whoPlayedOnly = (c: SquadClub): SquadClub => ({ ...c, teams: [], pro: {}, sevens: [], arena: {}, run: [], newcomers: [] });

/** Squads: what a club team that plays every week costs, in Pro or the Arena (plans/squad-prices.md). */
export default async function SquadsPage({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const params = await searchParams;
  const one = (key: string) => (typeof params[key] === "string" ? (params[key] as string) : undefined);
  const code = leagueOf(one("league"));
  const settings = { budget: budgetOf(one("budget")), target: targetOf(one("cover")), mine: one("mine") !== "0", sort: sortOf(one("sort")) };
  const team = teamOf(one("team"));
  const season = seasonOf(one("season"));
  const asked = periodOf(one("played"), team === "mine" ? "season" : "5");
  const played = season === "start" && asked === "last" ? "season" : asked; // the start of season's games are last season's
  if (team === "mine") {
    // his own team: the page brings the teams he saved, the browser asks for the leagues they need (/api/squads-pool)
    const [saved, system, { meta }] = await Promise.all([loadSavedTeams(), loadSystem(), loadGrid()]);
    const slugs = (one("copy") ?? "").split(",").filter((s) => /^[a-z0-9-]{1,120}$/.test(s)).slice(0, 40);
    return (
      <>
        <SiteNav meta={meta} system={system} />
        <main className="sq">
          <MyTeam saved={saved} league={teamLeagueOf(one("league"))} season={season} mine={settings.mine} played={played} open={one("open") ?? null}
            copy={slugs.length ? { name: one("name") ?? "New team", slugs } : null} />
        </main>
      </>
    );
  }
  const wanted = (tiles: { club: string; pair?: { id: string } }[]) =>
    team === "two" ? tiles.find((t) => t.pair?.id === one("pair"))?.club : one("club");
  const [data, system, { meta }] = await Promise.all([
    loadSquads(code, season, team, (tiles) => wanted(tiles) ?? ranked(tiles, settings)[0]?.tile.club),
    loadSystem(),
    loadGrid(),
  ]);
  // each player's ranks and summary, once the club is known: cached per club for the hour; and, when Who played asks for
  // last season, the same club's start-of-season block (its players' own games last season)
  const named = data?.club?.club;
  const [people, last] = named
    ? await Promise.all([
        loadSquadPlayers(`${code}:${season}:${team}:${named}`, Object.keys(data.club!.players).sort()),
        played === "last" ? loadSquads(code, "start", team, (tiles) => tiles.find((t) => t.club === named)?.club).then((b) => (b?.club ? whoPlayedOnly(b.club) : null)) : undefined,
      ])
    : [{}, undefined];
  return (
    <>
      <SiteNav meta={meta} system={system} />
      <main className="sq">
        {data && data.club ? (
          <SquadsView data={data} settings={settings} people={people} played={played} last={last} />
        ) : (
          <section className="sq-empty" role="status">
            <h1>Squads</h1>
            <p>
              {team === "any"
                ? `${LEAGUES.find((l) => l.code === code)?.label}'s best team from any clubs is worked out each night; it appears after the first night's run.`
                : team === "two"
                ? `${LEAGUES.find((l) => l.code === code)?.label}'s pairs of clubs are worked out each night; they appear after the first night's run.`
                : season === "start"
                ? `The start of season picks each team from last season's games, which Sofix keeps for LaLiga only so far.`
                : `${LEAGUES.find((l) => l.code === code)?.label}'s teams appear after the next refresh works them out (once a day).`}
            </p>
            {season === "start" ? <p><a href={`/squads?league=${code}`}>See {LEAGUES.find((l) => l.code === code)?.label} now</a></p> : null}
          </section>
        )}
      </main>
    </>
  );
}
