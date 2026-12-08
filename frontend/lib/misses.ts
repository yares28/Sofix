import { z } from "zod";

/**
 * Why xS missed (plans/score-timelines.md L; backend app/sorare/misses.py, published R2-only by the timelines job as `xs_misses`):
 * every game where a version's pre-lock xS was more than 10 points off, given the first cause that explains it.
 */
export const CAUSES = ["decisive", "flow", "role", "came-on", "subbed-off", "mistake", "unmade", "none"] as const;
export type Cause = (typeof CAUSES)[number];

export const CAUSE_NAME: Record<Cause, string> = {
  decisive: "A goal, assist or clean sheet",
  flow: "The scoreline ran away",
  role: "Played another role",
  "came-on": "Came on instead of starting",
  "subbed-off": "Off before the hour",
  mistake: "A costly mistake",
  unmade: "Decisive chance not taken",
  none: "No single cause",
};
/** One line under a cause's name: what in the game counts as it. */
export const CAUSE_RULE: Record<Cause, string> = {
  decisive: "His decisive level rose and xS was too low",
  flow: "His side lost or won by two goals or more",
  role: "He started away from his usual role",
  "came-on": "Sofix bet on a start; he came off the bench",
  "subbed-off": "Started, left before the 60th minute",
  mistake: "A red card, own goal or error to a goal",
  unmade: "A decisive chance over half, and nothing came",
  none: "None of these explain it",
};

const Example = z.object({
  slug: z.string(),
  name: z.string().nullish(),
  pic: z.string().nullish(),
  pos: z.string().nullish(),
  team: z.string().nullish(),
  teamCrest: z.string().nullish(),
  opponent: z.string().nullish(),
  opponentCrest: z.string().nullish(),
  kickoff: z.string().nullish(),
  xs: z.number(),
  score: z.number(),
  mins: z.number().nullish(),
  role: z.string().nullish(),
  usual: z.string().nullish(),
});
export type MissExample = z.infer<typeof Example>;
const Week = z.object({ week: z.number().nullish(), lock: z.string(), cases: z.number(), causes: z.record(z.string(), z.number()) });
export type MissWeek = z.infer<typeof Week>;
const Version = z.object({
  cases: z.number(),
  missed: z.number(),
  /** [misses, points they lost, how many had xS too high] */
  causes: z.record(z.string(), z.tuple([z.number(), z.number(), z.number()])),
  weeks: z.array(Week),
});
export const MissesSchema = z.object({
  limit: z.number(),
  versions: z.record(z.string(), Version),
  examples: z.record(z.string(), z.record(z.string(), z.array(Example))),
});
export type Misses = z.infer<typeof MissesSchema>;

export type CauseRow = { cause: Cause; misses: number; share: number; points: number; high: number };

/** A version's causes, most misses first; a cause with none left out. */
export function causeRows(version: Misses["versions"][string] | undefined): CauseRow[] {
  if (!version?.missed) return [];
  return CAUSES.flatMap((cause): CauseRow[] => {
    const tally = version.causes[cause];
    return tally && tally[0] ? [{ cause, misses: tally[0], share: tally[0] / version.missed, points: tally[1], high: tally[2] }] : [];
  }).sort((a, b) => b.misses - a.misses);
}

/** Each gameweek's share of its misses that one cause explains (null for a week with no miss), oldest first. */
export function weekShares(weeks: MissWeek[], cause: Cause): { week: MissWeek; share: number | null; missed: number }[] {
  return [...weeks].sort((a, b) => a.lock.localeCompare(b.lock)).map((week) => {
    const missed = Object.values(week.causes).reduce((a, b) => a + b, 0);
    return { week, missed, share: missed ? (week.causes[cause] ?? 0) / missed : null };
  });
}
