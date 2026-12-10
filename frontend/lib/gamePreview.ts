import { z } from "zod";

/**
 * The game dialog (plans/score-timelines.md Feature M). The people come from block `game_previews` (backend/app/sorare/game_preview.py);
 * the minute-by-minute chances and the likeliest scores from the board's expected goals, each side's goals spread evenly over the 90
 * minutes (a Poisson count up to each minute). The minute-by-minute goal model failed its test (B), so this is the plain reading.
 */
const Person = z.object({ slug: z.string(), name: z.string(), pic: z.string().nullable().optional() });
const Side = z.object({
  suits: z.array(Person.extend({ role: z.string().nullable().optional(), xs: z.number() })),
  pen: Person.extend({ pens: z.number(), scored: z.number() }).nullable(),
  early: z.array(Person.extend({ off: z.number(), of: z.number(), starts: z.number() })),
});
export const GamePreviewsSchema = z.object({
  at: z.string(),
  games: z.record(z.string(), z.object({ kickoff: z.string(), sides: z.record(z.string(), Side) })),
});
export type GamePreviews = z.infer<typeof GamePreviewsSchema>;
export type PreviewSide = z.infer<typeof Side>;

const poisson = (mu: number, max = 12): number[] => {
  const out = [Math.exp(-mu)];
  for (let k = 1; k <= max; k++) out.push((out[k - 1]! * mu) / k);
  return out;
};

/** [home ahead, level, away ahead] at each minute 0..90. */
export function curve(home: number, away: number): [number, number, number][] {
  return Array.from({ length: 91 }, (_, t) => {
    const h = poisson((home * t) / 90), a = poisson((away * t) / 90);
    let ahead = 0, level = 0;
    h.forEach((ph, i) => a.forEach((pa, j) => { if (i > j) ahead += ph * pa; else if (i === j) level += ph * pa; }));
    return [ahead, level, Math.max(0, 1 - ahead - level)];
  });
}

/** Minutes each state is expected to last: the sum of its chance over the 90 minutes. */
export const minutes = (c: [number, number, number][]): [number, number, number] =>
  c.slice(0, 90).reduce<[number, number, number]>((s, x) => [s[0] + x[0], s[1] + x[1], s[2] + x[2]], [0, 0, 0]);

/** The likeliest final scores, as "home-away" with their chance. */
export function likeliest(home: number, away: number, n = 6): { score: string; p: number }[] {
  const h = poisson(home, 6), a = poisson(away, 6);
  return h.flatMap((ph, i) => a.map((pa, j) => ({ score: `${i}–${j}`, p: ph * pa }))).sort((x, y) => y.p - x.p).slice(0, n);
}

/** Players who usually go off at about the same minute share one marker. */
export function offGroups(early: PreviewSide["early"], span = 2): PreviewSide["early"][] {
  const groups: PreviewSide["early"][] = [];
  for (const p of [...early].sort((x, y) => x.off - y.off)) {
    const last = groups.at(-1);
    if (last && p.off - last[0]!.off <= span) last.push(p);
    else groups.push([p]);
  }
  return groups;
}

/**
 * Rows for the markers, in minute order, each a label ending at its line (`right`). A label that would touch an earlier one goes one
 * row past it, so a line only ever crosses rows whose labels end before it: nothing overlaps and no line runs through a name.
 */
export function offLanes(boxes: { left: number; right: number }[], gap = 10): number[] {
  return boxes.reduce<number[]>((lanes, box, i) => {
    const under = boxes.slice(0, i).flatMap((b, j) => (b.right + gap > box.left ? [lanes[j]!] : []));
    return [...lanes, under.length ? Math.max(...under) + 1 : 0];
  }, []);
}
