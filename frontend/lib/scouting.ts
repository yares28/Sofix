import { z } from "zod";

/**
 * The Stats page's scouting views (plans/score-timelines.md H and I; backend app/sorare/scouting.py, published R2-only by the
 * timelines job as `scouting`): LaLiga's cap gems and its regulars back from, or still in, a break of four or more club games.
 */
const Gem = z.object({
  slug: z.string(),
  pos: z.string(),
  /** His level as a starter, his L10 (what a cap counts) and the gap between them. */
  level: z.number(),
  cost: z.number(),
  gap: z.number(),
  starts: z.number(),
  /** His all-around points a 90 minutes, every minute counted (null when no timeline is kept). */
  per90: z.number().nullable().optional(),
  /** His cheapest listed in-season Limited card in euros (an estimate, `listed` false, when none is listed). */
  eur: z.number().optional(),
  listed: z.boolean().optional(),
  /** His last ten appearances, oldest first: "S" a start, "B" off the bench, with the score and minutes. */
  last: z.array(z.tuple([z.enum(["S", "B"]), z.number()]).rest(z.number())),
});
const Comeback = z.object({
  slug: z.string(),
  pos: z.string(),
  level: z.number(),
  missed: z.number(),
  out: z.string().nullable(),
  /** The day he played again; null while he is still out. */
  back: z.string().nullable(),
  since: z.array(z.number()),
  share: z.number().nullable(),
  /** His in-season card: the price after his last game before the break, today's and the change in %. */
  price: z.object({ before: z.number(), now: z.number(), change: z.number() }).optional(),
});
export const ScoutingSchema = z.object({
  at: z.string(),
  gems: z.array(Gem),
  comebacks: z.array(Comeback),
  record: z.object({
    gems: z.object({ edge: z.tuple([z.number(), z.number()]), every: z.tuple([z.number(), z.number()]).optional(), starts: z.number(), seasons: z.string() }),
    comebacks: z.object({
      level: z.tuple([z.number(), z.number()]), returns: z.number(), seasons: z.string(),
      /** The card's price at the return against before the break (mean, median %), and over the 60 days after a few good starts. */
      dip: z.tuple([z.number(), z.number()]).optional(), afterProof: z.number().optional(),
    }),
  }),
});
export type Scouting = z.infer<typeof ScoutingSchema>;
export type Gem = z.infer<typeof Gem>;
export type Comeback = z.infer<typeof Comeback>;

/** The player page's line: "Back 3 starts, 78% of his old level", "Out 5 games, 51 a start before", or his gem gap. */
export type ScoutLine = { text: string; view: "gems" | "comebacks" };
export function scoutLine(scouting: Scouting | null, slug: string): ScoutLine | null {
  const back = scouting?.comebacks.find((c) => c.slug === slug);
  if (back) {
    const starts = back.since.length;
    const text =
      back.back === null
        ? `Out ${back.missed} games, ${Math.round(back.level)} a start before`
        : starts && back.share !== null
          ? `Back ${starts} start${starts === 1 ? "" : "s"}, ${back.share}% of his old level`
          : `Back after ${back.missed} games out, no start yet`;
    return { text, view: "comebacks" };
  }
  const gem = scouting?.gems.find((g) => g.slug === slug);
  return gem ? { text: `Gem: ${Math.round(gem.level)} as a starter, L10 ${Math.round(gem.cost)}`, view: "gems" } : null;
}
