import { describe, expect, it } from "vitest";
import { arenaLineup, proLineup, type Measure } from "./squadLineup";
import { readable, type SquadClub, type SquadSeven } from "./squads";
import fixture from "../e2e/fixtures/squads-response.json";
import pairFixture from "../e2e/fixtures/squads-pair-response.json";

const player = (pos: string, played: string, scores: number[], xs: (number | null)[] | null = null) => ({
  name: pos, pos, eur: 1, owned: false, art: null, played, scores, mins: [...played].map((c) => (c === "S" ? 90 : c === "B" ? 20 : 0)), xs,
});
const clubOf = (players: Record<string, ReturnType<typeof player>>) => ({ players }) as unknown as SquadClub;
const O = { captain: 0.5, season: 0, classic: null, blind: false };
const TEAM = ["gk", "def", "mid", "fwd", "fwd2", "mid2"];

describe("proLineup", () => {
  // Owner, 12 Dec 2026: "show the teams score that had a dnp instead of showing nothing in the bar chart".
  const club = clubOf({
    gk: player("GK", "SS", [50, 40], [40, 40]), def: player("DEF", "S-", [60, 0], [40, 40]), mid: player("MID", "SS", [40, 70], [60, 30]),
    fwd: player("FWD", "SS", [80, 60], [30, 50]), fwd2: player("FWD", "SB", [30, 20], [50, 20]), mid2: player("MID", "-S", [0, 10], [null, 10]),
  });
  it("is the five that made the bar's best score, its top scorer the captain", () => {
    const l = proLineup(club, TEAM, 0, "best", O)!;
    expect(l.seats.map((s) => s.slug)).toEqual(["gk", "def", "mid", "fwd", "fwd2"]);
    expect([l.value, l.total, l.dnp, l.seats.find((s) => s.captain)?.slug]).toEqual([300, 300, false, "fwd"]);
  });
  it("with a starter missing, scores the five with the most starters and counts 0 for who did not play", () => {
    const l = proLineup(club, TEAM, 1, "best", O)!;
    // the only defender did not play: the keeper, both midfielders and the forward started round his 0
    expect(l.seats.map((s) => [s.slug, s.score])).toEqual([["gk", 40], ["def", 0], ["mid", 70], ["mid2", 10], ["fwd", 60]]);
    expect([l.total, l.dnp]).toEqual([215, true]);
  });
  it("picks on xS for the xS bars, and has no lineup where a starter has no saved number", () => {
    const l = proLineup(club, TEAM, 0, "xsReal", O)!;
    expect([l.seats.find((s) => s.captain)?.slug, l.total, l.expected]).toEqual(["mid", 280, 250]);
    const unsaved = clubOf({ ...club.players, gk: player("GK", "SS", [50, 40]) } as never);
    expect(proLineup(unsaved, TEAM, 0, "xsReal", O)).toBeNull();
  });
  it("leaves out the other club's players, and is null when no five can be made or nobody played", () => {
    const other = { ...club.players, def: { ...club.players.def!, played: "x-" } };
    expect(proLineup(clubOf(other as never), TEAM, 0, "best", O)).toBeNull();
    const nobody = Object.fromEntries(Object.entries(club.players).map(([s, p]) => [s, { ...p, played: "--" }]));
    expect(proLineup(clubOf(nobody as never), TEAM, 0, "best", O)).toBeNull();
  });
  it("makes every published bar again, one club and two", () => {
    let checked = 0;
    for (const block of [readable(fixture.data)!, readable(pairFixture.data)!]) {
      for (const c of block.clubs) for (const t of c.teams.filter((x) => x.best.length).slice(0, 6)) {
        const o = { captain: block.captain, season: block.seasonBonus, classic: t.classicToBuy ?? t.classic, blind: false };
        for (const m of ["best", "median", "average"] as const) t[m].forEach((v, i) => {
          const l = proLineup(c, t.cards, i, m, o);
          if (v === null) { expect(l?.dnp ?? true).toBe(true); return; }
          expect(Math.abs(l!.value - v)).toBeLessThan(0.33);
          if (m === "best") expect(l!.total).toBe(l!.value);
          checked += 1;
        });
      }
    }
    expect(checked).toBeGreaterThan(100);
  });
});

describe("arenaLineup", () => {
  const club = clubOf({
    gk: player("GK", "S-", [50, 0]), gk2: player("GK", "-S", [0, 45]), def: player("DEF", "SS", [60, 50]), mid: player("MID", "S-", [40, 0]),
    fwd: player("FWD", "SS", [80, 60]), fwd2: player("FWD", "SS", [30, 20]), mid2: player("MID", "SS", [90, 35]),
  });
  const seven = { gk: "gk", outs: ["def", "mid", "fwd", "fwd2"], gsub: "gk2", osub: "mid2" } as unknown as SquadSeven;
  it("is the five, and the subs on the bench when all played", () => {
    const l = arenaLineup(club, seven, [0], "best", O)!;
    expect([l.total, l.dnp, l.seats.map((s) => s.slug), l.bench.map((s) => s.slug)]).toEqual([300, false, ["gk", "def", "mid", "fwd", "fwd2"], ["gk2", "mid2"]]);
  });
  it("brings the subs in for who did not play", () => {
    const l = arenaLineup(club, seven, [1], "best", O)!;
    expect(l.seats.map((s) => [s.slug, s.sub])).toEqual([["gk2", true], ["def", false], ["mid2", true], ["fwd", false], ["fwd2", false]]);
    expect([l.total, l.bench.map((s) => [s.slug, s.state])]).toEqual([240, [["gk", "-"], ["mid", "-"]]]);
  });
  it("makes every published bar again, one club and two (a round, each card in his own club's game)", () => {
    let checked = 0;
    for (const block of [readable(fixture.data)!, readable(pairFixture.data)!]) {
      for (const c of block.clubs) for (const s of c.sevens.filter((x) => x.best.length).slice(0, 6)) {
        const o = { captain: block.captain, season: block.seasonBonus, classic: s.classicToBuy ?? s.classic, blind: false };
        const rounds = c.rounds ? [...new Set(c.rounds)].map((r) => c.rounds!.flatMap((x, i) => (x === r ? [i] : []))) : c.games.map((_, i) => [i]);
        for (const m of ["best", "median", "average"] as Measure[]) (s[m] as (number | null)[]).forEach((v, i) => {
          const l = arenaLineup(c, s, rounds[i]!, m, o)!;
          expect(Math.abs(l.value - v!)).toBeLessThan(0.33);
          expect(l.seats.some((x) => x.sub)).toBe(s.subIn[i]);
          checked += 1;
        });
      }
    }
    expect(checked).toBeGreaterThan(100);
  });
});
