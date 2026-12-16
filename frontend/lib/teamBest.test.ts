import { describe, expect, it } from "vitest";
import { bestFives, startsOf, type BestFixture } from "./teamBest";
import type { AheadGame } from "./xsAheadGames";
import type { MarketPlayer } from "./play";

const club = (code: string) => ({ code, name: code, color: "#000", crest_url: null });
const fx = (kickoff: string, europe = false): BestFixture => ({ kickoff, venue: "H", opp: club("OPP"), bucket: 3, europe });
const row = (kickoff: string, xs: number, venue: "H" | "A" = "H"): AheadGame => [kickoff, "laliga-es", venue, "Opp", xs, null, 0.1];

const K = "2027-01-03T15:15:00Z";
const squad = [
  { slug: "gk-a", pos: ["GK"] },
  { slug: "gk-b", pos: ["GK"] },
  { slug: "def-a", pos: ["DEF"] },
  { slug: "def-b", pos: ["DEF"] },
  { slug: "mid-a", pos: ["MID"] },
  { slug: "both", pos: ["MID", "FWD"] },
  { slug: "fwd-a", pos: ["FWD"] },
];
const xs: Record<string, number> = { "gk-a": 50, "gk-b": 60, "def-a": 40, "def-b": 45, "mid-a": 55, both: 70, "fwd-a": 65 };
const ahead = Object.fromEntries(Object.entries(xs).map(([slug, x]) => [slug, [row(K, x)]]));

describe("bestFives", () => {
  it("picks the highest xS per slot, whatever the start chance, and fills the extra from the outfield left", () => {
    const [game] = bestFives([fx(K)], squad, ahead, {});
    const picks = Object.fromEntries(game!.slots.map((s) => [s.slot, s.pick?.slug]));
    // "both" (70) plays MID or FWD; the best total puts him where it frees the most: MID both, FWD fwd-a, Extra mid-a.
    expect(picks).toEqual({ GK: "gk-b", DEF: "def-b", MID: "both", FWD: "fwd-a", EX: "mid-a" });
    expect(game!.total).toBe(60 + 45 + 70 + 65 + 55);
  });

  it("lists the next best for each slot below it, never a player already picked", () => {
    const [game] = bestFives([fx(K)], squad, ahead, {});
    const alts = Object.fromEntries(game!.slots.map((s) => [s.slot, s.alts.map((a) => a.slug)]));
    expect(alts.GK).toEqual(["gk-a"]);
    expect(alts.DEF).toEqual(["def-a"]);
    expect(alts.EX).toEqual(["def-a"]);
  });

  it("lists every other player who fits each slot, best first, however many there are", () => {
    const backs = ["d1", "d2", "d3", "d4"].map((slug) => ({ slug, pos: ["DEF"] }));
    const more = { ...ahead, d1: [row(K, 30)], d2: [row(K, 20)], d3: [row(K, 35)], d4: [row(K, 10)] };
    const [game] = bestFives([fx(K)], [...squad, ...backs], more, {});
    const def = game!.slots.find((s) => s.slot === "DEF")!;
    expect(def.alts.map((a) => a.slug)).toEqual(["def-a", "d3", "d1", "d2", "d4"]);
  });

  it("joins each game to his row by kick-off (a time not set yet reads midnight) and venue, and leaves out games nobody has a row for", () => {
    const moved = { ...ahead, "fwd-a": [row("2027-01-03T00:00:00Z", 65)], "def-b": [row(K, 45, "A")] };
    const games = bestFives([fx(K), fx("2027-02-20T20:00:00Z")], squad, moved, {});
    expect(games).toHaveLength(1);
    const picks = Object.fromEntries(games[0]!.slots.map((s) => [s.slot, s.pick?.slug]));
    expect(picks.FWD).toBe("fwd-a");
    expect(picks.DEF).toBe("def-a"); // def-b's row is an away game: another club's, not this one
  });

  it("shows a game's start chance only when a source gave one for that game", () => {
    const starts = { both: [{ kickoff: K, p: 0.62, source: "futbolfantasy" as const }], "fwd-a": [{ kickoff: "2027-01-20T20:00:00Z", p: 0.9, source: "sorare" as const }] };
    const [game] = bestFives([fx(K)], squad, ahead, starts);
    const by = Object.fromEntries(game!.slots.map((s) => [s.pick?.slug, s.pick?.start]));
    expect(by.both).toEqual({ p: 0.62, source: "futbolfantasy" });
    expect(by["fwd-a"]).toBeNull();
  });

  it("leaves a slot empty when no player of it has a row", () => {
    const [game] = bestFives([fx(K)], squad.filter((p) => !p.pos.includes("GK")), ahead, {});
    expect(game!.slots.find((s) => s.slot === "GK")!.pick).toBeNull();
  });
});

describe("startsOf", () => {
  it("takes every published game's chance with its source, skipping a game with none", () => {
    const fixture = { opponent: "Getafe", opponentCrest: null, venue: "H" as const, kickoff: K };
    const market = [
      { slug: "both", pStart: 0.62, startSource: "futbolfantasy", fixture, next: { p: 0.9, pStart: 0.88, startSource: "sorare", x: 50, fixture: { ...fixture, kickoff: "2027-01-10T20:00:00Z" } } },
      { slug: "other", pStart: 0.5, startSource: "sofix", fixture },
      { slug: "mid-a", fixture },
    ] as unknown as MarketPlayer[];
    expect(startsOf(market, new Set(["both", "mid-a"]))).toEqual({
      both: [
        { kickoff: K, p: 0.62, source: "futbolfantasy" },
        { kickoff: "2027-01-10T20:00:00Z", p: 0.88, source: "sorare" },
      ],
    });
  });
});
