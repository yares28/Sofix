import type { ArcadeCard, ArcadeGame, DecisiveGame } from "./arcade";

/**
 * Arcade planner (plans/set.md, steps 3 to 6). Pure: the page hands it what Sorare and Sofix said, it never reads anything.
 *
 * A card's score in a game = (his chance to start × his score if he starts + his chance to come on × his score as a substitute) ×
 * Sorare's bonus. Each number comes from the best-ranked source that has one (lib/arcadeRecords.ts, owner 20 Nov 2026), down to his own
 * record; a card no source knows anything about is left out, never counted as starting (plans/arcade-trust.md §4). Sorare adds its
 * bonuses (read 21 Oct: a captain with a 2% club bonus showed 1.52), so the bonus is 1 + edition + club + captain.
 */

/** The side a card plays for in a game: its club's, else its national team's, else null (not his game). */
export function sideIn(card: Pick<ArcadeCard, "teamSlug" | "nation">, game: Pick<ArcadeGame, "home" | "away">): string | null {
  const sides = [game.home?.slug, game.away?.slug];
  return card.teamSlug && sides.includes(card.teamSlug) ? card.teamSlug : card.nation && sides.includes(card.nation) ? card.nation : null;
}

export type StartSource = "sorare" | "futbolfantasy" | "sofix" | "record";
export type Outlook = {
  /** This game's official eleven, distinct from a forecast that happens to be 100%. */
  confirmed?: boolean;
  card: ArcadeCard;
  game: ArcadeGame;
  /** His score if he plays, and whose number it is; null when Sorare has no projection and he has no game to average. */
  score: number | null;
  /** Decisive probability conditional on starting, for this exact fixture. */
  decisive?: number | null;
  /** The fixture's expected decisive contribution as published, separately from conditional mission odds. */
  xd?: number | null;
  scoreSource: "sofix" | "sorare" | "form" | null;
  /** Sofix v3's whole model for this game, when Sofix's score is the one used: [decisive chance, normal score, decisive score, their
   * spreads]. The odds draw his start from it; the chip shows v3's number. */
  shape?: [number, number, number, number, number];
  /** His chance to start, 0 to 1, and whose; null when no source has one (he is then left out). */
  start: number | null;
  /** His chance to come on from the bench (not to start and still play), and his score when he does. */
  on?: number;
  benchScore?: number | null;
  /** What the start source said before its competition's calibration corrected it (step 9); absent when uncorrected. */
  startSaid?: number;
  /** Out injured for this game (Sorare's word, until his return date). */
  injured?: boolean;
  /** His record holds fewer than five games. */
  short?: boolean;
  startSource: StartSource | null;
  startUrl?: string | null;
  /** His last scores in games he played (minutes > 0), newest first. */
  past: number[];
  /** Edition plus club bonus, added: 0.09 for a +5% edition and a +4% club. Club null when it was not read. */
  bonus: number;
  club: number | null;
};

export const SLOTS = ["GK", "DEF", "MID", "FWD", "EXTRA"] as const;
export type Slot = (typeof SLOTS)[number];
const FITS: Record<Slot, string[]> = { GK: ["Goalkeeper"], DEF: ["Defender"], MID: ["Midfielder"], FWD: ["Forward"], EXTRA: ["Defender", "Midfielder", "Forward"] };
export const fits = (card: Pick<ArcadeCard, "positions">, slot: Slot) => card.positions.some((p) => FITS[slot].includes(p));

export type LineupPick = { slot: Slot; outlook: Outlook; captain: boolean };
export type Lineup = {
  picks: LineupPick[];
  /** Expected total, and Sorare's total sorted low to high over the simulated games (chanceOf reads it). */
  expected: number;
  totals: number[];
  /** When the last of its games kicks off, and when it settles (Sorare counts a score 5 minutes after the game ends). */
  first: string;
  last: string;
};

/** Sorare's multiplier for one card: 1 + its bonuses, plus the captain's when it is captain. */
export const multiplier = (o: Pick<Outlook, "bonus">, captain = false, captainBonus = 0) => 1 + o.bonus + (captain ? captainBonus : 0);

/** His expected points before bonuses: his start chance × his start score + his come-on chance × his bench score. */
const expectedOf = (o: Outlook): number | null =>
  o.score === null || o.start === null ? null : o.score * o.start + (o.on ?? 0) * (o.benchScore ?? 0);

/** His expected score with Sorare's bonus; null (left out) when no source gives him a start chance or a score. */
export function predicted(o: Outlook, captain = false, captainBonus = 0): number | null {
  const base = expectedOf(o);
  return base === null ? null : base * multiplier(o, captain, captainBonus);
}

/** A start chance worth trusting for the captaincy: any source's own number, or a record of 80% or more (plans/arcade-trust.md §4). */
export const trusted = (o: Pick<Outlook, "start" | "startSource">) => o.start !== null && (o.startSource !== "record" || o.start >= 0.8);

/**
 * When no full five can be built from the games picked (owner, 10 Nov 2026): each slot in turn takes the best card that fits, likely
 * starters first and each player once; a slot no card fits stays empty (null). Nothing is simulated: it cannot be entered as it is.
 */
export function partialFive(outlooks: Outlook[]): { slot: Slot; outlook: Outlook | null }[] {
  const ranked = outlooks.filter((o) => predicted(o) !== null).sort((a, b) => Number(likely(b)) - Number(likely(a)) || predicted(b)! - predicted(a)!);
  const used = new Set<string>();
  return SLOTS.map((slot) => {
    const o = ranked.find((c) => !used.has(c.card.player) && fits(c.card, slot)) ?? null;
    if (o) used.add(o.card.player);
    return { slot, outlook: o };
  });
}

/** Sofix v3's number for a card (the app's default since 24 Nov 2026): his most likely score if he starts, his decisive one from a 75%
 * chance (sofix_v1.V3_SWITCH); null without v3's model, so a card then keeps v1's. */
export const v3Number = (o: Pick<Outlook, "shape">): number | null => (o.shape ? (o.shape[0] >= 0.75 ? o.shape[2] : o.shape[1]) : null);

/** What a card shows (owner, 10 Nov 2026): his projection × start chance, no bonus; the bonus is printed apart by bonusPercent. */
export const baseScore = (o: Outlook): number | null => expectedOf(o);

/** Edition, club and captain bonuses added, as "+59%"; null when there is none. */
export function bonusPercent(o: Pick<Outlook, "bonus">, captain = false, captainBonus = 0): string | null {
  const percent = Math.round((multiplier(o, captain, captainBonus) - 1) * 100);
  return percent > 0 ? `+${percent}%` : null;
}

const quantile = (sorted: number[], q: number) => {
  const at = (sorted.length - 1) * q;
  const lo = Math.floor(at);
  return sorted[lo]! + (sorted[Math.min(lo + 1, sorted.length - 1)]! - sorted[lo]!) * (at - lo);
};

/** Where he lands 6 games in 10 when he plays: the 20th to 80th percentile of his own played games, with Sorare's bonus. Null under 3 games. */
export function likelyRange(o: Outlook, captain = false, captainBonus = 0): [number, number] | null {
  if (o.past.length < 3) return null;
  const sorted = [...o.past].sort((a, b) => a - b);
  const m = multiplier(o, captain, captainBonus);
  return [quantile(sorted, 0.2) * m, quantile(sorted, 0.8) * m];
}

/** A fixed-seed generator, so the same cards always give the same chance. */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const RUNS = 2000;

/**
 * How much two starters of the same side in one game score together: the correlation of each one's score against his own usual,
 * measured on 9,341 starts in 449 LaLiga 2025/26 games (Sorare's own scores): 0.09 (95% 0.07 to 0.11). Opponents: −0.08, left out.
 */
export const TEAMMATES = 0.09;

/** The standard normal's cumulative chance (Abramowitz and Stegun 7.1.26, error under 1.5e-7). */
export function phi(x: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x * x) / 2);
  return x >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

/** Stable streams keep the same player's game and the same team's day identical in every candidate lineup. */
function seedOf(text: string, seed: number): number {
  for (let i = 0; i < text.length; i++) seed = Math.imul(seed ^ text.charCodeAt(i), 16777619);
  return seed >>> 0;
}

/** One simulation context per plan/build: sample each card once, then price every candidate and insurance batch on those same games. */
export function simulation(captainBonus: number, runs = RUNS, seed = 7, link = TEAMMATES) {
  const sides = new Map<string, number[]>();
  const cards = new Map<Outlook, number[]>();
  const normal = (next: () => number) => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  const samples = (o: Outlook) => {
    const known = cards.get(o);
    if (known) return known;
    // Teammates move together: the side he plays for in this game (his club, or his national team).
    const side = `${o.game.id}|${sideIn(o.card, o.game) ?? o.card.player}`;
    let day = sides.get(side);
    if (!day) {
      const next = random(seedOf(side, seed));
      day = Array.from({ length: runs }, () => normal(next));
      sides.set(side, day);
    }
    const next = random(seedOf(`${o.game.id}|${o.card.player}|player`, seed));
    const mean = o.past.length ? o.past.reduce((a, b) => a + b, 0) / o.past.length : 0;
    const scale = o.score !== null && mean > 0 ? o.score / mean : 1;
    const past = o.past.length >= 3 ? o.past.map((v) => v * scale).sort((a, b) => a - b) : null;
    const values = Array.from({ length: runs }, (_, r) => {
      // He starts, comes on or stays out, by his chances; a substitute scores around his bench score.
      const u = next(), start = o.start ?? 0;
      const z = Math.sqrt(link) * day![r]! + Math.sqrt(1 - link) * normal(next);
      if (u < start) {
        // Sofix v3's model (24 Nov 2026): his normal or his decisive game at its chance, each with its own spread, Sorare's 0 to 100.
        if (o.shape) {
          const [p, plain, dec, sdPlain, sdDec] = o.shape;
          const big = next() < p;
          return Math.min(100, Math.max(0, big ? dec + sdDec * z : plain + sdPlain * z));
        }
        return past ? past[Math.min(past.length - 1, Math.floor(phi(z) * past.length))]! : Math.max(0, (o.score ?? 0) * (1 + 0.33 * z));
      }
      return u < start + (o.on ?? 0) ? Math.max(0, (o.benchScore ?? 0) * (1 + 0.33 * z)) : 0;
    });
    cards.set(o, values);
    return values;
  };
  return (picks: { outlook: Outlook; captain: boolean }[]) => {
    const draws = new Array<number>(runs).fill(0);
    for (const p of picks) {
      const values = samples(p.outlook), m = multiplier(p.outlook, p.captain, captainBonus);
      for (let r = 0; r < runs; r++) draws[r]! += values[r]! * m;
    }
    return draws;
  };
}

/** Sorted simulated totals; the common sample streams preserve teammate correlation and source start chances. */
export function simulate(picks: { outlook: Outlook; captain: boolean }[], captainBonus: number, runs = RUNS, seed = 7, link = TEAMMATES): number[] {
  return simulation(captainBonus, runs, seed, link)(picks).sort((a, b) => a - b);
}

/** Chance one of the first k insurance lineups clears, sharing every player's game and teammates' day. */
export function batchChances(lineups: Lineup[], target: number, draw: ReturnType<typeof simulation>): number[] {
  const cleared: boolean[] = [];
  return lineups.map((lineup) => {
    const totals = draw(lineup.picks);
    for (let r = 0; r < totals.length; r++) cleared[r] = !!cleared[r] || totals[r]! >= target;
    return cleared.filter(Boolean).length / totals.length;
  });
}

/** The share of simulated games at or over the target. */
export function chanceOf(totals: number[], target: number): number {
  if (!totals.length) return 0;
  let lo = 0, hi = totals.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (totals[mid]! < target) lo = mid + 1;
    else hi = mid;
  }
  return (totals.length - lo) / totals.length;
}

const POOL = 6; // best cards per slot tried
const SHORTLIST = 60; // lineups simulated

/**
 * The lineup with the best chance to reach the target (points above it earn nothing): GK, DEF, MID, FWD and one more outfield card, one
 * card per player, from the outlooks given. Only cards Sofix can score are used. Null when a slot cannot be filled.
 */
export type LineupSearchCache = Map<string, Map<number, Lineup | null>>;
export function bestLineup(outlooks: Outlook[], target: number, captainBonus: number, runs = RUNS, shortlist = SHORTLIST, draw = simulation(captainBonus, runs), cache?: LineupSearchCache, targets = [target]): Lineup | null {
  const key = cache ? outlooks.map((o) => `${o.card.slug}|${o.game.id}`).sort().join(";") : "";
  const cached = cache?.get(key);
  if (cached?.has(target)) return cached.get(target)!;
  // One outlook per player: his best card for his earliest game among those given.
  const byPlayer = new Map<string, Outlook>();
  for (const o of [...outlooks].sort((a, b) => a.card.slug.localeCompare(b.card.slug) || a.game.kickoff.localeCompare(b.game.kickoff) || a.game.id.localeCompare(b.game.id))) {
    const value = predicted(o);
    if (value === null) continue;
    const held = byPlayer.get(o.card.player);
    if (!held || value > (predicted(held) ?? -1)) byPlayer.set(o.card.player, o);
  }
  const usable = [...byPlayer.values()].sort((a, b) => predicted(b)! - predicted(a)!);
  // A slot takes only likely starters while it has one (owner, 29 Oct: "dumb to play a player that is unlikely to even play").
  const pool = (slot: Slot) => {
    const fit = usable.filter((o) => fits(o.card, slot));
    const sure = fit.filter(likely);
    return (sure.length ? sure : fit).slice(0, slot === "EXTRA" ? POOL + 4 : POOL);
  };
  const pools = SLOTS.map(pool);
  if (pools.some((p) => !p.length)) return null;

  const means = new Map(usable.map((o) => [o, predicted(o)!]));
  const gains = new Map(usable.map((o) => [o, predicted(o, true, captainBonus)! - predicted(o)!]));
  const remaining = new Array<number>(SLOTS.length + 1).fill(0);
  const remainingGain = [...remaining];
  for (let i = SLOTS.length - 1; i >= 0; i--) {
    remaining[i] = remaining[i + 1]! + Math.max(...pools[i]!.map((o) => means.get(o)!));
    remainingGain[i] = Math.max(remainingGain[i + 1]!, ...pools[i]!.map((o) => gains.get(o)!));
  }
  const combos: { picks: Outlook[]; expected: number }[] = [];
  const walk = (slot: number, chosen: Outlook[], mean: number, gain: number) => {
    // An optimistic bound ignores position collisions. Once even that cannot enter the shortlist, no descendant can.
    if (combos.length >= shortlist && mean + remaining[slot]! + Math.max(gain, remainingGain[slot]!) <= combos.at(-1)!.expected) return;
    if (slot === SLOTS.length) {
      combos.push({ picks: [...chosen], expected: mean + gain });
      combos.sort((a, b) => b.expected - a.expected);
      if (combos.length > shortlist) combos.pop();
      return;
    }
    for (const o of pools[slot]!) if (!chosen.some((c) => c.card.player === o.card.player)) walk(slot + 1, [...chosen, o], mean + means.get(o)!, Math.max(gain, gains.get(o)!));
  };
  walk(0, [], 0, 0);
  if (!combos.length) return null;

  type Candidate = { picks: LineupPick[]; totals: number[]; expected: number; chance: number };
  const bestAt = new Map<number, Candidate>();
  const aims = [...new Set([target, ...targets])];
  for (const combo of combos.slice(0, shortlist)) {
    // The captain worth trying: the two who add the most, among cards with a trusted start % while any has one (owner, 29 Oct and 20 Nov).
    const known = combo.picks.some(trusted);
    const gains = combo.picks.map((o, i) => ({ i, gain: predicted(o, true, captainBonus)! - predicted(o)! })).filter(({ i }) => !known || trusted(combo.picks[i]!)).sort((a, b) => b.gain - a.gain).slice(0, 2);
    for (const { i } of gains) {
      const picks = combo.picks.map((outlook, j) => ({ slot: SLOTS[j]!, outlook, captain: i === j }));
      const totals = draw(picks);
      const expected = picks.reduce((sum, p) => sum + predicted(p.outlook, p.captain, captainBonus)!, 0);
      for (const aim of aims) {
        let hits = 0;
        for (const total of totals) if (total >= aim) hits++;
        const chance = hits / totals.length, best = bestAt.get(aim);
        if (!best || chance > best.chance + 1e-9 || (Math.abs(chance - best.chance) < 1e-9 && expected > best.expected)) bestAt.set(aim, { picks, totals, expected, chance });
      }
    }
  }
  const result = new Map<number, Lineup | null>();
  for (const aim of aims) {
    const best = bestAt.get(aim);
    if (!best) { result.set(aim, null); continue; }
    const kickoffs = best.picks.map((p) => p.outlook.game.kickoff).sort();
    result.set(aim, { picks: best.picks, expected: best.expected, totals: best.totals.sort((a, b) => a - b), first: kickoffs[0]!, last: kickoffs.at(-1)! });
  }
  cache?.set(key, result);
  return result.get(target) ?? null;
}

/**
 * A card worth a slot: one at least MIN_START to start. Below it he is likely on the bench or out, so a slot takes him only when no
 * likely starter can fill it; a card read at 0% (benched in the announced lineup) drops out the same way and the next one of his
 * position takes his place. A card with no start chance from any source is not counted at all (predicted is null).
 */
export const MIN_START = 0.5;
export const likely = (o: Pick<Outlook, "start">) => o.start !== null && o.start >= MIN_START;

/** A game ends about 115 minutes after kick-off, and Sorare counts the score 5 minutes later. */
export const SETTLES_AFTER_MS = 120 * 60_000;
export const settlesAt = (lineup: Pick<Lineup, "last">) => new Date(Date.parse(lineup.last) + SETTLES_AFTER_MS).toISOString();

/** The Madrid date of a kick-off ("2026-10-24"): a day runs until its last game, and none of the set's leagues plays past midnight. */
export const madridDate = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Europe/Madrid" });

/**
 * A time as the page says it, in Madrid: "20:30" today, "Sat 20:30" within six days, "Fri 20 Nov 20:30" beyond, so one weekday never
 * stands for two dates (9 Nov 2026: the chain said "Fri 20:30" for Fri 20 Nov and Fri 27 Nov).
 */
export function whenLabel(ms: number, now: number): string {
  const at = new Date(ms);
  const time = at.toLocaleTimeString("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit" });
  const days = Math.round((Date.parse(madridDate(at.toISOString())) - Date.parse(madridDate(new Date(now).toISOString()))) / 86_400_000);
  if (days === 0) return time;
  const day = at.toLocaleDateString("en-GB", Math.abs(days) <= 6 ? { timeZone: "Europe/Madrid", weekday: "short" } : { timeZone: "Europe/Madrid", weekday: "short", day: "numeric", month: "short" });
  return `${day} ${time}`;
}

/** A step: its target, lives left, whether its reward is big, and the cash (€) it pays each time it is cleared. */
export type StepInfo = { number: number; target: number; lives: number; big: boolean; cash?: number };
/** The cash in a step's rewards, from Sorare's own labels ("€1,000", "€100"); essence, gems and cards are not cash. */
export const cashOf = (rewards: string[]) => rewards.reduce((sum, r) => sum + (/^€[\d,.]+$/.test(r) ? Number(r.slice(1).replace(/,/g, "")) : 0), 0);
export type Planned = {
  lineup: Lineup;
  /** The step it is aimed at, and its chance there. */
  step: number;
  chance: number;
  settles: string;
  /** An earlier lineup that may clear the step after this one has locked: if it does, this one is lost. */
  lostIf: number | null;
  /** An earlier lineup whose miss this one retries (same step) and whose clear moves it on. */
  after: number | null;
};

/** A step's big reward: 30 gems or more, or money (owner: hold the last life of those unless today is the best chance left). */
export const bigReward = (rewards: string[]) => rewards.some((r) => r.startsWith("€") || r.startsWith("$") || (/^([\d,]+) gems$/.test(r) && Number(r.replace(/\D/g, "")) >= 30));

/**
 * "Pick a day": up to the lives left, lineups from the day's games, no card in two, in the order they settle. Each is aimed at the step it
 * will be on: the next step after each earlier lineup that is more likely than not to clear and settles before this one's first game
 * (a waiting lineup moves on only while none of its cards has played); one that locks first is marked lost if that earlier one clears.
 */
export function planDay(outlooks: Outlook[], steps: StepInfo[], current: number, captainBonus: number, busy: Set<string> = new Set()): Planned[] {
  const stepOf = (n: number) => steps.find((s) => s.number === n) ?? steps.at(-1)!;
  const lives = Math.min(4, stepOf(current).lives);
  const used = new Set(busy);
  const free = () => outlooks.filter((o) => !used.has(o.card.slug));
  const built: Lineup[] = [];
  for (let i = 0; i < lives; i++) {
    const lineup = bestLineup(free(), stepOf(current).target, captainBonus);
    if (!lineup) break;
    built.push(lineup);
    lineup.picks.forEach((p) => used.add(p.outlook.card.slug));
  }
  built.sort((a, b) => a.last.localeCompare(b.last) || a.first.localeCompare(b.first));

  const plan: Planned[] = [];
  for (const [k, original] of built.entries()) {
    let step = current;
    let lostIf: number | null = null;
    for (const [j, earlier] of plan.entries()) {
      if (earlier.step !== step) continue;
      if (Date.parse(earlier.settles) > Date.parse(original.first)) lostIf ??= j; // locked before it settles: lost if it clears
      else if (earlier.chance >= 0.5) step = Math.min(step + 1, steps.at(-1)!.number);
    }
    // The last earlier lineup on the same step: if it misses, this one is the retry.
    const sameStep = plan.flatMap((p, j) => (p.step === step ? [j] : []));
    const after = sameStep.length ? sameStep.at(-1)! : null;
    // Re-aim it at its own step from the same cards, unless an earlier lineup locks it out.
    let lineup = original;
    if (step !== current) {
      const others = new Set([...busy, ...built.filter((_, i) => i !== k).flatMap((l) => l.picks.map((p) => p.outlook.card.slug))]);
      lineup = bestLineup(outlooks.filter((o) => !others.has(o.card.slug) && Date.parse(o.game.kickoff) >= Date.parse(original.first)), stepOf(step).target, captainBonus) ?? original;
    }
    plan.push({ lineup, step, chance: chanceOf(lineup.totals, stepOf(step).target), settles: settlesAt(lineup), lostIf, after });
  }
  return plan;
}

/** Each slot's draw odds as Sorare publishes them: player slug → chance (0 to 1). */
export type PackOdds = Record<string, Record<string, number>[]>;

/**
 * The players you would get that you do not have yet, on average, from one pack: for each player, the chance at least one slot draws
 * him (1 − the product of each slot missing him), summed over the players you lack. Duplicates of yours add nothing to a lineup.
 */
export function newPlayers(slots: Record<string, number>[], owned: Set<string>): number {
  const miss = new Map<string, number>();
  for (const slot of slots) for (const [player, p] of Object.entries(slot)) if (!owned.has(player)) miss.set(player, (miss.get(player) ?? 1) * (1 - p));
  let total = 0;
  for (const m of miss.values()) total += 1 - m;
  return total;
}

export type PackPick = { slug: string; title: string; league: string | null; price: number; currency: string; cards: number; fresh: number; affordable: boolean };

/**
 * Every pack with its expected new players, best first; packs whose odds were not read are left out. One best pick across essence and
 * gems: the pack you can afford now with the most new players a pack (each currency buys only packs, so a pack is what it is worth).
 */
export function rankPacks(packs: Omit<PackPick, "fresh" | "affordable">[], odds: PackOdds, owned: Set<string>, wallet: { gems: number | null; essence: number | null }): PackPick[] {
  const can = (p: { currency: string; price: number }) => (p.currency === "COMMON_GEM" ? (wallet.gems ?? 0) : p.currency === "COMMON_ESSENCE" ? (wallet.essence ?? 0) : 0) >= p.price;
  return packs.filter((p) => odds[p.slug]?.length)
    .map((p) => ({ ...p, fresh: newPlayers(odds[p.slug]!, owned), affordable: can(p) }))
    .sort((a, b) => Number(b.affordable) - Number(a.affordable) || b.fresh - a.fresh);
}

/** A game lasts about 115 minutes: after that its card has played (Sorare counts the score 5 minutes later). */
const GAME_MS = 115 * 60_000;
/** Sorare's decisive level 0: every starter's score begins here, the rest of his game's points come with the minutes. */
export const BASE_SCORE = 35;

/**
 * The minutes a live game has left out of 90 (score timelines step A; extension/core.js `minutesLeft` is the same): from Sorare's
 * `minute` and `periodType`, else from the kick-off with a 15-minute half-time. Null with neither. Added time counts as none left.
 */
export function minutesLeft(game: { minute?: number | null; period?: string | null; kickoff?: string | null }, now: number): number | null {
  if (game.period === "FULL_TIME") return 0;
  let minute = game.period === "HALF_TIME" ? 45 : typeof game.minute === "number" && Number.isFinite(game.minute) ? game.minute : null;
  if (minute === null) {
    const at = game.kickoff ? Date.parse(game.kickoff) : NaN;
    if (!Number.isFinite(at)) return null;
    const gone = (now - at) / 60_000;
    minute = gone <= 45 ? gone : gone <= 60 ? 45 : gone - 15;
  }
  return Math.max(0, Math.min(90, 90 - minute));
}

/** What a starter on the pitch is likely to add in `left` minutes: his game's points past the base, at his game's pace. */
export const likelyAdd = (score: number, left: number) => Math.max(0, score - BASE_SCORE) * (left / 90);

export type LiveCard = { slug: string | null; name: string; state: "played" | "live" | "to play"; points: number; best: number | null; outlook: Outlook | null; bonus: number;
  /** Live and on the pitch: the raw points he is likely to add in the minutes left, and those minutes. */
  add: number | null; left: number | null; field: string | null };
export type LiveVerdict = { cards: LiveCard[]; now: number; ceiling: number; dead: boolean; chance: number };
type LiveInput = { slug: string | null; name: string | null; score: number | null; kickoff: string | null; bonus: number | null; minute?: number | null; period?: string | null; field?: string | null };

/**
 * An entered lineup while it plays. Points so far = each played or live card's score as Sorare gives it (its bonus included). Its ceiling adds, for
 * every card still able to score, his best score of his last games he played (his own record, never a guess); with no record the
 * ceiling stays open. Dead when even the ceiling misses the target. Chance left: the cards still to play simulated as for a plan
 * (start % and past games); a live card on the pitch adds his game's pace over the minutes left (score timelines step A), one taken
 * off has played, one on the bench adds only if he comes on.
 */
export function liveLineup(cards: LiveInput[], target: number, outlookOf: (slug: string | null) => Outlook | null, now: number): LiveVerdict {
  const live: LiveCard[] = cards.map((c) => {
    const start = c.kickoff ? Date.parse(c.kickoff) : NaN;
    const clock = !Number.isFinite(start) || now < start ? "to play" : now < start + GAME_MS ? "live" : "played";
    const left = clock === "live" ? minutesLeft(c, now) : null;
    const state = clock === "live" && (c.field === "SUBSTITUTED" || left === 0) ? "played" : clock;
    const bonus = c.bonus ?? 1;
    const outlook = outlookOf(c.slug);
    const past = outlook?.past ?? [];
    const pitch = state === "live" && left !== null && c.field !== "ON_BENCH" && c.field !== "NOT_ON_GAME_SHEET";
    // Sorare's card score already holds the card's bonus (a lineup's five add up to its score): never multiply it again.
    const points = state === "to play" ? 0 : c.score ?? 0;
    return { slug: c.slug, name: c.name ?? "?", state, points, best: past.length ? Math.max(...past) * bonus : null, outlook, bonus,
      add: pitch && outlook?.score != null ? likelyAdd(outlook.score, left!) : null, left: state === "live" ? left : null, field: c.field ?? null };
  });
  const sum = live.reduce((total, c) => total + c.points, 0);
  const open = live.some((c) => c.state !== "played" && c.best === null);
  const ceiling = open ? Infinity : sum + live.reduce((total, c) => total + (c.state === "played" ? 0 : Math.max(0, c.best! - c.points)), 0);
  const dead = ceiling < target;
  const draw = simulation(0);
  // Still to play: as for a plan. Not on yet in a live game: only his chance to come on. On the pitch: his draws past the base, over the minutes left.
  const toPlay = live.filter((c) => c.outlook && (c.state === "to play" || (c.state === "live" && c.add === null && c.field === "ON_BENCH")))
    .map((c) => ({ outlook: { ...c.outlook!, bonus: c.bonus - 1, ...(c.state === "live" ? { start: 0 } : {}) }, captain: false }));
  const totals = toPlay.length ? draw(toPlay) : new Array<number>(RUNS).fill(0);
  for (const c of live) {
    if (c.state !== "live" || c.add === null) continue;
    const full = draw([{ outlook: { ...c.outlook!, start: 1, on: 0, bonus: 0 }, captain: false }]);
    for (let r = 0; r < totals.length; r++) totals[r]! += Math.max(0, full[r]! - BASE_SCORE) * (c.left! / 90) * c.bonus;
  }
  totals.sort((a, b) => a - b);
  return { cards: live, now: sum, ceiling, dead, chance: dead ? 0 : chanceOf(totals, target - sum) };
}

/** Cut losses = cancel (it costs the life a miss would): only when its cards still to play add more to another planned lineup than it has left. */
export const cutLosses = (verdict: Pick<LiveVerdict, "chance">, gain: number, cancellable: boolean) => cancellable && gain > verdict.chance;

/** The decisive actions a Decisive Picker counts when Sorare names none (as Sorare's detailed score names them). */
export const DECISIVE_STATS = ["goals", "goal_assist", "assist_penalty_won", "clearance_off_line", "last_man_tackle", "penalty_save"];

/** Fixed appearance window: unknown actions occupy their place; future and DNP rows never do. */
export function missionHistory(games: DecisiveGame[], before: number, count: number): DecisiveGame[] {
  return games.filter((g) => g.date && Date.parse(g.date) < before && g.mins > 0)
    .sort((a, b) => Date.parse(b.date!) - Date.parse(a.date!)).slice(0, count);
}

/** His share of games he played (minutes > 0) with one of the counted actions; null under 3 such games (no made-up rate). */
export function decisiveRate(games: { mins: number; stats: string[] | null }[], counted: string[]): number | null {
  const played = games.filter((g) => g.mins > 0 && g.stats !== null);
  if (played.length < 3) return null;
  const want = new Set(counted.length ? counted : DECISIVE_STATS);
  return played.filter((g) => g.stats!.some((s) => want.has(s))).length / played.length;
}

export type DecisivePick = { outlook: Outlook; rate: number | null; chance: number | null };
/** Rank by observed hit rate; conditional odds and start chance remain separate. */
export function rankDecisive<T extends { outlook: Outlook; rate: number | null }>(candidates: T[]): (T & DecisivePick)[] {
  return candidates
    .map((c) => ({ ...c, chance: c.outlook.decisive ?? c.rate }))
    .sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1) || a.outlook.card.name.localeCompare(b.outlook.card.name));
}

/** A streak mission's points target, from Sorare's own words ("Score 400+ in …"); null when it names none. */
export const streakTarget = (description: string | null) => {
  const found = /(\d[\d,]*)\s*\+/.exec(description ?? "");
  return found ? Number(found[1]!.replace(/,/g, "")) : null;
};

/**
 * The step Pick teams aims at: the one asked for when the board has it and it is still open, else the step you are on. A move sent from
 * the chain keeps its own step even when claimed: the chain plays steps again after the top restarts the climb (10 Nov 2026).
 */
export function aimStep(steps: { number: number; state: string }[], wanted: number, current: number, fromMove: boolean): number {
  return steps.some((s) => s.number === wanted && (fromMove || !["CLAIMED", "CLAIMABLE"].includes(s.state))) ? wanted : current;
}

/**
 * What a card's "xD —" says on hover: Sofix's xD exists only for his next game, so a later one names where the card's number comes
 * from (owner, 10 Nov 2026: the line itself stays "xD —").
 */
export function xdTitle(o: Pick<Outlook, "xd" | "scoreSource"> | undefined): string | null {
  if (o?.xd != null) return null;
  return o?.scoreSource === "sorare" ? "No Sofix xD for this game: its number is Sorare's projection" : o?.scoreSource === "form" ? "No Sofix xD or Sorare projection for this game yet: its number is his recent form" : null;
}

/**
 * The note under a lineup with cards counted on their start record (no source has a % for that game yet). Sorare gives start % "the
 * day before the start of each Game Week" (help.sorare.com, "How does lineup prediction work?", read 10 Nov 2026), so a game more than
 * 2 days out says it is an early plan instead of reading as an error.
 */
export function noStartNote(onRecord: number, firstKickoff: number, now: number): string | null {
  if (!onRecord) return null;
  return firstKickoff - now > 2 * 86_400_000
    ? `Early plan: ${onRecord} of 5 go on their start record. Start % arrive the day before the game week.`
    : `${onRecord} of 5 go on their start record: read start % again closer to kick-off.`;
}
