import { describe, expect, it } from "vitest";
import { fieldAverage, leaders, statGroups, statLabel, statPlayers, statShown, statValue } from "./statLeaders";
import type { Sheet, Sheets } from "./playerSheet";
import type { MarketPlayer } from "./play";

const sheet = (starts: number, season: Sheet["season"]): Sheet => ({ pos: "FWD", team: "t", starts, season, seasonStarts: starts, l10: {}, last: [], decAll: 0, cs: 0, pens: 0 });
const market = (slug: string): MarketPlayer => ({ slug, name: slug.toUpperCase(), pos: "FWD", club: "Club", crest: null, average: 50, projection: null, eur: null, pic: `https://assets.sorare.com/${slug}.png` });

const sheets: Sheets = {
  asOf: "2026-10-15",
  players: {
    a: sheet(25, { goals: [0.9, 30], accurate_pass: [20, 2] }),
    b: sheet(4, { goals: [1.2, 40] }),
    c: sheet(30, { goals: [0.9, 30], brand_new_stat: [1, 1] }),
    gone: sheet(40, { goals: [2, 60] }),
  },
};
const players = statPlayers(sheets, [market("a"), market("b"), { ...market("c"), pos: "MID" }], [
  { slug: "c-limited", player: "c", name: "C", pos: "FWD", rarity: "limited", inSeason: true, level: 1, average: 50, club: null, pic: "https://assets.sorare.com/c-limited.png" },
  { slug: "c-rare", player: "c", name: "C", pos: "FWD", rarity: "rare", inSeason: true, level: 1, average: 50, club: null, pic: "https://assets.sorare.com/c-rare.png" },
]);

describe("stat leaders", () => {
  it("ranks current LaLiga players by their mean per start, highest first, more starts first on a tie", () => {
    expect(leaders(players, "goals", 3).map((p) => [p.slug, p.value])).toEqual([["b", 1.2], ["c", 0.9], ["a", 0.9]]);
  });
  it("leaves out players under the starts asked for and those with no number for the action", () => {
    expect(leaders(players, "goals", 10).map((p) => p.slug)).toEqual(["c", "a"]);
    expect(leaders(players, "accurate_pass", 3).map((p) => p.slug)).toEqual(["a"]);
  });
  it("draws a player you own as your rarest card", () => {
    expect(players.map((p) => [p.slug, p.mine, p.pic.split("/").pop()])).toEqual([["a", false, "a.png"], ["b", false, "b.png"], ["c", true, "c-rare.png"]]);
  });
  it("narrows to one position and averages the field with a missing action counted as none", () => {
    sheets.players.c!.pos = "MID";
    const mixed = statPlayers(sheets, [market("a"), market("c")]);
    expect(leaders(mixed, "goals", 3, "FWD").map((p) => p.slug)).toEqual(["a"]);
    expect(fieldAverage(mixed, "accurate_pass", 10)).toEqual({ players: 2, mean: 10 });
    expect(fieldAverage(mixed, "goals", 10, "MID")).toEqual({ players: 1, mean: 0.9 });
  });
  it("offers only the actions some player has, an unknown one under Other by its words", () => {
    expect(statGroups(players)).toEqual([
      { name: "Attacking", stats: [{ key: "goals", label: "Goals" }] },
      { name: "Passing", stats: [{ key: "accurate_pass", label: "Accurate passes" }] },
      { name: "Other", stats: [{ key: "brand_new_stat", label: "Brand new stat" }] },
    ]);
    expect(statLabel("double_double")).toBe("Double-doubles");
  });
  it("prints two decimals under ten and one above", () => {
    expect([statValue(0.915), statValue(84.53)]).toEqual(["0.92", "84.5"]);
  });
  it("adds points per 90 from his timed starts, per euro only with a price, and his share from decisive actions", () => {
    const timed: Sheets = {
      asOf: "2026-11-30",
      players: {
        // 10 starts, 800 minutes: score 600, all-around 300, decisive level above 35: 60
        oya: { ...sheet(10, { goals: [0.5, 10] }), p90: { n: 10, mins: 800, score: 600, aa: 300, dec: 60 } },
        free: { ...sheet(10, {}), p90: { n: 10, mins: 900, score: 400, aa: 100, dec: 0 } },
        old: sheet(10, {}), // a sheet published before minutes were kept
      },
    };
    const ranked = statPlayers(timed, [{ ...market("oya"), eur: 12.5 }, market("free"), market("old")]);
    const oya = ranked.find((p) => p.slug === "oya")!;
    expect(oya.stats.aa90).toBeCloseTo(33.75);
    expect(oya.stats.score90).toBeCloseTo(67.5);
    expect(oya.stats.aa90eur).toBeCloseTo(2.7);
    expect(oya.stats.decShare).toBeCloseTo(0.1);
    expect(oya.mins).toBe(80);
    expect(oya.eur).toBe(12.5);
    expect(ranked.find((p) => p.slug === "free")!.stats.aa90eur).toBeUndefined(); // no price: left out, never free
    expect(ranked.find((p) => p.slug === "old")!.stats.aa90).toBeUndefined();
    expect(leaders(ranked, "aa90eur", 10).map((p) => p.slug)).toEqual(["oya"]);
    expect(fieldAverage(ranked, "aa90", 10)).toEqual({ players: 2, mean: (33.75 + 10) / 2 }); // "old" is not counted as nought
    expect(statGroups(ranked)[0]).toEqual({
      name: "Points",
      stats: [
        { key: "aa90", label: "All-around points per 90" },
        { key: "score90", label: "Score per 90" },
        { key: "aa90eur", label: "All-around per 90 per €" },
        { key: "decShare", label: "Share from decisive actions" },
      ],
    });
  });
  it("prints each points number in its own unit", () => {
    expect(statShown("aa90", 6.234)).toBe("6.2");
    expect(statShown("aa90eur", 2.7)).toBe("2.70");
    expect(statShown("decShare", 0.334)).toBe("33%");
    expect(statShown("goals", 0.92)).toBe("0.92");
  });
});

