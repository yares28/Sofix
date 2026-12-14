import type { Metadata } from "next";
import StatsView from "../../components/cards/StatsView";
import SiteNav from "../../components/SiteNav";
import ScoutView, { type Face } from "../../components/stats/ScoutView";
import StatCharts from "../../components/stats/StatCharts";
import Link from "../../components/navigation/NavigationLink";
import { loadGrid } from "../../lib/api";
import { loadSorare } from "../../lib/playData";
import { loadStatTotals } from "../../lib/playerGames";
import type { Scouting } from "../../lib/scouting";
import { loadScouting } from "../../lib/scoutingData";
import { statPlayers } from "../../lib/statLeaders";
import { loadSystem } from "../../lib/system";
import { weekContext } from "../../lib/weeks";

export const metadata: Metadata = { title: "Stats · Sofix" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
type Data = Awaited<ReturnType<typeof loadSorare>>;

const VIEWS = [
  { key: "", label: "Leaders" },
  { key: "gems", label: "Gems" },
  { key: "comebacks", label: "Comebacks" },
] as const;

/** Only what the scouting tiles draw of each player they show: his card (yours when you hold one), club crest, price and start chance. */
function faces(scouting: Scouting, data: Data): Record<string, Face> {
  const wanted = new Set([...scouting.gems, ...scouting.comebacks].map((p) => p.slug));
  const yours = new Map((data?.collection ?? []).map((card) => [card.player, card.pic]));
  const out: Record<string, Face> = {};
  for (const player of data?.market ?? []) {
    if (!wanted.has(player.slug)) continue;
    out[player.slug] = {
      name: player.name, pic: yours.get(player.slug) ?? player.pic ?? null, crest: player.crest, eur: player.eur,
      start: player.pStart ?? null, mine: yours.has(player.slug),
    };
  }
  return out;
}

/** Stat leaders: the LaLiga players who do the most of one action per 90 minutes, off the bench included, from the daily totals (backend/app/sorare/sheets.py). */
export default async function Stats({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const single = (key: string) => {
    const value = params[key];
    return typeof value === "string" ? value : undefined;
  };
  const view = VIEWS.find((v) => v.key === single("view"))?.key ?? "";
  const [data, { grid, meta }, system, totals, scouting] = await Promise.all([
    loadSorare(), loadGrid(), loadSystem(), view ? null : loadStatTotals(), view ? loadScouting() : null,
  ]);
  const week = weekContext(grid, data, new Date(), { w: single("w"), gw: single("gw") });
  const players = totals ? statPlayers(totals, data?.market ?? [], data?.collection ?? []) : [];

  return (
    <>
      <SiteNav meta={meta} system={system} week={week} />
      <main className="s5-main">
        <nav className="sk-views" aria-label="Stats views">
          {VIEWS.map((v) => (
            <Link key={v.key} href={v.key ? `/stats?view=${v.key}` : "/stats"} prefetch={false} aria-current={v.key === view ? "page" : undefined}>
              {v.label}
            </Link>
          ))}
        </nav>
        {view ? (
          scouting ? (
            <ScoutView view={view} scouting={scouting} faces={faces(scouting, data)} />
          ) : (
            <section className="s5-empty" role="status">
              <h1>{view === "gems" ? "Gems" : "Comebacks"}</h1>
              <p>They appear after the next score-timelines run.</p>
            </section>
          )
        ) : totals && players.length ? (
          <StatsView players={players} keys={totals.keys} initial={{ stat: single("stat"), spell: single("from"), mins: single("mins"), pos: single("pos") }} />
        ) : (
          <section className="s5-empty" role="status">
            <h1>Stat leaders</h1>
            <p>The stat sheets appear after the next refresh saves LaLiga games.</p>
          </section>
        )}
        {view ? null : <StatCharts initial={{ chart: single("chart"), window: single("cw") }} />}
      </main>
    </>
  );
}
