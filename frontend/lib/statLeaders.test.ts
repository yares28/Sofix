import { describe, expect, it } from "vitest";
import { fieldAverage, leaders, playedLine, statGroups, statLabel, statOf, statPlayers, statSentence, statShown, statValue, totalsFromSheets, type Ask, type StatTotals, type Tally } from "./statLeaders";
import type { Sheet } from "./playerSheet";
import type { MarketPlayer } from "./play";

const KEYS = ["accurate_pass", "brand_new_stat", "clean_sheet_60", "duel_won", "goals"];
const tally = (n: number, mins: number, counts: Partial<Record<string, number>> = {}, points: Partial<Tally> = {}): Tally => ({ n, mins, score: 0, aa: 0, dec: 0, v: KEYS.map((key) => counts[key] ?? 0), ...points });
const market = (slug: string): MarketPlayer => ({ slug, name: slug.toUpperCase(), pos: "FWD", club: "Club", crest: null, average: 50, projection: null, eur: null, pic: `https://assets.sorare.com/${slug}.png` });
const all = (key: string, extra: Partial<Ask> = {}): Ask => ({ key, spell: "all", min: 450, ...extra });

const totals: StatTotals = {
  asOf: "2026-12-10",
  keys: KEYS,
  players: {
    // a regular who wins 8 duels a 90; a substitute with three starts who wins 9; one who hardly played
    regular: { pos: "FWD", start: tally(20, 1800, { duel_won: 160, goals: 10, accurate_pass: 400, clean_sheet_60: 5 }), bench: null },
    sub: { pos: "FWD", start: tally(3, 180, { duel_won: 12, goals: 1 }), bench: tally(18, 360, { duel_won: 42, goals: 5 }) },
    mid: { pos: "MID", start: tally(30, 2700, { goals: 15, brand_new_stat: 3 }), bench: tally(1, 10, { goals: 1 }) },
    brief: { pos: "FWD", start: null, bench: tally(6, 90, { duel_won: 30 }) },
    gone: { pos: "FWD", start: tally(40, 3600, { goals: 90 }), bench: null },
  },
};
const players = statPlayers(totals, ["regular", "sub", "mid", "brief"].map(market), [
  { slug: "mid-limited", player: "mid", name: "M", pos: "FWD", rarity: "limited", inSeason: true, level: 1, average: 50, club: null, pic: "https://assets.sorare.com/mid-limited.png" },
  { slug: "mid-rare", player: "mid", name: "M", pos: "FWD", rarity: "rare", inSeason: true, level: 1, average: 50, club: null, pic: "https://assets.sorare.com/mid-rare.png" },
]);
const ranked = (ask: Ask) => leaders(players, KEYS, ask).map((p) => [p.slug, Number(p.value.toFixed(2))]);

describe("stat leaders", () => {
  it("ranks per 90 over every minute, so a substitute who does more than a regular stands above him", () => {
    expect(ranked(all("duel_won"))).toEqual([["sub", 9], ["regular", 8]]);
  });
  it("counts only the starts or only the spells off the bench when asked, each with its own minutes", () => {
    expect(ranked(all("duel_won", { spell: "start" }))).toEqual([["regular", 8]]); // the substitute started 180 minutes
    expect(ranked(all("duel_won", { spell: "bench", min: 200 }))).toEqual([["sub", 10.5]]);
  });
  it("leaves out players under every list's minutes and those who left the league", () => {
    expect(players.map((p) => p.slug)).toEqual(["regular", "sub", "mid"]);
    expect(ranked(all("goals", { min: 900 })).map(([slug]) => slug)).toEqual(["mid", "regular"]);
  });
  it("puts more minutes first on a tie", () => {
    const even = statPlayers({ ...totals, players: { x: { pos: "FWD", start: tally(5, 450, { goals: 5 }), bench: null }, y: { pos: "FWD", start: tally(10, 900, { goals: 10 }), bench: null } } }, [market("x"), market("y")]);
    expect(leaders(even, KEYS, all("goals")).map((p) => p.slug)).toEqual(["y", "x"]);
  });
  it("says what a number rests on", () => {
    const [sub, regular] = leaders(players, KEYS, all("duel_won"));
    expect([sub!, regular!].map(playedLine)).toEqual(["3 starts · 18 off the bench", "20 starts · 1,800 min"]);
    expect(playedLine(leaders(players, KEYS, all("duel_won", { spell: "bench", min: 200 }))[0]!)).toBe("18 off the bench · 360 min");
    expect(playedLine({ starts: 1, subs: 0 })).toBe("1 start");
  });
  it("judges the score and the per-game awards on starts whatever is asked, the awards per start", () => {
    expect(ranked(all("clean_sheet_60"))).toEqual([["regular", 0.25]]);
    const scored = statPlayers({ ...totals, players: { s: { pos: "FWD", start: tally(10, 900, {}, { score: 600, aa: 200, dec: 50 }), bench: tally(20, 300, {}, { score: 740, aa: 40, dec: 0 }) } } }, [market("s")]);
    expect(leaders(scored, KEYS, all("score90"))[0]).toMatchObject({ value: 60, mins: 900, starts: 10, subs: 0 }); // not 100.5 with the bench's 35 a spell
    expect(leaders(scored, KEYS, all("aa90"))[0]).toMatchObject({ value: 18, mins: 1200, starts: 10, subs: 20 });
  });
  it("draws a player you own as your rarest card", () => {
    expect(players.map((p) => [p.slug, p.mine, p.pic.split("/").pop()])).toEqual([["regular", false, "regular.png"], ["sub", false, "sub.png"], ["mid", true, "mid-rare.png"]]);
  });
  it("narrows to one position and averages the field with an action never done counted as none", () => {
    expect(ranked(all("goals", { pos: "MID" })).map(([slug]) => slug)).toEqual(["mid"]);
    expect(fieldAverage(players, KEYS, all("accurate_pass"))).toEqual({ players: 3, mean: 20 / 3 });
  });
  it("offers only the actions some player has done, an unknown one under Other by its words", () => {
    expect(statGroups(players, KEYS).slice(1)).toEqual([
      { name: "Attacking", stats: [{ key: "goals", label: "Goals" }] },
      { name: "Passing", stats: [{ key: "accurate_pass", label: "Accurate passes" }] },
      { name: "Defending", stats: [{ key: "duel_won", label: "Duels won" }, { key: "clean_sheet_60", label: "Clean sheets (60 min)" }] },
      { name: "Other", stats: [{ key: "brand_new_stat", label: "Brand new stat" }] },
    ]);
    expect(statLabel("double_double")).toBe("Double-doubles");
  });
  it("says per 90, or per start for what is given once a game", () => {
    expect([statSentence("duel_won", "Duels won").per, statSentence("clean_sheet_60", "Clean sheets").per]).toEqual(["per 90", "per start"]);
  });
  it("adds points per 90, per euro only with a price, and his share from decisive actions", () => {
    const timed: StatTotals = {
      ...totals,
      players: {
        oya: { pos: "FWD", start: tally(10, 800, { goals: 5 }, { score: 600, aa: 300, dec: 60 }), bench: null },
        free: { pos: "FWD", start: tally(10, 900, {}, { score: 400, aa: 100, dec: 0 }), bench: null },
      },
    };
    const priced = statPlayers(timed, [{ ...market("oya"), eur: 12.5 }, market("free")]);
    const [oya, free] = priced;
    const at = (key: string) => statOf(oya!, KEYS, key, "all");
    expect(at("aa90")).toBeCloseTo(33.75);
    expect(at("score90")).toBeCloseTo(67.5);
    expect(at("aa90eur")).toBeCloseTo(2.7);
    expect(at("decShare")).toBeCloseTo(0.1);
    expect(statOf(free!, KEYS, "aa90eur", "all")).toBeUndefined(); // no price: left out, never free
    expect(fieldAverage(priced, KEYS, all("aa90eur")).players).toBe(1);
    expect(statGroups(priced, KEYS)[0]).toEqual({
      name: "Points",
      stats: [
        { key: "aa90", label: "All-around points per 90" },
        { key: "score90", label: "Score per 90" },
        { key: "aa90eur", label: "All-around per 90 per €" },
        { key: "decShare", label: "Share from decisive actions" },
      ],
    });
  });
  it("reads the stat sheets' starts until the totals are published, leaving out a sheet without minutes", () => {
    const sheet: Sheet = { pos: "FWD", team: "t", starts: 10, season: { goals: [0.5, 10] }, seasonStarts: 10, l10: {}, last: [], decAll: 0, cs: 0, pens: 0 };
    const made = totalsFromSheets({ asOf: "2026-12-10", players: { a: { ...sheet, p90: { n: 10, mins: 750, score: 500, aa: 100, dec: 50 } }, old: sheet } });
    const [a] = statPlayers(made, [market("a"), market("old")]);
    expect(Object.keys(made.players)).toEqual(["a"]);
    expect(a!.bench).toBeNull();
    expect(statOf(a!, made.keys, "goals", "all")).toBeCloseTo(0.6);
  });
  it("prints two decimals under ten and one above", () => {
    expect([statValue(0.915), statValue(84.53)]).toEqual(["0.92", "84.5"]);
  });
  it("prints each points number in its own unit", () => {
    expect(statShown("aa90", 6.234)).toBe("6.2");
    expect(statShown("aa90eur", 2.7)).toBe("2.70");
    expect(statShown("decShare", 0.334)).toBe("33%");
    expect(statShown("goals", 0.92)).toBe("0.92");
  });
});
