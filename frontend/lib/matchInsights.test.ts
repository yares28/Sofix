import { describe, expect, it } from "vitest";
import { insightsFor, type MatchInsights } from "./matchInsights";

const block: MatchInsights = {
  builtAt: "2026-12-16T06:00:00Z",
  since: "2025/26",
  names: { RMA: "Real Madrid", GET: "Getafe" },
  clubs: {
    RMA: [
      { f: "7/8", t: "home wins this season", w: 0.005, at: "H" },
      { f: "0.8", t: "goals conceded a game, the fewest in LaLiga (usual 1.5)", w: 0.03, k: "goals against" },
      { f: "13", t: "LaLiga games in a row with a goal", w: 0.01 },
    ],
    GET: [{ f: "0/8", t: "away wins this season", w: 0.004, at: "A" }],
  },
  pairs: {
    "GET-RMA": [
      { f: "0.5 · 0.8", t: "goals a game: Getafe score the fewest in LaLiga, Real Madrid concede the fewest", w: 0.001, uses: { GET: "goals", RMA: "goals against" } },
      { f: "7", t: "Real Madrid home games in a row unbeaten against Getafe", w: 0.002, home: "RMA" },
    ],
  },
  strips: { GET: [{ pos: "DEF", v: 61, u: 51, n: 9, d: 0.19 }] },
  players: {
    RMA: { GET: [{ slug: "courtois", name: "Thibaut Courtois", v: 66.5, n: 4, u: 53.1, w: 0.012 }, { slug: "rudiger", name: "Antonio Rüdiger", v: 40, n: 3, u: 51, w: 0.02 }] },
    GET: { RMA: [{ slug: "abqar", name: "Abdelkabir Abqar", v: 33, n: 3, u: 43, w: 0.015 }] },
  },
};

describe("insightsFor", () => {
  it("keeps each fact to its venue and says a pair's figure once", () => {
    const home = insightsFor(block, { club: "RMA", opp: "GET", home: true, europe: false, five: ["courtois"] });
    expect(home.mine.map((f) => f.f)).toEqual(["7/8", "13", "40"]); // conceded is in the pair; Rüdiger is not in the five
    expect(home.both).toHaveLength(2);
    expect(home.them.map((f) => f.t)).toEqual(["away wins this season", "Sorare points a start for Abdelkabir Abqar against Real Madrid, 3 starts (usual 43)"]);
    expect(home.vs).toEqual({ courtois: { v: 66.5, n: 4, u: 53.1 } });
    expect(home.strip?.since).toBe("2025/26");

    const away = insightsFor(block, { club: "RMA", opp: "GET", home: false, europe: false, five: [] });
    expect(away.mine.some((f) => f.t === "home wins this season")).toBe(false);
    expect(away.both.map((f) => f.f)).toEqual(["0.5 · 0.8"]); // Real Madrid's home run is not this game
    expect(away.them).toEqual([{ f: "33", t: "Sorare points a start for Abdelkabir Abqar against Real Madrid, 3 starts (usual 43)" }]);
  });

  it("gives a European game the club's own column alone", () => {
    const cup = insightsFor(block, { club: "RMA", opp: "GET", home: true, europe: true, five: ["courtois"] });
    expect(cup.both).toEqual([]);
    expect(cup.them).toEqual([]);
    expect(cup.strip).toBeNull();
    expect(cup.vs).toEqual({});
    expect(cup.mine).toHaveLength(3);
  });
});
