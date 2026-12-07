import { describe, expect, it } from "vitest";
import type { AheadGame } from "./xsAheadGames";
import { outlookOf, parseBonuses, parseForm, parsePackOdds, parsePast, parseProjections, ZERO_START_ON, type ArcadeCard, type ArcadeGame } from "./arcade";
import { v3Number, baseScore, bonusPercent, partialFive, batchChances, bestLineup, bigReward, chanceOf, cutLosses, decisiveRate, fits, rankDecisive, streakTarget, likelyRange, liveLineup, minutesLeft, newPlayers, planDay, predicted, rankPacks, simulate, simulation, SLOTS, whenLabel, aimStep, noStartNote, type Outlook } from "./arcadePlan";

const GAME: ArcadeGame = { id: "Game:1", kickoff: "2026-10-24T14:00:00Z", status: "scheduled", competition: { slug: "laliga-es", name: "LaLiga" }, home: { slug: "home", name: "Home", crest: null }, away: { slug: "away", name: "Away", crest: null } };
const card = (player: string, positions: string[], bonus: number | null = 1): ArcadeCard => ({
  slug: `${player}-card`, player, name: player, team: "Home", teamSlug: "home", teamPicture: null, league: null, positions, picture: null, edition: null, bonus,
});
/** A card; with no past given, a flat record of his score (a sure number), so a test checks start % rather than spread. */
const outlook = (player: string, positions: string[], score: number | null, start: number | null, past?: number[], bonus = 0): Outlook => ({
  card: card(player, positions), game: GAME, score, scoreSource: score === null ? null : "sorare", start, startSource: start === null ? null : "sorare", past: past ?? (score === null ? [] : [score, score, score]), bonus, club: 0,
});

describe("a card's predicted score", () => {
  it("is Sorare's projection × start % × 1 + edition + club (+ captain), as Sorare adds its bonuses", () => {
    const o = outlook("a", ["Forward"], 60, 0.5, [], 0.09);
    expect(predicted(o)).toBeCloseTo(60 * 0.5 * 1.09);
    expect(predicted(o, true, 0.5)).toBeCloseTo(60 * 0.5 * 1.59);
  });
  it("draws the base xScore on the card, bonuses apart: edition, club and captain as one percentage (owner, 10 Nov 2026)", () => {
    const o = outlook("a", ["Forward"], 60, 0.5, [], 0.09);
    expect(baseScore(o)).toBeCloseTo(30);
    expect(baseScore(outlook("a", ["Forward"], null, 0.9))).toBeNull();
    expect(bonusPercent(o)).toBe("+9%");
    expect(bonusPercent(o, true, 0.5)).toBe("+59%");
    expect(bonusPercent(outlook("a", ["Forward"], 60, 1))).toBeNull();
  });
  it("leaves out a card no source gives a start chance, never counting him as starting (owner, 20 Nov 2026)", () => {
    expect(predicted(outlook("a", ["Forward"], 50, null))).toBeNull();
    expect(predicted(outlook("a", ["Forward"], null, 0.9))).toBeNull();
  });
  it("adds what he scores coming off the bench: start × start score + come-on × bench score", () => {
    const sub = { ...outlook("a", ["Forward"], 60, 0.5), on: 0.3, benchScore: 40 };
    expect(predicted(sub)).toBeCloseTo(60 * 0.5 + 0.3 * 40);
    expect(baseScore(sub)).toBeCloseTo(42);
    const draws = simulate([{ outlook: sub, captain: false }], 0, 4000);
    const mean = draws.reduce((a, b) => a + b, 0) / draws.length;
    expect(mean).toBeGreaterThan(38);
    expect(mean).toBeLessThan(46);
    expect(draws.filter((d) => d === 0).length / draws.length).toBeCloseTo(0.2, 1); // out in 1 game in 5
  });
  it("has a likely range from his own played games only when he has 3 or more", () => {
    expect(likelyRange(outlook("a", ["Forward"], 50, 1, [40, 60]))).toBeNull();
    const [lo, hi] = likelyRange(outlook("a", ["Forward"], 50, 1, [10, 20, 30, 40, 50, 60, 70, 80, 90, 100]))!;
    expect(lo).toBeCloseTo(28);
    expect(hi).toBeCloseTo(82);
  });
});

describe("the chance a lineup reaches a target", () => {
  it("shares the same game across insurance lineups instead of treating duplicate outcomes as extra chances", () => {
    const pool = ["Goalkeeper", "Defender", "Midfielder", "Forward", "Midfielder"].map((p, i) => outlook(`p${i}`, [p], 60, 0.7));
    const draw = simulation(0.5);
    const lineup = bestLineup(pool, 260, 0.5)!;
    const chances = batchChances([lineup, lineup], 260, draw);
    expect(chances[0]).toBe(chanceOf(lineup.totals, 260));
    expect(chances[1]).toBe(chances[0]);
    expect(simulate([...lineup.picks].reverse(), 0.5)).toEqual(lineup.totals);
  });
  it("is certain or impossible when every card always starts and always scores the same", () => {
    const picks = [60, 60, 60, 60, 60].map((s, i) => ({ outlook: outlook(`p${i}`, ["Forward"], s, 1, [s, s, s]), captain: i === 0 }));
    const totals = simulate(picks, 0.5);
    expect(chanceOf(totals, 330)).toBe(1);
    expect(chanceOf(totals, 331)).toBe(0);
  });
  it("gives five teammates in one game a better chance at a high bar than the same cards from five teams (their scores move together)", () => {
    const past = [20, 30, 40, 50, 60, 70, 80, 90];
    const stack = [0, 1, 2, 3, 4].map((i) => ({ outlook: outlook(`p${i}`, ["Forward"], 55, 1, past), captain: false }));
    const spread = stack.map((p, i) => ({ ...p, outlook: { ...p.outlook, card: { ...p.outlook.card, teamSlug: `club${i}` }, game: { ...GAME, id: `Game:${i}` } } }));
    const high = (picks: typeof stack) => chanceOf(simulate(picks, 0, 20_000), 350);
    expect(high(stack)).toBeGreaterThan(high(spread) + 0.01);
    // The middle stays where it was: linking teammates widens the spread, it does not move the expected total.
    const middle = (picks: typeof stack) => chanceOf(simulate(picks, 0, 20_000), 275);
    expect(Math.abs(middle(stack) - middle(spread))).toBeLessThan(0.03);
  });

  it("drops with a card's start %, and is the same every time (fixed seed)", () => {
    const picks = [60, 60, 60, 60, 60].map((s, i) => ({ outlook: outlook(`p${i}`, ["Forward"], s, i === 0 ? 0.5 : 1), captain: false }));
    const chance = chanceOf(simulate(picks, 0), 300);
    expect(chance).toBeGreaterThan(0.45);
    expect(chance).toBeLessThan(0.55);
    expect(chanceOf(simulate(picks, 0), 300)).toBe(chance);
  });
});

describe("a five that cannot be completed (owner, 10 Nov 2026: fill what you can, keep the rest empty)", () => {
  it("puts the best card that fits in each slot it can fill, once per player, and leaves the others empty", () => {
    const five = partialFive([
      outlook("fwd", ["Forward"], 70, 1), outlook("mid", ["Midfielder"], 50, 1), outlook("fwd2", ["Forward"], 40, 1),
      outlook("fwd", ["Forward"], 90, null), // the same player again: counted once
    ]);
    expect(five.map((p) => [p.slot, p.outlook?.card.player ?? null])).toEqual([["GK", null], ["DEF", null], ["MID", "mid"], ["FWD", "fwd"], ["EXTRA", "fwd2"]]);
  });
  it("is all empty with no card", () => {
    expect(partialFive([]).every((p) => p.outlook === null)).toBe(true);
  });
});

describe("the best lineup", () => {
  it("retains the exhaustive top shortlist when pruning a larger, tied and multi-position pool", () => {
    const cards = ["Goalkeeper", "Defender", "Midfielder", "Forward"].flatMap((p, i) => [0, 1, 2].map((k) => outlook(`${i}-${k}`, k === 2 && i === 1 ? [p, "Midfielder"] : [p], 70 - 5 * k, k === 1 ? null : 0.9, undefined, k === 2 ? 0.2 : 0)));
    const sorted = [...cards].sort((a, b) => predicted(b)! - predicted(a)! || a.card.slug.localeCompare(b.card.slug));
    const combos: { cards: Outlook[]; expected: number }[] = [];
    const visit = (chosen: Outlook[]) => {
      if (chosen.length === 5) {
        combos.push({ cards: chosen, expected: chosen.reduce((sum, o) => sum + predicted(o)!, 0) + Math.max(...chosen.map((o) => predicted(o, true, 0.5)! - predicted(o)!)) });
        return;
      }
      for (const o of sorted.filter((o) => fits(o.card, SLOTS[chosen.length]!))) if (!chosen.some((p) => p.card.player === o.card.player)) visit([...chosen, o]);
    };
    visit([]);
    const expected = combos.sort((a, b) => b.expected - a.expected).slice(0, 7).map((c) => c.cards.map((o) => o.card.slug).join(","));
    const seen = new Set<string>();
    bestLineup(cards, 260, 0.5, 1, 7, (picks) => { seen.add(picks.map((p) => p.outlook.card.slug).join(",")); return [0]; });
    expect([...seen]).toEqual(expected);
  });

  it("prices every target in one cached search without borrowing another step's team or odds", () => {
    const cards = ["Goalkeeper", "Defender", "Midfielder", "Forward", "Midfielder", "Forward"].map((p, i) => outlook(`p${i}`, [p], 50 + i * 3, 0.83, i % 2 ? [10, 40, 65, 90] : [45, 50, 55]));
    const targets = [200, 260, 360, 450];
    const cache = new Map();
    const draw = simulation(0.5);
    for (const target of targets) expect(bestLineup(cards, target, 0.5, 2000, 60, draw, cache, targets)).toEqual(bestLineup(cards, target, 0.5));
    expect(cache.size).toBe(1);
  });
  const pool = [
    outlook("gk", ["Goalkeeper"], 50, 1),
    outlook("d1", ["Defender"], 45, 1), outlook("d2", ["Defender"], 40, 1),
    outlook("m1", ["Midfielder"], 55, 1), outlook("m2", ["Midfielder"], 70, 0.2),
    outlook("f1", ["Forward"], 60, 1), outlook("f2", ["Forward"], 50, 1),
  ];
  it("fills GK, DEF, MID, FWD and an extra outfield card, each player once, with one captain", () => {
    const lineup = bestLineup(pool, 260, 0.5)!;
    expect(lineup.picks.map((p) => p.slot)).toEqual(["GK", "DEF", "MID", "FWD", "EXTRA"]);
    expect(new Set(lineup.picks.map((p) => p.outlook.card.player)).size).toBe(5);
    expect(lineup.picks.filter((p) => p.captain)).toHaveLength(1);
  });
  it("takes the sure starter over the bigger name who rarely starts when that reaches the target", () => {
    const lineup = bestLineup(pool, 260, 0.5)!;
    expect(lineup.picks.map((p) => p.outlook.card.player)).not.toContain("m2");
    expect(chanceOf(lineup.totals, 260)).toBe(1);
  });
  it("is null when no goalkeeper plays", () => {
    expect(bestLineup(pool.slice(1), 260, 0.5)).toBeNull();
  });
});

describe("Sorare's step-3 answers", () => {
  it("reads the club bonus of each card asked, in basis points", () => {
    const answer = { currentUser: { setBoard: { b0: [{ key: "collection", bonusBasisPoints: 300 }], b1: [] } } };
    expect(parseBonuses(answer, ["x", "y", "z"])).toEqual({ x: 0.03, y: 0 });
  });
  it("reads L5, the last-ten-played average and L40, and keeps a player Sorare has no average for", () => {
    const answer = { players: [{ slug: "p", l5: 62.4, l10: 55, l40: null }, { slug: "q" }] };
    expect(parseForm(answer)).toEqual({ p: { l5: 62.4, l10: 55, l40: null }, q: { l5: null, l10: null, l40: null } });
  });
  it("keeps only the games a player played", () => {
    const answer = { players: [{ slug: "p", playerGameScores: [{ score: 53, anyPlayerGameStats: { minsPlayed: 90 } }, { score: 0, anyPlayerGameStats: { minsPlayed: 0 } }, null] }] };
    expect(parsePast(answer)).toEqual({ p: [53] });
  });
  it("reads a game's projections, and none for a player Sorare has not projected", () => {
    const answer = { anyGame: { id: "Game:1", playerGameScores: [{ projection: { score: 48 }, anyPlayer: { slug: "a" } }, { projection: null, anyPlayer: { slug: "b" } }] } };
    expect(parseProjections(answer)).toEqual({ a: 48 });
  });
});

describe("a card's outlook", () => {
  const extras = { club: { home: 0.04 }, past: { a: [40, 60, 50] }, projections: { "Game:1": { a: 55 } }, unread: [] };
  it("takes Sorare's projection, else his played average, and adds edition and club bonus", () => {
    const o = outlookOf({ ...card("a", ["Forward"], 1.05) }, GAME, extras, null, {});
    expect(o.score).toBe(55);
    expect(o.bonus).toBeCloseTo(0.09);
    expect(outlookOf(card("a", ["Forward"]), { ...GAME, id: "Game:2" }, extras, null, {}).score).toBe(50);
  });
  it("uses Lineups' LaLiga start % for the same game, else Sorare's saved one, else none", () => {
    const laliga = { a: { kickoff: GAME.kickoff, p: 0.8, source: "futbolfantasy" as const, sources: {} } };
    expect(outlookOf(card("a", ["Forward"]), GAME, extras, { "Game:1": { a: [6000, 0] } }, laliga)).toMatchObject({ start: 0.8, startSource: "futbolfantasy" });
    expect(outlookOf(card("a", ["Forward"]), GAME, extras, { "Game:1": { a: [6000, 0] } }, {})).toMatchObject({ start: 0.6, startSource: "sorare" });
    expect(outlookOf(card("a", ["Forward"]), GAME, extras, null, {})).toMatchObject({ start: null, startSource: null });
  });
  it("scores a LaLiga, Premier League or Bundesliga card with Sofix's xScore for the same game, else Sorare's projection", () => {
    const sofix = { a: { kickoff: GAME.kickoff, p: 0.9, source: "sofix" as const, sources: {}, mu: 62 } };
    expect(outlookOf(card("a", ["Forward"]), GAME, extras, null, sofix)).toMatchObject({ score: 62, scoreSource: "sofix" });
    const otherGame = { a: { ...sofix.a, kickoff: "2026-10-28T20:00:00Z" } };
    expect(outlookOf(card("a", ["Forward"]), GAME, extras, null, otherGame)).toMatchObject({ score: 55, scoreSource: "sorare" });
  });
});

describe("Sofix v3's model in Arcade (owner, 24 Nov 2026: v3 the default app wide)", () => {
  // Mbappé v Alavés: 60% of a decisive game (82), else 49; spreads 10 and 12.
  const shape: [number, number, number, number, number] = [0.6, 49, 82, 10, 12];
  it("takes Sofix's score as v3's average, keeps its whole model, and never makes one up for a game without it", () => {
    const records = { ranking: { start: {}, score: { "laliga-es": [{ source: "sofix", error: 17, n: 500 }, { source: "form", error: 18, n: 500 }] } }, players: { a: { n: 10, s: 0.9, o: 0.05, x: 61, b: 40 } } };
    const laliga = { a: { kickoff: GAME.kickoff, p: 0.9, source: "futbolfantasy" as const, sources: {}, mu: 60.3, v3: shape } };
    const o = outlookOf(card("a", ["Forward"]), GAME, null, null, laliga, null, records);
    expect(o.score).toBeCloseTo(0.6 * 82 + 0.4 * 49, 5);
    expect(o).toMatchObject({ scoreSource: "sofix", shape });
    expect(v3Number(o)).toBe(49); // its most likely score: the decisive one only from a 75% chance
    const plain = outlookOf(card("a", ["Forward"]), GAME, null, null, { a: { ...laliga.a, v3: null } }, null, records);
    expect(plain.score).toBe(60.3);
    expect(plain.shape).toBeUndefined();
    expect(v3Number(plain)).toBeNull();
  });
  it("draws a starter's score from v3's two scores at its decisive chance, so big games keep their real share", () => {
    const o = { ...outlook("a", ["Forward"], 0.6 * 82 + 0.4 * 49, 1), shape };
    const totals = simulate([{ outlook: o, captain: false }], 0, 4000);
    const mean = totals.reduce((a, b) => a + b, 0) / totals.length;
    expect(mean).toBeGreaterThan(66);
    expect(mean).toBeLessThan(71);
    const big = totals.filter((t) => t >= 75).length / totals.length;
    // 0.6 × P(82 ± 12 ≥ 75) + 0.4 × P(49 ± 10 ≥ 75) = 0.6 × 0.72 + 0.4 × 0.005 ≈ 0.43; v3's number (49) alone would say almost never
    expect(big).toBeGreaterThan(0.39);
    expect(big).toBeLessThan(0.47);
    expect(Math.max(...totals)).toBeLessThanOrEqual(100);
  });
});

describe("ranked sources (owner, 20 Nov 2026: the best accuracy first, then the next)", () => {
  const extras = { club: {}, past: { a: [40, 60, 50] }, projections: { "Game:1": { a: 55 } }, unread: [], status: {} };
  const ranking = (start: string[], score: string[]) => ({ start: { "laliga-es": start.map((source, i) => ({ source, error: 0.1 + i / 100, n: 500 })) }, score: { "laliga-es": score.map((source, i) => ({ source, error: 17 + i, n: 500 })) } });
  const record = { n: 10, s: 0.9, o: 0.05, x: 61, b: 40 };
  const ff = { a: { kickoff: GAME.kickoff, p: 0.7, source: "futbolfantasy" as const, sources: { futbolfantasy: 0.7, sofix: 0.6 }, mu: 58 } };
  it("takes the best-ranked source that has a number for this game", () => {
    const records = { ranking: ranking(["sorare", "futbolfantasy", "sofix", "record"], ["sofix", "sorare", "form"]), players: { a: record } };
    expect(outlookOf(card("a", ["Forward"]), GAME, extras, { "Game:1": { a: [8000, 0] } }, ff, null, records)).toMatchObject({ start: 0.8, startSource: "sorare", score: 58, scoreSource: "sofix" });
    expect(outlookOf(card("a", ["Forward"]), GAME, extras, null, ff, null, records)).toMatchObject({ start: 0.7, startSource: "futbolfantasy" });
    const formFirst = { ranking: ranking(["record", "sofix"], ["form", "sofix"]), players: { a: record } };
    expect(outlookOf(card("a", ["Forward"]), GAME, extras, null, ff, null, formFirst)).toMatchObject({ start: 0.9, startSource: "record", score: 61, scoreSource: "form" });
  });
  it("falls to his record for a game no source has reached, with his chance to come on and bench score", () => {
    const records = { ranking: ranking(["sorare", "record"], ["sofix", "sorare", "form"]), players: { a: record } };
    const later = { ...GAME, id: "Game:9", kickoff: "2026-12-06T15:00:00Z" };
    expect(outlookOf(card("a", ["Forward"]), later, extras, null, ff, null, records)).toMatchObject({ start: 0.9, startSource: "record", on: 0.05, benchScore: 40, score: 61, scoreSource: "form" });
    const unknown = outlookOf(card("b", ["Forward"]), later, extras, null, {}, null, records);
    expect(unknown).toMatchObject({ start: null, startSource: null });
    expect(predicted(unknown)).toBeNull();
  });
  it("scores a game after his next one with Sofix's own xS for it when a board has it, his form only when none does (24 Nov 2026)", () => {
    // Owner, 24 Nov 2026: "I need an actual upgrade app wide and not only arcade" (plans/xs-ahead.md).
    const later = { ...GAME, id: "Game:9", kickoff: "2026-12-06T15:00:00Z" };
    const ahead = { a: [["2026-12-06T00:00:00Z", GAME.competition.slug, "H", "Sevilla", 57.4, 44.1, 0.3]] as AheadGame[] };
    const records = { ranking: ranking(["record"], ["sofix", "sorare", "form"]), players: { a: record }, ahead };
    expect(outlookOf(card("a", ["Forward"]), later, extras, null, ff, null, records)).toMatchObject({ score: 57.4, scoreSource: "sofix" });
    const elsewhere = { ...later, competition: { ...GAME.competition, slug: "copa-del-rey" } };
    expect(outlookOf(card("a", ["Forward"]), elsewhere, extras, null, ff, null, records)).toMatchObject({ score: 61, scoreSource: "form" });
  });
  it("corrects a source's chance by its competition's calibration, keeping what the source said (step 9)", () => {
    const records = { ranking: ranking(["record"], ["form"]), players: { a: record }, calibration: { "laliga-es": { record: { points: [[0.1, 0.05], [0.9, 0.79]] as [number, number][] } } } };
    const o = outlookOf(card("a", ["Forward"]), GAME, extras, null, {}, null, records);
    expect(o).toMatchObject({ start: 0.79, startSaid: 0.9, startSource: "record" });
    const confirmed = outlookOf(card("a", ["Forward"]), GAME, extras, null, {}, { "Game:1": { a: [10000, 1] } }, records);
    expect(confirmed).toMatchObject({ start: 1, confirmed: true }); // the announced eleven is never corrected
  });
  it("gives a player a source says 0% to start only the 6% such players came on, not his record's bench chance (owner, 23 Nov 2026)", () => {
    // Kvaratskhelia on 23 Nov 2026: Sorare 0% (injured), yet xS 14 from his record's 29% chance to come on × 47.
    const records = { ranking: ranking(["sorare", "record"], ["sofix", "form"]), players: { a: { ...record, s: 0.317, o: 0.2 } } };
    const out = outlookOf(card("a", ["Forward"]), GAME, extras, { "Game:1": { a: [0, 0] } }, {}, null, records);
    expect(out).toMatchObject({ start: 0, startSource: "sorare", on: ZERO_START_ON });
    expect(baseScore(out)).toBeCloseTo(ZERO_START_ON * 40, 5);
    // An announced eleven without him still leaves him on the bench: his chance to come on stays.
    const benched = outlookOf(card("a", ["Forward"]), GAME, extras, null, {}, { "Game:1": { a: [0, 1] } }, records);
    expect(benched.start).toBe(0);
    expect(benched.on).toBeGreaterThan(0);
  });
  it("counts an injured player out until his return date, and only then on his record", () => {
    const records = { ranking: ranking(["record"], ["form"]), players: { a: record } };
    const hurt = { ...extras, status: { a: { tier: null, playing: "STARTER", injured: true, back: "2026-11-01T00:00:00Z" } } };
    expect(outlookOf(card("a", ["Forward"]), GAME, hurt, null, {}, null, records)).toMatchObject({ start: 0, on: 0, injured: true });
    const back = { ...GAME, id: "Game:8", kickoff: "2026-11-02T15:00:00Z" };
    expect(outlookOf(card("a", ["Forward"]), back, hurt, null, {}, null, records)).toMatchObject({ start: 0.9, startSource: "record" });
  });
  it("prices the 28 Nov step 4 lineup at about 0%, not 42%: two of its five have not played for months", () => {
    const sure = (player: string, score: number) => ({ ...outlook(player, ["Midfielder"], score, 0.9), on: 0.03, benchScore: 42 });
    const gone = (player: string, score: number) => ({ ...outlook(player, ["Defender"], score, 0.067), startSource: "record" as const, on: 0.033, benchScore: 42 });
    const picks = [sure("konate", 64), gone("bidwell", 71), sure("valverde", 62), sure("mbappe", 71), gone("maluze", 80)];
    expect(chanceOf(simulate(picks.map((o, i) => ({ outlook: o, captain: i === 3 })), 0.5), 400)).toBeLessThan(0.03);
  });
});

it("keeps the exact fixture model when another competition names the same player", () => {
  const first = { kickoff: GAME.kickoff, p: 0.2, source: "sofix" as const, sources: {}, decisive: 0.6, xd: 0.12 };
  const other = { ...first, kickoff: "2026-11-01T12:00:00Z", decisive: 0.1, xd: 0.02 };
  const index = { a: other, [`a:${Date.parse(GAME.kickoff)}`]: first };
  expect(outlookOf(card("a", ["Forward"]), GAME, null, null, index)).toMatchObject({ decisive: 0.6, xd: 0.12, start: 0.2 });
});

describe("Pick a day", () => {
  const at = (id: string, kickoff: string): ArcadeGame => ({ ...GAME, id, kickoff });
  const squad = (game: ArcadeGame, prefix: string, score: number): Outlook[] =>
    ([["Goalkeeper"], ["Defender"], ["Midfielder"], ["Forward"], ["Midfielder"]] as string[][]).map((positions, i) => ({ ...outlook(`${prefix}${i}`, positions, score, 1), card: { ...card(`${prefix}${i}`, positions), slug: `${prefix}${i}-card` }, game }));
  const steps = [1, 2, 3].map((number) => ({ number, target: 250 + number * 50, lives: 4, big: false }));

  it("puts no card in two lineups, in the order they settle, and aims a lineup that starts after an earlier likely clear at the next step", () => {
    const plan = planDay([...squad(at("G2", "2026-10-24T18:00:00Z"), "b", 60), ...squad(at("G1", "2026-10-24T12:00:00Z"), "a", 70)], steps, 2, 0.5);
    expect(plan).toHaveLength(2);
    expect(plan.map((p) => p.lineup.first)).toEqual(["2026-10-24T12:00:00Z", "2026-10-24T18:00:00Z"]);
    const cards = plan.flatMap((p) => p.lineup.picks.map((x) => x.outlook.card.slug));
    expect(new Set(cards).size).toBe(cards.length);
    expect(plan.map((p) => p.step)).toEqual([2, 3]);
    expect(plan[1]).toMatchObject({ lostIf: null, after: null });
  });
  it("keeps a lineup that locks before the earlier one settles on the same step, lost if that one clears", () => {
    const plan = planDay([...squad(at("G1", "2026-10-24T12:00:00Z"), "a", 70), ...squad(at("G2", "2026-10-24T12:30:00Z"), "b", 60)], steps, 2, 0.5);
    expect(plan.map((p) => p.step)).toEqual([2, 2]);
    expect(plan[1]).toMatchObject({ lostIf: 0, after: 0 });
  });
  it("never plans more lineups than the lives left, and skips cards already in a lineup on Sorare", () => {
    const pool = [...squad(at("G1", "2026-10-24T12:00:00Z"), "a", 70), ...squad(at("G2", "2026-10-24T18:00:00Z"), "b", 60)];
    expect(planDay(pool, steps.map((s) => ({ ...s, lives: 1 })), 2, 0.5)).toHaveLength(1);
    expect(planDay(pool, steps, 2, 0.5, new Set(["a0-card"])).flatMap((p) => p.lineup.picks.map((x) => x.outlook.card.slug))).not.toContain("a0-card");
  });

});

describe("big rewards", () => {
  it("knows a big reward: 30 gems or money", () => {
    expect(bigReward(["30 gems"])).toBe(true);
    expect(bigReward(["€100", "1,000 Limited essence"])).toBe(true);
    expect(bigReward(["10 gems"])).toBe(false);
  });
});

describe("the best pack", () => {
  it("counts the players you do not have yet, each once even when two slots can draw him", () => {
    const slot = { mine: 0.5, a: 0.25, b: 0.25 };
    expect(newPlayers([slot], new Set(["mine"]))).toBeCloseTo(0.5);
    expect(newPlayers([slot, slot], new Set(["mine"]))).toBeCloseTo(2 * (1 - 0.75 * 0.75));
  });
  it("puts the packs you can afford first, then the most new players; a pack with no odds read is left out", () => {
    const packs = [
      { slug: "gold", title: "Gold", league: null, price: 50, currency: "COMMON_GEM", cards: 5 },
      { slug: "silver", title: "Silver", league: null, price: 10, currency: "COMMON_GEM", cards: 5 },
      { slug: "bronze", title: "Bronze", league: null, price: 1000, currency: "COMMON_ESSENCE", cards: 5 },
      { slug: "none", title: "None", league: null, price: 1, currency: "COMMON_GEM", cards: 1 },
    ];
    const odds: Record<string, Record<string, number>[]> = { gold: [{ x: 1 }, { y: 1 }], silver: [{ x: 0.5, mine: 0.5 }], bronze: [{ x: 1 }] };
    const ranked = rankPacks(packs, odds, new Set(["mine"]), { gems: 20, essence: 1500 });
    expect(ranked.map((p) => [p.slug, p.affordable])).toEqual([["bronze", true], ["silver", true], ["gold", false]]);
  });
  it("reads Sorare's odds two slots a question, adding a player's tiers up", () => {
    const answer = (slots: number[]) => ({ currentUser: { setBoard: { myCurrentStep: { cardPacks: [{ slug: "p", cardsCount: 3, ...Object.fromEntries(slots.map((i) => [`s${i}`, [
      { playerOdds: [{ probabilityBasisPoint: 2500, player: { slug: "a" } }] }, { playerOdds: [{ probabilityBasisPoint: 7500, player: { slug: "b" } }] },
    ]])) }] } } } });
    expect(parsePackOdds([answer([0, 1]), answer([2])])).toEqual({ p: [{ a: 0.25, b: 0.75 }, { a: 0.25, b: 0.75 }, { a: 0.25, b: 0.75 }] });
  });
});

describe("a lineup while it plays", () => {
  const NOW = Date.parse("2026-10-24T18:00:00Z");
  const played = "2026-10-24T14:00:00Z", playing = "2026-10-24T17:30:00Z", later = "2026-10-24T20:00:00Z";
  const known = (slug: string | null) => (slug ? outlook(slug, ["Forward"], 50, 1, [40, 50, 60]) : null);
  const card = (slug: string, score: number | null, kickoff: string, bonus = 1) => ({ slug, name: slug, score, kickoff, bonus });

  it("counts played and live cards at Sorare's score, which already holds the card's bonus, and the rest at their best past score for the ceiling", () => {
    // a scored 50 raw as a ×1.5 captain: Sorare gives his card 75.
    const v = liveLineup([card("a", 75, played, 1.5), card("b", 20, playing), card("c", null, later)], 200, known, NOW);
    expect(v.cards.map((c) => c.state)).toEqual(["played", "live", "to play"]);
    expect(v.now).toBe(95);
    expect(v.ceiling).toBe(95 + 40 + 60);
    expect(v.dead).toBe(true);
    expect(v.chance).toBe(0);
  });
  it("is alive while the ceiling reaches the target, with the chance its cards still to play bring", () => {
    const v = liveLineup([card("a", 50, played), card("c", null, later)], 100, known, NOW);
    expect(v.dead).toBe(false);
    expect(v.chance).toBeCloseTo(2 / 3, 1); // he needs 50 of 40 / 50 / 60
  });
  it("never counts a card's bonus twice: Sorare's five card scores add up to its lineup score (step 3, 1 Nov 2026)", () => {
    const at = "2026-11-01T15:15:00Z", after = Date.parse("2026-11-02T00:00:00Z");
    const real = [card("dituro", 48.4, at), card("laporte", 45.68, at, 1.3), card("silva", 42.3, at), card("mbappe", 118.95, at, 1.5), card("diomande", 76.3, at)];
    const v = liveLineup(real, 360, () => null, after);
    expect(v.now).toBeCloseTo(331.63);
    expect(v.dead).toBe(true);
  });
  it("never calls a lineup dead when a card still to play has no past games", () => {
    expect(liveLineup([card("a", 10, played), card("x", null, later)], 400, () => null, NOW).dead).toBe(false);
  });
  // Score timelines step A (plans/score-timelines.md §4): a live card adds only what fits in the minutes left.
  const on = (slug: string, score: number, minute: number, field = "ON_FIELD") => ({ ...card(slug, score, playing), minute, field });
  const steady = () => outlook("s", ["Forward"], 60, 1, [50, 60, 70]);
  it("at 85' with 40 points a live card counts about five minutes, not a whole game", () => {
    expect(liveLineup([card("a", 200, played), on("s", 40, 85)], 250, steady, NOW).chance).toBe(0);
    expect(liveLineup([card("a", 200, played), on("s", 40, 10)], 250, steady, NOW).chance).toBeGreaterThan(0.6);
  });
  it("banks a card taken off: his score can no longer move", () => {
    const v = liveLineup([card("a", 200, played), on("s", 40, 60, "SUBSTITUTED")], 250, steady, NOW);
    expect(v.cards[1]!.state).toBe("played");
    expect(v.chance).toBe(0);
  });
  it("reads the minute from the kick-off when Sorare gave none (half-time counted)", () => {
    expect(minutesLeft({ minute: 85 }, NOW)).toBe(5);
    expect(minutesLeft({ minute: 47, period: "HALF_TIME" }, NOW)).toBe(45);
    expect(minutesLeft({ minute: 93, period: "FULL_TIME" }, NOW)).toBe(0);
    expect(minutesLeft({ kickoff: "2026-10-24T17:30:00Z" }, NOW)).toBe(60);
    expect(minutesLeft({ kickoff: "2026-10-24T16:50:00Z" }, NOW)).toBe(35);
    expect(minutesLeft({ kickoff: null }, NOW)).toBeNull();
  });
  it("suggests cutting losses only when cancelling is allowed and the other lineup gains more than this one has left", () => {
    expect(cutLosses({ chance: 0.1 }, 0.2, true)).toBe(true);
    expect(cutLosses({ chance: 0.3 }, 0.2, true)).toBe(false);
    expect(cutLosses({ chance: 0 }, 0.2, false)).toBe(false);
  });
});

describe("missions", () => {
  it("rates a player on his own played games, never under 3, and ranks by historical rate independent of start %", () => {
    const g = (mins: number, ...stats: string[]) => ({ mins, stats });
    expect(decisiveRate([g(90, "goals"), g(90), g(0, "goals"), g(80, "goal_assist")], [])).toBeCloseTo(2 / 3);
    expect(decisiveRate([g(90, "goals"), g(90)], [])).toBeNull();
    expect(decisiveRate([g(90, "won_tackle"), g(90), g(90, "goals")], ["won_tackle"])).toBeCloseTo(1 / 3);
    const a = outlook("a", ["Forward"], 50, 0.5), b = outlook("b", ["Forward"], 50, 1), c = outlook("c", ["Forward"], 50, 1);
    expect(rankDecisive([{ outlook: a, rate: 0.6 }, { outlook: b, rate: 0.4 }, { outlook: c, rate: null }]).map((p) => [p.outlook.card.player, p.chance])).toEqual([["a", 0.6], ["b", 0.4], ["c", null]]);
  });

  it("reads a streak's target from Sorare's words", () => {
    expect(streakTarget("Score 400+ in the LALIGA EA SPORTS Common competition")).toBe(400);
    expect(streakTarget("Score 1,200+ points")).toBe(1200);
    expect(streakTarget("Win a game")).toBeNull();
  });
});

describe("when a time is said", () => {
  // 9 Nov 2026: the chain said "Fri 20:30" for Fri 20 Nov and Fri 27 Nov alike.
  const now = Date.parse("2026-11-10T09:00:00Z"); // Tue 10 Nov, 10:00 Madrid
  it("gives the time alone today, the weekday within six days, and the date beyond", () => {
    expect(whenLabel(Date.parse("2026-11-10T19:30:00Z"), now)).toBe("20:30");
    expect(whenLabel(Date.parse("2026-11-12T19:45:00Z"), now)).toBe("Thu 20:45");
    expect(whenLabel(Date.parse("2026-11-16T19:30:00Z"), now)).toBe("Mon 20:30");
    expect(whenLabel(Date.parse("2026-11-20T19:30:00Z"), now)).toBe("Fri 20 Nov 20:30");
    expect(whenLabel(Date.parse("2026-11-27T19:30:00Z"), now)).toBe("Fri 27 Nov 20:30");
  });
  it("counts days on Madrid's calendar, not 24-hour spans", () => {
    const late = Date.parse("2026-11-10T22:30:00Z"); // 23:30 Madrid, Tue
    expect(whenLabel(Date.parse("2026-11-16T23:30:00Z"), late)).toBe("Tue 17 Nov 00:30"); // Tue again: never a bare weekday
    expect(whenLabel(Date.parse("2026-11-10T23:30:00Z"), late)).toBe("Wed 00:30");
  });
});

describe("Pick teams' aim", () => {
  const board = [1, 2, 3, 4].map((number) => ({ number, state: number < 4 ? "CLAIMED" : "PLAYABLE" }));
  // 10 Nov 2026: "Edit in Pick teams" on a chain move at step 2, after a restart, aimed at step 4: claimed steps were not offered.
  it("keeps a chain move's own step, even one claimed before the climb restarts", () => {
    expect(aimStep(board, 2, 4, true)).toBe(2);
  });
  it("drops a saved aim on a step since cleared, and one the board does not have", () => {
    expect(aimStep(board, 2, 4, false)).toBe(4);
    expect(aimStep(board, 9, 4, true)).toBe(4);
  });
});

describe("the note for cards without a start %", () => {
  // 9 Nov 2026: "5 of 5 have no start % yet" eleven days out read as an error.
  const now = Date.parse("2026-11-10T12:00:00Z");
  it("calls a plan on start records more than 2 days out an early plan", () => {
    expect(noStartNote(5, Date.parse("2026-11-20T19:45:00Z"), now)).toBe("Early plan: 5 of 5 go on their start record. Start % arrive the day before the game week.");
  });
  it("asks for a fresh read closer to kick-off, and says nothing when every card has a source's %", () => {
    expect(noStartNote(2, Date.parse("2026-11-11T19:45:00Z"), now)).toBe("2 of 5 go on their start record: read start % again closer to kick-off.");
    expect(noStartNote(0, Date.parse("2026-11-11T19:45:00Z"), now)).toBeNull();
  });
});
