import { describe, expect, it } from "vitest";
import { clubKey } from "./home";
import { dockMissions, OVERLAY_CAP, OverlayRequest, overlayNumbers, priceOf, overlayPlan, overlayProfile, overlayWorth, proPlan, toneOf, weekCuts } from "./overlay";
import { prices } from "./prices";
import type { MissionPlan, Suggestion } from "./missions";
import type { GameOdds, GameweekPlan, Lineup, MarketPlayer, PlayCard, PlayerGame, PlayingPlayer, Plan, Sorare } from "./play";
import type { FixtureGrid, GridCell } from "./types";
import recordedGrid from "../e2e/fixtures/grid-response.json";

const grid = (recordedGrid as unknown as { data: FixtureGrid }).data;
const NOW = new Date("2026-10-08T12:00:00Z");

const game = (over: Partial<PlayerGame> = {}): PlayerGame => ({
  kickoff: "2026-10-10T19:00:00+00:00",
  competition: "laliga-es",
  opponent: "Getafe CF",
  opponentCrest: null,
  venue: "H",
  ...over,
});

const SLOVENIA: GameOdds = { win: 0.56, draw: 0.27, loss: 0.17, cleanSheet: 0.556, goalsFor: 1.47, goalsAgainst: 0.59, difficulty: 35, label: "Very favourite", bucket: 1, source: "sorare" };
const MACEDONIA: GameOdds = { win: 0.17, draw: 0.27, loss: 0.56, cleanSheet: 0.231, difficulty: 74, label: "Big underdog", bucket: 5, source: "sorare" };

const player = (over: Partial<PlayingPlayer> = {}): PlayingPlayer => ({
  player: "unai-simon",
  name: "Unai Simón",
  pos: "GK",
  avatar: "",
  pic: "",
  crest: null,
  rarity: "limited",
  club: "Athletic Club",
  inSeason: true,
  cards: 1,
  p: 0.94,
  x: 54.5,
  average: 55,
  games: [game()],
  ...over,
});

function sorare(players: PlayingPlayer[], extra: Partial<Sorare> = {}): Sorare {
  const weeks = [17, 18].map((number) => ({
    gameweek: { id: String(number), slug: `gw-${number}`, number, name: `Game Week ${number}`, start: "", end: "", lock: "" },
    state: "ready" as const,
    played: false,
    projectionsAt: null,
    source: "sorare" as const,
    playing: { cards: players.length, players: number === 17 ? players : [player({ x: 11, p: 0.2 })] },
    playable: [],
    blocked: [],
    notWorth: [],
    plans: [],
  }));
  return {
    generatedAt: "2026-10-08T00:00:00Z",
    user: "Yares",
    timeline: [],
    weeks,
    nextId: "17",
    lastId: null,
    cards: { total: 0, usable: 0, excluded: [], byRarity: {}, byPosition: {}, inSeason: 0, rareGoalkeepers: 0 },
    collection: [
      { slug: "unai-simon-2026-limited-12", player: "unai-simon", name: "Unai Simón", pos: "GK", rarity: "limited", inSeason: true, level: 1, average: 55, club: "Athletic Club", pic: "" },
      { slug: "unai-simon-2023-rare-3", player: "unai-simon", name: "Unai Simón", pos: "GK", rarity: "rare", inSeason: false, level: 4, average: 55, club: "Athletic Club", pic: "" },
    ],
    ...extra,
  };
}

const ask = (over: Record<string, unknown> = {}) => OverlayRequest.parse({ cards: [], players: [], ...over });

describe("the request", () => {
  it("takes card and player slugs, and nothing that is not a slug", () => {
    expect(OverlayRequest.safeParse({ cards: ["unai-simon-2026-limited-12"], players: ["unai-simon"], week: "17" }).success).toBe(true);
    // Real slugs from sorare.com: the rarity of a super rare card is written with an underscore.
    expect(OverlayRequest.safeParse({ cards: ["jan-oblak-2026-super_rare-9", "jan-oblak-2026-limited-390"], players: ["jan-oblak"] }).success).toBe(true);
    expect(OverlayRequest.safeParse({ cards: ["../etc/passwd"], players: [] }).success).toBe(false);
    expect(OverlayRequest.safeParse({ cards: ["A B"], players: [] }).success).toBe(false);
    expect(OverlayRequest.safeParse({ cards: [], players: [], week: "next" }).success).toBe(false);
    expect(OverlayRequest.safeParse({ players: [] }).success).toBe(false);
  });

  it("takes the fixture of the page it is asked from, and only a real one", () => {
    expect(OverlayRequest.safeParse({ cards: [], players: [], fixture: "football-25-29-sep-2026" }).success).toBe(true);
    expect(OverlayRequest.safeParse({ cards: [], players: [], fixture: "football-28-aug-1-sep-2026" }).success).toBe(true);
    for (const fixture of ["../football-25-sep-2026", "football", "football-25-29-sep-2026/../x", "FOOTBALL-25-sep-2026", ""]) {
      expect(OverlayRequest.safeParse({ cards: [], players: [], fixture }).success, fixture).toBe(false);
    }
  });

  it("refuses more than the cap in one call, cards and players counted together", () => {
    const slugs = (n: number, tag: string) => Array.from({ length: n }, (_, i) => `${tag}-${i}`);
    expect(OverlayRequest.safeParse({ cards: slugs(OVERLAY_CAP, "c"), players: [] }).success).toBe(true);
    expect(OverlayRequest.safeParse({ cards: slugs(OVERLAY_CAP + 1, "c"), players: [] }).success).toBe(false);
    expect(OverlayRequest.safeParse({ cards: slugs(60, "c"), players: slugs(61, "p") }).success).toBe(false);
  });
});

describe("overlayNumbers", () => {
  it("answers a card you own with its player's numbers, and the same for the player's slug", () => {
    const answer = overlayNumbers(sorare([player()]), grid, ask({ cards: ["unai-simon-2026-limited-12", "unai-simon-2023-rare-3"], players: ["unai-simon"] }), NOW);
    expect(answer.week).toBe(17);
    expect(answer.cards["unai-simon-2026-limited-12"]).toMatchObject({ x: 54.5, p: 0.94, average: 55 });
    expect(answer.cards["unai-simon-2023-rare-3"]).toEqual(answer.cards["unai-simon-2026-limited-12"]);
    expect(answer.players["unai-simon"]).toEqual(answer.cards["unai-simon-2026-limited-12"]);
  });

  it("puts the board's own numbers on a LaLiga game, matched by club name", () => {
    const team = grid.teams.find((t) => t.name === "Athletic Club")!;
    const cell = team.cells.flat().find((c) => c.opponent_code === "GET" && c.venue === "H")!;
    const shown = overlayNumbers(sorare([player()]), grid, ask({ players: ["unai-simon"] }), NOW).players["unai-simon"]!.game!;

    expect(shown.source).toBe("model");
    expect(shown.win).toBe(cell.prediction!.probabilities.win);
    expect(shown.cleanSheet).toBe(cell.prediction!.clean_sheet);
    expect(shown.difficulty).toBe(cell.prediction!.difficulty);
    expect([shown.bucket, shown.label]).toEqual([cell.prediction!.bucket, cell.prediction!.label]);
  });

  it("prefers the board's model to Sorare's odds for a LaLiga game, and falls back to Sorare's when the board has nothing", () => {
    const priced = player({ games: [game({ odds: SLOVENIA })] });
    expect(overlayNumbers(sorare([priced]), grid, ask({ players: ["unai-simon"] }), NOW).players["unai-simon"]!.game!.source).toBe("model");
    const noGrid = overlayNumbers(sorare([priced]), null, ask({ players: ["unai-simon"] }), NOW).players["unai-simon"]!;
    expect(noGrid.game).toMatchObject({ source: "sorare", difficulty: 35 });
    expect(overlayNumbers(sorare([player()]), null, ask({ players: ["unai-simon"] }), NOW).players["unai-simon"]!.game).toBeNull();
  });

  it("answers a Premier League or Bundesliga player (yours in Arcade or not) with Sofix's market numbers and that league's board", () => {
    const row: MarketPlayer = {
      slug: "kaoru-mitoma", name: "Kaoru Mitoma", pos: "FWD", club: "Athletic Club", crest: null, average: 48, projection: null, eur: null, pic: "",
      p: 0.88, pStart: 0.8, startSource: "sofix", sources: { sofix: 0.8 }, mu: 61, start: 63, x: 52.4,
      fixture: { team: "Athletic Club", opponent: "Getafe CF", opponentCrest: null, venue: "H", kickoff: "2026-10-10T19:00:00Z", competition: "premier-league-gb-eng" } as MarketPlayer["fixture"],
    };
    const answer = overlayNumbers(sorare([player()]), null, ask({ players: ["kaoru-mitoma", "nobody"] }), NOW, null, { market: [row], grids: [{...grid,competition:"PL"}] });
    expect(answer.players["kaoru-mitoma"]).toMatchObject({ x: 52.4, p: 0.88, average: 48, pos: "FWD", laliga: false });
    expect(answer.players["kaoru-mitoma"]!.game).toMatchObject({ source: "model" });
    expect(answer.players.nobody).toBeUndefined();
    // The plan's own numbers win for a player it holds.
    expect(overlayNumbers(sorare([player()]), null, ask({ players: ["unai-simon"] }), NOW, null, { market: [{ ...row, slug: "unai-simon", x: 1 }], grids: [] }).players["unai-simon"]!.x).toBe(54.5);
  });

  it("a player in two competitions' lists is answered from the one with his game, whatever their order (16 Nov 2026: Joan García)", () => {
    const row: MarketPlayer = {
      slug: "joan-garcia-pons", name: "Joan García", pos: "GK", club: "FC Barcelona", crest: null, average: 58, projection: null, eur: null, pic: "",
      p: 1, pStart: 1, startSource: "futbolfantasy", sources: { futbolfantasy: 1 }, mu: 54, start: 54.4, x: 54.4,
      fixture: { team: "FC Barcelona", opponent: "Villarreal", opponentCrest: null, venue: "H", kickoff: "2026-10-10T19:00:00Z", competition: "laliga-es" } as MarketPlayer["fixture"],
    };
    // His Champions League row, with no game of his this week: listed after the LaLiga one, it used to replace it.
    const european: MarketPlayer = { slug: "joan-garcia-pons", name: "Joan García", pos: "GK", club: "FC Barcelona", crest: null, average: 58, projection: null, eur: null, pic: "" };
    const answer = overlayNumbers(sorare([player()]), null, ask({ players: ["joan-garcia-pons"] }), NOW, null, { market: [row, european], grids: [] });
    expect(answer.players["joan-garcia-pons"]).toMatchObject({ x: 54.4, pos: "GK" });
  });

  it("gives a player Sofix does not hold FF's start % and match, never his chance of playing as his start % (9 Nov 2026)", () => {
    const ff = { id: 123456, url: "https://www.futbolfantasy.com/partidos/123456-girona-almeria" };
    const fixture = (id: string, kickoff: string) => ({ id, team: "Girona FC", opponent: "UD Almería", opponentCrest: null, venue: "H" as const, kickoff, competition: "laliga-es" });
    const row: MarketPlayer = {
      slug: "viktor-tsygankov", name: "Viktor Tsygankov", pos: "MID", club: "Girona FC", crest: null, average: 50, projection: null, eur: null, pic: "",
      p: 0.9, pStart: 0.62, startSource: "futbolfantasy", ffKind: "doubt", sources: { sofix: 0.8, futbolfantasy: 0.62 }, ffMatch: ff, ffPlayer: "777",
      start: 58, x: 47, fixture: fixture("g-gir", "2026-10-10T19:00:00Z"),
    };
    const ask1 = (r: MarketPlayer, at = NOW) => overlayNumbers(sorare([player()]), null, ask({ players: [r.slug] }), at, null, { market: [r], grids: [] }).players[r.slug]!;
    expect(ask1(row)).toMatchObject({ p: 0.9, pStart: 0.62, startSource: "futbolfantasy", sources: { futbolfantasy: 0.62 }, ffMatch: ff, ffPlayer: "777", ffStatus: { kind: "doubt" } });
    // Kicked off: nothing more to read live.
    expect(ask1(row, new Date("2026-10-10T19:30:00Z")).ffMatch).toBeUndefined();
    // His game of the week being played carries its own FF match; the planned week's never stands in for another game's.
    const now = { p: 0.95, pStart: 0.9, startSource: "futbolfantasy" as const, x: 50, ffMatch: { ...ff, id: 99 }, ffPlayer: "777", sources: { futbolfantasy: 0.9 }, fixture: fixture("g-now", "2026-10-08T18:00:00Z") };
    expect(ask1({ ...row, now })).toMatchObject({ pStart: 0.9, startSource: "futbolfantasy", ffMatch: { id: 99 }, match: { id: "g-now" } });
    const bare = ask1({ ...row, now: { p: 0.95, x: 50, fixture: fixture("g-now", "2026-10-08T18:00:00Z") } });
    expect(bare.match!.id).toBe("g-now");
    expect([bare.pStart, bare.startSource, bare.ffMatch, bare.ffStatus]).toEqual([undefined, undefined, undefined, undefined]);
  });

  it("answers a card you do not own by the player its slug names, when the page knew it only by its link (9 Nov 2026)", () => {
    const row = { slug: "viktor-tsygankov", name: "Viktor Tsygankov", pos: "MID", club: "Girona FC", crest: null, average: 50, projection: null, eur: null, pic: "", p: 0.9, x: 47,
      fixture: { id: "g-gir", team: "Girona FC", opponent: "UD Almería", opponentCrest: null, venue: "H", kickoff: "2026-10-10T19:00:00Z", competition: "laliga-es" } } as MarketPlayer;
    const cards = ["viktor-tsygankov-2026-limited-3", "viktor-tsygankov-2025-common-0", "not-a-card-slug"];
    const answer = overlayNumbers(sorare([player()]), null, ask({ cards }), NOW, null, { market: [row], grids: [] }).cards;
    expect(answer["viktor-tsygankov-2026-limited-3"]).toMatchObject({ x: 47, p: 0.9 });
    expect(answer["viktor-tsygankov-2026-limited-3"]!.mult).toBeUndefined(); // not yours: no card bonus
    expect(answer["viktor-tsygankov-2025-common-0"]).toMatchObject({ x: 47 });
    expect(answer["not-a-card-slug"]).toBeUndefined();
  });

  it("carries his last ten games' minutes, his xD and his decisive chance to the panel (plans/overlay-v2.md 1.3, 1.6)", () => {
    const record = { started: 0, on: 7, unused: 3, minsOn: 22, games: "UOOOOOUUOO", mins: [0, 12, 8, 6, 24, 5, 0, 0, 31, 69] };
    const row: MarketPlayer = {
      slug: "abdul-mumin", name: "Abdul Mumin", pos: "DEF", club: "Girona FC", crest: null, average: 30, projection: null, eur: null, pic: "",
      p: 0.6, x: 24, decisive: 0.04, xd: 0.02, benchRecord: record,
      fixture: { team: "Girona FC", opponent: "UD Almería", opponentCrest: null, venue: "H", kickoff: "2026-10-10T19:00:00Z", competition: "laliga-es" } as MarketPlayer["fixture"],
    };
    const answer = overlayNumbers(sorare([player()]), null, ask({ players: ["abdul-mumin"] }), NOW, null, { market: [row], grids: [] });
    expect(answer.players["abdul-mumin"]).toMatchObject({ benchRecord: record, xd: 0.02, decisive: 0.04 });
    // A row with none says nothing of them.
    const bare = overlayNumbers(sorare([player()]), null, ask({ players: ["abdul-mumin"] }), NOW, null, { market: [{ ...row, benchRecord: undefined, xd: undefined, decisive: undefined }], grids: [] });
    expect(bare.players["abdul-mumin"]).not.toHaveProperty("benchRecord");
    expect(bare.players["abdul-mumin"]).not.toHaveProperty("decisive");
  });

  describe("price per point against similar players (plans/overlay-v2.md 1.2)", () => {
    const like = (slug: string, eur: number | null, x: number, more: Partial<MarketPlayer> = {}): MarketPlayer =>
      ({ slug, name: slug, pos: "FWD", club: null, crest: null, average: 50, projection: null, eur, pic: "", x, ...more }) as MarketPlayer;
    // Nine forwards averaging 50: €0.10 to €0.90 a point.
    const field = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => like(`f${n}`, n * 10, 100));

    it("is his Limited price over his xScore, in the cheapest or dearest third of his position within 5 of his average", () => {
      expect(priceOf(like("me", 12, 100), 100, field)).toEqual({ eur: 12, perPoint: 0.12, third: "cheap", similar: 9 });
      expect(priceOf(like("me", 50, 100), 100, field)).toMatchObject({ perPoint: 0.5, third: "mid" });
      expect(priceOf(like("me", 85, 100), 100, field)).toMatchObject({ third: "dear" });
      // The points are those of the game his tile shows, not his row's.
      expect(priceOf(like("me", 50, 100), 25, field)).toMatchObject({ perPoint: 2, third: "dear" });
    });

    it("compares only his position within 5 of his average, each player once, and says nothing of a group too small", () => {
      const others = [...field.map((f) => ({ ...f, pos: "DEF" as const })), ...field.map((f) => ({ ...f, average: 56 }))];
      expect(priceOf(like("me", 12, 100), 100, others)).toMatchObject({ third: null, similar: 0 });
      expect(priceOf(like("me", 12, 100), 100, [...field.slice(0, 4), ...field.slice(0, 4)])).toMatchObject({ third: null, similar: 4 });
      expect(priceOf(like("f1", 10, 100), 100, field)).toMatchObject({ similar: 8 }); // not counted against himself
    });

    it("has no price without one, or without points", () => {
      expect(priceOf(like("me", null, 100), 100, field)).toBeNull();
      expect(priceOf(like("me", 30, 100), 0, field)).toBeNull();
      expect(priceOf(like("me", 30, 100, { average: null }), 100, field)).toMatchObject({ third: null });
    });

    it("rides on every answer whose player has a market row with a price", () => {
      const row = like("kaoru-mitoma", 5, 52.4, {
        p: 0.88, average: 48,
        fixture: { team: "Athletic Club", opponent: "Getafe CF", opponentCrest: null, venue: "H", kickoff: "2026-10-10T19:00:00Z", competition: "premier-league-gb-eng" } as MarketPlayer["fixture"],
      });
      const answer = overlayNumbers(sorare([player()]), null, ask({ players: ["kaoru-mitoma"] }), NOW, null, { market: [row, ...field], grids: [] });
      expect(answer.players["kaoru-mitoma"]!.price).toMatchObject({ eur: 5, third: "cheap" });
      expect(answer.players["kaoru-mitoma"]!.price!.perPoint).toBeCloseTo(5 / 52.4);
    });
  });

  describe("each card answers for its own game (plans/overlay-v2.md section 1.7)", () => {
    const PAST = "2026-10-07T19:00:00Z"; // before NOW: played
    const withNext = (thisWeek: PlayerGame[], nextWeek: PlayerGame[], extra: Partial<Sorare> = {}) => {
      const data = sorare([player({ games: thisWeek })], extra);
      data.weeks[1]!.playing.players = [player({ x: 61.5, p: 0.9, games: nextWeek })];
      return data;
    };

    it("names the game it is about, the opponent of the side actually playing included", () => {
      const abroad = game({ id: "g-tur", competition: "uefa-nations-league", team: "Türkiye", teamCrest: "t.png", opponent: "Belgium", opponentCrest: "b.png", opponentCode: "BEL", opponentColor: "#e30613", venue: "A" });
      const entry = overlayNumbers(sorare([player({ games: [abroad] })]), grid, ask({ players: ["unai-simon"] }), NOW).players["unai-simon"]!;
      expect(entry.match).toEqual({
        id: "g-tur", kickoff: abroad.kickoff, venue: "A", competition: "uefa-nations-league", team: "Türkiye", teamCrest: "t.png",
        opponent: "Belgium", opponentCrest: "b.png", opponentCode: "BEL", opponentColor: "#e30613",
      });
    });

    it("moves on to his next game once this week's is played, with that week's numbers", () => {
      const data = withNext([game({ id: "g17", kickoff: PAST })], [game({ id: "g18", kickoff: "2026-10-17T19:00:00Z", opponent: "Elche CF" })]);
      const entry = overlayNumbers(data, grid, ask({ players: ["unai-simon"] }), NOW).players["unai-simon"]!;
      expect(entry).toMatchObject({ x: 61.5, p: 0.9, match: { id: "g18", opponent: "Elche CF" } });
      expect(entry.over).toBeUndefined();
      // A page about this week (its address names it) still answers for this week only.
      const named = { ...data, timeline: [{ id: "17", slug: "gw-17", number: 17, start: "", end: "", lock: "", status: "next" as const }] };
      expect(overlayNumbers(named, grid, ask({ players: ["unai-simon"], fixture: undefined, week: "17" }), NOW).players["unai-simon"]).toMatchObject({ x: 54.5, over: true });
    });

    it("answers a lineup's card for the game Sorare put in that lineup, even a played one", () => {
      const data = withNext([game({ id: "g17", kickoff: PAST })], [game({ id: "g18", kickoff: "2026-10-17T19:00:00Z" })]);
      const asked = (id: string) => overlayNumbers(data, grid, ask({ cards: ["unai-simon-2026-limited-12"], games: { "c:unai-simon-2026-limited-12": id } }), NOW).cards["unai-simon-2026-limited-12"];
      expect(asked("g17")).toMatchObject({ x: 54.5, match: { id: "g17" }, over: true });
      expect(asked("g18")).toMatchObject({ x: 61.5, match: { id: "g18" } });
      expect(asked("g-unknown")).toBeUndefined(); // never another game's numbers under this one
    });

    it("on a competition's builder, shows the game that counts there", () => {
      const cup = game({ id: "g-ucl", kickoff: "2026-10-09T19:00:00Z", competition: "uefa-champions-league", opponent: "Borussia Dortmund" });
      const league = game({ id: "g-liga", kickoff: "2026-10-11T19:00:00Z", opponent: "Elche CF" });
      const data = sorare([player({ games: [cup, league] })]);
      data.weeks[0]!.boards = { "pro-spain": ["laliga-es"] };
      const shown = (board?: string) => overlayNumbers(data, grid, ask({ players: ["unai-simon"], ...(board ? { board } : {}) }), NOW).players["unai-simon"]!.match!.id;
      expect(shown("pro-spain")).toBe("g-liga");
      expect(shown()).toBe("g-ucl"); // elsewhere: his next game, whatever it is
      expect(shown("a-board-sofix-does-not-know")).toBe("g-ucl");
    });

    it("away from a lineup page, shows a game of the week being played while it is still ahead (3 Nov 2026, Hot Streaks builder)", () => {
      // Mbappé's Champions League game on Wednesday is in the week being played; the week being planned holds his Saturday game.
      const data = sorare([player({ games: [game({ id: "g-liga", kickoff: "2026-10-11T19:00:00Z", opponent: "Valencia" })] })]);
      const playing = structuredClone(data.weeks[0]!);
      playing.gameweek = { ...playing.gameweek, number: 16, slug: "gw-16" };
      playing.playing.players = [player({ x: 64.7, games: [game({ id: "g-ucl", kickoff: "2026-10-08T18:45:00Z", competition: "uefa-champions-league", opponent: "AEK Athens" })] })];
      const on = (at: string, over: Record<string, unknown> = {}) =>
        overlayNumbers(data, grid, ask({ players: ["unai-simon"], ...over }), new Date(at), null, { market: [], grids: [], playing }).players["unai-simon"]!;
      expect(on("2026-10-08T12:00:00Z")).toMatchObject({ x: 64.7, match: { id: "g-ucl", opponent: "AEK Athens" } });
      // Once it has kicked off, the planned week's game takes over; a page naming the planned week keeps to it.
      expect(on("2026-10-08T19:30:00Z").match!.id).toBe("g-ucl"); // on: kept until the final whistle, so the crest says Live
      expect(on("2026-10-08T21:00:00Z").match!.id).toBe("g-liga");
      expect(on("2026-10-08T12:00:00Z", { week: data.weeks[0]!.gameweek.id }).match!.id).toBe("g-liga");
    });

    it("gives a player Sofix does not hold his game of the week being played while it is still ahead (the refresh's `now`)", () => {
      const fixture = (id: string, kickoff: string, opponent: string) => ({ id, team: "Real Madrid", opponent, opponentCrest: `${id}.png`, venue: "A" as const, kickoff, competition: "uefa-champions-league" });
      const mbappe: MarketPlayer = {
        slug: "kylian-mbappe-lottin", name: "Kylian Mbappé", pos: "FWD", club: "Real Madrid", crest: "rm.png", average: 70, projection: null, eur: null, pic: "",
        p: 0.93, pStart: 0.9, startSource: "sofix", x: 64.7, start: 68, fixture: { ...fixture("g-vcf", "2026-10-11T19:00:00Z", "Valencia"), competition: "laliga-es", venue: "H" },
        now: { p: 0.886, pStart: 0.829, startSource: "sofix", start: 60, x: 53.2, fixture: fixture("g-aek", "2026-10-08T17:45:00Z", "AEK Athens") },
      };
      const on = (at: string, over: Record<string, unknown> = {}) =>
        overlayNumbers(sorare([player()]), grid, ask({ players: ["kylian-mbappe-lottin"], ...over }), new Date(at), null, { market: [mbappe], grids: [] }).players["kylian-mbappe-lottin"]!;
      expect(on("2026-10-08T12:00:00Z")).toMatchObject({ x: 53.2, p: 0.886, match: { id: "g-aek", opponent: "AEK Athens", teamCrest: "rm.png" } });
      expect(on("2026-10-08T21:00:00Z")).toMatchObject({ x: 64.7, match: { id: "g-vcf" } }); // played: the planned week's game
      expect(on("2026-10-08T12:00:00Z", { week: "17" }).match!.id).toBe("g-vcf"); // a page naming the planned week keeps to it
      // A card of his you hold (an Arcade common in the planned week's plan) shows this week's game too, when the plan of the week
      // being played does not hold him.
      const held = sorare([player({ player: "kylian-mbappe-lottin", games: [game({ id: "g-vcf", kickoff: "2026-10-11T19:00:00Z" })] })]);
      const mine = overlayNumbers(held, grid, ask({ players: ["kylian-mbappe-lottin"] }), new Date("2026-10-08T12:00:00Z"), null, { market: [mbappe], grids: [] });
      expect(mine.players["kylian-mbappe-lottin"]).toMatchObject({ x: 53.2, match: { id: "g-aek" } });
      // A lineup page that names that game (an Arcade lineup drawn in it, 4 Nov 2026: Mbappé's Champions League game tonight) is
      // answered for it, even from the week being played's row.
      const named = overlayNumbers(sorare([player()]), grid, ask({ players: ["kylian-mbappe-lottin"], games: { "p:kylian-mbappe-lottin": "g-aek" } }), new Date("2026-10-08T12:00:00Z"), null, { market: [mbappe], grids: [] });
      expect(named.players["kylian-mbappe-lottin"]).toMatchObject({ x: 53.2, match: { id: "g-aek" } });
    });

    it("gives a player Sofix does not hold his next game from the week after when this week has none for him", () => {
      const fixture = (id: string, kickoff: string) => ({ id, team: "Athletic Club", opponent: "Getafe CF", opponentCrest: null, venue: "H" as const, kickoff, competition: "laliga-es" });
      const resting: MarketPlayer = {
        slug: "resting", name: "Resting", pos: "DEF", club: "Athletic Club", crest: null, average: 40, projection: null, eur: null, pic: "",
        next: { p: 0.7, x: 38.2, start: 45, fixture: fixture("n18", "2026-10-17T19:00:00Z") },
      };
      const played: MarketPlayer = { ...resting, slug: "played", x: 50, p: 0.9, fixture: fixture("n17", PAST) };
      const answer = overlayNumbers(sorare([player()]), grid, ask({ players: ["resting", "played"] }), NOW, null, { market: [resting, played], grids: [] });
      expect(answer.players.resting).toMatchObject({ x: 38.2, p: 0.7, average: 40, match: { id: "n18" } });
      expect(answer.players.played).toMatchObject({ x: 38.2, match: { id: "n18" } }); // his week's game is played: the next one
      // A page about the week after (its address names it) has it too.
      const data = { ...sorare([player()]), timeline: [{ id: "18", slug: "gw-18", number: 18, start: "", end: "", lock: "", status: "later" as const }] };
      expect(overlayNumbers(data, grid, ask({ players: ["resting"], fixture: "football-17-18-oct-2026" }), NOW, null, { market: [resting], grids: [] }).players.resting).toBeUndefined();
      const gw18 = { ...data, timeline: [{ ...data.timeline[0]!, slug: "football-17-18-oct-2026" }] };
      expect(overlayNumbers(gw18, grid, ask({ players: ["resting"], fixture: "football-17-18-oct-2026" }), NOW, null, { market: [resting], grids: [] }).players.resting).toMatchObject({ x: 38.2 });
    });

    it("gives a Pro or Arcade card its game's own number, and a Classic one the week's (the owner, 3 Nov 2026)", () => {
      const cup = game({ id: "g-ucl", kickoff: "2026-10-09T19:00:00Z", competition: "uefa-champions-league", x: 30.1, start: 40 });
      const league = game({ id: "g-liga", kickoff: "2026-10-11T19:00:00Z", x: 48.2, start: 52 });
      const data = sorare([player({ x: 58.7, start: 55, games: [cup, league] })]);
      data.weeks[0]!.boards = { "pro-spain": ["laliga-es"], "laliga-limited": ["laliga-es"] };
      data.weeks[0]!.perGame = ["pro-spain"];
      const on = (over: Record<string, unknown>) => overlayNumbers(data, grid, ask({ players: ["unai-simon"], ...over }), NOW).players["unai-simon"]!;
      expect(on({ board: "pro-spain" })).toMatchObject({ x: 48.2, match: { id: "g-liga" } }); // Pro: one game, its number
      expect(on({ board: "laliga-limited" })).toMatchObject({ x: 58.7, match: { id: "g-liga" } }); // Classic: the week counts
      expect(on({ games: { "p:unai-simon": "g-ucl" } })).toMatchObject({ x: 30.1, match: { id: "g-ucl" } }); // a lineup page's card
      expect(on({}).x).toBe(58.7); // galleries and the market: the week's
      // A game published before it carried its own number keeps the week's.
      const old = sorare([player({ x: 58.7, games: [game({ id: "g-old" })] })]);
      expect(overlayNumbers(old, grid, ask({ players: ["unai-simon"], games: { "p:unai-simon": "g-old" } }), NOW).players["unai-simon"]!.x).toBe(58.7);
    });

    it("lists the island's games in kickoff order, each with both sides, the board's numbers and each stat's place in the week", () => {
      const later = game({ id: "g2", kickoff: "2026-10-12T19:00:00Z", competition: "uefa-nations-league", opponent: "Elche CF", opponentCrest: "elc.png", opponentCode: "ELC", opponentColor: "#1f8f4e", venue: "A", odds: MACEDONIA });
      const first = game({ id: "g1", team: "Athletic Club", teamCrest: "ath.png", opponentCrest: "get.png", opponentCode: "GET", opponentColor: "#004fa3" });
      const entry = overlayNumbers(sorare([player({ games: [later, first] })]), grid, ask({ players: ["unai-simon"] }), NOW).players["unai-simon"]!;
      expect(entry.island!.map((g) => g.id)).toEqual(["g1", "g2"]);
      const [home, away] = entry.island!;
      expect(home).toMatchObject({ team: "Athletic Club", teamCrest: "ath.png", opponent: "Getafe CF", opponentCrest: "get.png", opponentCode: "GET", opponentColor: "#004fa3", venue: "H" });
      expect(home!.game).toMatchObject({ source: "model" });
      expect(typeof home!.game!.goalsAgainst).toBe("number");
      for (const stat of ["win", "cleanSheet", "goalsFor", "goalsAgainst"] as const) expect(home!.tones[stat]).toBeGreaterThanOrEqual(0);
      expect(away!.game).toMatchObject({ source: "sorare", difficulty: 74 }); // a game the board does not rate: Sorare's odds
    });

    it("places a stat in sixths of the games Sofix rates that week, higher better except goals against", () => {
      const cells = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.95, 0.05, 0.12, 0.22, 0.32, 0.42, 0.52];
      const synthetic = { competition: "PD", teams: [{ code: "AAA", name: "A", cells: [cells.map((v, i) => ({ opponent_code: "BBB", venue: "H", kickoff_utc: `2026-10-${String(10 + (i % 3)).padStart(2, "0")}T19:00:00Z`, status: "scheduled", prediction: { probabilities: { win: v, draw: 0.2, loss: 0.2 }, clean_sheet: v, xg_for: v * 3, xg_against: v * 3, difficulty: 50, bucket: 3, label: "Even" } }))] }] } as unknown as FixtureGrid;
      const cuts = weekCuts([synthetic], Date.parse("2026-10-09T00:00:00Z"), Date.parse("2026-10-13T00:00:00Z"));
      expect(cuts.win).toHaveLength(5);
      expect(toneOf(0.95, cuts.win!, true)).toBe(5); // top sixth: Sorare's cyan
      expect(toneOf(0.05, cuts.win!, true)).toBe(0); // bottom sixth: red
      expect(toneOf(0.05 * 3, cuts.goalsAgainst!, false)).toBe(5); // fewest goals against is the best
      // A week of fewer than 12 rated games is ranked against the whole season instead.
      expect(weekCuts([synthetic], Date.parse("2026-10-10T00:00:00Z"), Date.parse("2026-10-10T23:00:00Z")).win).toEqual(cuts.win);
    });

    it("takes game hints and a board only in their own shapes", () => {
      expect(OverlayRequest.safeParse({ cards: ["a-1"], players: [], games: { "c:a-1": "Game:0b0c1f2e-aaaa-4bbb-8ccc-000000000001" }, board: "football-6-10-nov-2026-seasonal-spain-in_season_spain_limited" }).success).toBe(true);
      expect(OverlayRequest.safeParse({ cards: [], players: [], games: { "x:a": "g" } }).success).toBe(false);
      expect(OverlayRequest.safeParse({ cards: [], players: [], games: { "c:a": "<script>" } }).success).toBe(false);
      expect(OverlayRequest.safeParse({ cards: [], players: [], board: "../x" }).success).toBe(false);
    });
  });

  it("never lends a domestic board to a European fixture between the same sides", () => {
    const row: MarketPlayer={slug:"european",name:"European",pos:"DEF",club:"Athletic Club",crest:null,average:50,projection:null,eur:null,pic:"",x:50,p:.8,fixture:{team:"Athletic Club",opponent:"Getafe CF",opponentCrest:null,venue:"H",kickoff:"2026-10-10T19:00:00Z",competition:"uefa-champions-league"}};
    const answer=overlayNumbers(sorare([player()]),null,ask({players:[row.slug]}),NOW,null,{market:[row],grids:[grid]});
    expect(answer.players[row.slug]?.game).toBeNull();
  });

  it("finds a European game on its board by Sorare's club slugs, which the board names the UEFA way (4 Nov 2026: BVB v Betis had no FDR)", () => {
    const base = grid.teams[0]!.cells.flat().find((c) => c.prediction)!;
    const cell = { ...base, kickoff_utc: "2026-10-10T19:00:00Z", opponent_code: "BET", venue: "H" as const };
    const cl: FixtureGrid = { ...grid, competition: "CL", teams: [
      { ...grid.teams[0]!, code: "BVB", name: "B. Dortmund", sorare_slug: "borussia-dortmund-dortmund", cells: [[cell]] },
      { ...grid.teams[1]!, code: "BET", name: "Real Betis", sorare_slug: "real-betis-sevilla", cells: [[]] },
    ] };
    const row: MarketPlayer = { slug: "svensson", name: "Svensson", pos: "DEF", club: "Borussia Dortmund", crest: null, average: 47, projection: null, eur: null, pic: "", x: 44, p: 0.8,
      fixture: { team: "Borussia Dortmund", opponent: "Real Betis", teamSlug: "borussia-dortmund-dortmund", opponentSlug: "real-betis-sevilla", opponentCrest: null, venue: "H", kickoff: "2026-10-10T19:00:00Z", competition: "uefa-champions-league" } };
    const answer = overlayNumbers(sorare([player()]), null, ask({ players: [row.slug] }), NOW, null, { market: [row], grids: [cl] });
    expect(answer.players[row.slug]?.game).toMatchObject({ difficulty: base.prediction!.difficulty, source: "model" });
    const unnamed = { ...row, fixture: { ...row.fixture!, teamSlug: undefined, opponentSlug: undefined } };
    expect(overlayNumbers(sorare([player()]), null, ask({ players: [row.slug] }), NOW, null, { market: [unnamed], grids: [cl] }).players[row.slug]?.game).toBeNull(); // by name it never matched
  });

  it("uses Sorare's odds for a national-team game, and never the club's board numbers for it", () => {
    const abroad = player({ games: [game({ competition: "uefa-nations-league", team: "Athletic Club", opponent: "Getafe CF", odds: SLOVENIA })] });
    const shown = overlayNumbers(sorare([abroad]), grid, ask({ players: ["unai-simon"] }), NOW).players["unai-simon"]!.game!;
    expect(shown).toEqual({ win: 0.56, cleanSheet: 0.556, goalsFor: 1.47, goalsAgainst: 0.59, difficulty: 35, bucket: 1, label: "Very favourite", source: "sorare" });
  });

  it("does not lend a LaLiga fixture's numbers to another competition between the same two clubs", () => {
    const cup = player({ games: [game({ competition: "copa-del-rey", opponent: "Getafe CF" })] });
    expect(overlayNumbers(sorare([cup]), grid, ask({ players: ["unai-simon"] }), NOW).players["unai-simon"]!.game).toBeNull();
  });

  it("has no game numbers, rather than zeros, when nobody has priced the game", () => {
    const unpriced = player({ games: [game({ competition: "mls", team: "Inter Miami CF", opponent: "Orlando City", venue: "A" })] });
    const entry = overlayNumbers(sorare([unpriced]), grid, ask({ players: ["unai-simon"] }), NOW).players["unai-simon"]!;
    // the game is not LaLiga's: Futbol Fantasy covers none of it, which the panel says when it has no number
    expect(entry).toEqual({
      match: expect.objectContaining({ competition: "mls", team: "Inter Miami CF", opponent: "Orlando City", venue: "A" }),
      island: [expect.objectContaining({ opponent: "Orlando City", game: null, tones: {} })],
      x: 54.5, p: 0.94, average: 55, pos: "GK", laliga: false, at: "2026-10-08T00:00:00Z", game: null,
    });
  });

  it("says whether the game the tile shows is a LaLiga one", () => {
    const answer = (competition: string) =>
      overlayNumbers(sorare([player({ games: [game({ competition })] })]), grid, ask({ players: ["unai-simon"] }), NOW).players["unai-simon"]!;
    expect(answer("laliga-es").laliga).toBe(true);
    expect(answer("uefa-nations-league").laliga).toBe(false);
  });

  it("matches the two LaLiga clubs Sorare names differently from the board", () => {
    for (const [board, sorareName] of [["Alavés", "Deportivo Alavés"], ["Deportivo", "Deportivo La Coruña"]] as const) {
      const team = grid.teams.find((t) => t.name === board)!;
      const cell: GridCell = team.cells.flat().find((c) => c.prediction && grid.teams.some((t) => t.code === c.opponent_code))!;
      const opponent = grid.teams.find((t) => t.code === cell.opponent_code)!;
      const home = player({ club: sorareName, games: [game({ team: sorareName, opponent: opponent.name, venue: cell.venue })] });
      const shown = overlayNumbers(sorare([home]), grid, ask({ players: ["unai-simon"] }), NOW).players["unai-simon"]!.game;
      expect(shown, sorareName).toMatchObject({ source: "model", difficulty: cell.prediction!.difficulty });
    }
  });

  it("finds the board club for every LaLiga club name Sorare uses (3 Oct 2026: Celta de Vigo was the only one that failed)", () => {
    const pairs: [string, string][] = [
      ["Athletic Club", "Athletic Club"],
      ["Atlético Madrid", "Atlético Madrid"],
      ["Barcelona", "Barcelona"],
      ["Celta de Vigo", "Celta"],
      ["Deportivo Alavés", "Alavés"],
      ["Deportivo La Coruña", "Deportivo"],
      ["Elche", "Elche"],
      ["Espanyol", "Espanyol"],
      ["Getafe", "Getafe"],
      ["Levante", "Levante"],
      ["Málaga", "Málaga"],
      ["Osasuna", "Osasuna"],
      ["Racing Santander", "Racing Santander"],
      ["Rayo Vallecano", "Rayo Vallecano"],
      ["Real Betis", "Real Betis"],
      ["Real Madrid", "Real Madrid"],
      ["Real Sociedad", "Real Sociedad"],
      ["Sevilla", "Sevilla"],
      ["Valencia", "Valencia"],
      ["Villarreal", "Villarreal"],
    ];
    for (const [sorareName, boardName] of pairs) expect(clubKey(sorareName), sorareName).toBe(clubKey(boardName));
  });

  it("shows the next game of a double gameweek, or the last once both are played", () => {
    const two = player({ games: [game({ kickoff: "2026-10-07T19:00:00+00:00", odds: SLOVENIA, competition: "cup" }), game({ kickoff: "2026-10-11T19:00:00+00:00", odds: MACEDONIA, competition: "cup" })] });
    const at = (when: string) => overlayNumbers(sorare([two]), null, ask({ players: ["unai-simon"] }), new Date(when)).players["unai-simon"]!.game!.win;
    expect(at("2026-10-08T12:00:00Z")).toBe(0.17); // the 11th is next
    expect(at("2026-10-20T00:00:00Z")).toBe(0.17); // both played: the last
    expect(at("2026-10-06T00:00:00Z")).toBe(0.56); // neither played: the first
  });

  it("lists each game of a double gameweek in kickoff order, and has nothing for a single game", () => {
    const two = player({
      games: [
        game({ kickoff: "2026-10-11T19:00:00+00:00", opponent: "Macedonia", venue: "A", competition: "cup", odds: MACEDONIA }),
        game({ kickoff: "2026-10-07T19:00:00+00:00", opponent: "Slovenia", venue: "H", competition: "cup", odds: SLOVENIA }),
      ],
    });
    const entry = overlayNumbers(sorare([two]), null, ask({ players: ["unai-simon"] }), NOW).players["unai-simon"]!;

    expect(entry.fixtures).toEqual([
      { opponent: "Slovenia", venue: "H", kickoff: "2026-10-07T19:00:00+00:00", competition: "cup" },
      { opponent: "Macedonia", venue: "A", kickoff: "2026-10-11T19:00:00+00:00", competition: "cup" },
    ]);
    expect(entry.game?.win).toBe(0.17); // the tile still reads the next game, as before

    const single = overlayNumbers(sorare([player()]), null, ask({ players: ["unai-simon"] }), NOW).players["unai-simon"]!;
    expect(single.fixtures).toBeUndefined();
  });

  it("carries his score if he starts and if he does not, and the chance of each, when the job published them", () => {
    const split = player({ start: 58.2, bench: 12.6, pStart: 0.78, pOn: 0.12 });
    const entry = overlayNumbers(sorare([split]), grid, ask({ players: ["unai-simon"] }), NOW).players["unai-simon"]!;
    expect(entry).toMatchObject({ x: 54.5, p: 0.94, start: 58.2, bench: 12.6, pStart: 0.78, pOn: 0.12 });
    expect(entry.on).toBeUndefined(); // a payload from before the score if he comes on existed does not get one made up
  });

  it("carries his score if he comes on (a score near 40, not the chance times it) when the job published it", () => {
    const split = player({ start: 58.2, bench: 12.6, on: 41.5, pStart: 0.78, pOn: 0.12 });
    const entry = overlayNumbers(sorare([split]), grid, ask({ players: ["unai-simon"] }), NOW).players["unai-simon"]!;
    expect(entry).toMatchObject({ start: 58.2, bench: 12.6, on: 41.5 });
  });

  describe("his chance of starting the game the tile shows, when the job told it game by game", () => {
    const told = (over: Partial<PlayerGame> = {}) =>
      game({ pStart: 0.9, pOn: 0.05, startSource: "futbolfantasy", startAt: "2026-10-08T09:00:00+00:00", ...over });
    const entryOf = (one: PlayingPlayer, when: Date = NOW) => overlayNumbers(sorare([one]), grid, ask({ players: ["unai-simon"] }), when).players["unai-simon"]!;

    it("is that game's own, with whose number it is and when it was read, instead of the week's", () => {
      const one = player({ start: 58.2, bench: 12.6, pStart: 0.78, pOn: 0.12, games: [told({ ffStatus: { kind: "doubt", note: "Duda para la jornada 8" } })] });
      expect(entryOf(one)).toMatchObject({
        start: 58.2,
        bench: 12.6,
        pStart: 0.9,
        pOn: 0.05,
        startSource: "futbolfantasy",
        startAt: "2026-10-08T09:00:00+00:00",
        ffStatus: { kind: "doubt", note: "Duda para la jornada 8" },
      });
    });

    it("follows the game the tile moves on to in a double gameweek", () => {
      const one = player({
        start: 58.2,
        bench: 12.6,
        pStart: 0.9,
        pOn: 0.05,
        games: [told({ kickoff: "2026-10-08T19:00:00+00:00" }), told({ kickoff: "2026-10-12T19:00:00+00:00", pStart: 0.2, pOn: 0.3, startSource: "sofix", startAt: undefined })],
      });
      expect(entryOf(one, new Date("2026-10-08T12:00:00Z"))).toMatchObject({ pStart: 0.9, startSource: "futbolfantasy" });
      const later = entryOf(one, new Date("2026-10-09T12:00:00Z"));
      expect(later).toMatchObject({ pStart: 0.2, pOn: 0.3, startSource: "sofix" });
      expect(later).not.toHaveProperty("startAt");
    });

    it("keeps the week's chance and names the source the job gave it for a player it told nothing game by game", () => {
      const one = player({ start: 58.2, bench: 12.6, pStart: 0.78, pOn: 0.12, startSource: "sorare", sources: { sorare: 0.78, sofix: 0.6 } });
      const entry = entryOf(one);
      expect(entry).toMatchObject({ pStart: 0.78, pOn: 0.12, startSource: "sorare", sources: { sorare: 0.78, sofix: 0.6 } });
      for (const key of ["startAt", "ffStatus"]) expect(entry).not.toHaveProperty(key);
    });

    it("has no source to name when the payload does not carry one", () => {
      const entry = entryOf(player({ start: 58.2, bench: 12.6, pStart: 0.78, pOn: 0.12 }));
      expect(entry).toMatchObject({ pStart: 0.78, pOn: 0.12 });
      for (const key of ["startSource", "sources", "startAt", "ffStatus"]) expect(entry).not.toHaveProperty(key);
    });

    it("carries where to read his game live, and the rate he comes on at, for the extension", () => {
      const one = player({
        start: 58.2,
        bench: 12.6,
        pStart: 0.78,
        pOn: 0.12,
        benchedOn: 0.3,
        games: [told({ ffMatch: { id: 22502, url: "https://www.futbolfantasy.com/partidos/22502-real-sociedad-deportivo" }, ffPlayer: "2675" })],
      });
      expect(entryOf(one)).toMatchObject({ ffMatch: { id: 22502, url: "https://www.futbolfantasy.com/partidos/22502-real-sociedad-deportivo" }, ffPlayer: "2675", benchedOn: 0.3 });
    });

    it("has nothing to read live for a game that has kicked off, or that the site did not tell", () => {
      const live = { ffMatch: { id: 1, url: "https://www.futbolfantasy.com/partidos/1" }, ffPlayer: "9" };
      const started = entryOf(player({ start: 58.2, bench: 12.6, pStart: 0.78, pOn: 0.12, games: [told({ kickoff: "2026-10-07T19:00:00+00:00", ...live })] }));
      expect(started).not.toHaveProperty("ffMatch");
      const untold = entryOf(player({ start: 58.2, bench: 12.6, pStart: 0.78, pOn: 0.12 }));
      for (const key of ["ffMatch", "ffPlayer"]) expect(untold).not.toHaveProperty(key);
    });

    it("carries what each source says beside the one it shows", () => {
      const one = player({ start: 58.2, bench: 12.6, pStart: 0.78, pOn: 0.12, sources: { futbolfantasy: 0.9, sorare: 0.78, sofix: 0.6 }, games: [told()] });
      expect(entryOf(one).sources).toEqual({ futbolfantasy: 0.9, sorare: 0.78, sofix: 0.6 });
    });

    it("names no source without the two scores it splits, which a payload from before them does not carry", () => {
      const entry = entryOf(player({ games: [told()] }));
      for (const key of ["start", "bench", "pStart", "pOn", "startSource"]) expect(entry).not.toHaveProperty(key);
    });
  });

  it("leaves the two scores out for a payload published before they existed, rather than inventing them", () => {
    const entry = overlayNumbers(sorare([player()]), grid, ask({ players: ["unai-simon"] }), NOW).players["unai-simon"]!;
    for (const key of ["start", "bench", "pStart", "pOn"]) expect(entry).not.toHaveProperty(key);
  });

  it("says which position he plays and when the numbers were made, for the tile's driver and its \"updated\" line", () => {
    const entry = overlayNumbers(sorare([player({ pos: "DEF" })]), grid, ask({ players: ["unai-simon"] }), NOW).players["unai-simon"]!;
    expect(entry).toMatchObject({ pos: "DEF", at: "2026-10-08T00:00:00Z" });
  });

  describe("his expected goals if he starts", () => {
    const base = { np: 0.26, pen: 0.05, team: 1.5 }; // one game of his, in an average game for his side (lib/overlay.ts)
    const forward = (games: PlayerGame[]) => player({ pos: "FWD", xg: base, games });
    const xgOf = (one: PlayingPlayer, board: FixtureGrid | null = null) => overlayNumbers(sorare([one]), board, ask({ players: ["unai-simon"] }), NOW).players["unai-simon"]!.xg;

    it("is the non-penalty part scaled to the game plus the penalty part, the game being the board's own read of a LaLiga fixture", () => {
      const team = grid.teams.find((t) => t.name === "Athletic Club")!;
      const cell = team.cells.flat().find((c) => c.opponent_code === "GET" && c.venue === "H")!;
      const goals = cell.prediction!.xg_for!;
      const factor = Math.min(2, Math.max(0.5, goals / base.team));
      expect(xgOf(forward([game()]), grid)).toBeCloseTo(Math.round((base.np * factor + base.pen) * 100) / 100, 2);
      expect(overlayNumbers(sorare([forward([game()])]), grid, ask({ players: ["unai-simon"] }), NOW).players["unai-simon"]!.game!.goalsFor).toBe(goals);
    });

    it("uses the goals Sorare's clean-sheet prices imply for a game the board does not model", () => {
      const cup = (goalsFor: number | null) => forward([game({ competition: "champions-league", team: "Athletic Club", opponent: "Getafe CF", odds: { ...SLOVENIA, goalsFor } })]);
      expect(xgOf(cup(3))).toBe(Math.round((base.np * 2 + base.pen) * 100) / 100); // twice his side's average: the factor stops at 2
      expect(xgOf(cup(1.5))).toBe(0.31); // exactly its average: his own rate
      expect(xgOf(cup(0.3))).toBe(Math.round((base.np * 0.5 + base.pen) * 100) / 100); // and at a half
    });

    it("is his own rate, unscaled, when the game says nothing about goals or is a national-team game", () => {
      expect(xgOf(forward([game({ competition: "champions-league", odds: { ...SLOVENIA, goalsFor: null } })]))).toBe(0.31);
      expect(xgOf(forward([game({ competition: "champions-league", odds: { ...SLOVENIA, goalsFor: undefined } })]))).toBe(0.31); // an older payload has no goals
      // A club rate against a national side's goals is not comparable: only the club's own games are scaled.
      expect(xgOf(forward([game({ competition: "uefa-nations-league", team: "Spain", odds: { ...SLOVENIA, goalsFor: 3 } })]))).toBe(0.31);
    });

    it("is not there when the job had no Understat numbers for him, and never a zero", () => {
      const entry = overlayNumbers(sorare([player({ pos: "FWD", games: [game()] })]), grid, ask({ players: ["unai-simon"] }), NOW).players["unai-simon"]!;
      expect(entry).not.toHaveProperty("xg");
      const noTeam = player({ pos: "FWD", xg: { np: 0.26, pen: 0, team: null }, games: [game()] });
      expect(xgOf(noTeam, grid)).toBe(0.26); // no team average to scale by: his own rate
    });
  });

  describe("what the best plan does with him (O7)", () => {
    const inLineup = (slug: string, captain = false) => ({ slug, captain }) as PlayCard;
    const withPlans = (data: Sorare, plans: unknown[], state: GameweekPlan["state"] = "ready") => {
      data.weeks[0]!.state = state;
      data.weeks[0]!.plans = plans as Plan[];
      return data;
    };
    const entryOf = (data: Sorare) => overlayNumbers(data, grid, ask({ players: ["unai-simon"] }), NOW).players["unai-simon"]!;

    it("names the copy the plan uses, its lineup, and whether he is the captain, and leaves the other copy alone", () => {
      const data = withPlans(sorare([player()]), [{ lineups: [{ comp: "All Star", starters: [inLineup("unai-simon-2026-limited-12", true)], subs: [] }] }]);
      expect(entryOf(data).inPlan).toEqual({ "unai-simon-2026-limited-12": { lineup: "All Star", captain: true } });
    });

    it("counts a substitute as in the plan, but not as its captain", () => {
      const data = withPlans(sorare([player()]), [{ lineups: [{ comp: "Limited", starters: [], subs: [inLineup("unai-simon-2023-rare-3")] }] }]);
      expect(entryOf(data).inPlan).toEqual({ "unai-simon-2023-rare-3": { lineup: "Limited", captain: false } });
    });

    it("reads only the best plan, the first one", () => {
      const data = withPlans(sorare([player()]), [
        { lineups: [{ comp: "All Star", starters: [], subs: [] }] },
        { lineups: [{ comp: "Other", starters: [inLineup("unai-simon-2026-limited-12")], subs: [] }] },
      ]);
      expect(entryOf(data)).not.toHaveProperty("inPlan");
    });

    it("says nothing when the gameweek has no plan yet, or the plan does not use him", () => {
      expect(entryOf(withPlans(sorare([player()]), [], "waiting"))).not.toHaveProperty("inPlan");
      const other = withPlans(sorare([player()]), [{ lineups: [{ comp: "All Star", starters: [inLineup("someone-elses-card")], subs: [] }] }]);
      expect(entryOf(other)).not.toHaveProperty("inPlan");
    });
  });

  describe("a game that has started", () => {
    const over = (games: PlayerGame[], at: string) => overlayNumbers(sorare([player({ games })]), grid, ask({ players: ["unai-simon"] }), new Date(at)).players["unai-simon"]!.over;

    it("is flagged once the game shown has kicked off, and not before", () => {
      const one = [game({ kickoff: "2026-10-10T19:00:00+00:00" })];
      expect(over(one, "2026-10-10T18:59:00Z")).toBeUndefined();
      expect(over(one, "2026-10-10T19:00:01Z")).toBe(true);
      expect(over(one, "2026-10-12T00:00:00Z")).toBe(true);
    });

    it("looks at the next game of a double gameweek, so one still to come is not flagged", () => {
      const two = [game({ kickoff: "2026-10-07T19:00:00+00:00" }), game({ kickoff: "2026-10-11T19:00:00+00:00" })];
      expect(over(two, "2026-10-08T12:00:00Z")).toBeUndefined();
      expect(over(two, "2026-10-20T00:00:00Z")).toBe(true);
    });
  });

  it("omits what it does not know instead of returning empty entries", () => {
    const answer = overlayNumbers(sorare([player()]), grid, ask({ cards: ["someone-elses-card-2026-limited-1"], players: ["nobody"] }), NOW);
    expect(answer.cards).toEqual({});
    expect(answer.players).toEqual({});
  });

  it("answers a card whose player has no game this week for his next one, and not on a page about this week", () => {
    expect(overlayNumbers(sorare([]), grid, ask({ cards: ["unai-simon-2026-limited-12"] }), NOW).cards["unai-simon-2026-limited-12"]!.x).toBe(11);
    expect(overlayNumbers(sorare([]), grid, ask({ cards: ["unai-simon-2026-limited-12"], week: "17" }), NOW).cards).toEqual({});
  });

  it("answers a card for his next game however many weeks ahead it is (13 Nov 2026: two international-break weeks blanked 18 of 19)", () => {
    const data = sorare([]);
    const empty = { ...data.weeks[1]!, playing: { cards: 0, players: [] } };
    const later = { ...data.weeks[1]!, gameweek: { ...data.weeks[1]!.gameweek, id: "19", slug: "gw-19", number: 19 } };
    const answer = overlayNumbers({ ...data, weeks: [data.weeks[0]!, empty, later] }, grid, ask({ cards: ["unai-simon-2026-limited-12"] }), NOW);
    expect(answer.cards["unai-simon-2026-limited-12"]!.x).toBe(11);
  });

  it("reads the week asked for, and falls back to the one being planned when it is unknown", () => {
    expect(overlayNumbers(sorare([player()]), grid, ask({ players: ["unai-simon"], week: "18" }), NOW).players["unai-simon"]!.x).toBe(11);
    const unknown = overlayNumbers(sorare([player()]), grid, ask({ players: ["unai-simon"], week: "99" }), NOW);
    expect(unknown.week).toBe(17);
    expect(unknown.players["unai-simon"]!.x).toBe(54.5);
  });

  describe("the gameweek of the page it is asked from", () => {
    const timeline = [
      { id: "16", slug: "football-22-25-sep-2026", number: 16, start: "", end: "", lock: "", status: "done", kept: true },
      { id: "15", slug: "football-18-22-sep-2026", number: 15, start: "", end: "", lock: "", status: "done" },
      { id: "17", slug: "football-25-29-sep-2026", number: 17, start: "", end: "", lock: "", status: "next" },
      { id: "18", slug: "football-2-6-oct-2026", number: 18, start: "", end: "", lock: "", status: "later" },
    ] as Sorare["timeline"];
    const data = () => sorare([player()], { timeline });
    const archive = () => ({
      ...sorare([player({ x: 33 })]).weeks[0]!,
      gameweek: { id: "16", slug: "football-22-25-sep-2026", number: 16, name: "", start: "", end: "", lock: "" },
      played: true,
    });

    it("answers from the gameweek the page names, not the one being planned", () => {
      const answer = overlayNumbers(data(), grid, ask({ players: ["unai-simon"], fixture: "football-2-6-oct-2026" }), NOW);
      expect(answer.week).toBe(18);
      expect(answer.players["unai-simon"]!.x).toBe(11);
    });

    it("answers from a gameweek the job kept apart when the page no longer holds it", () => {
      const answer = overlayNumbers(data(), grid, ask({ players: ["unai-simon"], fixture: "football-22-25-sep-2026" }), NOW, archive());
      expect(answer.week).toBe(16);
      expect(answer.players["unai-simon"]!.x).toBe(33);
    });

    it("says nothing for a week nobody kept, rather than the numbers of this week under its name", () => {
      const old = overlayNumbers(data(), grid, ask({ players: ["unai-simon"], cards: ["unai-simon-2026-limited-12"], fixture: "football-18-22-sep-2026" }), NOW);
      expect(old).toMatchObject({ week: 15, cards: {}, players: {} });
      const unknown = overlayNumbers(data(), grid, ask({ players: ["unai-simon"], fixture: "football-1-5-jan-2027" }), NOW);
      expect(unknown).toMatchObject({ week: 0, cards: {}, players: {} });
    });

    it("gives the plan of the week asked about, and for one with nothing says so in words instead of staying silent", () => {
      expect(overlayNumbers(data(), grid, ask({ plan: true, fixture: "football-2-6-oct-2026" }), NOW).plan).toMatchObject({ week: 18 });
      // A page about a week Sofix holds nothing on: the drawer must be able to say that (it used to hear nothing and read "not reachable").
      expect(overlayNumbers(data(), grid, ask({ plan: true, fixture: "football-18-22-sep-2026" }), NOW).plan).toMatchObject({
        state: "none",
        note: "Sofix holds nothing on this gameweek.",
      });
      expect(overlayNumbers(data(), grid, ask({ fixture: "football-18-22-sep-2026" }), NOW).plan).toBeUndefined(); // not asked for: not sent
    });

    it("changes nothing for a page that names no gameweek", () => {
      const answer = overlayNumbers(data(), grid, ask({ players: ["unai-simon"] }), NOW);
      expect(answer.week).toBe(17);
      expect(answer.players["unai-simon"]!.x).toBe(54.5);
    });
  });

  it("copes with a payload the job published before players carried their slug", () => {
    const old = player();
    delete (old as { player?: string }).player;
    expect(overlayNumbers(sorare([old]), grid, ask({ players: ["unai-simon"], week: "17" }), NOW).players).toEqual({});
  });
});

const starter = (slug: string, pic = `https://assets.sorare.com/card/${slug}/picture/x.png`) => ({ slug, pic }) as PlayCard;
const lineup = (comp: string, x: number, starters: PlayCard[], tiers: Lineup["tiers"] = []) => ({ comp, x, starters, tiers, fee: 0 }) as Lineup;

function week(over: Partial<GameweekPlan> = {}): GameweekPlan {
  const plans = [
    {
      rank: 1, essence: 55.4, cash: 0, pAny: 0.16, rewards: 2, cardsUsed: 9, cardsAvailable: 87,
      lineups: [lineup("Limited", 199, [starter("a")]), lineup("All Star", 218, ["b", "c", "d", "e", "f", "g"].map((slug) => starter(slug)), [{ essence: 250, p: 0.6 }])],
    },
    { rank: 2, essence: 1, cash: 0, pAny: 0.01, rewards: 1, cardsUsed: 5, cardsAvailable: 87, lineups: [lineup("Other", 1, [])] },
  ] as Plan[];
  return {
    gameweek: { id: "17", slug: "gw-17", number: 17, name: "Game Week 17", start: "", end: "", lock: "" },
    state: "ready", played: false, projectionsAt: null, source: "sorare",
    playing: { cards: 0, players: [] }, playable: [], blocked: [], notWorth: [], plans, ...over,
  };
}

describe("overlayPlan", () => {
  it("summarises the best plan of the gameweek: what it adds up to, the lineup that leads it, and what it uses", () => {
    expect(overlayPlan(week(), NOW)).toMatchObject({
      state: "ready",
      week: 17,
      lineups: 2,
      x: 417,
      comp: "All Star",
      // every starter of the plan, the lineup that leads it first (the drawer says how many more the plan uses)
      pics: ["b", "c", "d", "e", "f", "g", "a"].map((slug) => `https://assets.sorare.com/card/${slug}/picture/x.png`),
      pAny: 0.16,
      likely: "250 essence", // the All Star lineup pays 250 six times in ten: more likely than nothing
      cardsUsed: 9,
      cardsAvailable: 87,
    });
  });

  it("lists every lineup for the dock, likeliest to pay first, with its cards, scores, captain and what entering it takes", () => {
    const card = (slug: string, start: number, kickoff: string, captain = false) =>
      ({ slug, name: slug.toUpperCase(), pic: `p/${slug}`, start, mu: start, captain, pos: "DEF", fixture: { kickoff } }) as PlayCard;
    const rows = overlayPlan(week({ plans: [{
      rank: 1, essence: 0, cash: 0, pAny: 0.3, rewards: 0, cardsUsed: 3, cardsAvailable: 9,
      lineups: [
        { comp: "LaLiga Pro", board: "b1", boardId: "B1", x: 253.4, need: 320, pReturn: 0.14, eEss: 72.6, starters: [card("ryan", 48.8, "2026-10-21T18:00:00Z", true)], subs: [], tiers: [] },
        { comp: "European Champions", board: "b2", boardId: "B2", x: 408, need: 465, pReturn: 0.2, eEss: 32, starters: [card("courtois", 52, "2026-10-21T19:00:00Z"), card("grimaldo", 57, "2026-10-20T19:00:00Z", true)], subs: [card("isco", 49, "2026-10-21T19:00:00Z")], tiers: [] },
        { comp: "Not open yet", board: "b3", boardId: "B3", x: 1, need: null, pReturn: 0.9, eEss: 0, expected: true, starters: [], subs: [], tiers: [] },
      ] as unknown as Lineup[],
    }] as Plan[], gameweek: { id: "24", slug: "gw-24", number: 24, name: "Game Week 24", start: "", end: "", lock: "2026-10-20T14:00:00Z" } }), NOW);
    expect(rows).toMatchObject({ lock: "2026-10-20T14:00:00Z" });
    if (rows.state !== "ready") throw new Error("expected a plan");
    expect(rows.rows!.map((row) => row.comp)).toEqual(["European Champions", "LaLiga Pro"]); // a competition Sorare has not opened is left out
    expect(rows.rows![0]).toMatchObject({ board: "b2", boardId: "B2", when: "Tue–Wed", x: 408, need: 465, p: 0.2, ess: 32 });
    expect(rows.rows![0]!.cards).toEqual([
      { slug: "courtois", name: "COURTOIS", pic: "p/courtois", s: 52, captain: false, sub: false, slot: "DEF", start: null },
      { slug: "grimaldo", name: "GRIMALDO", pic: "p/grimaldo", s: 57, captain: true, sub: false, slot: "DEF", start: null },
      { slug: "isco", name: "ISCO", pic: "p/isco", s: 49, captain: false, sub: true, slot: "SUB", start: null },
    ]);
    expect(rows.rows![0]!.appearances).toEqual([
      { cardSlug: "courtois", captain: false, index: 0 },
      { cardSlug: "grimaldo", captain: true, index: 1 },
      { cardSlug: "isco", captain: false, index: 2 },
    ]);
    expect(rows.rows![1]).toMatchObject({ when: "Wed", x: 253, ess: 73 });
  });

  describe("the alarm: a starter unlikely to start, and who would take his place", () => {
    const future = "2026-10-21T18:00:00Z";
    const mate = (slug: string, pos: PlayingPlayer["pos"], pStart: number, extra: Partial<PlayingPlayer> = {}) =>
      player({ player: slug, name: slug.toUpperCase(), pos, pic: `p/${slug}`, pStart, pOn: 0.1, start: 50, bench: 10, x: 40, games: [game({ kickoff: future })], ...extra });
    const inLineup = (slug: string) => ({ slug: `c-${slug}`, player: slug, name: slug.toUpperCase(), pic: `p/${slug}`, pos: "MID", fixture: { kickoff: future }, start: 50, mu: 50 }) as unknown as PlayCard;
    const rows = (players: PlayingPlayer[], starters: PlayCard[], alts: string[][] | null = starters.map(() => [])) => {
      const answer = overlayPlan(week({ playing: { cards: players.length, players }, plans: [{
        rank: 1, essence: 0, cash: 0, pAny: 0.3, rewards: 0, cardsUsed: starters.length, cardsAvailable: 9,
        lineups: [{ comp: "LaLiga Pro", board: "b1", boardId: "B1", x: 200, need: 300, pReturn: 0.2, eEss: 0, starters, subs: [], tiers: [], ...(alts ? { alts } : {}) }] as unknown as Lineup[],
      }] as Plan[] }), NOW);
      if (answer.state !== "ready") throw new Error("expected a plan");
      return answer.rows![0]!;
    };

    it("names the doubtful starter and offers the likeliest of the players the job says can take his slot in this competition", () => {
      const row = rows(
        [mate("pedri", "MID", 0.22), mate("gavi", "MID", 0.9), mate("olmo", "MID", 0.75), mate("rodri", "MID", 0.95, { player: "rodri" }), mate("navarro", "MID", 0.99)],
        [inLineup("pedri"), inLineup("rodri")],
        [["olmo", "gavi", "rodri"], []],
      );
      expect(row.alarms).toEqual([
        { out: { slug: "c-pedri", name: "PEDRI", pic: "p/pedri", pStart: 0.22, why: "" }, in: { slug: "gavi", name: "GAVI", pic: "p/gavi", pStart: 0.9, s: 50 } },
      ]); // Navarro is likelier but cannot play in this competition, Rodri is already in the plan, Olmo is less likely than Gavi
    });

    it("offers nobody when the plan does not say who can play in this competition, rather than a guess", () => {
      const row = rows([mate("pedri", "MID", 0.22), mate("gavi", "MID", 0.9)], [inLineup("pedri")], null);
      expect(row.alarms).toEqual([{ out: { slug: "c-pedri", name: "PEDRI", pic: "p/pedri", pStart: 0.22, why: "" }, in: null, none: "unknown" }]);
    });

    it("is silent for a likely starter, for a game that has started and for a bare lineup", () => {
      expect(rows([mate("pedri", "MID", 0.8)], [inLineup("pedri")]).alarms).toBeUndefined();
      expect(rows([mate("pedri", "MID", 0.1, { games: [game({ kickoff: "2026-10-08T10:00:00Z" })] })], [inLineup("pedri")]).alarms).toBeUndefined();
      expect(rows([], [inLineup("pedri")]).alarms).toBeUndefined();
    });

    it("sounds for an injured starter even at a high number, and says so; no replacement when nobody is likely enough", () => {
      const row = rows(
        [mate("pedri", "MID", 0.9, { games: [game({ kickoff: future, pStart: 0.9, pOn: 0.05, startSource: "futbolfantasy", ffStatus: { kind: "out" } })] }), mate("gavi", "MID", 0.4)],
        [inLineup("pedri")],
        [["gavi"]],
      );
      expect(row.alarms).toEqual([{ out: { slug: "c-pedri", name: "PEDRI", pic: "p/pedri", pStart: 0.9, why: "injured" }, in: null, none: "none" }]);
    });
  });

  it("says what a gameweek without a plan is waiting for, in the app's own words", () => {
    const waiting = overlayPlan(week({ state: "waiting", plans: [], projectionsAt: "2026-10-09T00:00:00Z" }), NOW);
    expect(waiting).toEqual({ state: "waiting", week: 17, note: "Sorare publishes its projections for these games first." });
    expect(overlayPlan(week({ state: "none", plans: [] }), NOW)).toEqual({ state: "none", week: 17, note: "None of your cards play this gameweek." });
  });

  it("is what the endpoint returns when asked for the plan, for the gameweek named or the one being planned", () => {
    const data = sorare([player()]);
    const asked = overlayNumbers(data, grid, ask({ plan: true }), NOW);
    expect(asked.plan).toMatchObject({ state: "none", week: 17 });
    expect(overlayNumbers(data, grid, ask({}), NOW).plan).toBeUndefined();
    expect(overlayNumbers(data, grid, ask({ plan: true, week: "18" }), NOW).plan).toMatchObject({ week: 18 });
  });
});

describe("proPlan: the week being played, its Pro lineups before their first kickoff", () => {
  const card = (slug: string, kickoff: string) => ({ slug, name: slug, pic: `p/${slug}`, start: 40, mu: 40, pos: "MID", fixture: { kickoff } }) as PlayCard;
  const pro = { level: 0, target: 320, boost: 1, ladder: [] };
  const playing = (now: string) => proPlan(week({ plans: [{
    rank: 1, essence: 0, cash: 0, pAny: 0.3, rewards: 0, cardsUsed: 3, cardsAvailable: 9,
    lineups: [
      { comp: "European Champions", board: "arena", boardId: "A", x: 400, pReturn: 0.5, starters: [card("a", "2026-10-21T19:00:00Z")], subs: [], tiers: [] },
      { comp: "Europa Contenders Pro", board: "late", boardId: "L", x: 250, pReturn: 0.2, pro, starters: [card("b", "2026-10-21T19:00:00Z")], subs: [], tiers: [] },
      { comp: "European Champions Pro", board: "early", boardId: "E", x: 260, pReturn: 0.3, pro, starters: [card("c", "2026-10-20T19:00:00Z"), card("d", "2026-10-21T19:00:00Z")], subs: [], tiers: [] },
    ] as unknown as Lineup[],
  }] as Plan[] }), new Date(now));

  it("lists only Pro lineups nobody has kicked off in, the soonest first, and says when the first starts", () => {
    const plan = playing("2026-10-20T18:00:00Z");
    if (plan?.state !== "ready") throw new Error("expected Pro lineups");
    expect(plan.rows!.map((row) => row.board)).toEqual(["early", "late"]); // the Arena lineup is locked: left out
    expect(plan.rows![0]).toMatchObject({ pro: true, starts: "2026-10-20T19:00:00.000Z" });
    expect(plan.pro).toEqual({ starts: "2026-10-20T19:00:00.000Z", rank: 1 });
  });

  it("drops a Pro lineup once one of its players has kicked off, and is null when none is left", () => {
    const plan = playing("2026-10-20T19:30:00Z");
    expect(plan?.state === "ready" && plan.rows!.map((row) => row.board)).toEqual(["late"]);
    expect(playing("2026-10-21T19:00:00Z")).toBeNull();
  });
});

describe("dockMissions", () => {
  const one = (slug: string, chance: number, pStart?: number, noEstimate = false) => ({ slug, name: slug, pic: `p/${slug}`, club: "Betis", chance, pStart, noEstimate }) as Suggestion;
  const plan = (picks: Suggestion[], all: Suggestion[]) => ({ mission: { id: "t1", title: "Decisive Picker", picks: 3 }, reward: "200 XP", picks, all }) as unknown as MissionPlan;

  it("gives each mission Sofix's picks with both numbers apart: the chance he does it if he plays, and his start %", () => {
    const all = [one("isco", 0.63, 0.84), one("grimaldo", 0.56, 0.94), one("riquelme", 0.5, 0.22), one("chust", 0.14, 0.94)];
    const answer = dockMissions({ status: "today", seenAt: "2026-11-08T07:42:00Z", rarity: "limited", plans: [plan(all.slice(0, 3), all)] });
    expect(answer.missions[0]).toMatchObject({ id: "t1", title: "Decisive Picker", reward: "200 XP", picks: 3 });
    expect(answer.missions[0]!.sofix.map((p) => [p.slug, p.chance, p.start])).toEqual([["isco", 0.63, 0.84], ["grimaldo", 0.56, 0.94], ["riquelme", 0.5, 0.22]]);
    expect(answer.missions[0]).not.toHaveProperty("swaps"); // no swaps in the dock: the owner wants the picks, not a comparison
  });

  it("lists every candidate for the open mission, Sofix's marked, at most eight, and never shows a missing number as 0%", () => {
    const all = Array.from({ length: 10 }, (_, i) => one(`p${i}`, 0.5 - i * 0.04, 0.9));
    const answer = dockMissions({ status: "today", seenAt: null, rarity: "limited", plans: [plan([all[0]!, all[2]!], [...all, one("blank", 0, undefined, true)])] });
    const shown = answer.missions[0]!.all;
    expect(shown).toHaveLength(8);
    expect(shown.filter((p) => p.sofix).map((p) => p.slug)).toEqual(["p0", "p2"]);
    const blank = dockMissions({ status: "today", seenAt: null, rarity: "limited", plans: [plan([one("c", 0, undefined, true)], [])] }).missions[0]!;
    expect(blank.sofix[0]).toMatchObject({ chance: null, start: null }); // "No estimate", never 0%
    expect(dockMissions({ status: "stale", seenAt: null, rarity: "limited", plans: [plan([all[1]!], all)] }).missions).toEqual([]);
  });
});

describe("overlayWorth: what each card of your gallery cost and is worth now (B2)", () => {
  const card = (slug: string, paid: number | null, value: number | null) =>
    ({ slug, player: slug, name: slug, pos: "FWD", rarity: "limited", inSeason: true, level: 1, average: 50, club: null, pic: "", paid, value }) as const;
  const collection = [card("bought-up", 3.02, 3.4), card("bought-down", 5.69, 4.2), card("crafted", null, 2.1), card("won", 0, 4.8), card("unvalued", 7, null)];
  const data = sorare([], { user: "yares", generatedAt: "2026-10-21T06:00:00Z", collection: [...collection] });

  it("answers every valued card by its slug: what you paid (null when you did not buy it) and its worth now", () => {
    const worth = overlayWorth(data);
    expect(worth.user).toBe("yares");
    expect(worth.at).toBe("2026-10-21T06:00:00Z");
    // the third: whether "now" is the cheapest copy listed (an old payload without `listed` counts as listed)
    // the fourth: whether it is an in-season card, for the gallery box's In-Season view (17 Nov 2026)
    expect(worth.cards).toEqual({ "bought-up": [3.02, 3.4, true, true], "bought-down": [5.69, 4.2, true, true], crafted: [null, 2.1, true, true], won: [null, 4.8, true, true] });
    const estimated = overlayWorth({ ...data, collection: data.collection!.map((c) => (c.slug === "won" ? { ...c, listed: false, inSeason: false } : c)) });
    expect(estimated.cards.won).toEqual([null, 4.8, false, false]); // none listed: Sorare's estimate; a classic card
  });

  it("totals the bought cards exactly as the Prices page does", () => {
    const p = prices([...collection]);
    expect(overlayWorth(data)).toMatchObject({ paid: p.paid, worth: p.worth, profit: p.profit, bought: p.bought.length });
  });

  it("is asked for apart from the cards, and only answered when asked", () => {
    expect(ask({ worth: true }).worth).toBe(true);
    expect(overlayNumbers(data, grid, ask(), NOW)).not.toHaveProperty("worth");
  });
});

describe("overlayProfile: Sofix's line on a LaLiga player's Sorare page (B3)", () => {
  const market = (over: Partial<MarketPlayer> = {}): MarketPlayer => ({
    slug: "pedri", name: "Pedri", pos: "MID", club: "FC Barcelona", crest: null, average: 70, projection: 60, eur: 41.5, pic: "",
    p: 0.92, pStart: 0.85, startSource: "futbolfantasy", sources: { futbolfantasy: 0.85, sorare: 0.8 }, start: 63.4, mu: 58, x: 55,
    ...over,
  });
  const simon = player({ start: 57.6, pStart: 0.9, startSource: "futbolfantasy", sources: { futbolfantasy: 0.9, sorare: 0.88 } });
  const best = { rank: 1, lineups: [lineup("Arena · Limited", 60, [starter("unai-simon-2026-limited-12")]), lineup("Champion", 50, [starter("someone-else")])] } as unknown as Plan;
  const data = sorare([simon], { market: [market(), market({ slug: "unai-simon", name: "Unai Simón", pos: "GK", club: "Athletic Club" })] });
  const plan = { ...data.weeks[0]!, plans: [best] };

  it("for one of yours in the plan: his score if he starts, start % with each source, yours, the lineups he is in", () => {
    const profile = overlayProfile(data, grid, "unai-simon", { plan, planned: simon, market: data.market![1]! }, NOW);
    expect(profile).toMatchObject({
      name: "Unai Simón", score: 58, ifStarts: true, pStart: 0.9, startSource: "futbolfantasy",
      sources: { futbolfantasy: 0.9, sorare: 0.88 }, yours: true, inPlan: ["Arena · Limited"],
    });
    expect(profile?.verdict).toMatchObject({ kind: "own" });
    expect(profile?.next).toHaveLength(5);
  });

  it("for a LaLiga player you don't own: the Players page's numbers, and the upgrade verdict on your squad", () => {
    const profile = overlayProfile(data, grid, "pedri", { plan, planned: null, market: data.market![0]! }, NOW);
    expect(profile).toMatchObject({ name: "Pedri", score: 63, ifStarts: true, pStart: 0.85, yours: false, inPlan: [] });
    expect(profile?.verdict).toEqual({ kind: "up", value: "+70", note: "on your MID" }); // no midfielder of yours: the bar is 0
  });

  it("in a week with no game of his (an international break), his next game's numbers, not a blank (16 Nov 2026: Courtois had none)", () => {
    const fixture = { id: "Game:x", team: "FC Barcelona", competition: "laliga-es", opponent: "Villarreal", kickoff: "2026-11-22T13:00:00Z" } as unknown as NonNullable<MarketPlayer["next"]>["fixture"];
    const resting = market({ x: undefined, start: undefined, mu: undefined, p: undefined, pStart: undefined, startSource: undefined, sources: undefined, next: { p: 1, pStart: 0.95, startSource: "futbolfantasy", start: 57.4, x: 57.4, fixture } });
    const profile = overlayProfile(data, grid, "pedri", { plan, planned: null, market: resting }, NOW);
    expect(profile).toMatchObject({ score: 57, ifStarts: true, pStart: 0.95, startSource: "futbolfantasy" });
  });

  it("his club's next five games from the board, with their label and colour band, soonest first", () => {
    const next = overlayProfile(data, grid, "pedri", { plan, planned: null, market: data.market![0]! }, NOW)!.next;
    expect(next.map((g) => [g.opponent, g.venue, g.label, g.bucket])).toEqual([
      ["Getafe", "H", "Very favourite", 1], ["Real Betis", "A", "Favourite", 2], ["Real Madrid", "H", "Favourite", 2],
      ["Alavés", "H", "Very favourite", 1], ["Atlético Madrid", "A", "Favourite", 2],
    ]);
    expect(next[0]!.kickoff).toBe("2026-10-10T16:30:00Z");
  });

  it("says nothing for a player outside LaLiga, or one Sofix holds nothing on: never zeros", () => {
    expect(overlayProfile(data, grid, "pedri", { plan, planned: null, market: market({ club: "Bayern München" }) }, NOW)).toBeNull();
    expect(overlayProfile(data, grid, "nobody", { plan, planned: null, market: null }, NOW)).toBeNull();
    expect(overlayProfile(data, null, "pedri", { plan, planned: null, market: data.market![0]! }, NOW)).toBeNull();
  });

  it("is asked for by one player's slug, apart from the cards", () => {
    expect(ask({ profile: "lamine-yamal-nasraoui-ebana" }).profile).toBe("lamine-yamal-nasraoui-ebana");
    expect(() => ask({ profile: "Not a slug!" })).toThrow();
  });
});

describe("the team gauge's numbers on a builder (plans/overlay-v2.md step 5)", () => {
  const lineup = (over: Record<string, unknown> = {}) =>
    ({
      comp: "LaLiga Limited", board: "laliga-limited", boardId: "B1", size: 5, captainBonus: 0.5, clubBonus: [2, 0.02], averageBonus: null,
      bonuses: { season: 0.05, grade: 0.01, scarcity: { limited: 0, rare: 0.1 } }, x: 295, lo: 221, hi: 365, starters: [], subs: [],
      tiers: [
        { lo: 1, hi: 100, cash: 5, essence: 0, need: 314, p: 0.38 },
        { lo: 101, hi: 1000, xp: 500, need: 257, p: 0.38 },
        { lo: 1001, hi: 5000, need: null, p: 0.24 },
      ],
      ...over,
    }) as unknown as Lineup;
  const withPlan = (lineups: Lineup[]) => {
    const data = sorare([player({ mu: 58, sd: 16.2 })]);
    data.weeks[0]!.plans = [{ rank: 1, essence: 0, cash: 0, pAny: 0.7, rewards: 1, cardsUsed: 5, cardsAvailable: 9, lineups }] as unknown as Plan[];
    return data;
  };

  it("answers a builder with its board's bonuses and reward levels, lowest first, and each card's bonus there", () => {
    const answer = overlayNumbers(withPlan([lineup()]), null, ask({ cards: ["unai-simon-2026-limited-12", "unai-simon-2023-rare-3"], board: "laliga-limited" }), NOW);
    expect(answer.team).toEqual({
      size: 5, comp: "LaLiga Limited", captainBonus: 0.5, clubBonus: [2, 0.02], averageBonus: null,
      tiers: [{ need: 257, label: "500 XP" }, { need: 314, label: "$5" }],
    });
    expect(answer.cards["unai-simon-2026-limited-12"]).toMatchObject({ mult: 1.06, mu: 58, sd: 16.2, club: "Athletic Club", average: 55 }); // in season + level 1
    expect(answer.cards["unai-simon-2023-rare-3"]!.mult).toBeCloseTo(1.14); // level 4 + rare, not in season
  });

  it("gives a Pro builder its step targets, and nothing for a builder Sofix has no lineup on", () => {
    const pro = lineup({ pro: { level: 2, target: 280, boost: 1, ladder: [{ level: 2, target: 280, cash: 2, essence: 0, p: 0.5 }, { level: 3, target: 330, cash: 0, essence: 100, p: 0.2 }] } });
    expect(overlayNumbers(withPlan([pro]), null, ask({ cards: [], board: "laliga-limited" }), NOW).team!.tiers).toEqual([{ need: 280, label: "$2" }, { need: 330, label: "100 essence" }]);
    const none = overlayNumbers(withPlan([lineup()]), null, ask({ cards: ["unai-simon-2026-limited-12"], board: "other-board" }), NOW);
    expect(none.team).toBeUndefined();
    expect(none.cards["unai-simon-2026-limited-12"]).not.toHaveProperty("mult");
    expect(overlayNumbers(withPlan([lineup()]), null, ask({ cards: [] }), NOW).team).toBeUndefined(); // not a builder
  });
});
