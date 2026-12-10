import { describe, expect, it } from "vitest";
import { ANY, budgetOf, choice, columnsOf, customTeam, ladder, outText, ranked, readable, sortOf, tier, within, type Sort, type Tile } from "./squads";
import fixture from "../e2e/fixtures/squads-response.json";
import pairFixture from "../e2e/fixtures/squads-pair-response.json";

const BOARD = [{ target: 320, cash: 0, essence: 500 }, { target: 360, cash: 5, essence: 0 }, { target: 380, cash: 10, essence: 0 }];

describe("within", () => {
  it("takes the last frontier entry whose budget fits, none when even the cheapest does not", () => {
    const lane = [{ id: 0, from: 10 }, { id: 1, from: 20 }, { id: 2, from: 30 }];
    expect(within(lane, 25)?.id).toBe(1);
    expect(within(lane, 30)?.id).toBe(2);
    expect(within(lane, 9)).toBeNull();
  });
});

describe("ladder", () => {
  it("climbs on a clear and goes back to the first step on a miss, as the backend's squads.ladder does", () => {
    const out = ladder([[330], [370], [300], [330], [null], [370]], BOARD);
    expect(out.rungs.map((r) => r[0]!.res)).toEqual(["clear", "clear", "miss", "clear", "skip", "clear"]);
    expect(out.rungs.map((r) => r[0]!.target)).toEqual([320, 360, 380, 320, 360, 360]);
    expect(out.rungs[2]![0]!.back).toBe(true);
    expect([out.clears, out.cash, out.essence, out.top]).toEqual([4, 10, 1000, 360]);
  });
  it("with two tries in a round, a miss is forgiven when the next try clears", () => {
    const out = ladder([[300, 330], [330, 300]], BOARD);
    expect(out.rungs[0]!.map((r) => r.res)).toEqual(["miss", "clear"]);
    expect(out.rungs[1]!.map((r) => r.target)).toEqual([360, 360]); // 330 missed 360, then 300 missed it too: back to 320
    expect(out.rungs[1]![1]!.back).toBe(true);
    expect(out.clears).toBe(1);
  });
});

describe("the step clock", () => {
  const board = [{ target: 320, cash: 0, essence: 500 }, { target: 360, cash: 5, essence: 0 }, { target: 380, cash: 10, essence: 0 }];
  it("gives a step started right after a clear until the end of the next matchday, as the backend does", () => {
    const out = ladder([[330, 300], [370]], board);
    expect(out.rungs.flat().map((x) => x.target)).toEqual([320, 360, 360]);
    expect(out.clears).toBe(2);
    expect(out.rungs[0]![1]!.back).toBe(false);
  });
  it("fails a step on its fourth miss", () => {
    const out = ladder([[330, 300, 300, 300, 300, 330]], board);
    expect(out.rungs[0]!.map((x) => x.target)).toEqual([320, 360, 360, 360, 360, 320]);
    expect(out.rungs[0]![4]!.back).toBe(true);
  });
});

describe("tier", () => {
  it("is the highest prize line a score reached", () => {
    const lines = [{ score: 329, cash: 0, essence: 250 }, { score: 376, cash: 0, essence: 500 }];
    expect([tier(300, lines), tier(330, lines), tier(400, lines), tier(null, lines)]).toEqual([-1, 0, 1, -1]);
  });
});

const tile = (club: string, pro: { from: number; toBuy: number; full: number; over: number }[], arena: { from: number; toBuy: number; full: number; started: number }[] = []): Tile => ({
  club, crest: null, games: 10, promoted: false,
  pro: { "0.9": { full: pro.map((p, id) => ({ id, ...p, from: p.full, mean: 300, cov: 1 })), owned: pro.map((p, id) => ({ id, ...p, mean: 300, cov: 1 })) } },
  arena: { full: arena.map((a, id) => ({ id, ...a, from: a.full, mean: 290 })), owned: arena.map((a, id) => ({ id, ...a, mean: 290 })) },
});

describe("choice and ranked", () => {
  const s = { budget: 30, target: 0.9 as const, mine: true };
  it("prices a club both ways and says when nothing fits", () => {
    const t = tile("A", [{ from: 20, toBuy: 20, full: 35, over: 4 }]);
    expect(choice(t, s)).toMatchObject({ mode: "pro", price: 20 });
    expect(choice(t, { ...s, mine: false })).toMatchObject({ mode: "none", cheapest: 35 });
  });
  it("takes the Arena seven only when all five started in the target's share of games", () => {
    const pro = [{ from: 25, toBuy: 25, full: 25, over: 3 }];
    expect(choice(tile("A", pro, [{ from: 12, toBuy: 12, full: 12, started: 0.95 }]), s).mode).toBe("arena");
    expect(choice(tile("A", pro, [{ from: 12, toBuy: 12, full: 12, started: 0.77 }]), s).mode).toBe("pro");
  });
  it("orders the clubs that fit by games over the first step, then price, and the rest after", () => {
    const order = ranked([
      tile("Over", [{ from: 50, toBuy: 50, full: 50, over: 9 }]),
      tile("Cheap", [{ from: 10, toBuy: 10, full: 10, over: 5 }]),
      tile("Best", [{ from: 28, toBuy: 28, full: 28, over: 8 }]),
      tile("Same", [{ from: 9, toBuy: 9, full: 9, over: 5 }]),
    ], s).map((x) => x.tile.club);
    expect(order).toEqual(["Best", "Same", "Cheap", "Over"]);
  });
  it("with no budget, every club shows its cheapest team at the target", () => {
    const t = tile("A", [{ from: 20, toBuy: 20, full: 35, over: 4 }, { from: 60, toBuy: 60, full: 70, over: 9 }]);
    expect(choice(t, { ...s, budget: null })).toMatchObject({ mode: "pro", price: 20, entry: { id: 0 } });
    expect(choice(t, { ...s, budget: null, mine: false })).toMatchObject({ mode: "pro", price: 35 });
    expect(budgetOf(undefined)).toBeNull();
    expect(budgetOf("")).toBeNull();
    expect(budgetOf("42")).toBe(42);
  });
  it("orders the clubs by price, points a game or points per euro, those short of the target and over budget after", () => {
    const t = (club: string, price: number, mean: number) => {
      const x = tile(club, [{ from: price, toBuy: price, full: price, over: 1 }]);
      x.pro["0.9"]!.owned[0]!.mean = mean;
      return x;
    };
    const tiles = [t("Dear", 60, 420), t("Cheap", 10, 300), t("Mid", 30, 390), t("Over", 99, 500)];
    const order = (sort: Sort) => ranked(tiles, { ...s, budget: 80, sort }).map((x) => x.tile.club);
    expect(order("price")).toEqual(["Cheap", "Mid", "Dear", "Over"]);
    expect(order("points")).toEqual(["Dear", "Mid", "Cheap", "Over"]);
    expect(order("value")).toEqual(["Cheap", "Mid", "Dear", "Over"]); // 30, 13 and 7 points a euro
    expect(sortOf("value")).toBe("value");
    expect(sortOf("nonsense")).toBe("best");
  });
  it("a club with no team at the target shows the best coverage below it, after the clubs that reach it", () => {
    // Bayern, 10 Dec 2026: no buyable forward started two of twelve games, so no team fields five in 90% of them
    const bayern = tile("Bayern", []);
    bayern.pro["0.8"] = { full: [], owned: [{ id: 7, from: 185, toBuy: 185, full: 185, over: 9, mean: 400, cov: 0.83 }] };
    bayern.pro["0.7"] = { full: [], owned: [{ id: 6, from: 147, toBuy: 147, full: 147, over: 8, mean: 390, cov: 0.75 }] };
    expect(choice(bayern, { ...s, budget: null })).toMatchObject({ mode: "short", lane: "0.8", price: 185, entry: { cov: 0.83 } });
    expect(choice(bayern, { ...s, budget: 150 })).toMatchObject({ mode: "short", lane: "0.7", price: 147 });
    expect(choice(bayern, s)).toMatchObject({ mode: "none" });
    const order = ranked([bayern, tile("Fits", [{ from: 29, toBuy: 29, full: 29, over: 1 }])], { ...s, budget: null }).map((x) => x.tile.club);
    expect(order).toEqual(["Fits", "Bayern"]);
  });
  it("at the start of season, a club with no team at the target shows the best team inside the budget with its coverage, after those that reach it", () => {
    const short = tile("Short", [{ from: 50, toBuy: 50, full: 50, over: 2 }]);
    short.pro[ANY] = { full: [], owned: [{ id: 9, from: 12, toBuy: 12, full: 20, over: 2, mean: 280, cov: 0.45 }] };
    expect(choice(short, s)).toMatchObject({ mode: "short", price: 12, entry: { cov: 0.45 } });
    const order = ranked([short, tile("Fits", [{ from: 29, toBuy: 29, full: 29, over: 1 }])], s).map((x) => x.tile.club);
    expect(order).toEqual(["Fits", "Short"]);
  });
});

describe("customTeam", () => {
  it("scores a published team exactly as the backend did (each game's best, median and average five, price, coverage)", () => {
    const block = readable(fixture.data)!;
    for (const club of block.clubs.filter((c) => c.teams.some((t) => t.best.length))) { // the clubs the fixture keeps whole
      for (const team of club.teams.slice(0, 6)) {
        const mine = customTeam(club, team.cards, { captain: block.captain, season: block.seasonBonus, firstStep: block.board?.[0]?.target ?? null });
        // the block keeps each player's scores to one decimal, the backend summed the exact ones: five cards and the
        // captain's half drift by at most 0.05 x 5.5, and the published total is rounded again
        mine.best.forEach((v, i) => (v === null ? expect(team.best[i]).toBeNull() : expect(Math.abs(v - team.best[i]!)).toBeLessThan(0.33)));
        expect(mine.toBuy).toBeCloseTo(team.toBuy, 2);
        expect(mine.cov).toBeCloseTo(team.cov, 3);
        expect(mine.over).toBe(team.over);
      }
    }
  });
  it("counts a pair's round by its best try", () => {
    const pair = readable(pairFixture.data)!.clubs[0]!;
    const team = pair.teams[0]!;
    const mine = customTeam(pair, team.cards, { captain: 0.5, season: readable(pairFixture.data)!.seasonBonus, firstStep: 320 });
    expect(mine.cov).toBeCloseTo(team.cov, 3);
    expect(mine.over).toBe(team.over);
  });
});

describe("outText", () => {
  it("says Sorare's injury in plain words with its expected return, or a ban with its games", () => {
    expect(outText({ why: "Facial Injury", back: "2026-12-13", games: null })).toBe("Facial injury, back 13 Dec");
    expect(outText({ why: "ACL Knee Injury", back: null, games: null })).toBe("ACL knee injury");
    expect(outText({ why: "Hamstring", back: "2027-01-10", games: null })).toBe("Hamstring, back 10 Jan");
    expect(outText({ why: "Suspended", back: null, games: 2 })).toBe("Suspended, 2 games");
    expect(outText({ why: "Suspended", back: null, games: 1 })).toBe("Suspended, 1 game");
    expect(outText({ why: "Suspended", back: null, games: null })).toBe("Suspended");
  });
});

describe("columnsOf", () => {
  it("puts the club's European games between its league weeks by date, since the first week shown unless the whole season", () => {
    const weeks = [{ at: "2026-09-05T13:30:00+00:00", week: 1 }, { at: "2026-09-12T13:30:00+00:00", week: 2 }];
    const cups = [{ date: "2026-08-20T18:00:00+00:00" }, { date: "2026-09-10T19:00:00+00:00" }, { date: "2026-09-17T19:00:00+00:00" }];
    expect(columnsOf(weeks, cups, false)).toEqual([{ week: 1 }, { cup: 1 }, { week: 2 }, { cup: 2 }]);
    expect(columnsOf(weeks, cups, true)).toEqual([{ cup: 0 }, { week: 1 }, { cup: 1 }, { week: 2 }, { cup: 2 }]);
    expect(columnsOf(weeks, [], false)).toEqual([{ week: 1 }, { week: 2 }]);
  });
});
