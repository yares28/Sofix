import { z } from "zod";
import { cache } from "./cache";
import { published, readModel } from "./db";
import { SORARE_TAG } from "./play";
import type { BestGame } from "./teamBest";

/** One unusual fact: the big figure, the words after it and how rare it is (lower is rarer); `at`/`home` keep it to one venue. */
const FactSchema = z.object({
  f: z.string(),
  t: z.string(),
  w: z.number(),
  at: z.enum(["H", "A"]).optional(),
  home: z.string().optional(),
  k: z.string().optional(),
  uses: z.record(z.string(), z.string()).optional(),
});
const CellSchema = z.object({ pos: z.enum(["GK", "DEF", "MID", "FWD"]), v: z.number(), u: z.number(), n: z.number(), d: z.number().optional() });
const VsSchema = z.object({ slug: z.string(), name: z.string(), v: z.number(), n: z.number(), u: z.number(), w: z.number() });

/** The `match_insights` block (backend/app/jobs/match_insights.py), rebuilt each morning after the day's games. */
export const MatchInsightsSchema = z.object({
  builtAt: z.string(),
  since: z.string(),
  names: z.record(z.string(), z.string()),
  clubs: z.record(z.string(), z.array(FactSchema)),
  pairs: z.record(z.string(), z.array(FactSchema)),
  strips: z.record(z.string(), z.array(CellSchema)),
  players: z.record(z.string(), z.record(z.string(), z.array(VsSchema))),
});
export type MatchInsights = z.infer<typeof MatchInsightsSchema>;
type Fact = z.infer<typeof FactSchema>;
export type InsightFact = { f: string; t: string };
export type InsightCell = z.infer<typeof CellSchema>;
/** What one game's Best five shows: each column only when it has something, the strip only when a position is steady. */
export type GameInsights = {
  mine: InsightFact[];
  both: InsightFact[];
  them: InsightFact[];
  strip: { since: string; cells: InsightCell[] } | null;
  vs: Record<string, { v: number; n: number; u: number }>;
};

/** A Best five game with its slice of the insights (null until the block is published). */
export type InsightGame = BestGame & { insights: GameInsights | null };

/** Every LaLiga club's facts in one block, null until the games run has published it (and in the end-to-end mock). */
export async function loadMatchInsights(): Promise<MatchInsights | null> {
  if (!published()) return null;
  const read = cache(async () => {
    const row = await readModel<unknown>("match_insights");
    if (!row) return null;
    const parsed = MatchInsightsSchema.safeParse(row.payload);
    if (!parsed.success) console.error(`[match insights] do not match their schema at ${parsed.error.issues[0]?.path.join(".")}`);
    return parsed.success ? parsed.data : null;
  }, ["match-insights-v1"], { tags: [SORARE_TAG], revalidate: 3600 });
  try {
    return await read();
  } catch (error) {
    console.error(`[match insights] could not be read: ${error instanceof Error ? error.message : "unknown"}`);
    return null;
  }
}

const plain = ({ f, t }: { f: string; t: string }): InsightFact => ({ f, t });
const byWeight = (a: { w: number }, b: { w: number }) => a.w - b.w;

/**
 * One game's slice for `club` against `opp`: the club's facts that hold at this venue, the pair's, the opponent's, the players
 * far off their usual against the other club (those in the five go on their card, the rest become facts) and the position strip.
 * A European game keeps the club's own column alone.
 */
export function insightsFor(
  block: MatchInsights,
  game: { club: string; opp: string; home: boolean; europe: boolean; five: string[] },
): GameInsights {
  const { club, opp, home, europe } = game;
  const name = (code: string) => block.names[code] ?? code;
  const pair = europe ? [] : (block.pairs[[club, opp].sort().join("-")] ?? []).filter((f) => !f.home || (f.home === club) === home);
  // a figure the pair already sets against the other club is not said again in that club's own column
  const own = (code: string, atHome: boolean) => {
    const used = new Set(pair.map((f) => f.uses?.[code]));
    return (block.clubs[code] ?? []).filter((f: Fact) => (!f.at || (f.at === "H") === atHome) && !(f.k && used.has(f.k)));
  };
  const against = (code: string, other: string, otherName: string) =>
    (block.players[code]?.[other] ?? []).map((p) => ({
      ...p,
      f: String(Math.round(p.v)),
      t: `Sorare points a start for ${p.name} against ${otherName}, ${p.n} ${p.n === 1 ? "start" : "starts"} (usual ${Math.round(p.u)})`,
    }));
  const five = new Set(game.five);
  const mineVs = europe ? [] : against(club, opp, name(opp));
  return {
    mine: [...own(club, home), ...mineVs.filter((p) => !five.has(p.slug))].sort(byWeight).map(plain),
    both: pair.map(plain),
    them: europe ? [] : [...own(opp, !home), ...against(opp, club, name(club))].sort(byWeight).map(plain),
    strip: !europe && block.strips[opp] ? { since: block.since, cells: block.strips[opp] } : null,
    vs: Object.fromEntries(mineVs.filter((p) => five.has(p.slug)).map((p) => [p.slug, { v: p.v, n: p.n, u: p.u }])),
  };
}
