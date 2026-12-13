import { describe, expect, it } from "vitest";
import fixture from "../e2e/fixtures/squads-response.json";
import { customTeam, readable, type SquadPlayer } from "./squads";
import { proLineup } from "./squadLineup";
import {
  baseOf, championPool, cost, gains, gapText, leaguePool, matches, mergeTeams, NO_FILTERS, poolOf, repriced, roundKey, sevenOf, sortPlayers, split, versusOf, weigh,
  type Pooled, type PoolWire, type SavedTeam,
} from "./squadTeam";

const block = readable(fixture.data)!;
const wire = poolOf(block, "now", () => null, [], [{ score: 400, cash: 0, essence: 100, card: false }]);
const pool = leaguePool(wire);

const man = (slug: string, pos: SquadPlayer["pos"], over: Partial<Pooled> = {}): Pooled => ({
  slug, name: slug, pos, eur: 10, owned: false, art: null, listed: true, classic: null, ownedClassic: false, played: "SS", scores: [50, 50], mins: [90, 90],
  xs: null, out: null, eu: null, club: 0, sheet: null, home: "LALIGA", homeIx: 0, cl: false, starts: 2, had: 2, avg: 50, find: slug, ...over,
});
const tiny = { ...pool, seasonBonus: 0.05, captain: 0.5, rounds: pool.rounds.slice(0, 2) };
const five = () => [man("g", "GK"), man("d", "DEF"), man("m", "MID"), man("f", "FWD"), man("d2", "DEF")];

describe("the pool", () => {
  it("puts a Friday, a Saturday and a Monday night in one round and a Wednesday in the next", () => {
    const [fri, sat, mon, wed] = ["2026-11-20T20:00:00Z", "2026-11-21T15:00:00Z", "2026-11-23T20:00:00Z", "2026-11-25T20:00:00Z"].map(roundKey);
    expect(fri).toBe(sat); expect(sat).toBe(mon);
    expect(wed!).toBeGreaterThan(mon!);
  });
  it("aligns every player to the same rounds and scores a club's team as the published page does", () => {
    for (const p of wire.players) expect(p.played).toHaveLength(wire.rounds.length);
    const club = block.clubs.find((c) => c.teams.length && Object.keys(c.players).length)!, cards = club.teams[0]!.cards;
    const theirs = customTeam(club, cards, { captain: block.captain, season: block.seasonBonus, firstStep: block.board![0]!.target });
    // the published teams count starters only and My team whoever came on too: with nobody coming on they are the same
    const started = leaguePool({ ...wire, players: wire.players.map((p) => ({ ...p, played: p.played.replace(/B/g, "-") })) });
    const w = weigh(cards.map((s) => started.by.get(s)!), started, true);
    expect(w.toBuy).toBeCloseTo(theirs.toBuy, 6);
    expect(w.full).toBeCloseTo(theirs.full, 6);
    let same = 0;
    wire.rounds.forEach((r, i) => {
      const g = club.games.findIndex((x) => roundKey(x.date) === r.key);
      if (g >= 0 && theirs.best[g] != null) { expect(w.weeks[i]!.total).toBeCloseTo(theirs.best[g]!, 6); same += 1; }
    });
    expect(same).toBeGreaterThan(5);
  });
});

describe("a team", () => {
  it("takes the first cards that make a lineup and keeps the rest as substitutes", () => {
    const s = split([...five(), man("m2", "MID"), man("g2", "GK")], pool.shape);
    expect(s.main.map((p) => p.slug)).toEqual(["g", "d", "m", "f", "d2"]);
    expect(s.subs.map((p) => p.slug)).toEqual(["m2", "g2"]);
    expect(sevenOf(s)).toMatchObject({ gk: "g", gsub: "g2", osub: "m2" });
  });
  it("says what is missing, and never lets a third defender take the forward's place", () => {
    const s = split([man("d", "DEF"), man("d2", "DEF"), man("d3", "DEF")], pool.shape);
    expect(s.main).toHaveLength(2);
    expect(s.need).toBe("a goalkeeper, a midfielder and a forward");
    expect(split([], pool.shape).need).toBe("a goalkeeper, a defender, a midfielder, a forward and one more outfielder");
  });
  it("prices the cards to buy apart from all of them, with one older card where it saves most", () => {
    const team = [man("a", "GK", { owned: true }), man("b", "DEF", { classic: 4 }), man("c", "MID", { classic: 1 }), man("d", "FWD", { ownedClassic: true, eur: 7 })];
    expect(cost(team, false)).toMatchObject({ full: 28, toBuy: 28, classic: team[2] });
    expect(cost(team, true)).toMatchObject({ full: 28, toBuy: 18, own: 1 }); // a is yours; c's classic saves 9, more than your own d's 7
  });
  it("plays the classic card he chose at that card's own price, and none when he wants none", () => {
    const team = [man("a", "GK", { owned: true }), man("b", "DEF", { classic: 4 }), man("c", "MID", { classic: 1 }), man("d", "FWD", { ownedClassic: true, eur: 7 })];
    expect(cost(team, true, "b")).toMatchObject({ full: 31, toBuy: 21, own: 1, classic: team[1] });
    expect(cost(team, true, "d")).toMatchObject({ full: 37, toBuy: 20, own: 2, classic: team[3] }); // your own classic costs nothing
    expect(cost(team, true, null)).toMatchObject({ full: 37, toBuy: 27, own: 1, classic: null });
    expect(cost([man("x", "DEF", { classic: 12 })], false, "x").full).toBe(12); // dearer than his in-season card, and still what he chose
    // someone who left the team, or has no classic card to buy: the cheapest again
    expect(cost(team, true, "gone")).toEqual({ ...cost(team, true), pick: "gone" });
    expect(cost(team, true, "a").classic).toBe(team[2]);
  });
  it("takes the season bonus off the chosen classic card", () => {
    const team = five().map((p) => ({ ...p, classic: 5 }));
    expect(weigh(team, tiny, false, null).mean - weigh(team, tiny, false, "m").mean).toBeCloseTo(50 * 0.05, 6);
  });
  it("counts a gameweek where someone came off the bench and scored, in the team, the chart and a search", () => {
    const team = five(); team[3] = man("f", "FWD", { played: "SB", scores: [50, 30] });
    const w = weigh(team, tiny, true);
    expect(w.five).toBe(2); expect(w.gaps).toEqual([]);
    const roster = { players: Object.fromEntries(team.map((p) => [p.slug, { ...p, from: null, crest: null }])) }, slugs = team.map((p) => p.slug);
    const rules = { captain: 0.5, season: 0.05, classic: null, blind: true };
    const chart = proLineup(roster, slugs, 1, "best", { ...rules, bench: true })!;
    expect(chart.dnp).toBe(false);
    expect(chart.value).toBeCloseTo(w.weeks[1]!.total, 1);
    expect(proLineup(roster, slugs, 1, "best", rules)!.dnp).toBe(true); // the published teams keep their rule: starters only
    const some = pool.players.find((p) => p.played.includes("B"))!, at = some.played.indexOf("B");
    expect(matches(pool, pool.players, { ...NO_FILTERS, weeks: [at] }, true).hits).toContain(some);
  });
  it("knows who each player's club met in a gameweek and where", () => {
    const some = pool.players.find((p) => p.played.startsWith("S"))!, g = wire.clubs[some.club]!.games[0]!;
    const met = g[0] >= 0 ? { home: g[1] === 1, opponent: wire.clubs[g[0]]!.name, crest: wire.clubs[g[0]]!.crest } : null;
    expect(versusOf(pool, some.slug, 0)).toEqual(met);
    expect(pool.rounds[0]).toMatchObject({ tag: "GW1", name: "Gameweek 1" });
  });
  it("counts a round only when a whole lineup played, and the same best five as the chart", () => {
    const team = [...five(), man("f2", "FWD", { scores: [90, 0] })];
    team[0] = man("g", "GK", { played: "S-" });
    const w = weigh(team, tiny, true);
    expect(w.five).toBe(1); expect(w.gaps).toEqual([1]);
    const roster = { players: Object.fromEntries(team.map((p) => [p.slug, { ...p, from: null, crest: null }])) };
    const chart = proLineup(roster, team.map((p) => p.slug), 0, "best", { captain: 0.5, season: 0.05, classic: null, blind: true })!;
    expect(w.weeks[0]!.total).toBeCloseTo(chart.value, 1);
  });
  it("captains a classic who outscored the cards worth more", () => {
    const classic = man("fc", "FWD", { scores: [82, 0], classic: 1 });
    const low = { scores: [10, 0] }, high = { scores: [79, 0] };
    const team = [man("g", "GK", low), man("d", "DEF", low), man("m", "MID", low), man("f", "FWD", high), man("f2", "FWD", high), classic];
    const w = weigh(team, tiny, false);
    expect(w.classic).toBe(classic);
    expect(w.weeks[0]!.five).toContain(classic);
    expect(w.weeks[0]!.total).toBeCloseTo(30 * 1.05 + 79 * 1.05 + 82 + 41, 6);
  });
});

describe("finding a player", () => {
  it("searches without accents, by club too, and filters by price, starts and the round he is needed in", () => {
    const some = pool.players.find((p) => /[áéíóúñ]/.test(p.name))!;
    expect(matches(pool, pool.players, { ...NO_FILTERS, q: some.find.split(" ")[0]!.toUpperCase() }, true).hits).toContain(some);
    const club = matches(pool, pool.players, { ...NO_FILTERS, clubs: [some.club] }, true).hits;
    expect(club.length).toBeGreaterThan(5); expect(club.every((p) => p.club === some.club)).toBe(true);
    const cheap = matches(pool, pool.players, { ...NO_FILTERS, hi: 2, weeks: [0], starts: 0.75 }, false).hits;
    expect(cheap.every((p) => p.eur < 1 && "SB".includes(p.played[0]!) && p.starts / p.had >= 0.75)).toBe(true);
  });
  it("puts who fills a gap first, then who adds the most", () => {
    const team = five(); team[3] = man("f", "FWD", { played: "S-" });
    const fills = man("fills", "FWD", { scores: [1, 1] }), star = man("star", "MID", { scores: [99, 99] });
    const base = baseOf(team, tiny, true), rate = gains(tiny, base, [star, fills], true);
    expect(sortPlayers([star, fills], "fit", tiny, base, rate, true)[0]).toBe(fills);
    expect(rate.get(fills)!.fills).toBe(1);
    expect(gapText(rate.get(fills)!, base)).toBe("fills your gap");
    expect(gapText(rate.get(star)!, base)).toBeNull(); // says nothing of who fills none
  });
});

describe("Champion", () => {
  const other = (code: PoolWire["code"]): PoolWire => ({ ...wire, code, players: wire.players.map((p) => ({ ...p, slug: `${code}-${p.slug}`, owned: false, ownedClassic: false, listed: true, classic: p.eur / 2 })) });
  const ch = championPool([other("PL"), other("BL1"), other("SA")]);
  it("takes seven cards of any season, each at his cheapest, on the weekends the leagues share", () => {
    expect(ch.shape).toMatchObject({ size: 7, DEF: 2, MID: 2 });
    expect(ch.players).toHaveLength(wire.players.length * 3);
    const src = wire.players[0]!;
    expect(ch.by.get(`PL-${src.slug}`)).toMatchObject({ eur: src.eur / 2, cl: true, classic: null });
    expect(ch.rounds.length).toBe(wire.rounds.filter((r) => r.key % 10 === 0).length);
    expect(split([man("g", "GK"), man("d", "DEF"), man("m", "MID")], ch.shape).need).toBe("a defender, a midfielder, a forward and one more outfielder");
  });
  it("adds 2% with no more than two cards of one club", () => {
    const seven = (["GK", "DEF", "DEF", "MID", "MID", "FWD", "FWD"] as const).map((pos, i) => man(`p${i}`, pos, { club: i, cl: true }));
    const one = { ...ch, rounds: ch.rounds.slice(0, 1) };
    expect(weigh(seven, one, true).mean).toBeCloseTo(350 * 1.02 + 25, 6);
    expect(weigh(seven.map((p) => ({ ...p, club: 0 })), one, true).mean).toBeCloseTo(350 + 25, 6);
  });
});

it("merges two devices' teams by the last change, a deletion included", () => {
  const t = (id: string, at: number, over: Partial<SavedTeam> = {}): SavedTeam => ({ id, league: "LALIGA", name: id, cards: [], at, gone: false, ...over });
  const out = mergeTeams([t("a", 5), t("b", 1)], [t("a", 3, { name: "old" }), t("b", 9, { gone: true }), t("c", 2)]);
  expect(out.map((x) => [x.id, x.name, x.gone])).toEqual([["b", "b", true], ["a", "a", false], ["c", "c", false]]);
});

it("takes the last refresh's prices: the lowest listed, the market value only with none listed", () => {
  const [a, b, c] = wire.players as [PoolWire["players"][number], PoolWire["players"][number], PoolWire["players"][number]];
  const out = repriced(wire, { [a.slug]: [2.1, 9, 1.4], [b.slug]: [null, 7, null] }).players;
  expect(out[0]).toMatchObject({ eur: 2.1, listed: true, classic: 1.4 });
  expect(out[1]).toMatchObject({ eur: 7, listed: false, classic: null });
  expect(out[2]).toBe(c); // not in the answer: the day's price stays
});
