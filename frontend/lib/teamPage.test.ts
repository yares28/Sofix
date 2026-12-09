import { describe, expect, it } from "vitest";
import { around, rankBy, runIn, zoneOf, type Fixture, type Row } from "./teamPage";

const club = (code: string) => ({ code, name: code, color: "#000000", crest_url: null });
const game = (xp: number): Fixture => ({ opp: club("X"), venue: "H", kickoff: "2026-12-20T15:00:00Z", played: false, outcome: null, gf: null, ga: null, xp, bucket: 3, win: 0.4, round: null });
const row = (pos: number, xp = 1): Row => ({
  club: club(`T${pos}`), pos, pts: 40 - pos, played: 15, gf: 20, ga: 15, gd: 5, form: [], won: 0, drawn: 0, lost: 0, xgf: 0, xga: 0, cs: pos, fts: 0,
  home: [0, 0], away: [0, 0], left: Array.from({ length: 6 }, () => game(xp)),
});
const rows = Array.from({ length: 20 }, (_, i) => row(i + 1, (20 - i) / 10));
const codes = (r: { club: { code: string } }[]) => r.map((x) => x.club.code);

describe("the clubs around a club", () => {
  it("takes two above and two below in the middle of the table", () => {
    expect(codes(around(rows, "T10", 5, 2))).toEqual(["T8", "T9", "T10", "T11", "T12"]);
  });
  it("takes the four below the leader and the four above the last club", () => {
    expect(codes(around(rows, "T1", 5, 2))).toEqual(["T1", "T2", "T3", "T4", "T5"]);
    expect(codes(around(rows, "T2", 5, 2))).toEqual(["T1", "T2", "T3", "T4", "T5"]);
    expect(codes(around(rows, "T20", 5, 2))).toEqual(["T16", "T17", "T18", "T19", "T20"]);
  });
});

describe("the run-in", () => {
  it("orders the five clubs by the expected points of their next five games and marks the club", () => {
    const run = runIn(rows, "T10");
    expect(codes(run)).toEqual(["T8", "T9", "T10", "T11", "T12"]);
    expect(run[0]!.xp).toBeCloseTo(6.5);
    expect(run.filter((r) => r.me).map((r) => r.club.code)).toEqual(["T10"]);
    expect(run.every((r) => r.games.length === 5)).toBe(true);
  });
});

it("ranks a per-game rate with ties sharing the place, low first when low is better", () => {
  expect(rankBy(rows, "T3", (r) => r.cs, true)).toBe(18);
  expect(rankBy(rows, "T3", (r) => r.cs, false)).toBe(3);
  expect(zoneOf(8)).toBe("r16");
  expect(zoneOf(24)).toBe("po");
  expect(zoneOf(25)).toBe("out");
});
