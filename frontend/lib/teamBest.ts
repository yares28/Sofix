import type { MarketPlayer, StartSource } from "./play";
import type { Club } from "./teamPage";
import type { XsAhead } from "./xsAheadGames";

/**
 * A club's best Sorare five for each of its games ahead (Team page): the goalkeeper, defender, midfielder and forward with the
 * highest Sofix xS if he starts (`xs_ahead`, so never weighed by his chance of starting), and the best outfield player left as
 * the extra; under each slot every other player who fits it. Each game names the start chance a source gave for it, beside the card; most games ahead have none yet.
 */

export type Slot = "GK" | "DEF" | "MID" | "FWD" | "EX";
export type Start = { p: number; source: StartSource };
export type BestPlayer = { slug: string; xs: number; start: Start | null };
export type BestSlot = { slot: Slot; pick: BestPlayer | null; alts: BestPlayer[] };
export type BestFixture = { kickoff: string; venue: "H" | "A"; opp: Club; bucket: number | null; europe: boolean };
export type BestGame = BestFixture & { competition: string; total: number; slots: BestSlot[] };
export type SquadPlayer = { slug: string; pos: string[] };
export type Starts = Record<string, { kickoff: string; p: number; source: StartSource }[]>;

/** A club plays one game in 36 hours at most: lists that disagree on a kick-off time (midnight until it is set) still name the same game. */
const SAME_GAME_MS = 36 * 3_600_000;

const near = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) <= SAME_GAME_MS;

/** Every start chance Sorare's market carries for these players: his first game this week, the week after and the week being played. */
export function startsOf(market: MarketPlayer[], slugs: Set<string>): Starts {
  const out: Starts = {};
  for (const m of market) {
    if (!slugs.has(m.slug)) continue;
    const games = [
      { kickoff: m.fixture?.kickoff, p: m.pStart, source: m.startSource },
      { kickoff: m.next?.fixture.kickoff, p: m.next?.pStart, source: m.next?.startSource },
      { kickoff: m.now?.fixture.kickoff, p: m.now?.pStart, source: m.now?.startSource },
    ].flatMap((g) => (g.kickoff && g.p !== undefined && g.source ? [{ kickoff: g.kickoff, p: g.p, source: g.source }] : []));
    if (games.length) out[m.slug] = games;
  }
  return out;
}

type Candidate = BestPlayer & { pos: string[] };

/** The five with the highest total: the best goalkeeper, then every defender-midfielder-forward trio among the top few of each, the extra filled from who is left. */
function pickFive(cands: Candidate[]): Record<Slot, Candidate | null> {
  const of = (pos: string, not: Set<string> = new Set()) => cands.filter((c) => c.pos.includes(pos) && !not.has(c.slug));
  const gk = of("GK")[0] ?? null;
  const used = new Set(gk ? [gk.slug] : []);
  const outfield = cands.filter((c) => !used.has(c.slug) && c.pos.some((p) => p !== "GK"));
  const top = (pos: string) => [null, ...of(pos, used).slice(0, 5)];
  let best: { total: number; picks: Record<Slot, Candidate | null> } | null = null;
  for (const d of top("DEF"))
    for (const m of top("MID"))
      for (const f of top("FWD")) {
        const trio = [d, m, f].filter((c): c is Candidate => c !== null);
        if (new Set(trio.map((c) => c.slug)).size !== trio.length) continue;
        const taken = new Set(trio.map((c) => c.slug));
        const ex = outfield.find((c) => !taken.has(c.slug)) ?? null;
        const total = [...trio, ex].reduce((sum, c) => sum + (c?.xs ?? 0), 0);
        if (!best || total > best.total) best = { total, picks: { GK: gk, DEF: d, MID: m, FWD: f, EX: ex } };
      }
  return best?.picks ?? { GK: gk, DEF: null, MID: null, FWD: null, EX: null };
}

/** Each fixture's best five, soonest first; a fixture none of the squad has an xS for is left out. */
export function bestFives(fixtures: BestFixture[], squad: SquadPlayer[], ahead: XsAhead, starts: Starts): BestGame[] {
  return [...fixtures]
    .sort((a, b) => a.kickoff.localeCompare(b.kickoff))
    .flatMap((fx) => {
      let competition = "";
      const cands: Candidate[] = squad
        .flatMap(({ slug, pos }) => {
          // His row for this game: the same kick-off and the same venue (a row of another club's game is not this one).
          const row = (ahead[slug] ?? []).find((r) => r[2] === fx.venue && near(r[0], fx.kickoff));
          if (!row) return [];
          competition ||= row[1];
          const said = (starts[slug] ?? []).find((s) => near(s.kickoff, fx.kickoff));
          return [{ slug, pos, xs: row[4], start: said ? { p: said.p, source: said.source } : null }];
        })
        .sort((a, b) => b.xs - a.xs);
      if (!cands.length) return [];
      const picks = pickFive(cands);
      const chosen = new Set(Object.values(picks).flatMap((c) => (c ? [c.slug] : [])));
      const strip = (c: Candidate): BestPlayer => ({ slug: c.slug, xs: c.xs, start: c.start });
      const slots = (Object.keys(picks) as Slot[]).map((slot) => {
        const fits = (c: Candidate) => (slot === "EX" ? c.pos.some((p) => p !== "GK") : c.pos.includes(slot));
        const pick = picks[slot];
        return { slot, pick: pick ? strip(pick) : null, alts: cands.filter((c) => fits(c) && !chosen.has(c.slug)).map(strip) };
      });
      return [{ ...fx, competition, total: slots.reduce((sum, s) => sum + (s.pick?.xs ?? 0), 0), slots }];
    });
}
