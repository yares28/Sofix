import { describe, expect, it } from "vitest";
import { chartGames, chartHeight, curve, layout, nearest, smooth, splitSeasons, type ChartGame } from "./gamesChart";
import type { SavedGame } from "./playerHistory";

const saved = (over: Partial<SavedGame> = {}): SavedGame => ({
  game_id: "g", date: "2026-09-01T19:00:00Z", competition: "laliga-es", home: "Real Sociedad", away: "Getafe", status: "FINAL",
  played: true, started: true, mins: 90, score: 60, yellow: 1, red: false, sofix_x: 50, sorare_x: 65, ff_start: 0.7, read_at: null, ...over,
});
const NOW = new Date("2026-12-14T12:00:00Z");
const DAY = 86_400_000;
/** `n` games a week apart, the last on `until`. */
const run = (n: number, until: string, over: Partial<ChartGame> = {}): ChartGame[] => Array.from({ length: n }, (_, i) => ({
  id: `${until}-${i}`, date: new Date(Date.parse(until) - (n - 1 - i) * 5 * DAY).toISOString(), competition: "LaLiga", venue: "H", opponent: "Getafe", kind: "start", score: 40 + (i % 5) * 10, ...over,
}));

describe("his games for the chart", () => {
  it("names his side and the opponent: his club, his country, and the club he left", () => {
    const club = (d: number, over: Partial<SavedGame>) => saved({ game_id: `${d}`, date: new Date(Date.parse("2026-04-01T19:00:00Z") + d * DAY).toISOString(), ...over });
    const { games } = chartGames({
      history: [
        club(0, { home: "Girona", away: "Celta" }), club(7, { home: "Betis", away: "Girona" }), club(14, { home: "Girona", away: "Barcelona" }), // he left Girona for Barcelona
        club(140, { home: "Barcelona", away: "Celta" }), club(147, { home: "Girona", away: "Barcelona" }), club(154, { home: "Barcelona", away: "Betis" }),
        club(157, { home: "Spain", away: "Croatia", competition: "uefa-nations-league" }), club(160, { home: "England", away: "Spain", competition: "uefa-nations-league" }),
      ], club: "FC Barcelona", crests: {}, ahead: [], next: [], now: NOW,
    });
    expect(games.map((g) => `${g.venue} ${g.opponent}`)).toEqual(["H Celta", "A Betis", "H Barcelona", "H Celta", "A Girona", "H Betis", "H Croatia", "A England"]);
  });
  it("keeps a game he missed, one under review and one not read apart from a score of nought", () => {
    const { games } = chartGames({
      history: [
        saved({ game_id: "a", date: "2026-09-01T19:00:00Z" }), saved({ game_id: "b", date: "2026-09-02T19:00:00Z", started: false, mins: 20 }),
        saved({ game_id: "c", date: "2026-09-03T19:00:00Z", status: "DID_NOT_PLAY", played: false, started: false, score: 0 }),
        saved({ game_id: "d", date: "2026-09-04T19:00:00Z", status: null, played: null, started: null, score: null }),
        saved({ game_id: "e", date: "2026-09-05T19:00:00Z", status: "REVIEWING" }), saved({ game_id: "f", date: "2026-09-06T19:00:00Z", started: null }),
        saved({ game_id: "z", date: "2026-09-07T19:00:00Z", status: "PENDING", played: false, started: false, score: 0 }),
      ], club: "Real Sociedad", crests: {}, ahead: [], next: [], now: NOW,
    });
    expect(games.map((g) => [g.kind, g.score, !!g.review])).toEqual([["start", 60, false], ["on", 60, false], ["out", null, false], ["unread", null, false], ["start", 60, true], ["played", 60, false], ["unread", null, false]]);
  });
  it("adds his games to come with range, chance and FDR, once each, and a crest for every opponent one is known for", () => {
    const ahead = [
      { kickoff: "2026-12-14T11:00:00Z", competition: "laliga-es", venue: "H" as const, opponent: "Getafe", xs: 44, crest: "g.png" },
      { kickoff: "2026-12-20T17:30:00Z", competition: "uefa-europa-league", venue: "A" as const, opponent: "Lyon", xs: 51, crest: null, fdr: { band: 4, title: "Underdog · difficulty 60 of 100 (lower is easier)" } },
    ];
    const next = [{ kickoff: "2026-12-20T17:30:00Z", opponent: "Lyon", crest: "l.png", venue: "A" as const, score: 50, low: 30, high: 76, game: { pDec: 0.4, decIf: 75 } }];
    const out = chartGames({ history: [saved({ date: "2026-12-14T11:00:00Z", status: "PENDING", played: null, score: null })], club: "Real Sociedad", crests: { "Getafe Club de Fútbol": "other.png" }, ahead, next, now: NOW });
    expect(out.games).toHaveLength(2); // the one being played is in both sources
    expect(out.games[1]).toMatchObject({ kind: "next", competition: "Europa League", score: 51, low: 30, high: 76, chance: { pct: 40, score: 75 }, fdr: { band: 4, label: "Underdog" } });
    expect(out.crests).toEqual({ Getafe: "g.png", Lyon: "l.png" });
    // With no forecast ahead of him, the plans' next games stand in.
    expect(chartGames({ history: [], club: null, crests: {}, ahead: [], next, now: NOW }).games).toMatchObject([{ kind: "next", score: 50, opponent: "Lyon" }]);
  });
});

describe("the two seasons", () => {
  it("draws the season of his latest game and the one before it", () => {
    const both = splitSeasons([...run(3, "2026-05-20T19:00:00Z"), ...run(2, "2026-12-10T19:00:00Z")]);
    expect([both.year, both.up.length, both.down.length]).toEqual([2026, 2, 3]);
    const last = splitSeasons(run(3, "2026-05-20T19:00:00Z"));
    expect([last.year, last.up.length, last.down.length]).toEqual([2025, 3, 0]);
  });
});

describe("the average line", () => {
  it("leans on the games around each one and skips those without a score", () => {
    expect(smooth([50, null, 50, 50]).map((v) => v && Math.round(v))).toEqual([50, null, 50, 50]);
    const spike = smooth([40, 40, 100, 40, 40]) as number[];
    expect(spike[2]).toBeGreaterThan(spike[1]!);
    expect(spike[2]).toBeLessThan(70);
    expect(spike[1]).toBeCloseTo(spike[3]!);
  });
  it("passes through every point without a kink", () => {
    expect(curve([])).toBe("");
    expect(curve([[0, 0], [10, 10], [20, 0]])).toMatch(/^M0 0C.* 10 10C.* 20 0$/);
  });
});

describe("where each game stands", () => {
  const shapes: [string, ChartGame[]][] = [
    ["a full record", [...run(60, "2026-05-30T19:00:00Z"), ...run(39, "2026-12-13T19:00:00Z"), ...run(8, "2027-01-25T19:00:00Z", { kind: "next" })]],
    ["two games since an injury", [...run(40, "2026-05-30T19:00:00Z"), ...run(2, "2026-12-13T19:00:00Z"), ...run(8, "2027-01-25T19:00:00Z", { kind: "next" })]],
    ["seven games and no last season", [...run(7, "2026-12-13T19:00:00Z"), ...run(8, "2027-01-25T19:00:00Z", { kind: "next" })]],
    ["only last season", run(34, "2026-05-30T19:00:00Z")],
    ["only games to come", run(8, "2027-01-25T19:00:00Z", { kind: "next" })],
    ["one game", run(1, "2026-12-13T19:00:00Z")],
    ["the end of a season", [...run(55, "2026-05-30T19:00:00Z"), ...run(58, "2027-05-30T19:00:00Z")]],
  ];
  it.each(shapes.flatMap(([name, games]) => [296, 326, 358, 600, 819, 820, 1104, 1500].map((w) => [name, w, games] as const)))("%s fits %i px, every game in order and none over another", (_, width, games) => {
    const { up, down } = splitSeasons(games);
    const chart = layout(games, width);
    expect(chart.cols.map((c) => c.i).sort((a, b) => a - b)).toEqual(games.map((_, i) => i));
    expect(up.length + down.length).toBe(games.length);
    for (const c of chart.cols) {
      expect(c.x).toBeGreaterThanOrEqual(-0.01);
      expect(c.x + c.w).toBeLessThanOrEqual(width + 0.01);
      expect(c.w).toBeGreaterThanOrEqual(2.4);
    }
    for (const base of new Set(chart.cols.map((c) => c.base))) {
      const order = chart.cols.filter((c) => c.base === base).sort((a, b) => a.i - b.i);
      order.slice(1).forEach((c, q) => expect(c.x).toBeGreaterThanOrEqual(order[q]!.x + order[q]!.w - 0.01));
    }
    expect(chart.height).toBe(chartHeight(games, width < 820));
    const texts = [...chart.months].sort((a, b) => a.y - b.y || a.x - b.x);
    texts.slice(1).forEach((t, q) => { if (t.y === texts[q]!.y) expect(t.x - texts[q]!.x).toBeGreaterThanOrEqual(22); });
  });
  it.each([296, 358, 819, 820, 1104])("gives each season the whole %i px, last season's games evenly spaced with a place for one he missed", (width) => {
    const missed = run(60, "2026-05-30T19:00:00Z").map((g, i) => (i === 30 ? { ...g, kind: "out" as const, score: null } : g));
    const games = [...missed, ...run(30, "2026-12-13T19:00:00Z"), ...run(8, "2027-01-25T19:00:00Z", { kind: "next" })];
    const { cols } = layout(games, width);
    for (const base of new Set(cols.map((c) => c.base))) expect(Math.max(...cols.filter((c) => c.base === base).map((c) => c.x + c.w))).toBeCloseTo(width);
    const down = cols.filter((c) => c.dir === -1).sort((a, b) => a.i - b.i);
    expect(down).toHaveLength(60);
    down.slice(1).forEach((c, q) => expect(c.x - down[q]!.x).toBeCloseTo(down[0]!.w));
  });
  it("opens the next games and the latest before them", () => {
    const { cols } = layout([...run(30, "2026-12-13T19:00:00Z"), ...run(8, "2027-01-25T19:00:00Z", { kind: "next" })], 1104);
    const open = cols.filter((c) => c.open).map((c) => c.i);
    expect(open).toEqual(Array.from({ length: open.length }, (_, q) => 38 - open.length + q));
    expect(open.length).toBeGreaterThanOrEqual(12);
  });
  it("finds the game under a finger in the half it is in", () => {
    const games = [...run(40, "2026-05-30T19:00:00Z"), ...run(20, "2026-12-13T19:00:00Z")];
    const chart = layout(games, 1200);
    const last = chart.cols.find((c) => c.i === 59)!;
    expect(nearest(chart.cols, last.x + last.w / 2 + 2, last.top + 20)).toBe(59);
    expect(nearest(chart.cols, last.x, last.bottom + 60)).toBeLessThan(40);
  });
});
