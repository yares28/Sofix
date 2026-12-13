import { describe, expect, it } from "vitest";
import { cardStats, placeText, strong, summaryOf } from "./squadPlayers";
import type { Sheet, Sheets } from "./playerSheet";
import type { DeskEntry, Roles } from "./playerDesk";

const fwd = (goals: number, shots: number, passes: number): Sheet => ({
  pos: "FWD", team: "bayern", starts: 12, seasonStarts: 12, l10: {}, last: [], decAll: 0, cs: 0, pens: 0,
  season: { goals: [goals, 0], ontarget_scoring_att: [shots, 0], accurate_pass: [passes, 0], won_tackle: [0, 0] },
  p90: { n: 10, mins: 900, score: 600, aa: 211, dec: 0 },
});
const SHEETS: Sheets = { asOf: "2026-12-09", players: { me: fwd(0.5, 1.6, 60), a: fwd(0.3, 2, 30), b: fwd(0.1, 1, 50), c: fwd(0.7, 0.5, 20) } };
const ROLES: Roles = { usual: { me: "RW" }, leagues: { bayern: "BL1" }, crests: {}, norms: {} };
const DESK: DeskEntry = {
  last: [["2026-12-08", "Slavia", null, "H", 97]],
  profile: { l5: 60, l15: 71, l40: 72, age: 24, nation: "France", eurIn: 157.58, eurClassic: 105.09 },
  roles: [["RW", 12, 25.2, 20, 11.6, "4-2-3-1"]],
  positions: { avg: { MID: 72.3, FWD: 75 }, games: [] },
};

const at = (name: string, rank: number, value = "1.0", times: number | null = 40) => ({ name, value, rank, of: 100, times, tone: "top" as const });

describe("what counts as a strength", () => {
  it("is the top 30% of his position, so a card never fills up with what he is average at", () => {
    expect(strong(at("Chances created", 30))).toBe(true);
    expect(strong(at("Chances created", 31))).toBe(false);
    expect(cardStats([at("Goals", 5), at("Assists", 40), at("Blocks", 90)]).map((r) => r.name)).toEqual(["goals"]);
  });
  it("is done at least three times: one goal puts a defender above most, who have none", () => {
    expect(strong(at("Goals", 12, "0.04", 1))).toBe(false);
    expect(strong(at("Assists", 12, "0.05", 2))).toBe(false);
    expect(strong(at("Goals", 12, "0.10", 3))).toBe(true);
  });
  it("is never penalties saved: two in forty games is luck, and how many he faced", () => {
    expect(strong(at("Penalties saved", 2, "0.17", 7))).toBe(false);
  });
  it("needs no count for a share or a few-is-better stat", () => {
    expect(strong(at("Fewest errors to a shot", 12, "0.04", null))).toBe(true);
  });
  it("says how high he stands, or how low, never better than he is", () => {
    expect([1 / 603, 43 / 603, 0.3, 0.5].map(placeText)).toEqual(["top 1%", "top 8%", "top 30%", "top 50%"]);
    expect([0.821, 1].map(placeText)).toEqual(["bottom 18%", "bottom 1%"]);
  });
});

describe("summaryOf", () => {
  const s = summaryOf("me", SHEETS, DESK, ROLES)!;
  it("puts on his card the three things he does that rank highest, never one he does little of, and duels once", () => {
    const ranks = [at("Fewest duels lost", 2), at("Duels won %", 8, "66%"), at("Fewest fouls", 9), at("Blocks", 11), at("Duels won", 12), at("Assists", 15), at("Goals", 20)];
    expect(cardStats(ranks).map((r) => [r.value, r.name, placeText(r.place)])).toEqual([["66%", "duels won", "top 8%"], ["1.0", "blocks", "top 11%"], ["1.0", "assists", "top 15%"]]);
    expect(s.card.map((r) => r.place)).toEqual([...s.card].map((r) => r.place).sort((a, b) => a - b));
    expect(s.card.length).toBeGreaterThan(0);
    expect(s.group).toBe("forwards");
    expect(s.of).toBe(4);
  });
  it("never lists a stat none of them has (tackles at 0 for every forward)", () => {
    expect([...s.best, s.weak].map((r) => r?.name)).not.toContain("Tackles won");
  });
  it("carries his page's form, all-around a start, last starts, roles and card positions best first", () => {
    expect(s.form).toEqual([60, 71, 72]);
    expect(s.aa).toBeCloseTo(21.1);
    expect(s.last).toEqual([["2026-12-08", "Slavia", null, 97]]);
    expect(s.roles).toEqual([["RW", 12, 25.2, 11.6]]);
    expect(s.positions).toEqual([["Forward", 75], ["Midfielder", 72]]);
    expect(s.role).toBe("RW");
  });
  it("is null for a player neither the sheets nor the desk know", () => {
    expect(summaryOf("nobody", SHEETS, null, ROLES)).toBeNull();
  });
});
