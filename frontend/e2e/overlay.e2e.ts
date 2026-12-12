import { readFileSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * The sorare.com overlay, against a Sorare that is not there (plans/overlay.md, O5).
 *
 * The real extension scripts run unchanged (core.js, bridge.js, content.js, overlay.js and overlay.css) on a page
 * that draws the same card pictures Sorare does, at every size it does, and asks a GraphQL endpoint of the same
 * shape which card is which. Only the two things a test cannot have are faked: the browser's `chrome.*` (with the
 * app's answers scripted) and the network. So a change to how a card is found, named, sized or drawn fails here
 * rather than on the owner's lineup page.
 */

const EXTENSION = path.join(__dirname, "..", "..", "extension");
const FIXTURE = readFileSync(path.join(__dirname, "fixtures", "sorare-cards.html"), "utf8");
const PAGE_URL = "https://sorare.com/football/e2e/cards";
// Your gallery (B2): the overlay draws prices only on the gallery of the account Sofix reads ("yares").
const GALLERY = readFileSync(path.join(__dirname, "fixtures", "sorare-gallery.html"), "utf8");
const MY_GALLERY = "https://sorare.com/football/my-club/yares/cards/limited";
const WORTH = {
  user: "yares", at: "2026-10-21T06:00:00Z", paid: 268, worth: 312, profit: 44, bought: 30,
  // Havertz: Sorare values him at nothing; Messi's is a classic card
  cards: { "unai-simon-2026-limited-12": [3.02, 3.4, true, true], "pau-cubarsi-2026-rare-3": [null, 2.1, true, true], "lionel-messi-2026-limited-77": [5, 4, true, false] },
};

// A player's Sorare page (B3): Sofix's line on him, as the app answers it (lib/overlay.ts, overlayProfile). Oblak is outside the answer.
const PLAYER = readFileSync(path.join(__dirname, "fixtures", "sorare-player.html"), "utf8");
const crest = (n: number) => `https://crests.football-data.org/${n}.png`;
const PROFILES = {
  pedri: {
    name: "Pedri", score: 63, ifStarts: true, pStart: 0.85, startSource: "futbolfantasy", sources: { futbolfantasy: 0.85, sorare: 0.8 },
    yours: false, inPlan: [], verdict: { kind: "up", value: "+6", note: "on your MID" }, at: "2026-10-21T06:00:00Z",
    next: [
      { opponent: "Getafe", code: "GET", crest: crest(82), venue: "H", kickoff: "2026-10-24T16:30:00Z", label: "Very favourite", bucket: 1 },
      { opponent: "Real Betis", code: "BET", crest: crest(90), venue: "A", kickoff: "2026-11-01T16:30:00Z", label: "Favourite", bucket: 2 },
      { opponent: "Real Madrid", code: "RMA", crest: crest(86), venue: "H", kickoff: "2026-11-08T20:00:00Z", label: "Underdog", bucket: 4 },
      { opponent: "Alavés", code: "ALA", crest: crest(263), venue: "H", kickoff: "2026-11-22T15:15:00Z", label: "Very favourite", bucket: 1 },
      { opponent: "Atlético Madrid", code: "ATL", crest: null, venue: "A", kickoff: "2026-11-29T20:00:00Z", label: "Even", bucket: 3 },
    ],
  },
  "unai-simon": {
    name: "Unai Simón", score: 58, ifStarts: true, pStart: 0.9, startSource: "futbolfantasy", sources: { futbolfantasy: 0.9 },
    yours: true, inPlan: ["Arena · Limited"], verdict: { kind: "own", value: "In your squad", note: "you have him" }, at: "2026-10-21T06:00:00Z", next: [],
  },
};

const uuid = (n: number) => `11111111-aaaa-4aaa-8aaa-00000000000${n}`;
const picture = (n: number) => `https://assets.sorare.com/card/${uuid(n)}/picture/tinified-x.png`;

/** The defenders of a "Select your Defender" list, best expected score first, and three forwards under "Select your Forward". */
const PICKS = [70, 65, 60, 55, 50, 45].map((x, i) => ({ n: i + 1, x, slug: `pick-${i + 1}`, card: `pick-${i + 1}-2026-limited-1`, pic: picture(11 + i) }));
const FORWARDS = [1, 2, 3].map((n) => ({ n, slug: `fwd-${n}`, card: `fwd-${n}-2026-limited-1`, pic: picture(30 + n) }));
const EXTRA_CARDS = [
  ...PICKS.map((p) => ({ slug: p.card, pictureUrl: p.pic, anyPlayer: { slug: p.slug, displayName: `Pick ${p.n}` } })),
  ...FORWARDS.map((p) => ({ slug: p.card, pictureUrl: p.pic, anyPlayer: { slug: p.slug, displayName: `Fwd ${p.n}` } })),
  { slug: "ivan-over-2026-limited-1", pictureUrl: picture(20), anyPlayer: { slug: "ivan-over", displayName: "Ivan Over" } },
  { slug: "olga-old-2026-limited-1", pictureUrl: picture(21), anyPlayer: { slug: "olga-old", displayName: "Olga Old" } },
  { slug: "dan-double-2026-limited-1", pictureUrl: picture(40), anyPlayer: { slug: "double-dan", displayName: "Dan Double" } },
];

/** What Sorare's own page would learn from its GraphQL answers: which card each picture is. */
const IDENTITY = {
  data: {
    cards: [
      { slug: "unai-simon-2026-limited-12", pictureUrl: picture(1), anyPlayer: { slug: "unai-simon", displayName: "Unai Simón" } },
      { slug: "pau-cubarsi-2026-rare-3", pictureUrl: picture(2), anyPlayer: { slug: "pau-cubarsi", displayName: "Pau Cubarsí" } },
      { slug: "lionel-messi-2026-limited-9", pictureUrl: picture(3), anyPlayer: { slug: "lionel-messi", displayName: "Lionel Messi" } },
      { slug: "unai-simon-2023-super_rare-2", pictureUrl: picture(4), anyPlayer: { slug: "unai-simon", displayName: "Unai Simón" } },
      { slug: "someone-else-2026-limited-1", pictureUrl: picture(5), anyPlayer: { slug: "someone-else", displayName: "Someone Else" } },
      { slug: "lionel-messi-2026-rare-4", pictureUrl: picture(7), anyPlayer: { slug: "lionel-messi", displayName: "Lionel Messi" } },
      { slug: "kai-havertz-2026-limited-2", pictureUrl: picture(8), anyPlayer: { slug: "kai-havertz", displayName: "Kai Havertz" } },
      ...EXTRA_CARDS,
      // Card 6 is never named by an answer: the page's own link (?card=…) is all that says which card it is.
    ],
    // Sorare's own start chance for Messi, as the page receives it (the badge at a card's foot): Sofix's answer has no SO for him.
    games: [
      {
        id: "Game:22222222-bbbb-4bbb-8bbb-000000000001",
        playerGameScores: [{ anyPlayer: { slug: "lionel-messi" }, anyPlayerGameStats: { footballPlayingStatusOdds: { starterOddsBasisPoints: 3000 } } }],
      },
    ],
  },
};

const LINEUPS = readFileSync(path.join(__dirname, "fixtures", "sorare-arcade-lineups.html"), "utf8");
const LINEUPS_URL = "https://sorare.com/football/series/hot-streak-step-2/lineups";
const LINEUPS_THREE = readFileSync(path.join(__dirname, "fixtures", "sorare-arcade-lineups-three.html"), "utf8");
/** A lineup builder: crests are drawn there and on lineup pages only (owner, 4 Nov 2026). */
const BUILDER_URL = "https://sorare.com/football/play/classic/compose/all-star";
const gameId = (n: number) => `Game:22222222-bbbb-4bbb-8bbb-0000000000${String(n).padStart(2, "0")}`;

// The crest's island (plans/overlay-v2.md step 2): each game as the app answers it, with both sides and the week's tones.
const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
const islandGame = (over: Record<string, unknown> = {}) => ({
  id: "Game:aaaa", kickoff: inHours(30), venue: "H", competition: "laliga-es", team: "Athletic Club", teamCrest: "https://crests.football-data.org/77.png",
  opponent: "Getafe CF", opponentCrest: "https://crests.football-data.org/82.png", opponentCode: "GET", opponentColor: "#004fa3",
  game: { win: 0.46, cleanSheet: 0.33, goalsFor: 1.42, goalsAgainst: 0.88, difficulty: 45.2, bucket: 2, label: "Favourite", source: "model" },
  tones: { win: 4, cleanSheet: 3, goalsFor: 4, goalsAgainst: 5 },
  ...over,
});

const ELEVEN_HOURS_AGO = new Date(Date.now() - 11 * 3600_000).toISOString();
const FORTY_HOURS_AGO = new Date(Date.now() - 40 * 3600_000).toISOString();

/**
 * What the app answers (frontend/lib/overlay.ts): the two scores and the chances, his position, the game's odds. Sofix has
 * nothing on `someone-else`. Unai Simón is a keeper on a LaLiga game (the board's own model), Pau Cubarsí a defender who starts
 * only 31% of the time, Messi a forward with an xG on a national-team game (Sorare's odds), and Pedri a midfielder whose game
 * nobody has priced yet.
 */
const NUMBERS = {
  players: {
    "unai-simon": {
      x: 53.4, p: 0.88, average: 55, pos: "GK", laliga: true, at: ELEVEN_HOURS_AGO, start: 53.4, bench: 1.2, on: 42, pStart: 0.88, pOn: 0.01,
      startSource: "sorare", sources: { sorare: 0.88, sofix: 0.7 },
      game: { win: 0.46, cleanSheet: 0.33, difficulty: 45.2, bucket: 2, label: "Favourite", source: "model" },
      island: [islandGame()],
    },
    "pau-cubarsi": {
      x: 47.2, p: 0.31, average: 50, pos: "DEF", at: ELEVEN_HOURS_AGO, start: 52.6, bench: 8.4, pStart: 0.31, pOn: 0.3,
      startSource: "futbolfantasy", startAt: "2026-10-09T14:56:00Z", ffStatus: { kind: "doubt", since: "Desde 12/09 (18 días)" },
      sources: { futbolfantasy: 0.31, sorare: 0.4, sofix: 0.35 },
      ffMatch: { id: 22502, url: "https://www.futbolfantasy.com/partidos/22502-real-sociedad-deportivo" }, ffPlayer: "2802", benchedOn: 0.435,
      // His last ten games as Abdul Mumin's stood on 2 Nov 2026 (plans/overlay-v2.md 1.6): 0 started, 7 came on (22 min), 3 unused.
      benchRecord: { started: 0, on: 7, unused: 3, minsOn: 22, games: "UOOOOOUUOO", mins: [0, 12, 8, 6, 24, 5, 0, 0, 31, 69] },
      xd: 0.18, decisive: 0.21,
      game: { win: 0.38, cleanSheet: 0.22, difficulty: 58.4, bucket: 3, label: "Even", source: "sorare" },
      island: [islandGame({ id: "Game:live", kickoff: inHours(-0.5), team: "FC Barcelona", opponent: "Real Sociedad" })],
    },
    "lionel-messi": {
      x: 61.3, p: 0.9, average: 70, pos: "FWD", laliga: false, at: ELEVEN_HOURS_AGO, start: 64.2, bench: 20.1, on: 45.2, pStart: 0.82, pOn: 0.08, xg: 0.38,
      shape: { p: 0.28, dec: 84, plain: 51, sdDec: 9, sdPlain: 15, low: 41, high: 80, why: [["Form", 7], ["Attack", 5], ["Home", 1]] },
      onShape: { p: 0.07, dec: 70, plain: 43, sdDec: 8, sdPlain: 7, low: 33, high: 62, why: [["Minutes", -19]] },
      startSource: "sofix", sources: { sofix: 0.82 },
      price: { eur: 40, perPoint: 0.65, third: "mid", similar: 40 }, // a Limited price: his rare card says nothing of it
      game: { win: 0.65, cleanSheet: 0.29, difficulty: 30.4, bucket: 1, label: "Very favourite", source: "sorare" },
      island: [
        islandGame({ id: "Game:arg1", competition: "fifa-world-cup-qualifiers", team: "Argentina", opponent: "Brazil", venue: "A" }),
        islandGame({ id: "Game:arg2", kickoff: inHours(100), competition: "fifa-world-cup-qualifiers", team: "Argentina", opponent: "Chile", opponentCrest: "https://crests.football-data.org/1.png" }),
      ],
    },
    // A forward at a club Understat does not cover, with a priced game: he has odds but no xG.
    "kai-havertz": {
      x: 55.1, p: 0.85, average: 58, pos: "FWD", at: ELEVEN_HOURS_AGO, start: 58.4, bench: 9.1, pStart: 0.8, pOn: 0.05,
      sources: { sorare: 0.35 }, // Sofix 80%, Sorare 35%: they disagree on whether he starts (B1)
      game: { win: 0.52, cleanSheet: 0.31, difficulty: 38.7, bucket: 2, label: "Favourite", source: "model" },
      island: [islandGame({ id: "Game:fen", competition: "uefa-europa-league", opponent: "Fenerbahçe", opponentCrest: null, opponentCode: "FEN", opponentColor: "#16233f", game: null, tones: {} })],
    },
    ...Object.fromEntries(
      PICKS.map((p) => [
        p.slug,
        {
          x: p.x, p: 0.9, average: 55, pos: "DEF", at: ELEVEN_HOURS_AGO, start: p.x, bench: 5, pStart: 0.9, pOn: 0.03,
          game: { win: 0.5, cleanSheet: 0.3, difficulty: 44, bucket: 2, label: "Favourite", source: "model" },
          // The best plan uses the second and fourth of them, and captains the fourth.
          // The last of them is out, as Futbol Fantasy says: a red row on his tile.
          ...(p.n === 6 ? { pStart: 0.05, startSource: "futbolfantasy", startAt: "2026-10-09T14:56:00Z", ffStatus: { kind: "out" }, sources: { futbolfantasy: 0 }, island: [islandGame()] } : {}),
          ...(p.n === 2 ? { inPlan: { [p.card]: { lineup: "All Star", captain: false } } } : {}),
          // What a point costs (lib/overlay.ts, priceOf): the first cheap, the second dear, the third with too few like him to say.
          ...(p.n === 1 ? { price: { eur: 9.8, perPoint: 0.14, third: "cheap", similar: 120 } } : {}),
          ...(p.n === 2 ? { price: { eur: 74.1, perPoint: 1.14, third: "dear", similar: 120 } } : {}),
          ...(p.n === 3 ? { price: { eur: 30, perPoint: 0.5, third: null, similar: 3 } } : {}),
          ...(p.n === 4 ? { inPlan: { [p.card]: { lineup: "All Star", captain: true } } } : {}),
        },
      ]),
    ),
    ...Object.fromEntries(
      FORWARDS.map((p) => [
        p.slug,
        { x: 60 - p.n, p: 0.9, average: 55, pos: "FWD", at: ELEVEN_HOURS_AGO, start: 60 - p.n, bench: 5, pStart: 0.9, pOn: 0.03, game: null },
      ]),
    ),
    // His game has kicked off, and a gameweek published two days ago: numbers that no longer hold.
    "ivan-over": { x: 58, p: 0.9, average: 55, pos: "MID", at: ELEVEN_HOURS_AGO, over: true, start: 58, bench: 5, pStart: 0.9, pOn: 0.03, game: null },
    "olga-old": { x: 58, p: 0.9, average: 55, pos: "MID", at: FORTY_HOURS_AGO, start: 58, bench: 5, pStart: 0.9, pOn: 0.03, game: null },
    // Two games in the gameweek (a national team in an international week): his tile says so, and his panel lists both.
    "double-dan": {
      x: 61, p: 0.93, average: 55, pos: "MID", at: ELEVEN_HOURS_AGO, start: 58, bench: 14, pStart: 0.7, pOn: 0.2, game: null,
      fixtures: [
        { opponent: "Slovenia", venue: "H", kickoff: new Date(Date.now() + 26 * 3600_000).toISOString(), competition: "uefa-nations-league" },
        { opponent: "Macedonia", venue: "A", kickoff: new Date(Date.now() + 98 * 3600_000).toISOString(), competition: "uefa-nations-league" },
      ],
    },
  },
  cards: {
    "pedri-2026-limited-7": { x: 61.2, p: 0.9, average: 65, pos: "MID", at: ELEVEN_HOURS_AGO, start: 62.3, bench: 15, pStart: 0.9, pOn: 0.04, game: null },
  },
};

/** What the app answers for the dock: the gameweek's plan and its lineups, likeliest to pay first (lib/overlay.ts, overlayPlan). */
const row = (comp: string, board: string, x: number, need: number, p: number, ess: number, cards: { slug: string; pic: string; name: string; s: number; slot: string }[], captain: string) => ({
  comp, board, boardId: `Board:${board}`, when: "Sat", x, need, p, ess,
  cards: cards.map((card) => ({ ...card, captain: card.slug === captain, sub: false })),
  appearances: cards.map((card, index) => ({ cardSlug: card.slug, captain: card.slug === captain, index })),
});
const PLAN = {
  state: "ready", week: 17, fixture: "football-25-29-sep-2026", lineups: 2, x: 417, comp: "All Star", pics: [1, 2, 3, 4, 7].map(picture), pAny: 0.16, likely: "250 essence", cardsUsed: 9, cardsAvailable: 87,
  lock: new Date(Date.now() + 5 * 3600_000).toISOString(),
  rows: [
    row("All Star", "all-star", 218, 260, 0.16, 40, PICKS.slice(0, 5).map((p, i) => ({ slug: p.card, pic: p.pic, name: `Pick ${p.n}`, s: p.x, slot: ["GK", "DEF", "MID", "FWD", "EXT"][i]! })), PICKS[0]!.card),
    row("Limited", "limited", 199, 300, 0.05, 10, [{ slug: "unai-simon-2026-limited-12", pic: picture(1), name: "Unai Simón", s: 53, slot: "GK" }], "unai-simon-2026-limited-12"),
  ],
};
/** Today's missions as the app sums them up for the dock: one swap Sofix would make, and one mission you picked as it would. */
const pick = (n: number, chance: number, start: number, sofix = true) => ({ slug: `fwd-${n}`, name: `Fwd ${n}`, pic: picture(30 + n), club: "Betis", chance, start, ...(sofix ? { sofix: true } : {}) });
const MISSIONS = {
  status: "today", seenAt: new Date(Date.now() - 3600_000).toISOString(), rarity: "limited",
  missions: [
    { id: "t1", title: "Decisive Picker", reward: "200 XP", picks: 2, sofix: [pick(3, 0.45, 0.84), pick(2, 0.39, 0.94)], all: [pick(3, 0.45, 0.84), pick(2, 0.39, 0.94), pick(1, 0.29, 0.7, false)] },
    { id: "t2", title: "Tackle · Champions League", reward: "50 All-Star essence", picks: 1, sofix: [pick(3, 0.22, 0.84)], all: [pick(3, 0.22, 0.84)] },
  ],
};
/** What Sorare answers each Apply step from the dock, as the page bridge passes it on: nothing entered yet, and each step done. */
const SORARE_STEPS: Record<string, unknown> = {
  entered: { state: "ok", data: { so5: { so5Leaderboard: { mySo5Lineups: [] } } } },
  check: { state: "ok", data: { so5: { so5Leaderboard: { previewSo5Lineup: { rewardMultiplier: 1, feedbackRules: [] } } } } },
  draft: { state: "ok", data: { createOrUpdateSo5Lineup: { errors: [], so5Lineup: { id: "L-1", draft: true } } } },
  enter: { state: "ok", data: { confirmSo5Lineups: { errors: [], so5Lineups: [{ id: "L-1", draft: false }] } } },
  "week-entered": { state: "ok", data: { so5: { so5Fixture: { mySo5Lineups: [] } } } },
};

type Mode = "ok" | "auth" | "unreachable";
type Live = Record<string, { at: string; players: Record<string, { p: number; lesion: number }> }>;
type Probe = { sent: { type: string; cards?: string[]; players?: string[]; fixture?: string | null }[]; opened: string[]; setOverlay: (value: boolean) => void };

/** The gameweek Sofix is planning, as a page would name it in its address; any other gameweek has no numbers in these tests. */
const THIS_WEEK = "football-25-29-sep-2026";
const OLD_WEEK = "football-18-22-sep-2026";

async function openPage(
  page: Page,
  options: { mode?: Mode; overlay?: boolean; off?: string[]; delay?: number; viewport?: { width: number; height: number }; query?: string; live?: Live; plan?: unknown; steps?: Record<string, unknown>; missions?: unknown; missionsAfterLoad?: unknown; url?: string; html?: string; need?: unknown; team?: unknown; brokenCrests?: boolean; failOnce?: string[]; arcade?: unknown } = {},
) {
  const mode = options.mode ?? "ok";
  if (options.viewport) await page.setViewportSize(options.viewport);

  // The page answers at its address whatever the query is, as Sorare's does.
  const pageUrl = options.url ?? PAGE_URL;
  await page.route((url) => url.origin + url.pathname === pageUrl, (route) => route.fulfill({ contentType: "text/html", body: options.html ?? FIXTURE }));
  await page.route("https://crests.football-data.org/**", (route) =>
    options.brokenCrests
      ? route.fulfill({ status: 404, body: "" })
      : route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="#d33"/></svg>' }));
  await page.route("https://assets.sorare.com/**", (route) => {
    if (/\.webm/.test(route.request().url())) return route.fulfill({ status: 200, contentType: "video/webm", body: "" });
    const art =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 452"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="#f7c948"/><stop offset="1" stop-color="#b87a08"/></linearGradient></defs>' +
      '<rect width="320" height="452" fill="url(#g)"/><circle cx="160" cy="190" r="74" fill="#2b2b30"/><rect x="64" y="310" width="192" height="30" rx="6" fill="#2b2b30"/></svg>';
    return route.fulfill({ contentType: "image/svg+xml", body: art });
  });
  await page.route("https://api.sorare.com/graphql", (route) => {
    const operation = (route.request().postDataJSON() as { operationName?: string } | null)?.operationName;
    const body = operation === "LineupQuery" ? IDENTITY : { data: { currentUser: null } };
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });

  // The browser's extension API, with the app's answers scripted. Everything else is the real thing.
  await page.addInitScript(
    (config) => {
      const listeners: ((changes: unknown, area: string) => void)[] = [];
      const failed = new Set<string>();
      const probe = {
        sent: [] as unknown[],
        opened: [] as string[],
        overlay: config.overlay,
        off: config.off,
        setOverlay(value: boolean) {
          probe.overlay = value;
          listeners.forEach((listener) => listener({ overlay: { newValue: value } }, "sync"));
        },
        setOff(value: string[]) {
          probe.off = value;
          listeners.forEach((listener) => listener({ overlayOff: { newValue: value } }, "sync"));
        },
      };
      (window as unknown as { __sfx: unknown }).__sfx = probe;
      // The dock's Arcade engine stores its plan in the extension's storage; a test puts one there, and may change it later.
      if (config.arcade) localStorage.setItem("chrome:arcadeDock", JSON.stringify(config.arcade));
      (probe as unknown as { setArcade: (value: unknown) => void }).setArcade = (value: unknown) => {
        localStorage.setItem("chrome:arcadeDock", JSON.stringify(value));
        listeners.forEach((listener) => listener({ arcadeDock: { newValue: value } }, "local"));
      };
      const answer = (message: { type: string; cards?: string[]; players?: string[]; fixture?: string | null }) => {
        // A first ask of these kinds fails, as one call does when the app is cold or a refresh is publishing.
        if (config.failOnce.includes(message.type) && !failed.has(message.type)) {
          failed.add(message.type);
          return { state: "unreachable" };
        }
        // What the worker answers for Futbol Fantasy read live: nothing unless a test gives it a reading.
        if (message.type === "ff-live") return config.mode === "ok" ? { state: "ok", live: config.live } : { state: config.mode };
        if (message.type === "overlay-plan") {
          if (config.mode !== "ok") return { state: config.mode };
          // What the app does for a page about a gameweek it holds nothing on: says so, in words.
          if (message.fixture && message.fixture !== config.thisWeek) return { state: "ok", plan: { state: "none", week: 0, note: "Sofix holds nothing on this gameweek." }, missions: config.missions };
          return { state: "ok", plan: config.plan, missions: config.missions };
        }
        if (message.type === "overlay-profile") {
          if (config.mode !== "ok") return { state: config.mode };
          return { state: "ok", profile: (config.profiles as Record<string, unknown>)[(message as unknown as { slug: string }).slug] ?? null };
        }
        if (message.type === "overlay-worth") return config.mode === "ok" ? { state: "ok", worth: config.worth } : { state: config.mode };
        if (message.type === "dock-step") return config.steps[(message as unknown as { step: string }).step];
        if (message.type === "need-data") return config.need;
        if (message.type === "dock-load-missions") {
          if (config.missionsAfterLoad) config.missions = config.missionsAfterLoad;
          return { ok: true, state: "ok", loaded: { limited: 2 } };
        }
        if (message.type !== "overlay-numbers") return undefined;
        if (config.mode !== "ok") return { state: config.mode };
        const out = { state: "ok", cards: {} as Record<string, unknown>, players: {} as Record<string, unknown> };
        // What the app does: a page that names a gameweek is answered for that week, and only this week has numbers here.
        if (message.fixture && message.fixture !== config.thisWeek) return out;
        if (config.team && (message as { board?: string }).board) (out as Record<string, unknown>).team = config.team;
        for (const slug of message.cards ?? []) if (slug in config.numbers.cards) out.cards[slug] = (config.numbers.cards as Record<string, unknown>)[slug];
        for (const slug of message.players ?? []) if (slug in config.numbers.players) out.players[slug] = (config.numbers.players as Record<string, unknown>)[slug];
        return out;
      };
      (window as unknown as { chrome: unknown }).chrome = {
        runtime: {
          id: "e2e",
          lastError: undefined,
          onMessage: { addListener() {} },
          sendMessage(message: { type: string; path?: string }, reply?: (response: unknown) => void) {
            probe.sent.push(message);
            if (message.type === "open-app") probe.opened.push(String(message.path));
            if (reply) setTimeout(() => reply(answer(message)), config.delay);
          },
        },
        storage: {
          sync: { get: async (defaults: Record<string, unknown>) => ({ ...defaults, overlay: probe.overlay, overlayOff: probe.off }) },
          local: {
            get: async (key: string) => ({ [key]: JSON.parse(localStorage.getItem(`chrome:${key}`) ?? "null") ?? undefined }),
            set: async (items: Record<string, unknown>) => {
              for (const [key, value] of Object.entries(items)) localStorage.setItem(`chrome:${key}`, JSON.stringify(value));
            },
          },
          onChanged: { addListener: (listener: (changes: unknown, area: string) => void) => listeners.push(listener) },
        },
      };
    },
    { mode, overlay: options.overlay ?? true, off: options.off ?? [], numbers: NUMBERS, plan: options.plan ?? PLAN, missions: options.missions ?? MISSIONS, missionsAfterLoad: options.missionsAfterLoad ?? null, steps: options.steps ?? SORARE_STEPS, delay: options.delay ?? 15, thisWeek: THIS_WEEK, live: options.live ?? {}, worth: WORTH, profiles: PROFILES, need: options.need ?? null, team: options.team ?? null, failOnce: options.failOnce ?? [], arcade: options.arcade ?? null },
  );
  for (const file of ["core.js", "bridge.js", "content.js", "overlay.js", "dock.js"]) await page.addInitScript({ path: path.join(EXTENSION, file) });

  await page.goto(pageUrl + (options.query ?? ""));
  await page.addStyleTag({ path: path.join(EXTENSION, "overlay.css") });
}

const probe = (page: Page) => page.evaluate(() => (window as unknown as { __sfx: Probe }).__sfx as unknown as { sent: Probe["sent"]; opened: string[] });
const ribs = (page: Page, id: string) => page.locator(`#${id} .sfx-ribs`);
const tileOf = (page: Page, id: string) => page.locator(`#${id} [data-sfx] .sfx-tile`);
/** What a card says, in reading order: the tile's xScore and FDR, then the start % under Sorare's grade. */
const text = (page: Page, id: string) =>
  page.locator(`#${id}`).evaluate((el) => [...el.querySelectorAll(".sfx-tile .sfx-score, .sfx-tile .sfx-fdr, .sfx-start b")].map((part) => part.textContent));
const startOf = (page: Page, id: string) => page.locator(`#${id} .sfx-start`);
type Box = { left: number; top: number; right: number; bottom: number; width: number; height: number };
const box = (page: Page, selector: string): Promise<Box> =>
  page.evaluate((query) => {
    const r = document.querySelector(query)!.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  }, selector);
const tile = (page: Page, id: string) => box(page, `#${id} [data-sfx] .sfx-tile`);
const art = (page: Page, id: string) => box(page, `#${id} img, #${id} video`);
const meets = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const panel = (page: Page) => page.getByRole("dialog", { name: "Sofix details" });

/**
 * Cards wait their turn until they are near the screen, as on the real site, so the page has settled once each kind
 * has been scrolled to and drawn. What is drawn stays drawn, so the tests then read the whole page.
 */
async function settled(page: Page) {
  for (const id of ["slot-a", "badged", "midchip", "linked", "noxg", "over", "old", "doubtful", "composecard", "pinnedcard", "realcard", "scrolled", "big", "pick-1", "pick-6", "fwd-1"]) {
    await page.locator(`#${id}`).scrollIntoViewIfNeeded();
    await expect(ribs(page, id)).toBeVisible();
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(250);
}

test.describe("the sorare.com overlay", () => {
  test("draws each card at the size it is drawn, from the right numbers", async ({ page }, testInfo) => {
    await openPage(page);
    await settled(page);

    // A gallery or player page (plans/overlay-v2.md 1.2): the xScore chip, then "45 FDR", black on Sorare's own colours (the
    // page's tokens, not the extension's fallbacks: the fixture's 53 differs by a digit); his start % under Sorare's grade.
    expect(await text(page, "big")).toEqual(["53", "45", "88%"]);
    await expect(tileOf(page, "big")).toHaveCount(1);
    await expect(tileOf(page, "big").locator(".sfx-score")).toHaveCSS("background-color", "rgb(183, 255, 27)");
    await expect(tileOf(page, "big").locator(".sfx-score")).toHaveCSS("color", "rgb(14, 14, 14)");
    await expect(tileOf(page, "big").locator(".sfx-chip--fdr")).toHaveCSS("background-color", "rgb(37, 237, 54)"); // band 2 of 5
    await expect(tileOf(page, "big").locator(".sfx-chip--fdr")).toHaveText("45FDR");
    // Drawn like Sorare's start badge, mirrored for the left: 16 px tall, 12 px text, 4 px corners but the bottom left.
    for (const chip of [".sfx-score", ".sfx-chip--fdr"]) {
      await expect(tileOf(page, "big").locator(chip)).toHaveCSS("height", "16px");
      await expect(tileOf(page, "big").locator(chip)).toHaveCSS("font-size", "12px");
      await expect(tileOf(page, "big").locator(chip)).toHaveCSS("border-radius", "4px 4px 4px 0px");
    }
    await expect(tileOf(page, "big")).toHaveAttribute("aria-label", "Sofix: 53 if he starts. Difficulty 45 of 100, favourite. He starts 88% of the time (SO).");
    await expect(tileOf(page, "big")).toHaveAttribute("aria-haspopup", "dialog");
    await expect(ribs(page, "big")).toHaveClass(/sfx-ribs--full/);

    // Another copy of the same player is the same numbers: the score belongs to the player, not the card.
    expect(await text(page, "copy")).toEqual(["53", "45", "88%"]);

    // A lineup slot: the xScore chip alone and his start %, whose hover names its own source; a thumbnail: the smallest chip only.
    expect(await text(page, "slot-a")).toEqual(["53", "88%"]);
    await expect(startOf(page, "slot-a")).toHaveAttribute("data-tip", "Sorare 88%");
    await expect(startOf(page, "big")).toHaveAttribute("data-tip", "Sorare 88%");
    expect(await text(page, "thumb")).toEqual(["53"]);
    await expect(ribs(page, "slot-a")).toHaveClass(/sfx-ribs--compact/);
    await expect(tileOf(page, "slot-a")).not.toHaveClass(/sfx-tile--tiny/);
    await expect(tileOf(page, "thumb")).toHaveClass(/sfx-tile--tiny/);

    // A video is a card too.
    expect(await text(page, "clip")).toEqual(["53", "45", "88%"]);

    // A forward has the same two chips (the owner, 2 Nov 2026: xScore then FDR on every card), the score painted for a 64.
    expect(await text(page, "abroad")).toEqual(["64", "30", "82%"]);
    await expect(tileOf(page, "abroad").locator(".sfx-score")).toHaveCSS("background-color", "rgb(37, 237, 54)");
    await expect(tileOf(page, "abroad")).toHaveAttribute("aria-label", "Sofix: 64 if he starts. Difficulty 30 of 100, very favourite. He starts 82% of the time (SF). Sorare says 30%: they disagree.");

    // A defender Futbol Fantasy calls a doubt, at 31%: his score if he starts is still shown; his start % is Sorare's red for 31%.
    expect(await text(page, "doubtful")).toEqual(["53", "58", "31%"]);
    await expect(startOf(page, "doubtful")).toHaveClass(/sfx-start--doubt/);
    await expect(startOf(page, "doubtful")).toHaveCSS("background-color", "rgb(255, 90, 90)");
    await expect(startOf(page, "doubtful").locator(".sfx-src--futbolfantasy")).toHaveCount(1);
    await expect(tileOf(page, "doubtful")).toHaveAttribute("aria-label", /He starts only 31% of the time \(FF\)\./);
    await expect(startOf(page, "slot-b")).toHaveClass(/sfx-start--doubt/);

    // A game nobody has priced: the xScore chip alone, never an invented number or a "No odds" row.
    expect(await text(page, "noxg")).toEqual(["58", "39", "80%"]);
    expect(await text(page, "linked")).toEqual(["62", "90%"]);
    await expect(tileOf(page, "linked")).toHaveAttribute("aria-label", "Sofix: 62 if he starts. He starts 90% of the time.");

    // Nothing about the game's teams or kickoff: Sorare's own card draws those.
    expect(await page.locator("[data-sfx]").evaluateAll((all) => all.some((el) => /\(H\)|\(A\)|Sat 10 Oct|kickoff/i.test(el.textContent ?? "")))).toBe(false);

    // Nothing for what is not a card, or what Sofix has nothing on.
    await expect(ribs(page, "stranger")).toHaveCount(0);
    await expect(ribs(page, "face")).toHaveCount(0);
    await expect(ribs(page, "mini")).toHaveCount(0);

    await page.screenshot({ path: testInfo.outputPath("overlay-desktop.png"), fullPage: true });
    await page.locator("#frame").screenshot({ path: testInfo.outputPath("overlay-compose.png") });
  });

  test("asks the app only for slugs, once each, and only for what a card names", async ({ page }) => {
    await openPage(page);
    await settled(page);
    await page.waitForTimeout(300);
    const asked = (await probe(page)).sent.filter((message) => message.type === "overlay-numbers");
    const players = asked.flatMap((message) => message.players ?? []);
    const cards = asked.flatMap((message) => message.cards ?? []);
    // Six pictures show him, and he is asked about once. The linked card only has a card slug, so that is what is sent.
    expect(players.filter((slug) => slug === "unai-simon")).toHaveLength(1);
    expect(players.sort()).toEqual(
      ["double-dan", "fwd-1", "fwd-2", "fwd-3", "ivan-over", "kai-havertz", "lionel-messi", "olga-old", "pau-cubarsi", ...PICKS.map((p) => p.slug), "someone-else", "unai-simon"].sort(),
    );
    expect(cards).toEqual(["pedri-2026-limited-7"]);
    for (const message of asked) expect((message.players?.length ?? 0) + (message.cards?.length ?? 0)).toBeLessThanOrEqual(120);
    // Nothing but slugs leaves the page: no picture addresses, no names, no prices.
    expect(JSON.stringify(asked)).not.toMatch(/https?:|Unai|assets\.sorare/);
  });

  test("answers each card of a lineup for the game Sorare put it in, games of two gameweeks in one lineup", async ({ page }) => {
    // The owner's Hot Streak lineup (2 Nov 2026): two cards drawn in GW28 games, three in GW29. Each is asked about with its own game.
    const soon = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
    const cards = [
      ["unai-simon-2026-limited-12", 1, 1], ["pau-cubarsi-2026-rare-3", 2, 1], ["lionel-messi-2026-limited-9", 3, 4],
      ["kai-havertz-2026-limited-2", 4, 4], ["pick-1-2026-limited-1", 5, 4],
    ] as const;
    const need = {
      arcade: { steps: { s2: { target: 300 } } },
      arcadeLineups: [{ id: "l1", kind: "arcade", step: "s2", cards: cards.map(([slug, n, days]) => ({ slug, score: null, bonus: 1, captain: false, kickoff: soon(days), game: gameId(n) })) }],
    };
    await openPage(page, { url: LINEUPS_URL, html: LINEUPS, need });
    for (const id of ["l-simon", "l-cubarsi", "l-messi", "l-havertz", "l-pick"]) await expect(tileOf(page, id)).toHaveCount(1);
    const games = async () =>
      Object.assign({}, ...((await probe(page)).sent.filter((m) => m.type === "overlay-numbers") as { games?: Record<string, string> }[]).map((m) => m.games ?? {}));
    await expect.poll(games).toEqual({
      "p:unai-simon": gameId(1), "p:pau-cubarsi": gameId(2), "p:lionel-messi": gameId(3), "p:kai-havertz": gameId(4), "p:pick-1": gameId(5),
    });
    for (const id of ["l-simon", "l-cubarsi", "l-messi", "l-havertz", "l-pick"]) await expect(tileOf(page, id)).toHaveCount(1); // and drawn from those answers
  });

  test("on a lineup page, draws only the cards still to play or playing, and nothing on a lineup no longer in play", async ({ page }) => {
    // The owner, 3 Nov 2026: a settled score needs nothing from Sofix; with four cards finished, only the last one's pill matters.
    const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
    const cards = [
      ["unai-simon-2026-limited-12", 1, -5, 60], ["pau-cubarsi-2026-rare-3", 2, -5, 55], ["lionel-messi-2026-limited-9", 3, -4, 70],
      ["kai-havertz-2026-limited-2", 4, -4, 45], ["pick-1-2026-limited-1", 5, 20, null],
    ] as const;
    const need = {
      arcade: { steps: { s2: { target: 300 } } },
      arcadeLineups: [{ id: "l1", kind: "arcade", step: "s2", cards: cards.map(([slug, n, hours, score]) => ({ slug, score, bonus: 1, captain: false, kickoff: at(hours), game: gameId(n) })) }],
    };
    await openPage(page, { url: LINEUPS_URL, html: LINEUPS, need });
    await expect(tileOf(page, "l-pick")).toHaveCount(1);
    await expect(page.locator("#l-pick .sfx-need")).toHaveText("70"); // 300 - 230 already scored: the one card left needs 70
    await page.waitForTimeout(800);
    for (const id of ["l-simon", "l-cubarsi", "l-messi", "l-havertz"]) {
      await expect(tileOf(page, id)).toHaveCount(0);
      await expect(page.locator(`#${id} .sfx-need`)).toHaveCount(0);
    }
  });

  test("on a lineup page, one card the page never named does not blank the rest of its lineup (9 Nov 2026)", async ({ page }) => {
    const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
    const slugs = ["unai-simon-2026-limited-12", "pau-cubarsi-2026-rare-3", "lionel-messi-2026-limited-9", "kai-havertz-2026-limited-2", "mystery-2026-limited-1"];
    const need = {
      arcade: { steps: { s2: { target: 300 } } },
      arcadeLineups: [{ id: "l1", kind: "arcade", step: "s2", cards: slugs.map((slug, i) => ({ slug, score: null, bonus: 1, captain: false, kickoff: at(20), game: gameId(i + 1) })) }],
    };
    // Pick 1's picture swapped for one no answer of the page names, and no link around it.
    const html = LINEUPS.replace(/alt="Pick 1 - limited" src="[^"]+"/, 'alt="Mystery Man - limited" src="https://assets.sorare.com/card/11111111-aaaa-4aaa-8aaa-000000000099/picture/tinified-x.png"');
    await openPage(page, { url: LINEUPS_URL, html, need });
    for (const id of ["l-simon", "l-cubarsi", "l-messi", "l-havertz"]) await expect(tileOf(page, id)).toHaveCount(1);
  });

  test("on an Arcade step's lineups page, the lineup in progress says its chance to clear the target; missed ones say nothing", async ({ page }, testInfo) => {
    const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
    const card = (slug: string, n: number, hours: number, score: number | null) => ({ slug, score, bonus: 1, captain: false, kickoff: at(hours), game: gameId(n) });
    const need = {
      arcade: { steps: { s2: { target: 300 } } },
      arcadeLineups: [
        // In progress: 60 + 55 banked, three cards still to play (Messi, Havertz, Pick 1).
        { id: "w", kind: "arcade", step: "s2", cards: [card("unai-simon-2026-limited-12", 1, -5, 60), card("pau-cubarsi-2026-rare-3", 2, -5, 55), card("lionel-messi-2026-limited-9", 3, 20, null), card("kai-havertz-2026-limited-2", 4, 20, null), card("pick-1-2026-limited-1", 5, 20, null)] },
        // Missed: every game over, under the target.
        { id: "m1", kind: "arcade", step: "s2", cards: [2, 3, 4, 5, 6].map((n) => card(`pick-${n}-2026-limited-1`, 10 + n, -30, 40)) },
        { id: "m2", kind: "arcade", step: "s2", cards: [card("fwd-1-2026-limited-1", 21, -30, 40), card("fwd-2-2026-limited-1", 22, -30, 40), card("fwd-3-2026-limited-1", 23, -30, 40), card("unai-simon-2023-super_rare-2", 24, -30, 40), card("lionel-messi-2026-rare-4", 25, -30, 40)] },
      ],
    };
    await openPage(page, { url: LINEUPS_URL, html: LINEUPS_THREE, need });
    const pill = page.locator("#b-waiting .sfx-clear");
    await expect(pill).toHaveText(/^(\d+%|<1%|>99%) to clear$/);
    await expect(pill).toHaveAttribute("title", /reaches 300 \(115 so far, 3 cards still to score\)/);
    // Beside the ribbon's word, on its line.
    const [word, ours] = [await box(page, "#b-waiting .ribbon span"), await box(page, "#b-waiting .sfx-clear")];
    expect(ours.left).toBeGreaterThanOrEqual(word.right);
    expect(Math.abs(ours.top + ours.height / 2 - (word.top + word.height / 2))).toBeLessThan(6);
    await expect(page.locator("#b-missed-1 .sfx-clear, #b-missed-2 .sfx-clear")).toHaveCount(0);
    await expect(page.locator(".sfx-clear")).toHaveCount(1);
    expect(await pill.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(11);
    await page.screenshot({ path: testInfo.outputPath("overlay-clear.png") });
    // The overlay off: nothing of Sofix's on the page.
    await page.evaluate(() => (window as unknown as { __sfx: { setOverlay: (v: boolean) => void } }).__sfx.setOverlay(false));
    await expect(page.locator(".sfx-clear")).toHaveCount(0);
  });

  test("on a card that lets things show past its edge, the start % hangs out like Sorare's badge, in one column with it", async ({ page }) => {
    // 3 Nov 2026, the builder's pitch (the owner's screenshot): Sorare's start badge 4 px past the card's right edge, 8 px down, its
    // grade under it, the captain's round button on the corner. Sofix's start % joins that column, under the grade.
    await openPage(page);
    await settled(page);
    await page.evaluate(() => {
      const card = document.querySelector<HTMLElement>("#graded")!;
      card.style.overflow = "visible";
      card.style.margin = "0 24px";
      Object.assign(document.querySelector<HTMLElement>("#sostart")!.style, { right: "-4px", top: "8px", height: "16px", padding: "2px 4px" });
      Object.assign(document.querySelector<HTMLElement>("#grade")!.style, { right: "-4px", top: "28px" });
      const cap = Object.assign(document.createElement("button"), { id: "socap", textContent: "C" });
      cap.style.cssText = "position:absolute;z-index:2;right:-16px;top:-16px;width:32px;height:32px;border-radius:50%";
      card.append(cap);
      card.dispatchEvent(new Event("resize"));
    });
    await page.evaluate(() => window.dispatchEvent(new Event("resize")));
    await page.locator("#graded").scrollIntoViewIfNeeded();
    await expect
      .poll(async () => {
        const [chip, so, grade] = [await box(page, "#graded .sfx-start"), await box(page, "#sostart"), await box(page, "#grade")];
        return [Math.round(chip.right - so.right) || 0, Math.round(chip.top - grade.bottom) || 0];
      })
      .toEqual([0, 4]);
    // With no badge of Sorare's, it takes the badge's own place: 4 px out, 8 px down.
    await page.evaluate(() => ["#sostart", "#grade", "#socap"].forEach((id) => document.querySelector(id)!.remove()));
    await page.evaluate(() => document.querySelector("#graded")!.append(document.createElement("i"))); // a page change: look again
    await expect
      .poll(async () => {
        const [chip, card] = [await box(page, "#graded .sfx-start"), await art(page, "graded")];
        return [Math.round(chip.right - card.right) || 0, Math.round(chip.top - card.top) || 0];
      })
      .toEqual([4, 8]);
    // The tile mirrors it on the left: 4 px out past the left edge, 8 px down.
    const [t, card] = [await tile(page, "graded"), await art(page, "graded")];
    expect([Math.round(card.left - t.left), Math.round(t.top - card.top)]).toEqual([4, 8]);
  });

  test("a card that cuts at its own edge inside a box of its size still has its pills hanging out (Sorare's builder list)", async ({ page }) => {
    // 3 Nov 2026: Sorare's list cards sit in a wrapper with `contain: content`, which cut ours at the card's edge; Sorare's badge
    // lives one box up. Ours go there too.
    await openPage(page);
    await settled(page);
    await page.evaluate(() => {
      const card = document.querySelector<HTMLElement>("#graded")!;
      card.style.contain = "content";
      const holder = document.createElement("div");
      holder.style.cssText = "position:relative;width:163px;margin:0 24px";
      card.before(holder);
      holder.append(card);
      ["#sostart", "#grade"].forEach((id) => document.querySelector(id)!.remove());
    });
    // Drawn afresh, as on a page that had the wrapper from the start.
    await page.evaluate(() => (window as unknown as { __sfx: { setOverlay: (v: boolean) => void } }).__sfx.setOverlay(false));
    await page.evaluate(() => (window as unknown as { __sfx: { setOverlay: (v: boolean) => void } }).__sfx.setOverlay(true));
    await page.locator("#graded").scrollIntoViewIfNeeded();
    await expect
      .poll(async () => {
        const [chip, card] = [await box(page, "#graded + .sfx-start, #graded ~ .sfx-start"), await art(page, "graded")];
        return [Math.round(chip.right - card.right) || 0, Math.round(chip.top - card.top) || 0];
      })
      .toEqual([4, 8]);
    const [t, card] = [await box(page, "#graded ~ .sfx-ribs"), await art(page, "graded")];
    expect(Math.round(card.left - t.left)).toBe(4);
  });

  test("finds Sorare's start badge and grade even when they let clicks through, and goes under them (4 Nov 2026: ours covered its 100%)", async ({ page }) => {
    await page.addInitScript(() => {
      const style = document.createElement("style");
      style.textContent = "#sostart, #grade { pointer-events: none; }";
      document.addEventListener("DOMContentLoaded", () => document.head.append(style));
    });
    await openPage(page);
    await settled(page);
    await page.locator("#graded").scrollIntoViewIfNeeded();
    await expect
      .poll(async () => {
        const [chip, so, grade] = [await box(page, "#graded .sfx-start"), await box(page, "#sostart"), await box(page, "#grade")];
        return !meets(chip, so) && chip.top >= grade.bottom;
      })
      .toBe(true);
  });

  test("on a narrow full card the chips are tighter, and the start % never lies over the tile", async ({ page }) => {
    // 3 Nov 2026, Sorare's builder list: 118 x 191 px cards, a badge of theirs pushing the tile down into the start % row.
    await openPage(page);
    await settled(page);
    await page.evaluate(() => {
      const card = document.querySelector<HTMLElement>("#graded")!;
      card.style.width = "118px";
      card.querySelector("img")!.style.cssText = "height:191px;aspect-ratio:auto"; // Sorare's builder card, measured 3 Nov
      document.querySelector<HTMLElement>("#grade")!.style.top = "20px";
      const theirs = Object.assign(document.createElement("span"), { className: "theirs", textContent: "1" });
      theirs.style.top = "22px";
      card.prepend(theirs);
    });
    await page.locator("#graded").scrollIntoViewIfNeeded();
    await expect(tileOf(page, "graded")).toHaveClass(/sfx-tile--narrow/);
    await expect
      .poll(async () => {
        const [t, chip] = [await tile(page, "graded"), await box(page, "#graded .sfx-start")];
        return !meets(t, chip) && t.height === 36;
      })
      .toBe(true);
  });

  test("in Arcade Squad mode, the pill says what your lineup still needs for the squad's target (17 Nov 2026)", async ({ page }) => {
    // The background reads the squad step: 700 to reach, the others' best two at 440, so your lineup must make 260 (core.squadTarget).
    // Four cards finished on 50 each (200), the fifth is still to play: he needs 60.
    const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
    const need = {
      squadLineups: [{
        id: "q1", kind: "squad", step: "BoardStep:q1", target: 260, squad: 700,
        cards: (["unai-simon-2026-limited-12", "pau-cubarsi-2026-rare-3", "lionel-messi-2026-limited-9", "kai-havertz-2026-limited-2", "pick-1-2026-limited-1"] as const).map((slug, i) => ({
          slug, score: i < 4 ? 50 : null, bonus: 1, captain: false, kickoff: at(i < 4 ? -3 : 20), game: gameId(i + 1), ...(i < 4 ? { done: true } : {}),
        })),
      }],
    };
    await openPage(page, { url: "https://sorare.com/football/series/squad/lineups/BoardStep:q1", html: LINEUPS, need });
    await expect(page.locator("#l-pick .sfx-need")).toBeVisible();
    await expect(page.locator("#l-pick .sfx-need")).toContainText("60");
  });

  test("a card the page names by another copy of the same player still counts as yours (16 Nov 2026: one McGinn blanked the lineup)", async ({ page }) => {
    const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
    // Your lineup holds Pick's copy 99; Sorare's page names the card it draws as copy 1 (a squad mate's).
    const slugs = ["unai-simon-2026-limited-12", "pau-cubarsi-2026-rare-3", "lionel-messi-2026-limited-9", "kai-havertz-2026-limited-2", "pick-1-2026-limited-99"];
    const need = { squadLineups: [{ id: "q1", kind: "squad", step: "BoardStep:q1", target: 260, squad: 700,
      cards: slugs.map((slug, i) => ({ slug, score: i < 4 ? 50 : null, bonus: 1, captain: false, kickoff: at(i < 4 ? -3 : 20), game: gameId(i + 1), ...(i < 4 ? { done: true } : {}) })) }] };
    await openPage(page, { url: "https://sorare.com/football/series/squad/lineups/BoardStep:q1", html: LINEUPS, need });
    await expect(page.locator("#l-pick .sfx-need")).toContainText("60");
  });

  test("on a lineup page, the points-needed pill sits above Sorare's start badge, or beside it with no room above", async ({ page }) => {
    // plans/overlay-v2.md 1.2: the pill stays top right, above Sorare's start badge; Sofix's start % goes under the badge.
    const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
    const need = {
      arcade: { steps: { s2: { target: 300 } } },
      arcadeLineups: [
        {
          id: "l1",
          kind: "arcade",
          step: "s2",
          cards: (["unai-simon-2026-limited-12", "pau-cubarsi-2026-rare-3", "lionel-messi-2026-limited-9", "kai-havertz-2026-limited-2", "pick-1-2026-limited-1"] as const).map((slug, i) => ({
            slug, score: i < 4 ? 50 : null, bonus: 1, captain: false, kickoff: at(i < 4 ? -0.5 : 20), game: gameId(i + 1),
          })),
        },
      ],
    };
    const badge = (top: number) =>
      page.evaluate((y) => {
        document.querySelector("#sostart")?.remove();
        const el = Object.assign(document.createElement("span"), { id: "sostart", textContent: "80%" });
        el.style.cssText = `position:absolute;z-index:2;right:6px;top:${y}px;height:18px;padding:2px 4px;background:#00f3eb;color:#000;font:700 12px/14px sans-serif;border-radius:4px`;
        document.querySelector("#l-pick")!.append(el);
      }, top);
    await openPage(page, { url: LINEUPS_URL, html: LINEUPS, need });
    await expect(page.locator("#l-pick .sfx-need")).toBeVisible();
    await badge(32);
    await expect
      .poll(async () => {
        const [pill, so] = [await box(page, "#l-pick .sfx-need"), await box(page, "#sostart")];
        return pill.bottom <= so.top && so.top - pill.bottom < 6;
      })
      .toBe(true);
    // Sorare's badge right at the top: no room above it, so the pill goes beside it.
    await badge(6);
    await expect
      .poll(async () => {
        const [pill, b] = [await box(page, "#l-pick .sfx-need"), await box(page, "#sostart")];
        return pill.right <= b.left && Math.abs(pill.top - b.top) < 2;
      })
      .toBe(true);
  });

  test("on a lineup page, a lineup no longer in play shows no tiles", async ({ page }) => {
    await openPage(page, { url: LINEUPS_URL, html: LINEUPS, need: { arcade: { steps: {} }, arcadeLineups: [] } });
    await page.waitForTimeout(2500);
    await expect(page.locator("#lineup [data-sfx] .sfx-tile")).toHaveCount(0);
    expect((await probe(page)).sent.some((m) => m.type === "need-data")).toBe(true); // it did look: none of them is in play
  });

  test("draws no crest on the gallery, the market or any other list, only on a lineup builder or lineup page", async ({ page }) => {
    for (const url of [PAGE_URL, MY_GALLERY, "https://sorare.com/football/market"]) {
      await openPage(page, { url, ...(url === MY_GALLERY ? { html: GALLERY } : {}) });
      await expect(page.locator(".sfx-tile").first()).toBeVisible();
      await page.waitForTimeout(600);
      await expect(page.locator(".sfx-crest")).toHaveCount(0);
      await page.unrouteAll({ behavior: "ignoreErrors" });
    }
    await openPage(page, { url: BUILDER_URL });
    await expect(page.locator(".sfx-crest").first()).toBeAttached();
  });

  test("a scroll moves only the crests: a pass at most every 400 ms while it lasts, each crest on its card's top edge, none over a sticky header", async ({ page }) => {
    await openPage(page, { url: BUILDER_URL });
    await settled(page);
    await page.locator("#big").scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    type Perf = { passes: number; discovers: number; moves: number; slowest: number; slowestMove: number };
    const perf = () => page.evaluate(() => ({ ...(globalThis as unknown as { __sofixPerf: Perf }).__sofixPerf }));
    const crestOffset = () =>
      page.evaluate(() => {
        const art = document.querySelector("#big img")!.getBoundingClientRect();
        const crest = [...document.querySelectorAll<HTMLElement>(".sfx-crests .sfx-crest")].find((c) => {
          const r = c.getBoundingClientRect();
          return r.left < art.right && r.right > art.left && Math.abs(r.top + r.height / 2 - art.top) < 40;
        });
        if (!crest) return null;
        const r = crest.getBoundingClientRect();
        return { dy: r.top + r.height / 2 - art.top, hidden: getComputedStyle(crest).visibility === "hidden" };
      });
    expect(await crestOffset()).toMatchObject({ hidden: false });
    const before = await perf();
    // Twenty scroll frames, down then up: the crests follow on each frame, and nothing else runs.
    const during = await page.evaluate(async () => {
      const passes: number[] = [];
      for (let i = 0; i < 20; i += 1) {
        window.scrollBy(0, i < 10 ? 6 : -6);
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        passes.push((globalThis as unknown as { __sofixPerf: { passes: number } }).__sofixPerf.passes);
      }
      return passes;
    });
    expect(during.at(-1)! - before.passes).toBeLessThanOrEqual(2); // twenty frames (about a third of a second): at most two passes
    const after = await perf();
    expect(after.moves).toBeGreaterThanOrEqual(before.moves + 10);
    expect(after.discovers).toBe(before.discovers);
    expect(Math.abs((await crestOffset())!.dy)).toBeLessThan(2); // still on its card's top edge
    await page.waitForTimeout(400);
    expect((await perf()).passes).toBeGreaterThan(before.passes); // one pass once the scroll has stopped

    // A sticky bar of the page's over the card's top edge: the crest hides rather than ride over it, and comes back after.
    await page.evaluate(() => {
      const art = document.querySelector("#big img")!.getBoundingClientRect();
      const bar = document.createElement("div");
      bar.id = "stickybar";
      bar.style.cssText = `position:fixed;left:0;right:0;top:${art.top - 30}px;height:60px;background:#222;z-index:5`;
      document.body.append(bar);
      window.scrollBy(0, 1);
    });
    await expect.poll(async () => (await crestOffset())?.hidden).toBe(true);
    await page.evaluate(() => {
      document.getElementById("stickybar")!.remove();
      window.scrollBy(0, -1);
    });
    await expect.poll(async () => (await crestOffset())?.hidden).toBe(false);
    // The budget, loosely on a test machine: a pass well under 50 ms, a crest move under 8.
    const end = await perf();
    expect(end.slowest).toBeLessThan(50);
    expect(end.slowestMove).toBeLessThan(8);
  });

  test("puts the opponent's crest on each card's top edge, half outside, in each of its states", async ({ page }) => {
    await openPage(page, { url: BUILDER_URL });
    await settled(page);
    const read = (id: string) =>
      page.evaluate((cardId) => {
        const art = document.querySelector(`#${cardId} img, #${cardId} video`)!.getBoundingClientRect();
        const near = [...document.querySelectorAll<HTMLElement>(".sfx-crests .sfx-crest")].find((c) => {
          const r = c.getBoundingClientRect();
          return Math.abs(r.top + r.height / 2 - art.top) < 3 && r.left < art.right && r.right > art.left;
        });
        if (!near) return null;
        const r = near.getBoundingClientRect();
        return { cx: r.left + r.width / 2 - (art.left + art.width / 2), cy: r.top + r.height / 2 - art.top, kind: near.className, text: near.textContent, imgs: near.querySelectorAll("img").length, width: r.width };
      }, id);
    // The crests follow their cards on each frame of a scroll; one drawn for a card scrolled in comes with the pass after it.
    const crestOf = async (id: string) => {
      await expect.poll(() => read(id)).not.toBeNull();
      return read(id);
    };
    await page.locator("#big").scrollIntoViewIfNeeded();
    const big = await crestOf("big");
    expect(big).toMatchObject({ imgs: 1, text: "" });
    expect(Math.abs(big!.cx)).toBeLessThan(2); // centred on the card
    expect(Math.abs(big!.cy)).toBeLessThan(2); // on its top edge: half outside
    expect(big!.width).toBeCloseTo(22, 0); // smaller than the canvas's 40 (the owner, 3 Nov 2026, twice)
    await page.locator("#abroad").scrollIntoViewIfNeeded();
    expect(await crestOf("abroad")).toMatchObject({ imgs: 2 }); // two games, two crests
    await page.locator("#noxg").scrollIntoViewIfNeeded();
    expect(await crestOf("noxg")).toMatchObject({ imgs: 0, text: "FEN" }); // no crest from Sorare: its shield
    await page.locator("#doubtful").scrollIntoViewIfNeeded();
    // his game on: the crest alone with a red dot, no word (the owner, 4 Nov 2026)
    expect(await crestOf("doubtful")).toMatchObject({ text: "", kind: expect.stringContaining("sfx-crest--live") });
    expect(await page.locator(".sfx-crest--live .sfx-live-dot").first().evaluate((el) => el.getBoundingClientRect().width)).toBeLessThanOrEqual(5);
    await page.locator("#pick-6").scrollIntoViewIfNeeded();
    expect((await crestOf("pick-6"))!.text).toBe("Out");
    // A card Sofix has no game for draws no crest at all.
    await page.locator("#over").scrollIntoViewIfNeeded();
    await page.waitForTimeout(600); // past the pass that follows the scroll
    expect(await read("over")).toBeNull();
  });

  test("a card Sorare draws twice (its picture and a smaller copy inside it) gets one crest and one tile (23 Nov 2026: Valverde had two)", async ({ page }) => {
    await openPage(page, { url: BUILDER_URL });
    await settled(page);
    await page.locator("#big").scrollIntoViewIfNeeded();
    await page.evaluate(() => {
      const art = document.querySelector<HTMLImageElement>("#big img")!;
      const copy = art.cloneNode() as HTMLImageElement;
      const r = art.getBoundingClientRect();
      copy.style.cssText = `position:absolute;left:${art.offsetLeft + 5}px;top:${art.offsetTop + 15}px;width:${r.width - 10}px;height:${r.height - 15}px`;
      art.parentElement!.style.position = "relative";
      art.after(copy);
    });
    const crestsOnBig = () => page.evaluate(() => {
      const art = document.querySelector("#big img")!.getBoundingClientRect();
      return [...document.querySelectorAll(".sfx-crests .sfx-crest")].filter((c) => {
        const r = c.getBoundingClientRect();
        return r.left < art.right && r.right > art.left && r.top < art.bottom && r.bottom > art.top - 20;
      }).length;
    });
    await page.waitForTimeout(800);
    await expect.poll(crestsOnBig).toBe(1);
    await expect(page.locator("#big .sfx-ribs")).toHaveCount(1);
    await expect(page.locator("#big .sfx-start")).toHaveCount(1);
  });

  test("a crest under one of Sorare's popups hides, whatever is on top at its place (23 Nov 2026: the Filter by panel's labels)", async ({ page }) => {
    await openPage(page, { url: BUILDER_URL });
    await settled(page);
    await page.locator("#big").scrollIntoViewIfNeeded();
    const crest = page.locator(".sfx-crests .sfx-crest").filter({ hasText: "" }).first();
    await expect(crest).toBeVisible();
    // Sorare's "Filter by" panel: a fixed dialog over the cards, a small label at the card's top edge.
    await page.evaluate(() => {
      const art = document.querySelector("#big img")!.getBoundingClientRect();
      const panel = document.createElement("div");
      panel.setAttribute("role", "dialog");
      panel.id = "sorare-filter";
      panel.style.cssText = `position:fixed;left:${art.left - 40}px;top:${art.top + 1}px;width:${art.width + 80}px;height:200px;z-index:1300;background:#222`;
      panel.innerHTML = `<div style="position:absolute;left:${art.width / 2 + 10}px;top:0;width:60px;height:30px">Average Score</div>`;
      document.body.append(panel);
    });
    const shownOverPanel = () => page.evaluate(() => {
      const p = document.getElementById("sorare-filter")!.getBoundingClientRect();
      return [...document.querySelectorAll<HTMLElement>(".sfx-crests .sfx-crest")].filter((c) => {
        const r = c.getBoundingClientRect(); // half over the panel is over it too
        return r.left < p.right && r.right > p.left && r.top < p.bottom && r.bottom > p.top && getComputedStyle(c).visibility !== "hidden";
      }).length;
    });
    for (const wait of [600, 4500]) { // settled, and still so after the next heartbeat pass
      await page.waitForTimeout(wait);
      expect(await shownOverPanel()).toBe(0);
    }
    await page.evaluate(() => document.getElementById("sorare-filter")!.remove());
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".sfx-crests .sfx-crest")].filter((c) => getComputedStyle(c).visibility !== "hidden").length)).toBeGreaterThan(0);

    // Sorare's panel slides in by script (its transform changes each frame, nothing else on the page does): the crests it slides over
    // hide as it arrives, not at the overlay's next heartbeat seconds later.
    await page.waitForTimeout(4200); // just past a heartbeat: the next is about four seconds off
    await page.evaluate(() => {
      const art = document.querySelector("#big img")!.getBoundingClientRect();
      const panel = document.createElement("div");
      panel.setAttribute("role", "dialog");
      panel.id = "sorare-filter";
      panel.style.cssText = `position:fixed;left:${art.left - 40}px;top:${art.top + 1}px;width:${art.width + 80}px;height:200px;z-index:1300;background:#222;transform:translateX(${innerWidth}px)`;
      panel.innerHTML = `<div style="position:absolute;left:${art.width / 2 + 10}px;top:0;width:60px;height:30px">Average Score</div>`;
      document.body.append(panel);
      const start = performance.now();
      const step = () => {
        const t = Math.min(1, (performance.now() - start) / 500);
        panel.style.transform = t < 1 ? `translateX(${(1 - t) * innerWidth}px)` : "";
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    await page.waitForTimeout(800); // slid in 300 ms ago
    expect(await shownOverPanel()).toBe(0);
  });

  test("a crest picture that will not load gives way to the club's shield, and a small box of Sorare's on the card's edge does not hide it (9 Nov 2026)", async ({ page }) => {
    await openPage(page, { url: BUILDER_URL, brokenCrests: true }); // every crest picture answers 404 (a refused hot-link)
    await settled(page);
    await page.locator("#big").scrollIntoViewIfNeeded();
    const crest = () =>
      page.evaluate(() => {
        const art = document.querySelector("#big img")!.getBoundingClientRect();
        const c = [...document.querySelectorAll<HTMLElement>(".sfx-crests .sfx-crest")].find((one) => {
          const r = one.getBoundingClientRect();
          return r.left < art.right && r.right > art.left && Math.abs(r.top + r.height / 2 - art.top) < 20;
        });
        return c ? { text: c.textContent, imgs: c.querySelectorAll("img").length, hidden: getComputedStyle(c).visibility === "hidden" } : null;
      });
    await expect.poll(crest).toMatchObject({ text: "GET", imgs: 0 }); // Getafe's shield in its place
    // Sorare's own small box over the card's top edge, outside the card's block (a slot's frame): not a bar, so the crest stays.
    await page.evaluate(() => {
      const art = document.querySelector("#big img")!.getBoundingClientRect();
      const box = document.createElement("div");
      box.id = "theirbox";
      box.style.cssText = `position:fixed;left:${art.left + art.width / 2 - 20}px;top:${art.top - 10}px;width:40px;height:30px;z-index:5`;
      document.body.append(box);
      window.scrollBy(0, 1);
    });
    await page.waitForTimeout(500);
    expect(await crest()).toMatchObject({ hidden: false });
  });

  test("opens the island from the crest, above the card, by pointer or keyboard, and closes it on Escape", async ({ page }) => {
    await openPage(page, { url: BUILDER_URL });
    await settled(page);
    await page.locator("#big").scrollIntoViewIfNeeded();
    // The crest on this card's top edge (other copies of the same player have crests of their own), once the scroll's pass has run.
    const find = () =>
      page.evaluate(() => {
        const art = document.querySelector("#big img")!.getBoundingClientRect();
        return [...document.querySelectorAll(".sfx-crest")].findIndex((c) => {
          const r = c.getBoundingClientRect();
          return Math.abs(r.top + r.height / 2 - art.top) < 3 && Math.abs(r.left + r.width / 2 - (art.left + art.width / 2)) < 3;
        });
      });
    await expect.poll(find).toBeGreaterThanOrEqual(0);
    await page.waitForTimeout(300); // and settled where it is
    const index = await find();
    const crest = page.locator(".sfx-crest").nth(index);
    await expect(crest).toHaveAccessibleName(/Sofix: next game v Getafe CF/);
    await page.mouse.move(5, 5);
    const at = (await crest.boundingBox())!;
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2); // a pointer, as a person moves one: the island then covers the crest
    const isle = page.getByRole("dialog", { name: /Sofix: v Getafe CF/ });
    await expect(isle).toBeVisible();
    await expect(isle.locator(".sfx-isl-stat")).toHaveText(["WIN46%", "CS33%", "XG1.42", "FDR45"]);
    await expect(isle.locator(".sfx-isl-stat b").first()).toHaveCSS("color", "rgb(37, 237, 54)"); // fifth sixth: Sorare's green
    await expect(isle.locator(".sfx-isl-mid span")).toHaveText("LaLiga");
    const art = await box(page, "#big img");
    const shown = await isle.boundingBox();
    expect(shown!.y + shown!.height).toBeLessThanOrEqual(art.top + 21); // above the card, not over its art
    await isle.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished))); // contrast is read once it has faded in
    expect((await new AxeBuilder({ page }).include(".sfx-island").analyze()).violations).toEqual([]);
    await page.mouse.move(5, 5);
    await expect(isle).toHaveCount(0);
    // Keyboard: focus the crest, Enter opens it with focus inside, Escape closes it and gives the focus back.
    await crest.focus();
    await page.keyboard.press("Enter");
    await expect(isle).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(isle).toHaveCount(0);
    await expect(crest).toBeFocused();
    // Pressing the crest never presses the card under it.
    expect(await page.evaluate(() => (window as unknown as { __clicked?: string }).__clicked ?? null)).toBeNull();
  });

  test("editing an entered lineup is the builder too: its crests are drawn", async ({ page }) => {
    await openPage(page, { url: `${BUILDER_URL}/lineup/88b5441d-d484-4209-baa7-9e26c93864e6` });
    await settled(page);
    await expect.poll(() => page.locator(".sfx-crest").count()).toBeGreaterThan(0);
  });

  test("the crest disappears with the switch and its motion stops under reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openPage(page, { url: BUILDER_URL });
    await settled(page);
    await page.locator("#doubtful").scrollIntoViewIfNeeded();
    // the pulse is the dot's ring
    await expect.poll(() => page.locator(".sfx-live-dot").first().evaluate((el) => getComputedStyle(el, "::after").animationName)).toBe("none");
    await page.evaluate(() => (window as unknown as { __sfx: { setOverlay: (v: boolean) => void } }).__sfx.setOverlay(false));
    await expect(page.locator(".sfx-crests, .sfx-crest, .sfx-island")).toHaveCount(0);
  });

  test("each part switch takes its part away and gives it back, leaving the others drawn", async ({ page }) => {
    await openPage(page, { url: BUILDER_URL, off: ["crest", "dock"] });
    await settled(page);
    await page.locator("#doubtful").scrollIntoViewIfNeeded();
    await expect(page.locator(".sfx-tile").first()).toBeVisible();
    await page.waitForTimeout(400);
    await expect(page.locator(".sfx-crest")).toHaveCount(0);
    await expect(page.locator("[data-sfx-dock]")).toHaveCount(0);
    await page.evaluate(() => (window as unknown as { __sfx: { setOff: (v: string[]) => void } }).__sfx.setOff(["tile"]));
    await expect(page.locator(".sfx-crest").first()).toBeVisible();
    await expect(page.locator("[data-sfx-dock]")).toHaveCount(1);
    await expect(page.locator(".sfx-tile")).toHaveCount(0);
  });

  test("keeps a card's tile when its picture changes address but stays the same card (16 Nov 2026: video cards never kept one)", async ({ page }) => {
    await openPage(page);
    await settled(page);
    await page.locator("#clip").scrollIntoViewIfNeeded();
    await expect(ribs(page, "clip")).toBeVisible();
    await page.evaluate(() => {
      (window as unknown as { __kept: Element }).__kept = document.querySelector("#clip .sfx-ribs")!;
      // Sorare's video settles on its webm: the same card's picture under another address.
      document.querySelector("#clip-video")!.setAttribute("src", "https://assets.sorare.com/card/11111111-aaaa-4aaa-8aaa-000000000001/video/low_res-vid1.webm");
    });
    await page.waitForTimeout(600);
    expect(await page.evaluate(() => (window as unknown as { __kept: Element }).__kept.isConnected)).toBe(true);
    expect(await text(page, "clip")).toEqual(["53", "45", "88%"]);
  });

  test("takes the crests away when Sorare hides the cards for another page", async ({ page }) => {
    // 3 Nov 2026: opening a player from the gallery, Sorare hid the gallery's cards without removing them, and their crests stayed
    // over the player's page where the cards had been.
    await openPage(page, { url: BUILDER_URL });
    await settled(page);
    await page.locator("#big").scrollIntoViewIfNeeded();
    await expect(page.locator(".sfx-crest").first()).toBeVisible();
    await page.evaluate(() => document.querySelectorAll<HTMLElement>("body > :not([data-sfx])").forEach((el) => (el.style.display = "none")));
    await expect(page.locator(".sfx-crest")).toHaveCount(0);
  });

  test("takes the crests away from cards under a player's page laid over them, and keeps the one on his card", async ({ page }) => {
    // 3 Nov 2026, the gallery: Sorare opens a player as a full-screen dialog over the gallery, whose cards stay where they were.
    await openPage(page, { url: BUILDER_URL });
    await settled(page);
    await page.locator("#big").scrollIntoViewIfNeeded();
    await expect(page.locator(".sfx-crest").first()).toBeVisible();
    await page.evaluate(() => {
      const sheet = document.createElement("div");
      sheet.setAttribute("role", "dialog");
      sheet.style.cssText = "position:fixed;inset:0;background:#111;z-index:10";
      const card = document.querySelector("#big")!.cloneNode(true) as HTMLElement;
      card.id = "big-open";
      card.style.cssText = "position:absolute;left:300px;top:200px";
      sheet.append(card);
      document.body.append(sheet);
    });
    await expect(page.locator(".sfx-crest")).toHaveCount(1);
  });

  test("keeps the tiles when the extension is reloaded under an open page", async ({ page }) => {
    // 2 Nov 2026, GW29 builder: after a Reload the worker puts a fresh overlay in the open tab (its own isolated world, as
    // Chrome does), and the old one, left with nothing to talk to, took every tile on the page with it minutes later.
    await openPage(page, { url: BUILDER_URL });
    await settled(page);
    await page.locator("#big").scrollIntoViewIfNeeded();
    const cdp = await page.context().newCDPSession(page);
    const { frameTree } = await cdp.send("Page.getFrameTree");
    const { executionContextId } = await cdp.send("Page.createIsolatedWorld", { frameId: frameTree.frame.id, worldName: "sofix-reloaded" });
    const stub = `(() => {
      const numbers = ${JSON.stringify(NUMBERS)};
      const answer = (m) => m.type === "ff-live" ? { state: "ok", live: {} }
        : m.type !== "overlay-numbers" ? undefined
        : { state: "ok", cards: Object.fromEntries((m.cards || []).filter((s) => s in numbers.cards).map((s) => [s, numbers.cards[s]])),
            players: Object.fromEntries((m.players || []).filter((s) => s in numbers.players).map((s) => [s, numbers.players[s]])) };
      globalThis.chrome = {
        runtime: { id: "e2e-reloaded", lastError: undefined, onMessage: { addListener() {} }, sendMessage(m, reply) { if (reply) setTimeout(() => reply(answer(m)), 15); } },
        storage: { sync: { get: async (d) => ({ ...d, overlay: true }) }, onChanged: { addListener() {} } },
      };
    })();`;
    for (const source of [stub, ...["core.js", "content.js", "overlay.js"].map((file) => readFileSync(path.join(EXTENSION, file), "utf8"))]) {
      const result = await cdp.send("Runtime.evaluate", { expression: source, contextId: executionContextId });
      expect(result.exceptionDetails).toBeUndefined();
    }
    await expect(tileOf(page, "big")).toHaveCount(2); // both copies draw until the old one notices

    // The old copy loses its extension, and its numbers have aged past the ten minutes it keeps them. The page is watched for any
    // moment with no tile on the card: here the new copy happens to redraw at once, on Sorare's builder nothing woke it.
    await page.evaluate(() => {
      const w = window as unknown as { __fewest: number };
      w.__fewest = 2;
      new MutationObserver(() => {
        w.__fewest = Math.min(w.__fewest, document.querySelectorAll("#big [data-sfx] .sfx-tile").length);
      }).observe(document.body, { childList: true, subtree: true });
      const runtime = (window as unknown as { chrome: { runtime: { id?: string; sendMessage: () => void } } }).chrome.runtime;
      runtime.id = undefined;
      runtime.sendMessage = () => {
        throw new Error("Extension context invalidated.");
      };
      const real = Date.now;
      Date.now = () => real() + 11 * 60_000;
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await expect(tileOf(page, "big")).toHaveCount(1);
    await page.waitForTimeout(1500);
    await expect(tileOf(page, "big")).toHaveCount(1);
    expect(await page.evaluate(() => (window as unknown as { __fewest: number }).__fewest)).toBe(1);
    expect(await text(page, "big")).toEqual(["53", "45", "88%"]);
  });

  test("after an update the fresh bridge still knows the cards already on the page (13 Nov 2026: tiles gone until Sorare refetched)", async ({ page }) => {
    // The worker's self-update puts a new bridge in the page and a new overlay beside it (background.js ensureBridge). Sorare does
    // not ask again for cards it already drew, so the new bridge must know what the old one learned.
    await openPage(page, { url: BUILDER_URL });
    await settled(page);
    await page.locator("#big").scrollIntoViewIfNeeded();
    for (const file of ["core.js", "bridge.js"]) await page.evaluate(readFileSync(path.join(EXTENSION, file), "utf8"));
    const cdp = await page.context().newCDPSession(page);
    const { frameTree } = await cdp.send("Page.getFrameTree");
    const { executionContextId } = await cdp.send("Page.createIsolatedWorld", { frameId: frameTree.frame.id, worldName: "sofix-updated" });
    const stub = `(() => {
      const numbers = ${JSON.stringify(NUMBERS)};
      const answer = (m) => m.type !== "overlay-numbers" ? (m.type === "ff-live" ? { state: "ok", live: {} } : undefined)
        : { state: "ok", cards: {}, players: Object.fromEntries((m.players || []).filter((s) => s in numbers.players).map((s) => [s, numbers.players[s]])) };
      globalThis.chrome = {
        runtime: { id: "e2e-updated", lastError: undefined, onMessage: { addListener() {} }, sendMessage(m, reply) { if (reply) setTimeout(() => reply(answer(m)), 15); } },
        storage: { sync: { get: async (d) => ({ ...d, overlay: true }) }, onChanged: { addListener() {} } },
      };
    })();`;
    // The old copy loses its extension first and takes its own tiles with it, as it does when Chrome reloads the extension.
    await page.evaluate(() => {
      const runtime = (window as unknown as { chrome: { runtime: { id?: string; sendMessage: () => void } } }).chrome.runtime;
      runtime.id = undefined;
      runtime.sendMessage = () => {
        throw new Error("Extension context invalidated.");
      };
    });
    for (const source of [stub, ...["core.js", "content.js", "overlay.js"].map((file) => readFileSync(path.join(EXTENSION, file), "utf8"))]) {
      const result = await cdp.send("Runtime.evaluate", { expression: source, contextId: executionContextId });
      expect(result.exceptionDetails).toBeUndefined();
    }
    await page.evaluate(() => window.dispatchEvent(new PopStateEvent("popstate")));
    await page.waitForTimeout(1500); // the old copy has taken its tiles away by now: what is left is the new copy's
    await expect(tileOf(page, "big")).toHaveCount(1);
    expect(await text(page, "big")).toEqual(["53", "45", "88%"]);
  });

  test("never doubles a tile when the page re-renders, and follows an element that is given another card", async ({ page }) => {
    await openPage(page);
    await settled(page);

    await page.evaluate(() => (window as unknown as { rerender: () => void }).rerender());
    await expect(ribs(page, "slot-a")).toHaveCount(1);
    await expect(ribs(page, "slot-b")).toHaveCount(1);
    await expect(ribs(page, "big")).toBeVisible();
    await page.waitForTimeout(300);
    for (const id of ["slot-a", "slot-b", "slot-c", "copy", "abroad", "linked", "noxg"]) await expect(ribs(page, id)).toHaveCount(1);
    for (const id of ["slot-a", "slot-b", "big"]) await expect(startOf(page, id)).toHaveCount(1);
    expect(await text(page, "slot-a")).toEqual(["53", "88%"]);

    // The same element, now Pau Cubarsí's card: the old numbers must not stay on it.
    await page.evaluate((n) => (window as unknown as { swapCard: (id: string, uuid: string, alt: string) => void }).swapCard("slot-a", `11111111-aaaa-4aaa-8aaa-00000000000${n}`, "Pau Cubarsí - rare"), 2);
    await expect(startOf(page, "slot-a")).toHaveClass(/sfx-start--doubt/);
    expect(await text(page, "slot-a")).toEqual(["53", "31%"]);
    await expect(ribs(page, "slot-a")).toHaveCount(1);
    await expect(startOf(page, "slot-a")).toHaveCount(1);
  });

  test("sits inside the card's top-left corner and leaves every wrapper of Sorare's as it was", async ({ page }) => {
    await openPage(page);
    await settled(page);
    await page.waitForTimeout(250);

    for (const id of ["big", "copy", "clip", "composecard"]) {
      const [t, m] = [await tile(page, id), await art(page, id)];
      expect(Math.abs(t.left - (m.left + 6)), `${id} sits 6px in`).toBeLessThan(1);
      expect(Math.abs(t.top - (m.top + 6)), `${id} sits 6px down`).toBeLessThan(1);
      expect(t.height, id).toBe(36); // the xScore chip, "45 FDR" 4 px under it (the owner, 3 Nov 2026)
      expect(t.width, id).toBeLessThan(48);
      expect(t.left, id).toBeGreaterThan(m.left);
      expect(t.right, id).toBeLessThan(m.right);
    }
    const slot = await tile(page, "slot-a");
    expect([slot.left - (await art(page, "slot-a")).left, slot.top - (await art(page, "slot-a")).top, slot.height]).toEqual([4, 4, 16]);
    const thumb = await tile(page, "thumb");
    expect([thumb.left - (await art(page, "thumb")).left, thumb.top - (await art(page, "thumb")).top, thumb.height]).toEqual([3, 3, 14]);

    // Nothing hangs past the picture any more, so no wrapper is told to let it show: the card keeps its own clipping.
    await expect(page.locator("#big")).toHaveCSS("overflow", "hidden");
    // Nothing of Sorare's carries a class of ours (the margin under their odds bars went with the odds row, 16 Nov 2026).
    const borrowed = await page.evaluate(() => [...document.querySelectorAll('[class*="sfx-"]')].filter((el) => !el.closest("[data-sfx]") && !el.hasAttribute("data-sfx")).map((el) => el.id));
    expect(borrowed).toEqual([]);
  });

  test("takes little room and none of the card's face", async ({ page }) => {
    await openPage(page);
    await settled(page);
    await page.waitForTimeout(250);
    const fraction = async (id: string) => {
      const [t, m] = [await tile(page, id), await art(page, id)];
      return { t, m, share: (t.width * t.height) / (m.width * m.height) };
    };
    for (const id of ["big", "copy", "clip", "composecard", "linked"]) {
      const { t, m, share } = await fraction(id);
      // The owner's first live look lost about 17% of a card to three chips. The tile, now with the chance of starting on
      // every one (he asked for it), stays under 7% of a full card.
      expect(share, `${id} covers little of the card`).toBeLessThan(0.07);
      const centre: Box = { left: m.left + m.width * 0.25, right: m.right - m.width * 0.25, top: m.top + m.height * 0.25, bottom: m.bottom - m.height * 0.25, width: 0, height: 0 };
      expect(meets(t, centre), `${id} stays out of the centre`).toBe(false);
    }
    for (const id of ["slot-a", "thumb"]) {
      const { t, m, share } = await fraction(id);
      expect(share, `${id} covers little of a small card`).toBeLessThan(0.08);
      const centre: Box = { left: m.left + m.width * 0.25, right: m.right - m.width * 0.25, top: m.top + m.height * 0.25, bottom: m.bottom - m.height * 0.25, width: 0, height: 0 };
      expect(meets(t, centre), `${id} stays out of the centre`).toBe(false);
    }
    // The doubtful starter's red row lengthens the tile on purpose: still under 7.5% of the card and off the face.
    const doubt = await fraction("doubtful");
    expect(doubt.share).toBeLessThan(0.075);
    expect(doubt.t.bottom).toBeLessThan(doubt.m.top + doubt.m.height * 0.3);
  });

  test("starts below a chip of Sorare's own, never covers a control of theirs, and only its own box answers the pointer", async ({ page }) => {
    await openPage(page);
    await settled(page);
    await expect(ribs(page, "badged")).toBeVisible();
    await page.waitForTimeout(250);

    // A badge of theirs sits where the tile would go: the tile starts under it, whatever it is called.
    const [mine, badge] = [await tile(page, "badged"), await box(page, "#badge")];
    expect(meets(mine, badge)).toBe(false);
    expect(mine.top).toBeGreaterThanOrEqual(badge.bottom);

    // A chip of theirs lower down the edge, between the tile's top and bottom lines, is cleared all the same.
    const [low, chip] = [await tile(page, "midchip"), await box(page, "#midbadge")];
    expect(meets(low, chip)).toBe(false);
    expect(low.top).toBeGreaterThanOrEqual(chip.bottom);

    // On the compose card their percentage and their captain control hang off the right: neither is touched, and the
    // captain control is still what is under the pointer.
    const [ours, gold, cap] = [await tile(page, "composecard"), await box(page, "#gold"), await box(page, "#cap")];
    expect(meets(ours, gold)).toBe(false);
    expect(meets(ours, cap)).toBe(false);
    // The start % sits under their percentage, clear of it and of the captain control.
    const start = await box(page, "#composecard .sfx-start");
    expect(meets(start, gold)).toBe(false);
    expect(meets(start, cap)).toBe(false);
    expect(start.top).toBeGreaterThanOrEqual(gold.bottom);
    await page.locator("#composecard").scrollIntoViewIfNeeded(); // a point off the screen has nothing under it
    const under = await page.evaluate(() => {
      const at = (id: string) => {
        const r = document.querySelector(id)!.getBoundingClientRect();
        return (document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) as HTMLElement | null)?.id;
      };
      return { cap: at("#cap"), gold: at("#gold") };
    });
    expect(under).toEqual({ cap: "cap", gold: "gold" });

    // Their "Buy now" button under a card is still the thing under the pointer, and nothing of ours lies over it.
    const buy = await page.evaluate(() => {
      const target = document.querySelector("#buy")!.getBoundingClientRect();
      const top = document.elementFromPoint(target.left + target.width / 2, target.top + target.height / 2) as HTMLElement | null;
      // Anything of ours that takes the pointer (the crests' page-wide layer takes none).
      const overlaps = [...document.querySelectorAll("[data-sfx]")].filter((el) => getComputedStyle(el).pointerEvents !== "none").some((el) => {
        const r = el.getBoundingClientRect();
        return r.left < target.right && r.right > target.left && r.top < target.bottom && r.bottom > target.top;
      });
      return { hit: top?.id, overlaps };
    });
    expect(buy).toEqual({ hit: "buy", overlaps: false });

    // The wrappers take no click. What does is the tile of a full card, in its own 44px, and never a small card's number.
    // The crests are buttons of their own above the card's edge (step 2), and the start % chip answers a hover with whose number it
    // is (step 3; a press on it still reaches the card, its parent): the only other things of ours that answer the pointer.
    const wrappers = await page.evaluate(() => [...document.querySelectorAll("[data-sfx]")].filter((el) => !el.matches(".sfx-crest, .sfx-start") && getComputedStyle(el).pointerEvents !== "none").length);
    expect(wrappers).toBe(0);
    const answering = await page.evaluate(() =>
      [...document.querySelectorAll(".sfx-tile")].map((el) => ({ pointer: getComputedStyle(el).pointerEvents, width: el.getBoundingClientRect().width, compact: el.classList.contains("sfx-tile--compact") })),
    );
    for (const one of answering) {
      expect(one.pointer, JSON.stringify(one)).toBe(one.compact ? "none" : "auto");
      expect(one.width).toBeLessThanOrEqual(80);
    }

    // A press anywhere on the card except the tile still selects the card; a press on the tile selects nothing.
    await page.locator("#big").scrollIntoViewIfNeeded(); // the hero card is below the fold: a click there needs it on screen
    const face = await box(page, "#big img");
    await page.evaluate(() => ((window as unknown as { __picked: string | null }).__picked = null));
    await page.mouse.click(face.left + face.width / 2, face.top + face.height * 0.7);
    expect(await page.evaluate(() => (window as unknown as { __picked: string | null }).__picked)).toBe("big");
    await page.evaluate(() => ((window as unknown as { __picked: string | null }).__picked = null));
    await tileOf(page, "big").click();
    expect(await page.evaluate(() => (window as unknown as { __picked: string | null }).__picked)).toBeNull();
    await expect(panel(page)).toBeVisible();
  });

  test("in a list that scrolls the tile stays inside the picture, and the list is left exactly as it was", async ({ page }) => {
    await openPage(page);
    await settled(page);
    await expect(ribs(page, "scrolled")).toBeVisible();
    await page.waitForTimeout(250);
    const [mine, m] = [await tile(page, "scrolled"), await art(page, "scrolled")];
    expect(mine.left).toBeGreaterThanOrEqual(m.left);
    await expect(page.locator("#scroller")).toHaveCSS("overflow-x", "auto");
    await expect(page.locator("#scrolled")).toHaveCSS("overflow", "hidden");
  });

  test("draws nothing under Sorare's odds bar and leaves the bar as it is (the odds row was removed, 16 Nov 2026)", async ({ page }) => {
    await openPage(page);
    await settled(page);
    await page.waitForTimeout(250);
    await expect(page.locator(".sfx-odds, .sfx-room")).toHaveCount(0);
    const [wdl, foot] = [await box(page, "#wdl"), await box(page, "#foot")];
    expect(Math.abs(foot.top - (wdl.bottom + 6))).toBeLessThan(1); // their kickoff line where they put it
  });

  test("puts his start % under Sorare's grade, says whose it is on hover, and rings it when Sofix and Sorare are far apart", async ({ page }) => {
    await openPage(page);
    await settled(page);
    await page.waitForTimeout(250);
    const seen = async (id: string) => {
      await page.locator(`#${id}`).scrollIntoViewIfNeeded();
      return startOf(page, id);
    };

    // On every full card, the app's own where Sorare has none.
    for (const id of ["big", "abroad", "noxg", "linked", "pick-1", "fwd-1"]) await expect(await seen(id)).toHaveCount(1);
    const big = await seen("big");
    await expect(big).toHaveText("88%");
    await expect(big).not.toHaveClass(/sfx-start--doubt|sfx-start--out|sfx-start--apart/);
    // Drawn like Sorare's own start badge (read 3 Nov 2026): black 12 px text on Sorare's colour for the chance (under 49.5% red,
    // under 79.5% yellow, else its cyan), 4 px corners but the bottom right.
    await expect(big).toHaveCSS("background-color", "rgb(0, 243, 235)"); // 88%
    await expect(big).toHaveCSS("color", "rgb(14, 14, 14)");
    await expect(big).toHaveCSS("font-size", "12px");
    await expect(big).toHaveCSS("border-radius", "4px 4px 0px");
    await expect(await seen("linked")).toHaveCSS("background-color", "rgb(0, 243, 235)"); // 90%
    await expect(await seen("noxg")).toHaveCSS("background-color", "rgb(0, 243, 235)"); // 80%
    // An FF doubt never shows Sorare's top colour; a player who will not start is red.
    await expect(await seen("pick-6")).toHaveClass(/sfx-start--out/);
    await expect(await seen("pick-6")).toHaveCSS("background-color", "rgb(255, 90, 90)");
    // Whose number it is is a mark where Sorare has its shirt: FF a filled dot, SO a ring, SF a dashed ring.
    await expect(big.locator(".sfx-src--sorare")).toHaveCount(1);
    await expect((await seen("abroad")).locator(".sfx-src--sofix")).toHaveCount(1);

    // Hover, full card: both numbers. An amber ring when they are 30 points or more apart: Sofix 80% against Sorare 35%; the
    // page's own number counts when Sofix's answer has none (Messi 82% against the page's 30%); FF 31% against SO 40% does not.
    const apart = await seen("noxg");
    await expect(apart).toHaveClass(/sfx-start--apart/);
    await expect(apart).toHaveAttribute("data-tip", "Sofix 80% · Sorare 35%");
    await expect(apart).toHaveCSS("outline", "rgb(255, 174, 43) solid 2px");
    await expect(await seen("abroad")).toHaveClass(/sfx-start--apart/);
    await expect(await seen("abroad")).toHaveAttribute("data-tip", "Sofix 82% · Sorare 30%");
    await expect(await seen("doubtful")).not.toHaveClass(/sfx-start--apart/);
    await expect(await seen("doubtful")).toHaveAttribute("data-tip", "Sofix 31% · Sorare 40%");
    // Hover, small card: one line naming the number's own source.
    await expect(await seen("slot-b")).toHaveAttribute("data-tip", "FF 31%");
    // No start % on a thumbnail, or about a game that has started. A day-old number keeps its chip, greyed, with the reason on hover:
    // a gameweek's numbers stop at its lock, so hiding them took the chips off every lineup a day into the week (23 Nov 2026).
    for (const id of ["thumb", "over"]) await expect(await seen(id)).toHaveCount(0);
    await expect(await seen("old")).toHaveCSS("background-color", "rgb(163, 163, 171)");
    await expect(await seen("old")).toHaveAttribute("data-tip", /These numbers are 40 h old\./);

    // Under Sorare's own start badge and grade at the card's top right, right-aligned with the card; in their place without them.
    await page.locator("#graded").scrollIntoViewIfNeeded();
    const [chip, grade, card] = [await box(page, "#graded .sfx-start"), await box(page, "#grade"), await art(page, "graded")];
    expect(chip.top).toBeGreaterThanOrEqual(grade.bottom);
    expect(chip.top - grade.bottom).toBeLessThan(6);
    expect(Math.abs(chip.right - (card.right - 6))).toBeLessThan(1);
    const [plain, plainArt] = [await box(page, "#big .sfx-start"), await art(page, "big")];
    expect(Math.abs(plain.top - (plainArt.top + 6))).toBeLessThan(1);
    expect(Math.abs(plain.right - (plainArt.right - 6))).toBeLessThan(1);
    // Text never under 11 px (desktop floor).
    const sizes = await page.evaluate(() => [...document.querySelectorAll(".sfx-start *, .sfx-tile *")].filter((el) => el.textContent?.trim()).map((el) => parseFloat(getComputedStyle(el).fontSize)));
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(11);
  });

  test("draws nothing on a page about a gameweek Sofix has no numbers for, instead of this week's under its name", async ({ page }) => {
    await openPage(page, { query: `?so5Fixture=${OLD_WEEK}` });
    await page.waitForTimeout(900);
    await expect(page.locator(".sfx-tile")).toHaveCount(0);
    const asked = (await probe(page)).sent.filter((message) => message.type === "overlay-numbers");
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((message) => message.fixture === OLD_WEEK)).toBe(true);
  });

  test("draws this week's numbers on a page whose address names the week being planned", async ({ page }) => {
    await openPage(page, { query: `?so5Fixture=${THIS_WEEK}` });
    await settled(page);
    expect(await text(page, "big")).toEqual(["53", "45", "88%"]);
    expect((await probe(page)).sent.some((message) => message.type === "overlay-numbers" && message.fixture === THIS_WEEK)).toBe(true);
  });

  test("follows the page when Sorare moves to another gameweek without a reload, and back", async ({ page }) => {
    await openPage(page);
    await settled(page);
    await expect(tileOf(page, "big")).toHaveCount(1);

    // Sorare changes the address and redraws the page: its numbers are about another week now, and there are none.
    const move = (query: string) =>
      page.evaluate((next) => {
        history.pushState(null, "", next);
        document.body.append(document.createElement("i")); // the page redrawing, which is what the overlay hears
      }, query);
    await move(`?so5Fixture=${OLD_WEEK}`);
    await expect(page.locator(".sfx-tile")).toHaveCount(0);

    // And back to a page that names none: this week's numbers return.
    await move("?");
    await page.locator("#big").scrollIntoViewIfNeeded();
    await expect.poll(() => text(page, "big"), { timeout: 6000 }).toEqual(["53", "45", "88%"]); // a shimmer first, then the numbers
  });

  test("a player with two games in the gameweek says so to a screen reader (his crests show both games)", async ({ page }) => {
    await openPage(page);
    await page.locator("#double").scrollIntoViewIfNeeded();
    await expect(ribs(page, "double")).toBeVisible();

    // No "×2" on the tile any more (two games show as two crests, step 2); a screen reader is told in words.
    await expect(page.locator("#double .sfx-games")).toHaveCount(0);
    await expect(tileOf(page, "double")).toHaveAttribute("aria-label", /^Sofix: 58 if he starts\. 2 games this week, best score chosen\./);
    expect(await text(page, "double")).toEqual(["58", "70%"]); // what the tile reads is what it was
    // The panel no longer lists the games (plans/overlay-v2.md 1.3): the island over his crests has them.
    await tileOf(page, "double").hover();
    await expect(panel(page)).toBeVisible();
    await expect(panel(page).locator(".sfx-fixtures")).toHaveCount(0);
  });

  test("opens a panel beside the card on hover: his xScore large, five numbers under it, his next game, and it never writes anything", async ({ page }) => {
    await openPage(page);
    await settled(page);
    await page.waitForTimeout(250);
    await expect(panel(page)).toHaveCount(0);

    // A card far enough from the left edge: the panel opens on its left.
    await tileOf(page, "abroad").hover();
    await expect(panel(page)).toBeVisible();
    await expect(panel(page)).toHaveAttribute("data-side", "left");
    await expect(tileOf(page, "abroad")).toHaveAttribute("aria-expanded", "true");
    expect(await panel(page).evaluate((el) => el.parentElement === document.body)).toBe(true); // out of Sorare's clipping boxes
    const [p, t] = [await panel(page).boundingBox(), await tile(page, "abroad")];
    expect(p!.x + p!.width).toBeLessThanOrEqual(t.left);
    expect(p!.x).toBeGreaterThanOrEqual(0);
    await expect(panel(page)).toContainText("11 h ago");
    await expect(panel(page).locator(".sfx-big strong")).toHaveText("64");
    // The start and comes-on chances moved to the start % island (9 Nov 2026): no switch here.
    await expect(panel(page).getByRole("button")).toHaveCount(0);
    await expect(panel(page).locator(".sfx-cell span")).toHaveText(["XD", "XG", "WIN", "CS", "FDR"]);
    await expect(panel(page).locator(".sfx-bars, .sfx-why-row")).toHaveCount(0);

    // Moving from the tile onto the panel keeps it open; leaving both closes it.
    const inside = await panel(page).boundingBox();
    await page.mouse.move(inside!.x + inside!.width / 2, inside!.y + inside!.height / 2);
    await page.waitForTimeout(450);
    await expect(panel(page)).toBeVisible();
    await page.mouse.move(2, 2);
    await expect(panel(page)).toHaveCount(0);
    await expect(tileOf(page, "abroad")).toHaveAttribute("aria-expanded", "false");

    // On a card near the left edge it opens above the tile, his card left in view.
    await tileOf(page, "big").hover();
    await expect(panel(page)).toHaveAttribute("data-side", "above");
    const over = (await panel(page).boundingBox())!;
    expect(meets({ left: over.x, top: over.y, right: over.x + over.width, bottom: over.y + over.height, width: over.width, height: over.height }, await art(page, "big"))).toBe(false);

    // A midfielder with nothing for his xD says so in a dash, never a zero.
    await page.mouse.move(2, 2);
    await expect(panel(page)).toHaveCount(0);
    await tileOf(page, "linked").hover();
    await expect(panel(page).locator(".sfx-cell").first()).toHaveText("XD—");

    // Nothing it sends is a step that writes to Sorare (chances-seen hands Sorare's own readings to Sofix, read only).
    const sent = (await probe(page)).sent;
    const kinds = new Set(sent.map((message) => message.type));
    expect([...kinds].filter((kind) => !["overlay-numbers", "overlay-plan", "overlay-stats", "open-app", "sorare-user", "ff-live", "chances-seen", "need-data", "dock-step"].includes(kind))).toEqual([]);
    // the dock's only step on its own is the read of your entered lineups (plans/dock-v2.md); Check, Draft and Enter wait for a press
    expect([...new Set(sent.flatMap((message) => (message.type === "dock-step" ? [(message as unknown as { step: string }).step] : [])))]).toEqual(["week-entered"]);
  });

  test("says what the site says is wrong with him only when it does", async ({ page }) => {
    await openPage(page);
    await settled(page);
    await page.waitForTimeout(250);

    await tileOf(page, "doubtful").hover();
    await expect(panel(page).getByRole("status")).toHaveText("Doubt · since 12 Sep");

    await page.mouse.move(2, 2);
    await expect(panel(page)).toHaveCount(0);
    await tileOf(page, "abroad").hover(); // nothing wrong with him: no alert
    await expect(panel(page).getByRole("status")).toHaveCount(0);
  });

  test("redraws a tile with what Futbol Fantasy says now, read live, and says so in the panel", async ({ page }) => {
    const twoMinutesAgo = new Date(Date.now() - 2 * 60_000).toISOString();
    await openPage(page, { live: { "22502": { at: twoMinutesAgo, players: { "2802": { p: 0.8, lesion: -1 } } } } });
    await settled(page);
    await page.waitForTimeout(1200);

    // The job had him at 31% and in doubt; the site now has him at 80% and fit.
    const doubtful = tileOf(page, "doubtful");
    await expect(startOf(page, "doubtful").locator("b")).toHaveText("80%");
    await expect(startOf(page, "doubtful")).not.toHaveClass(/sfx-start--doubt/);
    await expect(startOf(page, "doubtful").locator(".sfx-src--futbolfantasy")).toHaveCount(1);
    await expect(doubtful).toHaveAttribute("aria-label", /He starts 80% of the time \(FF\)\./);
    expect(await text(page, "doubtful")).toEqual(["53", "58", "80%"]); // his score if he starts does not move

    await doubtful.hover();
    await expect(panel(page)).toContainText("FF · 2 min ago");
    await expect(panel(page).getByRole("status")).toHaveCount(0); // no longer a doubt

    // It asked once, for the match the cards on screen are about, and named nothing else.
    const asked = (await probe(page)).sent.filter((message) => message.type === "ff-live") as unknown as { matches: { id: number; url: string }[] }[];
    expect(asked).toHaveLength(1);
    expect(asked[0]!.matches).toEqual([{ id: 22502, url: "https://www.futbolfantasy.com/partidos/22502-real-sociedad-deportivo" }]);
  });

  test("keeps the job's numbers when the live read says nothing", async ({ page }) => {
    await openPage(page);
    await settled(page);
    await page.waitForTimeout(1200);

    expect(await text(page, "doubtful")).toEqual(["53", "58", "31%"]);
    await expect(startOf(page, "doubtful")).toHaveClass(/sfx-start--doubt/);
  });

  test("xS, crest and start % each pour straight out of what was hovered: that element is the pill, with no label between", async ({ page }) => {
    await openPage(page, { url: BUILDER_URL });
    await settled(page);
    await page.locator("#doubtful").scrollIntoViewIfNeeded();
    const shape = async (popup: Locator, anchor: Locator) =>
      popup.evaluate((el, hovered) => {
        const near = (a: number, b: number) => Math.abs(a - b) <= 1;
        const [pop, at, pill, copy] = [el, hovered as Element, el.querySelector(".sfx-pour-pill")!, el.querySelector(".sfx-pour-head > *")!].map((one) => one.getBoundingClientRect()) as [DOMRect, DOMRect, DOMRect, DOMRect];
        return {
          fused: Boolean(el.querySelector("g[filter^='url(#sfx-pour-']")),
          clear: getComputedStyle(el).backgroundColor === "rgba(0, 0, 0, 0)",
          around: pill.left <= at.left && pill.right >= at.right && pill.top <= at.top && pill.bottom >= at.bottom,
          joined: pill.left < pop.right && pill.right > pop.left && pill.top < pop.bottom && pill.bottom > pop.top,
          inPlace: near(copy.left, at.left) && near(copy.top, at.top),
          follows: parseFloat(getComputedStyle(el.querySelector(".sfx-pour-body")!).height) === (el as HTMLElement).offsetHeight,
          words: el.querySelector(".sfx-pour-head")!.textContent === hovered!.textContent,
        };
      }, await anchor.elementHandle());
    const whole = { fused: true, clear: true, around: true, joined: true, inPlace: true, follows: true, words: true };
    const settle = () => page.waitForTimeout(750);

    const tileAnchor = tileOf(page, "doubtful");
    await tileAnchor.hover();
    await expect(panel(page)).toBeVisible();
    await settle();
    expect(await shape(panel(page), tileAnchor)).toEqual(whole);
    await page.mouse.move(2, 2);
    await expect(panel(page)).toHaveCount(0);

    const chip = startOf(page, "doubtful");
    await chip.hover();
    const tip = page.getByRole("dialog", { name: "Sofix: chance to start" });
    await expect(tip).toBeVisible();
    await settle();
    expect(await shape(tip, chip)).toEqual(whole);
    expect((await tip.boundingBox())!.x).toBeGreaterThanOrEqual((await chip.boundingBox())!.x + (await chip.boundingBox())!.width); // his card stays in view
    await tip.getByRole("button", { name: /^Chance to come on/ }).click();
    await settle();
    expect(await shape(tip, chip)).toEqual(whole); // the body has grown to the new content, still joined
    await page.mouse.move(2, 2);
    await expect(tip).toHaveCount(0);

    const onScreen = await page.evaluate(() =>
      [...document.querySelectorAll(".sfx-crest")].findIndex((c) => {
        const r = c.getBoundingClientRect();
        return r.top > 0 && r.bottom < innerHeight && r.left > 0 && r.right < innerWidth;
      }),
    );
    const crest = page.locator(".sfx-crest").nth(onScreen);
    const at = (await crest.boundingBox())!;
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    const isle = page.locator(".sfx-island");
    await expect(isle).toBeVisible();
    await settle();
    expect(await shape(isle, crest)).toEqual(whole);
  });

  test("the start % opens its island: his chance to start and to come on; the first lists each source, the second his last ten games", async ({ page }, testInfo) => {
    await openPage(page);
    await settled(page);
    await page.locator("#doubtful").scrollIntoViewIfNeeded();
    await startOf(page, "doubtful").hover();
    const box = page.getByRole("dialog", { name: "Sofix: chance to start" });
    await expect(box).toBeVisible();
    const start = box.getByRole("button", { name: /^Chance to start/ });
    const comes = box.getByRole("button", { name: /^Chance to come on/ });
    await expect(start).toHaveText("31%");
    await expect(start).toHaveAttribute("aria-pressed", "true");
    await expect(comes).toHaveText("70%"); // from his last ten games
    await expect(box.locator(".sfx-tip-row--used")).toHaveText(/FF\s*31%/);
    await expect(box.locator(".sfx-tip-note")).toHaveText("Doubt · since 12 Sep");

    // Moving from the chip into the island keeps it open, so its buttons can be pressed.
    await comes.click();
    await expect(comes).toHaveAttribute("aria-pressed", "true");
    await expect(box.locator(".sfx-big strong")).toHaveText("70%");
    await expect(box.locator(".sfx-big .sfx-num span")).toHaveText("comes on");
    await expect(box.locator(".sfx-was")).toHaveText(/44%\s*SOFIX TODAY/); // what the plans use today, struck through
    await expect(box.locator(".sfx-was b")).toHaveCSS("text-decoration-line", "line-through");
    const bars = box.locator(".sfx-mins i");
    await expect(bars).toHaveCount(10);
    expect(await bars.evaluateAll((all) => all.map((b) => b.className))).toEqual(
      ["unused", "on", "on", "on", "on", "on", "unused", "unused", "on", "on"].map((k) => `sfx-mins--${k}`),
    );
    await expect(box.locator(".sfx-mins")).toHaveAttribute("aria-label", "Minutes in his last 10 games, oldest first: 0, 12, 8, 6, 24, 5, 0, 0, 31, 69");
    const heights = await bars.evaluateAll((all) => all.map((b) => (b as HTMLElement).offsetHeight)); // layout height: the rise animation scales them
    expect(Math.max(...heights)).toBe(heights[9]);
    expect(heights[0]).toBeLessThan(heights[1]!);
    // No text under 11 px in it.
    const smallest = await box.evaluate((el) => Math.min(...[...el.querySelectorAll("*")].filter((n) => n.childNodes.length && [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim())).map((n) => parseFloat(getComputedStyle(n).fontSize))));
    expect(smallest).toBeGreaterThanOrEqual(11);
    await page.waitForTimeout(1000);
    await box.screenshot({ path: testInfo.outputPath("overlay-comes-on.png") });
    await page.mouse.move(2, 2);
    await expect(box).toHaveCount(0);
  });

  test("during his game, a player left on the bench gets his score if he comes on in the panel", async ({ page }) => {
    await openPage(page, { live: { "22502": { at: new Date(Date.now() - 120_000).toISOString(), players: { "2802": { p: 0, lesion: -1 } } } } });
    await settled(page);
    await page.locator("#doubtful").scrollIntoViewIfNeeded();
    await expect.poll(() => page.locator("#doubtful .sfx-start").textContent()).toMatch(/0%/);
    await tileOf(page, "doubtful").hover();
    await expect(panel(page).locator(".sfx-big strong")).not.toHaveText("53");
  });

  test("opens from the keyboard and closes with Escape, giving the focus back to the tile", async ({ page }) => {
    await openPage(page);
    await settled(page);
    await page.waitForTimeout(250);
    await tileOf(page, "big").focus();
    await expect(panel(page)).toBeVisible();

    await page.keyboard.press("Enter");
    await expect(panel(page)).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
    await expect(tileOf(page, "big")).toBeFocused();
  });

  test("shows a loading tile until the numbers arrive", async ({ page }) => {
    await openPage(page, { delay: 1500 });
    await page.locator("#big").scrollIntoViewIfNeeded();
    await expect(tileOf(page, "big")).toHaveClass(/sfx-tile--loading/);
    await expect(tileOf(page, "big")).toHaveAttribute("aria-label", "Sofix numbers loading");
    await expect.poll(async () => text(page, "big"), { timeout: 6000 }).toEqual(["53", "45", "88%"]);
    await expect(tileOf(page, "big")).not.toHaveClass(/sfx-tile--loading/);
  });

  test("draws no plan tick, captain star or rank on the tile; the panel still names the plan's lineup", async ({ page }) => {
    // plans/overlay-v2.md 1.2 (the owner, 2 Nov 2026): gone from the tile, the plan tick, captain star, rank badge and "×2".
    await openPage(page);
    await settled(page);
    await page.locator("#pick-1").scrollIntoViewIfNeeded();
    await expect(ribs(page, "pick-4")).toBeVisible();
    await page.waitForTimeout(250);
    await expect(page.locator(".sfx-mark, .sfx-rank, .sfx-games")).toHaveCount(0);
    await expect(tileOf(page, "pick-4")).not.toHaveAttribute("aria-label", /best plan|Number 1/);

    await tileOf(page, "pick-4").hover();
    await expect(panel(page).locator(".sfx-plan")).toContainText("All Star");
    await expect(panel(page).getByLabel("Captain")).toBeVisible();
    await page.mouse.move(2, 2);
    await tileOf(page, "pick-3").hover();
    await expect(panel(page).locator(".sfx-plan")).toHaveCount(0);
  });

  test("greys a number that is about a game that has started, or is more than a day old, and says so", async ({ page }, testInfo) => {
    await openPage(page);
    await settled(page);
    await page.waitForTimeout(250);

    // Grey chips, no "Started" or "Old" written on the card: the reason is on hover. A started game has no start % left to show.
    expect(await text(page, "over")).toEqual(["58"]);
    await expect(tileOf(page, "over")).toHaveClass(/sfx-tile--stale/);
    await expect(tileOf(page, "over").locator(".sfx-score")).toHaveCSS("background-color", "rgb(163, 163, 171)");
    await expect(tileOf(page, "over")).toHaveAttribute("title", "His game has started: these numbers were about a game no longer ahead.");
    await expect(tileOf(page, "over")).toHaveAttribute("aria-label", /His game has started: these numbers were about a game no longer ahead\./);

    expect(await text(page, "old")).toEqual(["58", "90%"]);
    await expect(tileOf(page, "old")).toHaveClass(/sfx-tile--stale/);
    await expect(tileOf(page, "old")).toHaveAttribute("title", "These numbers are 40 h old.");

    await page.locator("#gallery").screenshot({ path: testInfo.outputPath("overlay-gallery.png") });

    // Numbers made eleven hours ago are still good: no other tile on the page is grey.
    await expect(page.locator(".sfx-tile--stale")).toHaveCount(2);

    await tileOf(page, "old").hover();
    await expect(panel(page)).toContainText("These numbers are 40 h old.");
    await expect(panel(page)).toContainText("1 d ago"); // forty hours is a day and a bit: the label changes unit after 24
  });

  test("goes when the switch goes off and returns when it is back on, with no reload", async ({ page }) => {
    await openPage(page);
    await settled(page);
    await expect(page.locator("[data-sfx]")).not.toHaveCount(0);

    await page.evaluate(() => (window as unknown as { __sfx: Probe }).__sfx.setOverlay(false));
    await expect(page.locator("[data-sfx]")).toHaveCount(0);
    await page.waitForTimeout(400); // nothing comes back by itself
    await expect(page.locator("[data-sfx]")).toHaveCount(0);

    await page.evaluate(() => (window as unknown as { __sfx: Probe }).__sfx.setOverlay(true));
    await page.locator("#big").scrollIntoViewIfNeeded();
    await expect(ribs(page, "big")).toBeVisible();
    expect(await text(page, "big")).toEqual(["53", "45", "88%"]);
    await expect(ribs(page, "big")).toHaveCount(1);
  });

  test("starts switched off when the switch is off", async ({ page }) => {
    await openPage(page, { overlay: false });
    await expect(page.locator("body")).toHaveAttribute("data-answered", "yes");
    await page.waitForTimeout(400);
    await expect(page.locator("[data-sfx]")).toHaveCount(0);
    expect((await probe(page)).sent.filter((message) => message.type === "overlay-numbers")).toEqual([]); // and asks nothing
  });

  for (const [mode, words] of [["auth", "Sign in"], ["unreachable", "Offline"]] as const) {
    test(`says so in a very small tag, and opens the app, when the app answers "${mode}"`, async ({ page }) => {
      await openPage(page, { mode });
      await page.locator("#big").scrollIntoViewIfNeeded();
      const tag = ribs(page, "big").getByRole("button", { name: /Open Sofix/ });
      await expect(tag).toBeVisible();
      await expect(tag).toHaveText(words);
      const small = await tag.boundingBox();
      expect(small!.width).toBeLessThan(72); // no wider than the tile, and only a few pixels tall
      expect(small!.height).toBeLessThanOrEqual(20);
      await expect(ribs(page, "slot-a")).toHaveCount(0); // a small card has no room for it
      await page.locator("#stranger").scrollIntoViewIfNeeded();
      await expect(ribs(page, "stranger")).toHaveCount(1);
      await page.locator("#big").scrollIntoViewIfNeeded();
      await tag.click();
      expect((await probe(page)).opened).toEqual(["/"]);
    });
  }

  const pill = (page: Page) => page.getByRole("button", { name: "Open Sofix" });
  const dock = (page: Page) => page.getByRole("dialog", { name: "Sofix" });
  const dockSteps = async (page: Page) => (await probe(page)).sent.flatMap((message) => (message.type === "dock-step" ? [(message as unknown as { step: string }).step] : []));

  test("a small tag in the corner says how many lineups are entered and when the week locks, and opens each lineup with its own reward %", async ({ page }) => {
    await openPage(page);
    await expect(pill(page)).toHaveAttribute("aria-expanded", "false");
    await expect(pill(page)).toContainText(/0\/2 · (\w{3} )?\d\d:\d\d/); // read from Sorare: none of the plan's two is entered yet
    expect((await pill(page).boundingBox())!.height).toBeLessThanOrEqual(26);

    await pill(page).click();
    await expect(dock(page)).toBeVisible();
    expect((await dock(page).boundingBox())!.width).toBeLessThanOrEqual(330);
    const lines = dock(page).getByRole("listitem");
    await expect(lines).toHaveCount(2);
    await expect(lines.nth(0)).toContainText("All Star");
    await expect(lines.nth(0)).toContainText("16%"); // this lineup's own chance of a reward, not the plan's total
    await expect(lines.nth(0)).toContainText("218");
    await expect(lines.nth(0)).toContainText("of 260");
    await expect(lines.nth(1)).toContainText("5%");
    await expect(dock(page).getByText("any reward")).toHaveCount(0);

    // A lineup opens as a field of its cards, each with what it is expected to score, and its captain.
    await lines.nth(0).getByRole("button", { name: /^All Star/ }).click();
    const cards = dock(page).getByRole("list", { name: "All Star: its cards" });
    await expect(cards.getByRole("img")).toHaveCount(5);
    await expect(cards.getByRole("img", { name: "Pick 1, captain" })).toBeVisible();
    await expect(cards).toContainText("70");
    await dock(page).getByRole("button", { name: "Back to all lineups" }).click();
    await expect(dock(page).getByRole("listitem")).toHaveCount(2);

    await page.keyboard.press("Escape");
    await expect(dock(page)).toBeHidden();
  });

  test("enters several ticked lineups, two of them in one competition, Check then Draft then Enter, one press per step (13 Nov: only one could be entered)", async ({ page }) => {
    const second = { ...PLAN.rows[0]!, comp: "All Star", x: 205, p: 0.12, cards: PLAN.rows[0]!.cards.map((card, i) => ({ ...card, slug: `${card.slug}-b${i}` })), appearances: PLAN.rows[0]!.appearances.map((one, i) => ({ ...one, cardSlug: `${one.cardSlug}-b${i}` })) };
    await openPage(page, { plan: { ...PLAN, rows: [PLAN.rows[0]!, second, PLAN.rows[1]!] } });
    await pill(page).click();
    await expect(dock(page).getByRole("button", { name: /^Check/ })).toBeDisabled(); // nothing ticked yet
    await dock(page).getByRole("button", { name: "Tick All Star 1" }).click();
    await dock(page).getByRole("button", { name: "Tick All Star 2" }).click();
    await expect(dock(page).getByRole("button", { name: "Tick All Star 1" })).toHaveAttribute("aria-pressed", "true");

    await dock(page).getByRole("button", { name: "Check 2" }).click();
    await expect(dock(page).getByRole("button", { name: "Save 2 as drafts" })).toBeVisible();
    expect((await dockSteps(page)).filter((step) => step !== "week-entered")).toEqual(["entered", "check", "entered", "check"]); // Sorare's verdict only

    await dock(page).getByRole("button", { name: "Save 2 as drafts" }).click();
    await expect(dock(page).getByRole("button", { name: "Enter 2 now" })).toBeVisible();
    const drafts = (await probe(page)).sent.filter((message) => (message as unknown as { step?: string }).step === "draft") as unknown as { name: string }[];
    expect(drafts.map((one) => one.name)).toEqual(["Sofix · plan 1 · GW17 · All Star 1", "Sofix · plan 1 · GW17 · All Star 2"]);

    await dock(page).getByRole("button", { name: "Enter 2 now" }).click();
    await expect(dock(page).getByRole("listitem").nth(0)).toContainText("Entered");
    await expect(dock(page).getByRole("listitem").nth(1)).toContainText("Entered");
    await expect(dock(page).getByRole("listitem").nth(2)).not.toContainText("Entered"); // the one left unticked is untouched
    expect((await dockSteps(page)).filter((step) => step === "enter")).toHaveLength(2);
  });

  test("a lineup Sorare already holds says Entered before anything is pressed, and cannot be ticked", async ({ page }) => {
    const held = { so5: { so5Fixture: { mySo5Lineups: [{ id: "L9", draft: false, so5Leaderboard: { slug: "all-star" }, so5Rankings: [], so5Appearances: PLAN.rows[0]!.cards.map((card) => ({ anyCard: { slug: card.slug } })) }] } } };
    await openPage(page, { plan: { ...PLAN, fixture: THIS_WEEK }, steps: { ...SORARE_STEPS, "week-entered": { state: "ok", data: held } } });
    await expect(pill(page)).toContainText("1/2");
    await pill(page).click();
    await expect(dock(page).getByRole("listitem").nth(0)).toContainText("Entered");
    await expect(dock(page).getByRole("button", { name: "Tick All Star" })).toHaveCount(0);
    await expect(dock(page).getByRole("button", { name: "Tick Limited" })).toBeVisible();
  });

  test("Pro lineups are shown with their chance but never ticked: they are entered on Sorare's Pro board", async ({ page }) => {
    const starts = new Date(Date.now() + 2 * 3600_000).toISOString();
    const pro = { ...PLAN.rows[0]!, comp: "European Champions Pro", board: "ecp", pro: true, starts };
    await openPage(page, { plan: { ...PLAN, week: 24, fixture: "football-20-23-oct-2026", lock: new Date(Date.now() - 4 * 3600_000).toISOString(), pro: { starts, rank: 1 }, rows: [pro] } });
    await pill(page).click();
    await expect(dock(page).getByRole("listitem")).toHaveCount(1);
    await expect(dock(page).getByRole("listitem").nth(0)).toContainText("16%");
    await expect(dock(page).getByRole("button", { name: /^Tick/ })).toHaveCount(0);
    expect((await dockSteps(page)).filter((step) => step !== "week-entered")).toEqual([]);
  });

  test("after the lock the tag shows what your entered lineups have scored, read live from Sorare", async ({ page }) => {
    const fixture = { so5: { so5Fixture: { mySo5Lineups: [
      { id: "L1", draft: false, so5Leaderboard: { slug: "all-star" }, so5Rankings: [{ score: 190.6, so5Leaderboard: { slug: "all-star" } }], so5Appearances: PLAN.rows[0]!.cards.map((card) => ({ anyCard: { slug: card.slug } })) },
      { id: "L2", draft: false, so5Leaderboard: { slug: "limited" }, so5Rankings: [{ score: 310, so5Leaderboard: { slug: "limited" } }], so5Appearances: PLAN.rows[1]!.cards.map((card) => ({ anyCard: { slug: card.slug } })) },
      { id: "L3", draft: false, so5Leaderboard: { slug: "all-star" }, so5Rankings: [{ score: 400, so5Leaderboard: { slug: "all-star" } }], so5Appearances: [{ anyCard: { slug: "someone-else" } }] },
    ] } } };
    await openPage(page, { plan: { ...PLAN, fixture: THIS_WEEK, lock: new Date(Date.now() - 3600_000).toISOString() }, steps: { ...SORARE_STEPS, "week-entered": { state: "ok", data: fixture } } });
    await expect(pill(page)).toContainText("901 live"); // every entry counts, the one not in the plan too
    await pill(page).click();
    const lines = dock(page).getByRole("listitem");
    await expect(lines.nth(0)).toContainText("191"); // its own entry, not the 400 of another All Star entry
    await expect(lines.nth(0)).not.toContainText("400");
    await expect(lines.nth(0)).toContainText("of 260");
    await expect(lines.nth(1)).toContainText("Reached");
    await expect(dock(page).getByRole("button", { name: /^Tick/ })).toHaveCount(0); // nothing can be entered after the lock
  });

  test("Load missions reads Sorare's missions from this tab, then shows Sofix's picks with both numbers, and every candidate of one", async ({ page }) => {
    await openPage(page, { missions: { status: "none", seenAt: null, rarity: "limited", missions: [] }, missionsAfterLoad: MISSIONS });
    await pill(page).click();
    await dock(page).getByRole("tab", { name: "Missions" }).click();
    await dock(page).getByRole("button", { name: "Load missions" }).click();
    const list = dock(page).getByRole("listitem");
    await expect(list.nth(0)).toContainText("Decisive Picker");
    expect((await probe(page)).sent.filter((message) => message.type === "dock-load-missions")).toHaveLength(1); // read through the open tab, no page opened
    expect((await probe(page)).opened).toEqual([]);
    await expect(list.nth(0)).toContainText("200 XP");
    await expect(list.nth(0)).toContainText("45%");
    await expect(list.nth(0)).toContainText("84%"); // his start %, apart from the mission chance
    await expect(dock(page).getByRole("button", { name: /^Swap/ })).toHaveCount(0); // no swaps: the picks only

    await list.nth(0).getByRole("button", { name: /^Decisive Picker/ }).click();
    const all = dock(page).getByRole("list", { name: "Decisive Picker: every card that can play it" });
    await expect(all.getByRole("listitem")).toHaveCount(3);
    await expect(all.getByRole("listitem").nth(0)).toContainText("Sofix");
    await dock(page).getByRole("button", { name: "Back to missions" }).click();
    await expect(dock(page).getByRole("listitem")).toHaveCount(2);
  });

  test("a mission still opens on an answer from an app older than the dock (13 Nov: production had no candidates and the tap did nothing)", async ({ page }) => {
    // an app from before the dock's rebuild: no candidates, no start % on the picks
    const old = { ...MISSIONS, missions: MISSIONS.missions.map((mission) => ({ id: mission.id, title: mission.title, reward: mission.reward, picks: mission.picks, sofix: mission.sofix.map((one) => ({ slug: one.slug, name: one.name, pic: one.pic, chance: one.chance })) })) };
    await openPage(page, { missions: old });
    await pill(page).click();
    await dock(page).getByRole("tab", { name: "Missions" }).click();
    await dock(page).getByRole("listitem").nth(0).getByRole("button", { name: /^Decisive Picker/ }).click();
    const all = dock(page).getByRole("list", { name: "Decisive Picker: every card that can play it" });
    await expect(all.getByRole("listitem")).toHaveCount(2); // Sofix's two picks stand in for the list
    await expect(all.getByRole("listitem").nth(0)).toContainText("45%");
  });

  test("on Sorare's market, a Limited card says what a point of his costs, green in the cheapest third of similar players, red in the dearest", async ({ page }, testInfo) => {
    await openPage(page, { url: "https://sorare.com/football/market" });
    await settled(page);
    const price = (id: string) => page.locator(`#${id} .sfx-price`);
    await page.locator("#pick-1").scrollIntoViewIfNeeded();
    await expect(price("pick-1")).toHaveText("€0.14/pt");
    await expect(price("pick-1")).toHaveAttribute("data-third", "cheap");
    await expect(price("pick-1")).toHaveAttribute("title", "€9.80 Limited price for an xScore of 70: in the cheapest third of 120 DEFs with a Sorare average within 5 of his");
    await expect(price("pick-2")).toHaveText("€1.14/pt");
    await expect(price("pick-2")).toHaveAttribute("data-third", "dear");
    await expect(price("pick-3")).toHaveText("€0.50/pt");
    await expect(price("pick-3")).not.toHaveAttribute("data-third", /./); // too few like him: plain
    const [green, red] = [await price("pick-1").evaluate((el) => getComputedStyle(el).color), await price("pick-2").evaluate((el) => getComputedStyle(el).color)];
    expect(green).not.toBe(red);
    expect(await price("pick-1").evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(11);
    // At the card's right, its bottom at two thirds of the card: Sorare writes his name across the bottom.
    // A new pill is placed on the pass after it is drawn: wait for it.
    await expect.poll(async () => { const [c, p] = [await box(page, "#pick-1 img"), await box(page, "#pick-1 .sfx-price")]; return Math.abs(c.right - 6 - p.right); }).toBeLessThan(1.5);
    const [card, pill] = [await box(page, "#pick-1 img"), await box(page, "#pick-1 .sfx-price")];
    expect(Math.abs(pill.bottom - (card.top + (card.bottom - card.top) * 0.66))).toBeLessThan(1.5);
    await expect(page.locator("#abroad .sfx-price")).toHaveCount(0); // his rare card: the price is a Limited one
    await page.locator("#pick-1").screenshot({ path: testInfo.outputPath("overlay-price.png") });
  });

  test("away from the market and your gallery, no card says a price", async ({ page }) => {
    await openPage(page);
    await settled(page);
    await page.locator("#pick-1").scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await expect(page.locator("#pick-1 .sfx-tile, #pick-1 .sfx-ribs").first()).toBeVisible();
    await expect(page.locator(".sfx-price")).toHaveCount(0);
  });

  test("on Sorare's builder, Sofix's gauge sits under Sorare's bonuses and fills as cards go on the pitch; hover opens the team panel", async ({ page }, testInfo) => {
    const team = { size: 5, captainBonus: 0.5, clubBonus: null, averageBonus: null, tiers: [{ need: 150, label: "500 XP" }, { need: 300, label: "$5" }] };
    await openPage(page, { url: BUILDER_URL, team });
    await settled(page);
    // Sorare's bonus column, as drawn on 4 Nov 2026: an absolute box at the pitch's top right, right-aligned rows over 36 px icons.
    await page.evaluate(() => {
      const col = document.createElement("div");
      col.className = "absolute top-6 right-0";
      col.style.cssText = "position:fixed;top:64px;left:892px;width:110px;height:152px;display:flex;flex-direction:column;align-items:flex-end;color:#fff";
      col.innerHTML = "<div><span>+6%</span><div>Lineup Bonus</div></div><div>Multi-Club +2%</div><div>Cap 260 +4%</div>";
      document.body.append(col);
    });
    const mark = (ids: string[], captain: string | null) =>
      page.evaluate(([list, cap]) => {
        document.querySelectorAll("[data-test-mark]").forEach((el) => el.remove());
        for (const id of list as string[]) {
          const r = document.getElementById(id)!.getBoundingClientRect();
          const c = document.createElement("div");
          c.title = "Captain";
          c.dataset.testMark = "";
          if (id === cap) c.className = "active";
          c.style.cssText = `position:absolute;left:${r.left + scrollX - 16}px;top:${r.top + scrollY - 16}px;width:32px;height:32px`;
          document.body.append(c);
        }
      }, [ids, captain] as const);
    await page.locator("#pick-1").scrollIntoViewIfNeeded();
    await mark([], null);
    await page.mouse.move(5, 5);
    const gauge = page.locator(".sfx-team");
    const total = () => gauge.locator(".sfx-team-gauge b").innerText();
    const filled = () => gauge.locator(".sfx-team-gauge .sfx-ring-fill").evaluate((el) => parseFloat(el.getAttribute("stroke-dasharray")!));
    await expect(gauge).toBeVisible();
    await expect(gauge.locator(".sfx-team-count")).toHaveText("0 of 5");
    await expect(gauge.locator(".sfx-team-gauge b")).toHaveText("—");
    // Under Sorare's last row, flush with its right edge.
    const at = await box(page, ".sfx-team");
    expect(Math.abs(at.right - 1002)).toBeLessThan(2);
    expect(Math.abs(at.top - (64 + 152 + 16))).toBeLessThan(2);

    // Before the lineup is full Sorare draws no captain marks: a placed card is the art inside its slot button, "Select <player>".
    await page.evaluate(() => {
      const card = document.getElementById("pick-1")!;
      const slot = document.createElement("button");
      slot.setAttribute("aria-label", "Select Pick 1");
      slot.style.cssText = "all:unset;display:block";
      card.replaceWith(slot);
      slot.append(card);
    });
    await expect(gauge.locator(".sfx-team-count")).toHaveText("1 of 5");
    // In a narrower window Sorare draws the pitch's cards at 102 px, a compact card: still counted (16 Nov 2026: "0 of 5").
    await page.evaluate(() => document.querySelector<HTMLImageElement>("#pick-1 img")!.setAttribute("style", "width:102px;height:144px"));
    await page.waitForTimeout(400);
    await expect(gauge.locator(".sfx-team-count")).toHaveText("1 of 5");
    await page.evaluate(() => document.querySelector<HTMLImageElement>("#pick-1 img")!.removeAttribute("style"));
    const one = Number(await total());
    expect(Math.abs(one - 70)).toBeLessThanOrEqual(3); // his 70: 0.9 to play x 77.8 if he plays
    const oneFill = await filled();

    await mark(["pick-1", "pick-2", "pick-3"], null);
    await expect(gauge.locator(".sfx-team-count")).toHaveText("3 of 5");
    const three = Number(await total());
    expect(Math.abs(three - 195)).toBeLessThanOrEqual(4); // 70 + 65 + 60
    expect(await filled()).toBeGreaterThan(oneFill * 2.5);

    // Sorare makes Pick 1 captain: his half again is counted.
    await mark(["pick-1", "pick-2", "pick-3"], "pick-1");
    await expect.poll(async () => Number(await total())).toBeGreaterThan(three + 25);

    await gauge.hover();
    const panel = page.locator(".sfx-team-panel");
    await expect(panel).toBeVisible();
    await expect(panel.locator(".sfx-team-total")).toHaveText(await total());
    await expect(panel.locator(".sfx-team-range")).toHaveText(/^\d+–\d+$/);
    // The likeliest level in the centre, the one under it on the left, the one above on the right.
    await expect(panel.locator(".sfx-team-ring--at .sfx-team-prize")).toHaveText("500 XP");
    await expect(panel.locator(".sfx-team-ring--below .sfx-team-prize")).toHaveText("No reward");
    await expect(panel.locator(".sfx-team-ring--above .sfx-team-prize")).toHaveText("$5");
    await expect(panel.locator(".sfx-team-ring--above .sfx-team-need")).toHaveText("at 300");
    // The team's stats: no expected decisive actions in these answers (a dash), their sides' win, the defenders' clean sheet, the difficulty.
    await expect(panel.locator(".sfx-team-stat")).toHaveText(["XD—", "WIN50%", "CS30%", "FDR44"]);
    for (const size of await panel.locator("span, b").evaluateAll((els) => els.map((el) => parseFloat(getComputedStyle(el).fontSize)))) expect(size).toBeGreaterThanOrEqual(11);
    await page.screenshot({ path: testInfo.outputPath("overlay-team-gauge.png") });

    // Off a builder there is no gauge.
    await page.evaluate(() => history.pushState({}, "", "/football/my-club/cards"));
    await mark([], null);
    await expect(gauge).toHaveCount(0);
  });

  // Arcade's builder (seen 23 Nov 2026, /football/series/<step>/compose-team): the step and its target top left over the pitch, no
  // "Lineup Bonus" column; the card list is one grid under a header row with Sorare's search and sort, no "Select your ..." heading.
  const ARCADE_BUILDER = "https://sorare.com/football/series/hot-streak-step-2/compose-team";
  const ARCADE_HTML = FIXTURE.replace('<div class="pickhead" id="pickhead"><span>Select your</span> <b>Defender</b></div>', `<div id="pitchside" style="position:fixed;left:0;top:0;width:50vw;height:420px">
    <div><div>Hot Streaks</div><div id="arcstep">Chapter 1 - Step 2 <span>•</span><span>260 pts</span></div></div>
  </div>
  <div id="arcadehead"><div><div>Hot Streaks</div><div>Upcoming Matches</div></div><input placeholder="Search by Player, Club or League"><div>Average Score</div></div>`)
    .replace('<div class="row picks" id="picks">', '<div id="arcadelist"><div class="row picks" id="picks" style="display:grid;grid-template-columns:repeat(6,auto)">')
    .replace('  <h2 id="pickhead2">Select your Forward</h2>', '  </div>\n  <h2 id="pickhead2">Forwards</h2>');
  const ARCADE_NEED = { arcade: { steps: { "CareerStep:hot-streak-step-2": { level: 2, target: 260, captain: 0.5 } } } }; // Sorare's ids carry their type

  test("Arcade's builder gets the sort, filter and compare bar in its list header (23 Nov 2026: it had none)", async ({ page }) => {
    expect(ARCADE_HTML).toContain('id="arcadelist"');
    expect(ARCADE_HTML).not.toContain("Select your Defender");
    await openPage(page, { url: ARCADE_BUILDER, html: ARCADE_HTML, need: ARCADE_NEED });
    await settled(page);
    await page.locator("#pick-1").scrollIntoViewIfNeeded();
    const bar = page.locator("#arcadehead .sfx-listbar");
    await expect(bar).toBeVisible();
    await expect(page.locator(".sfx-listbar")).toHaveCount(1);
    await expect(bar.locator(".sfx-lb-count")).toHaveText("6 of 6");
    await expect.poll(() => page.locator("#pick-1").evaluate((el) => el.style.order)).toBe("0"); // best xS first
    await bar.getByRole("button", { name: "+ Filter" }).click();
    await page.getByRole("menu", { name: "Add a filter" }).getByRole("menuitem", { name: "xScore" }).click();
    await bar.getByRole("slider", { name: "xScore threshold" }).fill("60");
    await expect(bar.locator(".sfx-lb-count")).toHaveText("3 of 6");
    await expect(page.locator("#pick-4")).toHaveClass(/sfx-faded/);
    await bar.getByRole("button", { name: "Clear" }).click();
    await expect(bar.locator(".sfx-lb-count")).toHaveText("6 of 6");
    await expect(page.locator(".sfx-faded")).toHaveCount(0);
  });

  test("Arcade's builder gets the team gauge, aimed at the step's target, top right of the pitch (23 Nov 2026: it had none)", async ({ page }) => {
    await openPage(page, { url: ARCADE_BUILDER, html: ARCADE_HTML, need: ARCADE_NEED });
    await settled(page);
    const gauge = page.locator(".sfx-team");
    await expect(gauge).toBeVisible();
    await expect(gauge.locator(".sfx-team-count")).toHaveText("0 of 5");
    const [at, pitch] = [await box(page, ".sfx-team"), await box(page, "#pitchside")];
    expect(Math.abs(at.right - (pitch.right - 16))).toBeLessThan(2);
    expect(Math.abs(at.top - 16)).toBeLessThan(2);
    await page.locator("#pick-1").scrollIntoViewIfNeeded();
    await page.evaluate(() => {
      const card = document.getElementById("pick-1")!;
      const slot = document.createElement("button");
      slot.setAttribute("aria-label", "Select Pick 1");
      slot.style.cssText = "all:unset;display:block";
      card.replaceWith(slot);
      slot.append(card);
    });
    await expect(gauge.locator(".sfx-team-count")).toHaveText("1 of 5");
    await gauge.hover();
    await expect(page.locator(".sfx-team-panel .sfx-team-ring--above .sfx-team-need")).toHaveText("at 260");
    await expect(page.locator(".sfx-team-panel .sfx-team-ring--above .sfx-team-prize")).toHaveText("Clear step 2");
  });

  test("on Sorare's builder list: Sofix sorts and filters the cards, outlines its lineup and compares two, and gives the list back", async ({ page }, testInfo) => {
    await openPage(page, { url: BUILDER_URL, team: { size: 5, comp: "All Star", captainBonus: 0.5, clubBonus: null, averageBonus: null, tiers: [] } });
    await settled(page);
    // Sorare lists Pick 1 (70) last today: Sofix's xScore sort puts him first without moving Sorare's nodes.
    await page.evaluate(() => {
      const list = document.getElementById("picks")!;
      list.style.display = "flex";
      list.append(document.getElementById("pick-1")!);
      (window as unknown as { __sorarePicks: number }).__sorarePicks = 0;
      list.addEventListener("click", () => (window as unknown as { __sorarePicks: number }).__sorarePicks++); // Sorare's own pick
    });
    await page.locator("#pick-1").scrollIntoViewIfNeeded();
    const bar = page.locator("#pickhead .sfx-listbar");
    await expect(bar).toBeVisible();
    await expect(page.locator(".sfx-listbar")).toHaveCount(1); // one bar for the page's lists
    await expect(bar.locator(".sfx-lb-count")).toHaveText("9 of 9");
    const left = async (id: string) => (await box(page, `#${id}`)).left;
    await expect.poll(() => page.locator("#pick-1").evaluate((el) => el.style.order)).toBe("0");
    expect(await left("pick-1")).toBeLessThan(await left("pick-2"));
    expect(await page.evaluate(() => document.getElementById("picks")!.lastElementChild!.id)).toBe("pick-1"); // Sorare's DOM untouched
    await bar.getByRole("combobox").selectOption("sorare");
    await expect.poll(async () => (await left("pick-1")) > (await left("pick-6"))).toBe(true);
    await bar.getByRole("combobox").selectOption("xscore");

    // + Filter: xScore at 60 leaves Picks 1-3; the others fade. The bar lives inside Sorare's page: its clicks never reach Sorare's own
    // listeners (4 Nov 2026, a menu click picked the card under it).
    await page.evaluate(() => document.addEventListener("click", () => ((window as unknown as { __pageClicks: number }).__pageClicks = ((window as unknown as { __pageClicks?: number }).__pageClicks ?? 0) + 1)));
    await bar.getByRole("button", { name: "+ Filter" }).click();
    const menu = page.getByRole("menu", { name: "Add a filter" });
    await expect(menu).toBeVisible();
    // On top of the cards it opens over (inside Sorare's row it opened under them, 4 Nov 2026).
    expect(await menu.getByRole("menuitem").first().evaluate((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); })).toBe(true);
    expect((await new AxeBuilder({ page }).include(".sfx-listbar").include(".sfx-lb-menu").analyze()).violations).toEqual([]);
    await menu.getByRole("menuitem", { name: "xScore" }).click();
    await expect(menu).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __pageClicks?: number }).__pageClicks ?? 0)).toBe(0);
    const slider = bar.getByRole("slider", { name: "xScore threshold" });
    await slider.fill("60");
    await expect(bar.locator(".sfx-lb-chip-text")).toHaveText("xScore ≥ 60");
    await expect(bar.locator(".sfx-lb-count")).toHaveText("3 of 9");
    await expect(page.locator("#pick-4")).toHaveClass(/sfx-faded/);
    await expect(page.locator("#fwd-1")).toHaveClass(/sfx-faded/);
    await expect(page.locator("#pick-3")).not.toHaveClass(/sfx-faded/);

    // The Sofix lineup switch: a faint outline on the cards the plan uses on this competition, nothing else.
    await bar.getByRole("button", { name: "Sofix lineup" }).click();
    await expect(page.locator(".sfx-inplan")).toHaveCount(2);
    await expect(page.locator("#pick-2")).toHaveClass(/sfx-inplan/);
    await expect(page.locator("#pick-4")).toHaveClass(/sfx-inplan/);
    await page.screenshot({ path: testInfo.outputPath("overlay-list-bar.png") });

    // Kept in this browser: a reload brings the same filter back.
    await page.reload();
    await page.addStyleTag({ path: path.join(EXTENSION, "overlay.css") });
    await page.locator("#pick-1").scrollIntoViewIfNeeded();
    await expect(page.locator("#pickhead .sfx-lb-chip-text")).toHaveText("xScore ≥ 60");
    await expect(page.locator("#pickhead .sfx-lb-count")).toHaveText("3 of 9");
    await page.locator("#pickhead").getByRole("button", { name: "Remove the xScore filter" }).click();
    await expect(page.locator("#pickhead .sfx-lb-count")).toHaveText("9 of 9");
    await expect(page.locator(".sfx-faded")).toHaveCount(0);

    // Compare: Shift+click two cards (Sorare's own pick does not happen), the better value in each row in green; Escape closes.
    await page.evaluate(() => {
      (window as unknown as { __sorarePicks: number }).__sorarePicks = 0;
      document.getElementById("picks")!.addEventListener("click", () => (window as unknown as { __sorarePicks: number }).__sorarePicks++);
    });
    await page.locator("#pick-1 img").click({ modifiers: ["Shift"] });
    await expect(page.locator("#pick-1")).toHaveClass(/sfx-comparing/);
    await page.locator("#pick-3 img").click({ modifiers: ["Shift"] });
    const panel = page.getByRole("dialog", { name: "Pick 1 against Pick 3" });
    await expect(panel).toBeVisible();
    await expect(panel.locator(".sfx-cmp-row").first()).toContainText("70");
    await expect(panel.locator(".sfx-cmp-row").first().locator(".is-better")).toHaveText("70");
    await expect(panel.locator(".sfx-cmp-label")).toHaveText(["xScore", "FDR", "Win %", "Clean sheet %", "xG against", "xD"]);
    expect(await page.evaluate(() => (window as unknown as { __sorarePicks: number }).__sorarePicks)).toBe(0);
    for (const size of await panel.locator("b, span").evaluateAll((els) => els.map((el) => parseFloat(getComputedStyle(el).fontSize)))) expect(size).toBeGreaterThanOrEqual(11);
    expect((await new AxeBuilder({ page }).include(".sfx-compare").analyze()).violations).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath("overlay-compare.png") });
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(page.locator(".sfx-comparing")).toHaveCount(0);
    await page.locator("#pick-2 img").click();
    expect(await page.evaluate(() => (window as unknown as { __sorarePicks: number }).__sorarePicks)).toBe(1); // a plain click still picks

    // A card with no words on its picture (Sorare's animated cards) is named from Sorare's "Pick <name>" button (16 Nov 2026: "This card").
    await page.evaluate(() => {
      document.querySelector("#pick-3 img")!.removeAttribute("alt");
      document.getElementById("pick-3")!.setAttribute("aria-label", "Pick Mathew Ryan");
    });
    await page.keyboard.press("Escape");
    await page.locator("#pick-1 img").click({ modifiers: ["Shift"] });
    await page.locator("#pick-3 img").click({ modifiers: ["Shift"] });
    await expect(page.getByRole("dialog", { name: "Pick 1 against Mathew Ryan" })).toBeVisible();
    await expect(page.locator(".sfx-cmp-name")).toHaveText(["Pick 1", "Mathew Ryan"]);
    await page.keyboard.press("Escape");

    // The overlay off: Sorare's list as it was.
    await page.evaluate(() => (window as unknown as { __sfx: { setOverlay: (v: boolean) => void } }).__sfx.setOverlay(false));
    await expect(page.locator(".sfx-listbar")).toHaveCount(0);
    expect(await page.evaluate(() => [...document.querySelectorAll("#picks > *, #picks2 > *")].filter((el) => (el as HTMLElement).style.order || /sfx-/.test(el.className)).length)).toBe(0);
  });

  test("shows the gameweek the page's address names, not the one being planned (3 Oct: a GW21 page showed GW20)", async ({ page }) => {
    await openPage(page, { query: `?so5Fixture=${THIS_WEEK}` });
    await pill(page).click();
    await expect(dock(page).getByRole("tablist")).toContainText("GW17");
    const asked = (await probe(page)).sent.filter((message) => message.type === "overlay-plan");
    expect(asked[0]).toEqual({ type: "overlay-plan", missions: true, fixture: THIS_WEEK });
  });

  test("says Sofix holds nothing on a gameweek it has no plan for, and asks again when the page moves to another week", async ({ page }) => {
    await openPage(page, { query: `?so5Fixture=${OLD_WEEK}` });
    await pill(page).click();
    await expect(dock(page).getByText("Sofix holds nothing on this gameweek.")).toBeVisible();
    // Sorare moves to another gameweek without a reload: the dock follows it.
    await page.evaluate((week) => history.pushState({}, "", `${location.pathname}?so5Fixture=${week}`), THIS_WEEK);
    await page.evaluate(() => window.dispatchEvent(new PopStateEvent("popstate")));
    await expect(dock(page).getByRole("listitem").nth(0)).toContainText("All Star");
    const asked = (await probe(page)).sent.filter((message) => message.type === "overlay-plan");
    expect([...new Set(asked.map((message) => (message as { fixture?: string }).fixture))]).toEqual([OLD_WEEK, THIS_WEEK]);
  });

  test("says so when the app cannot be reached, and still opens it", async ({ page }) => {
    await openPage(page, { mode: "unreachable" });
    await pill(page).click();
    await expect(dock(page).getByText("Sofix is not reachable right now.")).toBeVisible();
    await dock(page).getByRole("button", { name: "Open Sofix" }).click();
    expect((await probe(page)).opened).toEqual(["/"]);
  });

  test("the dock goes with the switch, and stays off a phone-sized page", async ({ page }) => {
    await openPage(page);
    await expect(pill(page)).toBeVisible();

    await page.evaluate(() => (window as unknown as { __sfx: Probe }).__sfx.setOverlay(false));
    await expect(page.locator("[data-sfx-dock]")).toHaveCount(0);
    await page.evaluate(() => (window as unknown as { __sfx: Probe }).__sfx.setOverlay(true));
    await expect(pill(page)).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(pill(page)).toBeHidden();
  });

  test("on your gallery, says under Sorare's Bought line what each card is worth now, and totals the bought cards", async ({ page }, testInfo) => {
    await openPage(page, { url: MY_GALLERY, html: GALLERY });
    const line = (id: string) => page.locator(`#${id} .sfx-worth`);
    await expect(line("g-simon")).toHaveText("now €3.40▲13%");
    await expect(line("g-cubarsi")).toHaveText("now €2.10+€2.10"); // crafted or won: all it sells for is gain (17 Nov 2026)
    await expect(line("g-cubarsi")).toHaveAttribute("title", /; you paid nothing for it \(crafted, won or minted\)$/);
    await expect(line("g-havertz")).toHaveCount(0); // a card Sorare does not value shows nothing
    await expect(line("g-messi")).toHaveText("now €4.00▼20%"); // known only by his name: the card's own link says which card
    // Right under Sorare's own row, and the hover says it is the cheapest copy listed at Sofix's refresh, with what was paid.
    await expect(page.locator("#g-simon .ago + .sfx-worth")).toHaveCount(1);
    await expect(line("g-simon")).toHaveAttribute("title", /^The cheapest copy of this card on the market at Sofix's refresh of .+; you paid €3\.02$/);
    // The bought cards' total sits in the toolbar row, between Sorare's chips and its sort, as the Prices page says it.
    const box = page.locator("#toolbar > .sfx-worthbox");
    await expect(box).toHaveText("BOUGHT, NOW€312.00paid €268.00 for 30 cards▲ €44.00 · +16%");
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath("overlay-gallery.png") });
  });

  test("puts the bought cards' total before the sort when Reveal is a tab and the sort stands alone in its row (17 Nov 2026)", async ({ page }) => {
    // Sorare's gallery of 17 Nov: "Gallery · Collections · Vault · Reveal" tabs, then a row holding only the "New" sort, right-aligned.
    const html = GALLERY.replace(
      /<div class="toolbar" id="toolbar">[\s\S]*?<\/div>\r?\n<\/div>/,
      `<nav><a href="/football/my-cards/cards">Gallery</a> <a href="/football/my-cards/revealable-cards">Reveal</a></nav>
<div id="toolbar" style="display:flex;flex-direction:row-reverse;justify-content:space-between;width:900px"><div style="display:flex"><button type="button" aria-haspopup="dialog">New</button></div></div>`,
    );
    expect(html).not.toBe(GALLERY);
    await openPage(page, { url: "https://sorare.com/football/my-cards/cards/limited", html });
    const box = page.locator("#toolbar > .sfx-worthbox");
    await expect(box).toHaveText("BOUGHT, NOW€312.00paid €268.00 for 30 cards▲ €44.00 · +16%");
    // the sort stays at the right of its row; the box takes the left
    const [boxAt, sortAt] = await Promise.all([box.boundingBox(), page.getByRole("button", { name: "New" }).boundingBox()]);
    expect(boxAt!.x).toBeLessThan(sortAt!.x);
    expect(sortAt!.x + sortAt!.width).toBeGreaterThan(850);
    await expect(page.locator("nav .sfx-worthbox")).toHaveCount(0);
  });

  test("the bought cards' total follows Sorare's In-Season / All tabs (17 Nov 2026)", async ({ page }) => {
    const html = GALLERY.replace('<div class="grid" id="grid">', `<div role="tablist"><button role="tab" aria-selected="false" id="t-in">In-Season</button><button role="tab" aria-selected="true" id="t-all">All</button></div>
<div class="grid" id="grid">`);
    expect(html).not.toBe(GALLERY);
    await openPage(page, { url: MY_GALLERY, html });
    const box = page.locator("#toolbar > .sfx-worthbox");
    await expect(box).toHaveText("BOUGHT, NOW€312.00paid €268.00 for 30 cards▲ €44.00 · +16%");
    // Sorare's tab switch: the selected tab moves, the cards re-render
    await page.evaluate(() => {
      document.getElementById("t-in")!.setAttribute("aria-selected", "true");
      document.getElementById("t-all")!.setAttribute("aria-selected", "false");
    });
    await expect(box).toHaveText("IN-SEASON, NOW€3.40paid €3.02 for 1 card▲ €0.38 · +13%"); // Messi's classic card is left out
    await expect(page.locator("#g-messi .sfx-worth")).toHaveText("now €4.00▼20%"); // its own line stays
    await page.evaluate(() => {
      document.getElementById("t-in")!.setAttribute("aria-selected", "false");
      document.getElementById("t-all")!.setAttribute("aria-selected", "true");
    });
    await expect(box).toHaveText("BOUGHT, NOW€312.00paid €268.00 for 30 cards▲ €44.00 · +16%");
  });

  test("on the gallery Sorare's own Gallery link opens (/my-cards/), draws the same prices (13 Nov 2026: none there)", async ({ page }) => {
    await openPage(page, { url: "https://sorare.com/football/my-cards/cards/limited", html: GALLERY });
    await expect(page.locator("#g-simon .sfx-worth")).toHaveText("now €3.40▲13%");
    await expect(page.locator("#toolbar > .sfx-worthbox")).toHaveCount(1);
  });

  test("a quiet page asks again by itself after a failed ask, with nothing on the page changing (13 Nov 2026)", async ({ page }) => {
    // His gallery changed nothing in 20 seconds: an ask that failed there was asked again only once he scrolled.
    await openPage(page, { url: MY_GALLERY, html: GALLERY, failOnce: ["overlay-worth", "overlay-numbers"] });
    await expect.poll(async () => (await probe(page)).sent.filter((m) => m.type === "overlay-worth").length).toBe(1);
    await page.waitForTimeout(1000);
    await page.evaluate(() => {
      const real = Date.now;
      Date.now = () => real() + 61_000; // past the minute a failed worth ask waits, and the app's rest after a failure
    });
    await expect(page.locator("#g-simon .sfx-worth")).toHaveText("now €3.40▲13%", { timeout: 10_000 });
    await expect(page.locator("#g-simon [data-sfx] .sfx-tile")).toHaveCount(1);
  });

  test("on someone else's gallery, draws no prices at all", async ({ page }) => {
    await openPage(page, { url: "https://sorare.com/football/my-club/gabssg/cards/limited", html: GALLERY });
    await expect(page.locator("body")).toHaveAttribute("data-answered", "yes");
    await page.waitForTimeout(600);
    await expect(page.locator(".sfx-worth, .sfx-worthbox")).toHaveCount(0);
  });

  test("on a LaLiga player's page, says above his name his score if he starts, his start % by source, his next five and the verdict", async ({ page }, testInfo) => {
    await openPage(page, { url: "https://sorare.com/football/players/pedri/fixtures", html: PLAYER });
    const strip = page.getByRole("group", { name: "Sofix on Pedri" });
    await expect(strip).toBeVisible();
    await expect(strip.locator(".sfx-strip-score")).toHaveText("63");
    await expect(strip.locator(".sfx-strip-score")).toHaveCSS("--sfx-c", /./);
    await expect(strip.locator(".sfx-strip-starts")).toHaveText("85% to start");
    await expect(strip.locator(".sfx-strip-src")).toHaveText(["FF 85%", "SO 80%", "SF –"]);
    await expect(strip.locator(".sfx-strip-verdict")).toHaveText("Upgrade +6 on your MID");
    // The next five in the board's colours, each with its label (never a bucket number) and the opponent's crest where there is one.
    const games = strip.locator(".sfx-strip-game");
    await expect(games).toHaveCount(5);
    await expect(games.first()).toHaveText("GETvVery favourite");
    await expect(games.nth(1)).toHaveText("BET@Favourite");
    await expect(games.first()).toHaveAttribute("title", /^Getafe, at home · Very favourite · /);
    await expect(games.first().locator("img")).toHaveAttribute("src", crest(82));
    await expect(games.nth(4).locator("img")).toHaveCount(0); // no crest: the code alone
    // In Sorare's empty band above his name: under the breadcrumb row, never over the name or the Follow button.
    const [s, h1, crumbs] = [await box(page, ".sfx-strip"), await box(page, "h1"), await box(page, ".crumbs")];
    expect(s.bottom).toBeLessThanOrEqual(h1.top);
    expect(s.top).toBeGreaterThanOrEqual(crumbs.bottom);
    expect(Math.abs(s.left - h1.left)).toBeLessThan(1);
    expect((await new AxeBuilder({ page }).include(".sfx-strip").analyze()).violations).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath("overlay-player.png") });
  });

  test("on your own player's page, says he is yours and the lineups he is in", async ({ page }) => {
    await openPage(page, { url: "https://sorare.com/football/players/unai-simon", html: PLAYER.replaceAll("Pedri", "Unai Simón") });
    await expect(page.locator(".sfx-strip-verdict")).toHaveText("Yours · in Arena · Limited");
  });

  test("on a player Sofix holds nothing on (outside LaLiga), draws nothing", async ({ page }) => {
    await openPage(page, { url: "https://sorare.com/football/players/jan-oblak", html: PLAYER });
    await expect.poll(async () => (await probe(page)).sent.some((m) => (m as { type: string }).type === "overlay-profile")).toBe(true);
    await page.waitForTimeout(300);
    await expect(page.locator(".sfx-strip")).toHaveCount(0);
  });

  test("is accessible, on desktop and on a phone", async ({ page }, testInfo) => {
    await openPage(page);
    await settled(page);
    await page.waitForTimeout(300);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

    // With the hover panel open, still nothing to fix.
    await tileOf(page, "abroad").hover();
    await expect(panel(page)).toBeVisible();
    await page.waitForTimeout(600); // past the pop-in: contrast is measured on what is settled
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath("overlay-panel.png") });
    await page.mouse.move(2, 2);
    await expect(panel(page)).toHaveCount(0);

    await page.getByRole("button", { name: "Open Sofix" }).click();
    await page.getByRole("dialog", { name: "Sofix" }).getByRole("listitem").nth(0).getByRole("button", { name: /^All Star/ }).click();
    await page.waitForTimeout(500); // past the pop-in: contrast is measured on what is settled
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath("overlay-dock.png") });
    await page.getByRole("dialog", { name: "Sofix" }).getByRole("tab", { name: "Missions" }).click();
    await page.waitForTimeout(500);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath("overlay-dock-missions.png") });
    await page.keyboard.press("Escape");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await expect(ribs(page, "big")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath("overlay-mobile.png"), fullPage: true });
  });

  // -- The dock's Arcade tab (plans/dock-v2.md): drawn from what the extension's engine stored, in every state it can be in -----------
  const ARCADE_AT = Date.now();
  const kick = (hours: number) => new Date(ARCADE_AT + hours * 3_600_000).toISOString();
  const NAMES = ["David Soria", "Marc Bartra", "Isco", "Mikel Oyarzabal", "Germán Valera", "Víctor Chust", "Unai López", "Ferran Jutglà", "Ilaix Moriba", "Hugo González"];
  const arcCard = (i: number, slot: string, extra: Record<string, unknown> = {}) => ({
    slug: `arc-${i}-card`, player: `arc-${i}`, name: NAMES[i % NAMES.length], pic: `https://assets.sorare.com/card/arc-${i}.png`, slot, captain: false,
    points: 60 + ((i * 7) % 25), start: 0.85, source: "sorare", sheet: null, kickoff: kick(3), club: "Real Betis", ...extra,
  });
  const SLOTS5 = ["GK", "DEF", "MID", "FWD", "EXTRA"];
  const arcLineup = (offset: number, p: number, extra: Record<string, unknown> = {}) => {
    const cards = SLOTS5.map((slot, i) => arcCard(offset + i, slot, i === 2 ? { captain: true } : i === 0 ? { source: "lineup", start: 1, sheet: "starter" } : {}));
    return { key: `k${offset}`, first: kick(3), last: kick(5), p, x: 350 + offset, target: 360, step: 3, play: 1, cards,
      alternatives: Object.fromEntries(cards.map((c, i) => [c.slug, [arcCard(20 + i, c.slot, { points: 50 }), arcCard(30 + i, c.slot, { points: 44 })]])), ...extra };
  };
  const ARCADE_MODEL = {
    v: 1, state: "ready", at: ARCADE_AT - 60_000, set: { name: "Autumn", end: kick(72) },
    step: { number: 3, target: 360, lives: 2, max: 4, of: 6, reward: "€1" }, aim: 3,
    next: arcLineup(0, 0.41), best: [arcLineup(5, 0.58), arcLineup(1, 0.52), arcLineup(2, 0.49), arcLineup(3, 0.47), arcLineup(4, 0.44)],
    clubs: [{ club: "betis", name: "Real Betis", crest: null, kickoff: kick(3), likely: 4, value: 180 }, { club: "rso", name: "Real Sociedad", crest: null, kickoff: kick(6), likely: 3, value: 150 }],
    lineupsOut: { announced: ["Betis–Celta"], waiting: ["Getafe–Osasuna"], unread: [], checkedAt: ARCADE_AT - 120_000, limited: false, retryAt: null, outdated: false },
    sofix: true, change: { text: "Lineups out: Mayoral benched → Ünal in · 41% → 47%", at: ARCADE_AT - 90_000 }, alerts: [], kickoffs: [Date.parse(kick(3))],
  };
  const done = { state: "done", stage: null, startedAt: ARCADE_AT - 90_000, deadline: ARCADE_AT - 60_000, error: null, notes: [] };
  const arcadeTab = (page: Page) => dock(page).getByRole("tab", { name: /Arcade/ });
  const arcadeRuns = async (page: Page) => (await probe(page)).sent.filter((m) => m.type === "arcade-run") as unknown as { force: boolean }[];

  test("Arcade: the next batch and the best lineup to clear the step, each lineup a ticket with its own chance, lineups out said per game", async ({ page }, testInfo) => {
    await openPage(page, { arcade: { model: { ...ARCADE_MODEL, at: Date.now() - 60_000, change: { ...ARCADE_MODEL.change, at: Date.now() - 90_000 } }, run: done, lastRun: ARCADE_AT - 90_000 } });
    await expect(pill(page).locator(".flag.vio")).toHaveCount(1); // a fresh change shows on the closed tag
    await pill(page).click();
    await arcadeTab(page).click();
    await expect(arcadeTab(page)).toHaveAttribute("aria-selected", "true");
    await expect(dock(page)).toContainText("Step 3 of 6 · 360 pts");
    await expect(dock(page)).toContainText("2 lives left · €1");
    await expect(dock(page)).toContainText("Lineups out: Mayoral benched → Ünal in · 41% → 47%");
    await expect(dock(page)).toContainText("XI · Betis–Celta");
    await expect(dock(page)).toContainText(/Getafe–Osasuna · not out yet \(\d\d:\d\d\)/);
    await expect(dock(page)).toContainText(/Planned \d\d:\d\d/);
    await expect(dock(page).getByText("Next batch of players")).toBeVisible();
    await expect(dock(page).getByText("Best to clear step 3")).toBeVisible();
    await expect(dock(page).getByText("Build around")).toBeVisible();
    expect(await arcadeRuns(page)).toEqual([]); // a plan a minute old is not worked out again
    await page.screenshot({ path: testInfo.outputPath("dock-arcade.png") });
    await page.screenshot({ path: testInfo.outputPath("dock-arcade-panel.png"), clip: (await page.locator("aside.dock").boundingBox())! });

    // The next batch opened: its cards on a pitch, each with its points, start % and whose it is, and who could take its place.
    await dock(page).getByRole("button", { name: /^Next batch:/ }).click();
    const field = dock(page).getByRole("list", { name: "Next batch: its cards" });
    await expect(field.locator(".card")).toHaveCount(5);
    await expect(field.locator(".src.xi")).toHaveCount(1);
    await expect(field.getByLabel(/^Instead of /)).toHaveCount(5);
    await page.screenshot({ path: testInfo.outputPath("dock-arcade-field.png"), clip: (await page.locator("aside.dock").boundingBox())! });
    await dock(page).getByRole("button", { name: "Back" }).click();

    // Best to clear the step: four more under the best one, each opening its own field.
    await dock(page).getByRole("button", { name: /^Best to clear step 3:/ }).click();
    await expect(dock(page).locator(".stub.arc")).toHaveCount(5);
    await page.screenshot({ path: testInfo.outputPath("dock-arcade-more.png"), clip: (await page.locator("aside.dock").boundingBox())! });
    await dock(page).getByRole("button", { name: /^Lineup 2:/ }).click();
    await expect(dock(page).getByRole("list", { name: "Best to clear step 3: its cards" })).toBeVisible();
    await dock(page).getByRole("button", { name: "Back" }).click();
    await expect(dock(page).locator(".stub.arc")).toHaveCount(5);
    expect((await new AxeBuilder({ page }).include("[data-sfx-dock]").analyze()).violations).toEqual([]);
  });

  test("Arcade: a redraw keeps the open panel still (no replayed entrance, 16 Nov 2026: it shook) and a crest that is not Sorare's is the club's shield", async ({ page }) => {
    const clubs = [{ club: "fra", name: "France", crest: "https://example.com/flags/fra.svg", kickoff: ARCADE_MODEL.clubs[0]!.kickoff, likely: 3, value: 150 }, ...ARCADE_MODEL.clubs.slice(1)];
    const model = { ...ARCADE_MODEL, at: Date.now() - 60_000, change: null, clubs };
    await openPage(page, { arcade: { model, run: done, lastRun: ARCADE_AT - 90_000 } });
    await pill(page).click();
    await arcadeTab(page).click();
    const france = dock(page).locator(".club", { hasText: "France" });
    await expect(france.locator(".shield")).toHaveCount(1);
    await expect(france.locator("img")).toHaveCount(0);
    await expect(dock(page).getByRole("button", { name: "Work the plan out again" })).toHaveText("↻ Refresh");
    const before = await page.locator("[data-sfx-dock]").evaluate((host) => { const pop = host.shadowRoot!.querySelector(".pop")!; (window as unknown as { __pop: Element }).__pop = pop; return pop.getAnimations().length; });
    expect(before).toBeGreaterThanOrEqual(0);
    // The engine writes again (as it does at every stage): the same panel, its entrance not played again.
    await page.evaluate((m) => (window as unknown as { __sfx: { setArcade: (v: unknown) => void } }).__sfx.setArcade({ model: { ...m, at: Date.now() }, run: { state: "done" }, lastRun: Date.now() }), model);
    await expect(dock(page)).toContainText("Build around");
    const after = await page.locator("[data-sfx-dock]").evaluate((host) => {
      const pop = host.shadowRoot!.querySelector(".pop")!;
      return { same: pop === (window as unknown as { __pop: Element }).__pop, animation: getComputedStyle(pop).animationName };
    });
    expect(after).toEqual({ same: true, animation: "none" });
  });

  test("Arcade: when the next batch is also the best lineup for the step, one ticket says both and opens the others", async ({ page }) => {
    const model = { ...ARCADE_MODEL, at: Date.now() - 60_000, change: null, best: [ARCADE_MODEL.next, ...ARCADE_MODEL.best.slice(0, 4)] };
    await openPage(page, { arcade: { model, run: done, lastRun: 0 } });
    await pill(page).click();
    await arcadeTab(page).click();
    await expect(dock(page).getByText("Next batch · best for step 3")).toBeVisible();
    await expect(dock(page).locator(".stub.arc")).toHaveCount(1);
    await dock(page).getByRole("button", { name: /^Next batch:/ }).click();
    await expect(dock(page).locator(".stub.arc")).toHaveCount(5);
  });

  test("Arcade: while it works, a skeleton and the stage in words; past its deadline, 'Calculation stopped' with Retry", async ({ page }) => {
    const now = Date.now(); // the deadline counts from when this test runs, not from when the file loaded
    const working = { state: "working", stage: "forecasts", startedAt: now, deadline: now + 120_000, error: null, notes: [] };
    await openPage(page, { arcade: { model: null, run: working, lastRun: ARCADE_AT } });
    await pill(page).click();
    await arcadeTab(page).click();
    await expect(dock(page).getByRole("status")).toContainText("Reading forecasts · 2 of 4");
    await expect(dock(page).locator(".sk").first()).toBeVisible();
    expect(await arcadeRuns(page)).toEqual([]); // one run at a time

    // The engine was stopped: its deadline passed with no answer.
    await page.evaluate((run) => (window as unknown as { __sfx: { setArcade: (v: unknown) => void } }).__sfx.setArcade({ model: null, run, lastRun: 0 }), { ...working, deadline: Date.now() - 60_000 });
    await expect(dock(page)).toContainText("Calculation stopped");
    await dock(page).getByRole("button", { name: "Retry" }).click();
    expect(await arcadeRuns(page)).toEqual([expect.objectContaining({ force: true })]);
  });

  test("Arcade: a failed run keeps the last plan, greyed with its time, and names what failed", async ({ page }) => {
    const failed = { state: "failed", stage: "board", startedAt: ARCADE_AT, deadline: ARCADE_AT, error: { stage: "board", text: "Couldn't read your cards from Sorare (429).", at: ARCADE_AT }, notes: [] };
    await openPage(page, { arcade: { model: { ...ARCADE_MODEL, change: null }, run: failed, lastRun: ARCADE_AT } });
    await pill(page).click();
    await arcadeTab(page).click();
    await expect(dock(page)).toContainText("Couldn't read your cards from Sorare (429).");
    await expect(dock(page)).toContainText(/Showing the plan from (Today|\w{3}) \d\d:\d\d\./);
    await expect(dock(page).locator(".arc.stale")).toHaveCount(1);
    await expect(dock(page).getByRole("button", { name: "Work the plan out again" })).toHaveText("Retry");
  });

  test("Arcade: an entered lineup with a benched card turns the closed tag red and is named in the panel", async ({ page }) => {
    const model = { ...ARCADE_MODEL, change: null, alerts: [{ step: 3, names: ["Isco"], kickoff: kick(1) }] };
    await openPage(page, { arcade: { model, run: done, lastRun: ARCADE_AT } });
    await expect(pill(page).locator(".flag.red")).toHaveCount(1);
    await pill(page).click();
    await arcadeTab(page).click();
    await expect(dock(page).getByRole("alert")).toContainText("Your step 3 lineup: Isco is not starting");
  });

  test("Arcade: Sorare's numbers only, a rough lineup and an unread game are each said, never hidden", async ({ page }) => {
    const model = { ...ARCADE_MODEL, change: null, state: "rough", sofix: false, best: [],
      lineupsOut: { announced: [], waiting: [], unread: ["Betis–Celta"], checkedAt: ARCADE_AT, limited: true, retryAt: ARCADE_AT + 300_000, outdated: false } };
    const notes = ["The full climb took too long: this is the best lineup for the step on its own"];
    await openPage(page, { arcade: { model, run: { ...done, notes }, lastRun: ARCADE_AT } });
    await pill(page).click();
    await arcadeTab(page).click();
    await expect(dock(page)).toContainText("Sorare's numbers only");
    await expect(dock(page)).toContainText("Rough · best for step 3");
    await expect(dock(page)).toContainText(/Betis–Celta · couldn't read \(Sorare busy\) · retry \d\d:\d\d/);
    await expect(dock(page)).toContainText(notes[0]!);
  });

  test("Arcade: opening the tab with no plan, or one older than ten minutes, works it out; with no engine it says so", async ({ page }) => {
    await openPage(page, { arcade: { model: { ...ARCADE_MODEL, at: ARCADE_AT - 11 * 60_000 }, run: done, lastRun: 0 } });
    await pill(page).click();
    await arcadeTab(page).click();
    await expect.poll(async () => (await arcadeRuns(page)).length).toBe(1);
    const missing = { state: "failed", stage: "board", startedAt: ARCADE_AT, deadline: ARCADE_AT, error: { stage: "board", text: "The calculation engine is missing: run node extension/scripts/configure.mjs, then Sofix reloads itself.", at: ARCADE_AT }, notes: [] };
    await page.evaluate((run) => (window as unknown as { __sfx: { setArcade: (v: unknown) => void } }).__sfx.setArcade({ model: null, run, lastRun: 0 }), missing);
    await expect(dock(page)).toContainText("The calculation engine is missing");
    await expect(dock(page).getByRole("button", { name: "Retry" })).toBeVisible();
  });
});
