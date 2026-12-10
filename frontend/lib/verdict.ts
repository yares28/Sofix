import { z } from "zod";

/** Sofix's verdict on a player (block `verdicts`, backend/app/sorare/verdict.py; plans/score-timelines.md Feature J). */
export const LABELS = ["Gem", "Very good buy", "Good buy", "Maybe", "Sell"] as const;
export type Label = (typeof LABELS)[number];

const Row = z.tuple([z.enum(LABELS).nullable(), z.number(), z.number(), z.number(), z.number(), z.number(), z.number()]);
const Card = z.tuple([z.string().nullable(), z.string().nullable(), z.string().nullable(), z.string().nullable(), z.string()]);
export const VerdictsSchema = z.object({
  at: z.string(),
  cuts: z.array(z.number()),
  medians: z.record(z.string(), z.number()),
  players: z.record(z.string(), Row),
  cards: z.record(z.string(), Card),
});
export type Verdicts = z.infer<typeof VerdictsSchema>;
/** [day, median cents] of his current card's sales (block `card_prices:<letter>`, backend/app/jobs/price_history.py). */
export const PriceLineSchema = z.record(z.string(), z.array(z.tuple([z.string(), z.number()])));

export type Verdict = { label: Label | null; ratio: number; ppe: number; exp: number; xs: number; p: number; eur: number };
export type Listed = Verdict & { slug: string; name: string; club: string | null; crest: string | null; pic: string | null; pos: string };
export type Dot = { ppe: number; label: Label };
export type PricePoint = [day: string, euros: number];

const verdictOf = (row: z.infer<typeof Row>): Verdict => ({ label: row[0], ratio: row[1], ppe: row[2], exp: row[3], xs: row[4], p: row[5], eur: row[6] });
export const verdictFor = (block: Verdicts | null, slug: string): Verdict | null => (block?.players[slug] ? verdictOf(block.players[slug]) : null);

/** Every labelled player, the dialog's lists: best against his position first, and for Sell the dearest first. */
export function listed(block: Verdicts): Listed[] {
  return Object.entries(block.cards)
    .flatMap(([slug, [name, club, crest, pic, pos]]) => {
      const row = block.players[slug];
      return row && row[0] ? [{ ...verdictOf(row), slug, name: name ?? slug, club, crest, pic, pos }] : [];
    })
    .sort((a, b) => LABELS.indexOf(a.label!) - LABELS.indexOf(b.label!) || (a.label === "Sell" ? a.ratio - b.ratio : b.ratio - a.ratio));
}

/** His position's regulars on the strip, him left out (he is drawn as his card). */
export const dots = (block: Verdicts, pos: string, slug: string): Dot[] =>
  Object.entries(block.cards).flatMap(([s, card]) => {
    const label = block.players[s]?.[0];
    return card[4] === pos && s !== slug && label ? [{ ppe: block.players[s]![2], label: label === "Gem" ? "Very good buy" : label }] : [];
  });

/** The change over the last 30 days: the newest sale's median against the last one at least 30 days older; null without one. */
export function change(line: PricePoint[]): number | null {
  const last = line.at(-1);
  if (!last) return null;
  const cut = new Date(Date.parse(`${last[0]}T12:00:00Z`) - 30 * 86_400_000).toISOString().slice(0, 10);
  const before = [...line].reverse().find(([day]) => day <= cut);
  return before && before[1] > 0 ? Math.round((last[1] / before[1] - 1) * 100) : null;
}

export const POSITIONS: Record<string, [one: string, many: string]> = {
  GK: ["goalkeeper", "goalkeepers"], DEF: ["defender", "defenders"], MID: ["midfielder", "midfielders"], FWD: ["forward", "forwards"],
};
