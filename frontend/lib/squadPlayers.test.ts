import { describe, expect, it } from "vitest";
import { cardStats, summaryOf } from "./squadPlayers";
import type { Sheet, Sheets } from "./playerSheet";
import type { DeskEntry, Roles } from "./playerDesk";

const fwd = (goals: number, shots: number, passes: number): Sheet => ({
  pos: "FWD", team: "bayern", starts: 12, seasonStarts: 12, l10: {}, last: [], decAll: 0, cs: 0, pens: 0,
  season: { goals: [goals, 0], ontarget_scoring_att: [shots, 0], accurate_pass: [passes, 0], won_tackle: [0, 0] },
  p90: { n: 10, mins: 900, score: 600, aa: 211, dec: 0 },
});
const SHEETS: Sheets = { asOf: "2026-12-09", players: { me: fwd(0.5, 1.6, 40), a: fwd(0.3, 2, 30), b: fwd(0.1, 1, 50), c: fwd(0.7, 0.5, 20) } };
const ROLES: Roles = { usual: { me: "RW" }, leagues: { bayern: "BL1" }, crests: {}, norms: {} };
const DESK: DeskEntry = {
  last: [["2026-12-08", "Slavia", null, "H", 97]],
  profile: { l5: 60, l15: 71, l40: 72, age: 24, nation: "France", eurIn: 157.58, eurClassic: 105.09 },
  roles: [["RW", 12, 25.2, 20, 11.6, "4-2-3-1"]],
  positions: { avg: { MID: 72.3, FWD: 75 }, games: [] },
};

describe("summaryOf", () => {
  const s = summaryOf("me", SHEETS, DESK, ROLES)!;
  it("puts on his card the three things he does that rank highest, never one he does little of, and duels once", () => {
    const at = (name: string, rank: number, value = "1.0") => ({ name, value, rank, of: 100, tone: "top" as const });
    const ranks = [at("Fewest duels lost", 2), at("Duels won %", 8, "66%"), at("Fewest fouls", 9), at("Blocks", 11), at("Duels won", 12), at("Assists", 15), at("Goals", 20)];
    expect(cardStats(ranks).map((r) => [r.value, r.name, r.rank])).toEqual([["66%", "duels won", 8], ["1.0", "blocks", 11], ["1.0", "assists", 15]]);
    expect(s.card.map((r) => r.rank)).toEqual([...s.card].map((r) => r.rank).sort((a, b) => a - b));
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
