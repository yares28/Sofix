import type { ReactNode } from "react";
import MissionsAudit from "./MissionsAudit";
import type { MissionOutcome } from "../../lib/missionOutcomes";
import MatchAudit from "./MatchAudit";
import XsAudit from "./XsAudit";
import RewardsAudit from "./RewardsAudit";
import LineupsAudit from "./LineupsAudit";
import StrategiesAudit from "./StrategiesAudit";
import StrategyViews from "./StrategyViews";
import { freshLabel } from "../../lib/fresh";
import type { Audit } from "../../lib/audit";
import StartsAudit from "./StartsAudit";
import { selection } from "../../lib/startsBoard";
import type { LeagueAudit as League } from "../../lib/leagueAudit";
import LeagueAudit, { StartsCheck } from "./LeagueAudit";
import XscoreModel from "./XscoreModel";
import type { SavedWeek } from "../../lib/myWeeks";
import PlayerScores from "./PlayerScores";
import type { PlayerScoreWeek } from "../../lib/audit";
import type { Misses } from "../../lib/misses";

export type AuditShow = "xscore" | "starts" | "lineups" | "strategies" | "rewards" | "missions";

export default function AuditView({
  data,
  now,
  league,
  show = "xscore",
  season = [],
  saved = [],
  pics = {},
  playerWeek = null,
  playerWeekNumber = null,
  playerWeeks = [],
  startParams = {},
  plansHref,
  missionOutcomes,
  yourSeason = null,
  misses = null,
}: {
  data: Audit | null;
  now: Date;
  league: League | null;
  show?: AuditShow;
  /** The season's finished Sorare gameweeks, for what you won (Rewards). */
  season?: { slug: string; number: number }[];
  saved?: SavedWeek[];
  /** Sorare's card art by card slug: your collection and the cards of your saved lineups. */
  pics?: Record<string, string>;
  playerWeek?: PlayerScoreWeek | null;
  playerWeekNumber?: number | null;
  playerWeeks?: PlayerScoreWeek[];
  startParams?: Record<string, string | undefined>;
  plansHref?: string;
  missionOutcomes?: MissionOutcome[];
  /** Rewards: your season card, under what you won (owner, 2 Nov 2026: moved here from the Recap). */
  yourSeason?: ReactNode;
  /** Audit · xS: why each saved xS missed (`xs_misses`). */
  misses?: Misses | null;
}) {
  if (!data) {
    return (
      <>
        {show === "strategies" ? <StrategyViews plansHref={plansHref ?? "/audit/strategies?view=plans"} /> : null}
        <section className="au-w au-empty" role="status">
          <h1>{show === "strategies" ? "Strategies" : "Audit"}</h1>
          <p>The audit appears after the next refresh.</p>
        </section>
      </>
    );
  }
  const updated = data.generatedAt ? <p className="au-fresh">Updated {freshLabel(data.generatedAt, now)}</p> : null;
  if (show === "xscore") {
    return (
      <>
        <XsAudit versions={data.versions ?? {}} fallback={data.versus} updated={updated} misses={misses} />
        <XscoreModel live={data.xscore.models} />
        {league ? <LeagueAudit data={league} /> : null}
        <MatchAudit data={data.matches} />
        <PlayerScores week={playerWeek} number={playerWeekNumber} weeks={playerWeeks} />
      </>
    );
  }
  if (show === "missions") {
    return (
      <>
        <header className="au-top">
          <h1>Missions</h1>
        </header>
        <MissionsAudit missions={data.missions} outcomes={missionOutcomes} initialFilters={new URLSearchParams(Object.entries(startParams).flatMap(([key, value]) => ["mr", "ms", "mp", "mt", "me", "mw"].includes(key) && value ? [[key, value]] : [])).toString()} />
      </>
    );
  }
  if (show === "lineups") return <LineupsAudit lineups={data.lineups} saved={saved} updated={updated} weeks={data.strategies.weeks} pics={pics} />;
  if (show === "strategies") return <StrategiesAudit strategies={data.strategies} pics={pics} updated={updated} selected={startParams?.resultsGw} sort={startParams?.rankBy} plansHref={plansHref} />;
  if (show === "rewards") {
    return (
      <>
        <header className="au-top">
          <h1>Rewards</h1>
          <p>The essence the plans expected over the season, against what was really won.</p>
          {updated}
        </header>
        <RewardsAudit rewards={data.rewards} floor={data.floor} season={season} saved={saved} frozen={data.frozenPlans} yourSeason={yourSeason} />
      </>
    );
  }
  return <StartsAudit board={data.startsBoard ?? null} updated={data.generatedAt ? `Updated ${freshLabel(data.generatedAt, now)}` : ""} initial={selection(startParams)} history={league ? <StartsCheck data={league} /> : undefined} />;
}
