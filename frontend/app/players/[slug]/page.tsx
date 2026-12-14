import { loadForeignPlayer } from "../../../lib/foreignPlayersData";
import { foreignMarket } from "../../../lib/foreignPlayers";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PlayerView from "../../../components/players/PlayerView";
import Verdict from "../../../components/players/Verdict";
import { loadPriceLine, loadSeasonCard, loadVerdicts } from "../../../lib/insightsData";
import { dots, listed, verdictFor } from "../../../lib/verdict";
import SiteNav from "../../../components/SiteNav";
import { loadGrid } from "../../../lib/api";
import type { GameweekPlan } from "../../../lib/play";
import { loadPlayerForecasts, loadProjectedWeek, loadSorare } from "../../../lib/playData";
import { identityOf, nextGameIn, planPlayer, type NextGame } from "../../../lib/playerPage";
import { crestFor, peers, rankGroups, withBoards } from "../../../lib/playerDesk";
import { BOARD_OF, boardFixtures } from "../../../lib/arcadeFdr";
import { chartGames } from "../../../lib/gamesChart";
import { seasonGames, seasonSummary } from "../../../lib/playerHistory";
import { loadPlayerDesk } from "../../../lib/playerDeskData";
import { scoutLine } from "../../../lib/scouting";
import { loadScouting } from "../../../lib/scoutingData";
import { loadXsAhead } from "../../../lib/xsAhead";
import { loadPlayerGames, loadPlayerSheets } from "../../../lib/playerGames";
import { loadWatchList, loadWatchState } from "../../../lib/priceWatchData";
import { loadSystem } from "../../../lib/system";
import { weekContext } from "../../../lib/weeks";

type Params = Promise<{ slug: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const SLUG = /^[a-z0-9][a-z0-9-]{0,80}$/;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  return { title: `${slug.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ")} · Sofix` }; // "Mathew Ryan · Sofix"
}

/**
 * One player: his game this week (the picture of it, as the panel on Sorare draws it), every saved game and the next ones in one chart, how he compares
 * with the others of his position and his stat sheet. History and absences come from kept rows; stat sheets are published daily from their stats.
 */
export default async function PlayerPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { slug } = await params;
  if (!SLUG.test(slug)) notFound();
  const query = await searchParams;
  const single = (key: string) => (typeof query[key] === "string" ? (query[key] as string) : undefined);
  const foreignRead = loadForeignPlayer(slug);
  const [sheets, history, data, { grid, meta }, system, foreign, desk, ahead, scouting, verdicts, priceLine, seasonCard, watching, watchState] = await Promise.all([loadPlayerSheets(), loadPlayerGames(slug), foreignRead.then(block => loadSorare({ market: !block })), loadGrid(), loadSystem(), foreignRead, loadPlayerDesk(slug), loadXsAhead([slug]), loadScouting(), loadVerdicts(), loadPriceLine(slug), loadSeasonCard(slug), loadWatchList(), loadWatchState()]);
  const sheet = sheets.players[slug] ?? null;
  const week = weekContext(grid, data, new Date(), { w: single("w"), gw: single("gw") });
  // The boards of the leagues his games ahead are in, for each game's FDR and a crest the timelines job has not seen (LaLiga's is loaded above).
  const leaguesAhead = [...new Set((ahead?.[slug] ?? []).map((row) => BOARD_OF[row[1]]).filter((c) => c && c !== "PD"))] as NonNullable<(typeof BOARD_OF)[string]>[];
  const [forecasts, boards] = await Promise.all([
    data && week.current?.gw ? loadPlayerForecasts(data, week.current.gw) : null,
    Promise.all(leaguesAhead.map(async (code) => ({ code, grid: (await loadGrid(code)).grid }))),
  ]);
  const planned = forecasts?.plan?.playing.players.find(p => p.player === slug) ?? (data ? planPlayer(data, slug, week.current?.gw ?? data.nextId) : null);
  const indexed = foreign && data ? foreignMarket(foreign, data, week.current?.gw ?? data.nextId, forecasts?.plan ?? null, forecasts?.record ?? null) : forecasts?.market ?? data?.market;
  const market = indexed?.find((p) => p.slug === slug) ?? null;
  const owned = data?.collection?.find(p => p.player === slug) ?? null;
  const ownCard = (data?.collection ?? []).filter((c) => c.player === slug).sort((a, b) => Number(b.inSeason) - Number(a.inSeason))[0]?.pic ?? null;
  if (!sheet && !planned && !market && !owned && !history?.games.length && !history?.absences.length) notFound();

  // His next games: the weeks the job planned that are not played, then the early plans of the rounds Sorare has not opened, up to five.
  const upcoming: GameweekPlan[] = (data?.weeks ?? []).filter((w) => !w.played && Number(w.gameweek.id) >= Number(data?.nextId));
  const rounds = (data?.projected ?? []).slice(0, Math.max(0, 5 - upcoming.length));
  const early = await Promise.all(rounds.map((r) => loadProjectedWeek(r.round)));
  const next: NextGame[] = [...upcoming, ...early.filter((w): w is GameweekPlan => !!w)]
    .map((w) => nextGameIn(w, slug))
    .filter((g): g is NextGame => !!g)
    .slice(0, 5);

  // Where he plays: Futbol Fantasy's predicted eleven for this game, else the usual role the timelines job counted (plans/score-timelines.md F).
  const role = planned?.games[0]?.ffRole ?? planned?.role ?? market?.role ?? desk.roles?.usual[slug] ?? null;
  // His games ahead with Sofix's xS if he starts (xs_ahead), each opponent's crest found by name among the clubs the timelines job saw.
  const nowMs = Date.now();
  const games = (ahead?.[slug] ?? [])
    .filter((row) => Date.parse(row[0]) > nowMs - 2 * 3_600_000)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(0, 8)
    .map(([kickoff, competition, venue, opponent, xs]) => ({ kickoff, competition, venue, opponent, xs: Math.round(xs), crest: desk.roles ? crestFor(opponent, desk.roles.crests) : null }));
  const grids = [{ code: "PD" as const, grid }, ...boards].flatMap((b) => (b.grid ? [{ code: b.code, grid: b.grid }] : []));
  const from = nowMs - 3 * 3_600_000;
  const to = Date.parse(games.at(-1)?.kickoff ?? "") + 5 * 86_400_000;
  const aheadGames = games.length ? withBoards(
    games,
    grids.flatMap((b) => boardFixtures(b.grid, b.code, from, to)),
    new Map(grids.flatMap((b) => b.grid.teams.map((t) => [t.code, t.crest_url ?? null] as const))),
  ) : [];
  // His games as one chart: each opponent's crest from the timelines job's clubs, the boards and his last starts.
  const now = new Date();
  const identity = identityOf(slug, planned, market);
  if (!planned && !market && owned) Object.assign(identity, { name: owned.name, pos: owned.pos, club: owned.club, pic: owned.pic });
  const crests = Object.fromEntries([
    ...grids.flatMap((b) => b.grid.teams.map((t) => [t.name, t.crest_url])),
    ...Object.entries(desk.roles?.crests ?? {}),
    ...(desk.entry?.last ?? []).map(([, opponent, crest]) => [opponent, crest]),
  ].filter(([, crest]) => crest)) as Record<string, string>;
  const chart = chartGames({ history: history?.games ?? [], club: identity.club ?? null, crests, ahead: aheadGames, next, now });
  const summary = seasonSummary(history?.games ?? [], now);
  // Where he ranks among his position: in LaLiga's clubs for a LaLiga player, and in every league the sheets hold.
  const leagues = desk.roles?.leagues ?? {};
  const inLaLiga = !!sheet && leagues[sheet.team] === "LL";
  const scope = (laliga: boolean) => { const among = peers(sheets, slug, leagues, laliga); return { of: among.length, groups: rankGroups(sheets, slug, among) }; };
  const ranks = sheet ? { laliga: inLaLiga ? scope(true) : null, all: scope(false) } : null;

  // Sofix's verdict (plans/score-timelines.md J): his row, his position's regulars on the strip, every labelled player for the dialog.
  const mine = verdictFor(verdicts, slug);
  const vpos = verdicts?.cards[slug]?.[4] ?? identity.pos ?? null;
  const verdict = verdicts && mine && vpos && verdicts.medians[vpos] ? (
    <Verdict key="verdict" verdict={mine} name={identity.name} pos={vpos} pic={ownCard ?? seasonCard ?? identity.pic ?? null} dots={dots(verdicts, vpos, slug)} median={verdicts.medians[vpos]!} line={priceLine} list={listed(verdicts)} />
  ) : null;
  return (
    <>
      <SiteNav meta={meta} system={system} week={week} />
      <main className="s5-main pd">
        {foreign?.note && <p className="footnote" role="note">{foreign.note}</p>}
        <PlayerView
          slug={slug}
          identity={{ ...identity, pos: identity.pos ?? sheet?.pos ?? null }}
          planned={planned}
          sheet={sheet}
          asOf={sheets.asOf}
          desk={desk.entry}
          scout={scoutLine(scouting, slug)}
          role={role}
          seasonCard={seasonCard}
          ownCard={ownCard}
          alert={{
            watches: watching.watches.filter((w) => w.slug === slug),
            seen: { in: watchState.seen[`${slug}.in`] ?? watchState.seen[`${slug}.in.above`], cla: watchState.seen[`${slug}.cla`] ?? watchState.seen[`${slug}.cla.above`] },
            bot: watchState.bot,
            connected: watchState.connected,
            open: !!single("alert"),
            pick: single("alert") ?? null,
          }}
          ranks={ranks}
          verdict={verdict}
          league={market}
          chart={chart}
          note={!history ? "Saved games could not be read. Try again in a minute." : seasonGames(history.games, now).length ? null : "No games saved for this season yet. They appear after the daily read."}
          readAt={history?.games.map((g) => g.read_at).filter((v): v is string => !!v).sort().at(-1) ?? null}
          summary={summary}
          absences={history?.absences ?? null}
          now={now.toISOString()}
        />
      </main>
    </>
  );
}
