/**
 * The Sorare gameweek the app shows: types for the payload the job publishes (`read_models` key `sorare`,
 * built by backend/app/sorare/publish.py) and the small pure helpers the Play page and the home tiles share.
 *
 * Everything here is display logic. Nothing is computed twice: the plans, the chances and the reasons a
 * competition can't be entered all come from the job.
 */
import type { Shape } from "./playerSheet";
import type { Bucket } from "./types";

export const SORARE_TAG = "sorare";

export type Group = "In-season" | "Classic" | "Room";

export type Fixture = {
  team?: string | null;
  teamCrest?: string | null;
  opponent: string | null;
  opponentCrest: string | null;
  venue: "H" | "A" | null;
  kickoff: string | null;
  games: number;
};

export type PlayCard = {
  slug: string;
  name: string;
  pos: "GK" | "DEF" | "MID" | "FWD";
  rarity: string;
  inSeason: boolean;
  level: number;
  pic: string;
  avatar: string;
  club: string | null;
  crest: string | null;
  mult: number;
  p: number;
  mu: number;
  x: number;
  average: number;
  actual: number | null;
  fixture: Fixture | null;
  slot?: string;
  captain?: boolean;
  subbedBy?: string | null;
  cameIn?: boolean;
  /** His sorare player slug (the card's own is `slug`). */
  player?: string;
  /** His chance of starting his first game, whose number it is, and what Futbol Fantasy says is wrong with him (plans/futbolfantasy.md). */
  pStart?: number;
  startSource?: StartSource;
  ffKind?: "out" | "doubt" | "suspended";
  /** Whose number `mu` stands on (Sofix's game model, Sorare's projection or his last five), Sorare's own number, and his score if he starts and if he comes on. */
  by?: ScoreSource;
  sorare?: number;
  start?: number;
  on?: number;
  /** His expected decisive actions in his better game of the week (the lineup's xD is its starters' added up). */
  xd?: number;
  /** A European board unchecked for six hours: his number is Sorare's or his average until it is (B7). */
  waiting?: "board";
  /** Where he plays ("RB", "DM"; backend roles.py): Futbol Fantasy's predicted eleven for his first game, else his usual role. */
  role?: string;
};

/** Whose expected score a number is: Sofix's game model, Sorare's projection, or his last five games. */
export type ScoreSource = "sofix" | "sorare" | "form";
export const SCORE_SOURCE_NAME: Record<ScoreSource, string> = {
  sofix: "Sofix's xScore",
  sorare: "Sorare's projection",
  form: "his last five games",
};

/** The essence a competition pays, by its league (the owner, 6 Oct 2026). */
export const ESSENCE_NAME: Record<string, string> = { laliga: "LaLiga", champion: "Champion", all_star: "All Star" };
export const DEFAULT_ESSENCE_ORDER = ["laliga", "champion", "all_star"] as const;
export const essenceName = (kind: string | undefined): string =>
  kind ? (ESSENCE_NAME[kind] ?? kind.split("_").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ")) : "";

/**
 * The one score a card shows, the same as every other page (decision 1, 3 Oct): his score if he starts, or if he comes on when he
 * is under 40% to start; older payloads fall back to his score if he plays.
 */
export function cardScore(card: Pick<PlayCard, "pStart" | "start" | "on" | "mu">): { value: number; words: string } {
  if (card.pStart !== undefined && card.pStart < 0.4 && card.on !== undefined) return { value: Math.round(card.on), words: "if he comes on" };
  if (card.start !== undefined) return { value: Math.round(card.start), words: "if he starts" };
  return { value: Math.round(card.mu), words: "if he plays" };
}

export type Tier = {
  lo?: number;
  hi?: number;
  label?: string;
  cash?: number;
  essence?: number;
  card?: boolean;
  /** XP only: shown apart, never counted as being paid. */
  xp?: number;
  /** The score that reached this level in the week the chances come from; absent on Rooms and older payloads. */
  need?: number | null;
  /** The chance of ending on exactly this level. */
  p: number;
};

export type Lineup = {
  comp: string;
  key: string;
  /** The leaderboard this lineup enters: Sorare is asked by slug and entered by id. Only Apply uses them. */
  board: string;
  boardId: string;
  group: Group;
  fee: number;
  rarity: string;
  size: number;
  subSlots: number;
  minInSeason: number;
  cap: number | null;
  captainBonus: number;
  /** The two lineup bonuses as Sorare sets them here: [most cards from one club, bonus] and [cap on the averages, bonus]; absent on older payloads. */
  clubBonus?: [number, number] | null;
  averageBonus?: [number, number] | null;
  /** A card's bonuses here (in-season, per level, per rarity), to price a card the plan did not pick for this board; absent on older payloads. */
  bonuses?: { season: number; grade: number; scarcity: Record<string, number> };
  entries: number;
  x: number;
  lo: number;
  hi: number;
  /** The starters expected to bring a decisive action; null when a starter's game is not worked out, absent on older payloads. */
  xd?: number | null;
  pReturn: number;
  /** The chance of ending on a level that pays cash, essence, or XP only; the essence it pays (absent on older payloads). */
  pCash?: number;
  pEss?: number;
  pXp?: number;
  kind?: string;
  eEss: number;
  eCash: number;
  pCard: number;
  need: number | null;
  needFrom: string;
  /** The competition is one Sorare has not opened yet (see `Option`): there is nothing to enter. */
  expected?: boolean;
  expectedFrom?: string;
  tiers: Tier[];
  starters: PlayCard[];
  subs: PlayCard[];
  average: number;
  /** What it is expected to win, in essence, $1 counted as 300 (the owner, 20 Oct 2026); absent on older payloads. */
  worth?: number;
  /** A Pro lineup: the step it plays for, the Rare prize boost, and its chance of each target still ahead on the board. */
  pro?: { level: number; target: number; boost: number; allStart?: number; from?: string | null; to?: string | null; ladder: { level: number; target: number; cash: number; essence: number; p: number }[] };
  /** For each starter, the players of yours who could take his slot in this competition on Sorare, best first (the job checks its rules:
   * competition, rarity, in-season cards, cap, Pro's hour). Absent on plans made before 20 Oct 2026 and on played weeks. */
  alts?: string[][];
  /** The same starters in the other mode (Pro against the league's Arena). */
  versus?: { comp: string; pReturn: number; eEss: number; eCash: number; worth: number };
  actual?: {
    total: number;
    cash: number;
    essence: number;
    card: boolean;
    xp?: number;
    need: number | null;
    bonusLost: boolean;
    cameIn: { sub: string; for: string }[];
  };
};

export type Plan = {
  rank: number;
  essence: number;
  cash: number;
  /** What it wins on average, each essence at the share of its leagues the owner plays and $1 as 300: what plans are ranked on. */
  value?: number;
  /** The strategy that built it, when it won the week's contest. */
  strategy?: string;
  /** Essence spent entering Rooms: a cost, never taken off a result. */
  fees?: number;
  pAny: number;
  /** From one simulation of the whole plan: the chance of any cash, essence, card or XP only, paid by each essence kind, and the most likely winnings. */
  pCash?: number;
  pEss?: number;
  pCard?: number;
  pXp?: number;
  byKind?: Record<string, number>;
  likely?: { essence: number; cash: number; cards: number; p: number };
  rewards: number;
  cardsUsed: number;
  cardsAvailable: number;
  lineups: Lineup[];
  actual?: { essence: number; cash: number; cards: number; paid: number; inRange: number };
  /** The best lineups the planner finds for a finished week once it knows every score. Its numbers are what happened. */
  hindsight?: boolean;
};

export type Option = {
  name: string;
  key: string;
  group: Group;
  rarity: string;
  fee: number;
  kind?: string;
  size: number;
  subs: number;
  cap: number | null;
  max: number;
  entries: number;
  tiers: { lo: number; hi: number; cash: number; essence: number; card: boolean }[];
  /** Sorare has not opened it: copied from the finished gameweek named in `expectedFrom`, and it cannot be entered. */
  expected?: boolean;
  expectedFrom?: string;
};

export type Blocked = { name: string; rarity: string; group: Group; why: string; expected?: boolean };
export type AlsoOpen = { name: string; group: Group; fee: number; eEss: number; eCash?: number; pReturn: number; x: number };

/**
 * Sorare's own odds for the side the player is on, as the job published them: fractions (0.56 = 56%), and the
 * board's difficulty formula and label for that side and venue. Absent while Sorare has not priced the game.
 */
export type GameOdds = {
  win: number;
  draw: number;
  loss: number;
  /** The chance behind Sorare's clean-sheet price (its margin is in it). Null when Sorare gave no usable price. */
  cleanSheet: number | null;
  /** The goals each side's clean-sheet price implies (his side's, then the other's); null when a price is missing or older payload. */
  goalsFor?: number | null;
  goalsAgainst?: number | null;
  difficulty: number;
  label: string;
  bucket: Bucket;
  source: "sorare";
};

export type PlayerGame = XsVersions & {
  /** Imported mission game without a forecast; the card stays selectable without a fabricated play chance. */
  availabilityKnown?: boolean;
  id?: string;
  kickoff: string;
  competition: string;
  /** The side the player represents in this fixture; it can be a national team rather than his club. */
  team?: string | null;
  teamCrest?: string | null;
  opponent: string;
  opponentCrest: string | null;
  /** The opponent's three letters and colour, for a crest Sorare does not have (payloads from 3 Nov 2026). */
  opponentCode?: string | null;
  opponentColor?: string | null;
  /** Sorare's slugs of both sides: how a European game is found on its board, which names clubs the UEFA way. */
  teamSlug?: string | null;
  opponentSlug?: string | null;
  venue: "H" | "A";
  odds?: GameOdds;
  /** This game on its own (payloads from 3 Nov 2026): what he is expected to score in it and if he starts it. A Pro or Arcade card plays one game. */
  x?: number;
  start?: number;
  /**
   * His chance of starting this game and of coming on in it, once Futbol Fantasy speaks about one of his games
   * (plans/futbolfantasy.md): every game of such a player carries them, each with the source of its number. Absent
   * for a player it says nothing about, whose one chance for the week (`PlayingPlayer.pStart`) stands.
   */
  pStart?: number;
  pOn?: number;
  startSource?: StartSource;
  /** When Futbol Fantasy's number was read (ISO), what its page says of him, its match page, his id there, and when that team's lineup last changed. */
  startAt?: string;
  /** Futbol Fantasy's own start chance, shown on the page while `pStart` holds it corrected from the record (start_fixes.py). */
  ffSaid?: number;
  ffStatus?: FfStatus;
  ffMatch?: { id: number; url: string };
  ffPlayer?: string;
  ffChanged?: string;
  /** Where Futbol Fantasy's predicted eleven puts him in this game ("RB"; backend roles.py). */
  ffRole?: string;
};

/** Whose number a start chance is: Futbol Fantasy's expected lineup, else Sorare's own odds, else the app's from his form. */
export type StartSource = "futbolfantasy" | "sorare" | "sofix";

/** The three sources of a start chance, in the order the app trusts them: two letters each, as everywhere on screen. */
export const SOURCE_SHORT: Record<StartSource, string> = { futbolfantasy: "FF", sorare: "SO", sofix: "SF" };
export const SOURCE_NAME: Record<StartSource, string> = {
  futbolfantasy: "Futbol Fantasy's expected lineup",
  sorare: "Sorare's starter odds",
  sofix: "Sofix's estimate from his form",
};

/**
 * What a lineup card says about his chance of starting: the percentage, whose it is and a sentence for the tooltip. Null for a
 * card from a payload that does not carry it (older ones say "plays" instead).
 */
export function startChance(
  card: Pick<PlayCard, "pStart" | "startSource" | "ffKind">,
): { percent: number; source: StartSource; title: string } | null {
  if (card.pStart === undefined || !card.startSource) return null;
  const percent = Math.round(card.pStart * 100);
  const why = card.ffKind ? ` · ${card.ffKind === "out" ? "injured" : card.ffKind === "suspended" ? "suspended" : "doubt"}` : "";
  return { percent, source: card.startSource, title: `${percent}% to start · ${SOURCE_SHORT[card.startSource]}: ${SOURCE_NAME[card.startSource]}${why}` };
}

export type FfStatus = {
  kind?: "out" | "doubt" | "available" | "suspended";
  cause?: string;
  since?: string;
  note?: string;
  international?: boolean;
  yellows?: number;
};

export type PlayingPlayer = {
  availabilityKnown?: boolean;
  /** Where he plays ("RB"; backend roles.py): Futbol Fantasy's predicted eleven for his first game, else his usual role. */
  role?: string;
  /** His Sorare slug. Payloads published before the overlay do not carry it, so it may be absent. */
  player?: string;
  name: string;
  pos: "GK" | "DEF" | "MID" | "FWD";
  avatar: string;
  /** The art of one of your cards for him, and his club's badge: the board draws these when LaLiga is away. */
  pic: string;
  crest: string | null;
  rarity: string;
  club: string | null;
  inSeason: boolean;
  cards: number;
  /** His chance of playing, what he is expected to score, and the average every cap counts. */
  p: number;
  x: number;
  average: number;
  /** His score if he plays and its spread, which the builder's team gauge simulates as the planner does; sd absent means 17.6. */
  mu?: number;
  sd?: number;
  /**
   * His score if he starts and if he does not, and the chance of each (plans/overlay.md, O9). For the overlay:
   * the plans keep using `x`. Payloads published before O9 do not carry them.
   */
  start?: number;
  bench?: number;
  /** His score if he comes on from the bench (plans/xscore.md, P7); payloads published before it do not carry it. */
  on?: number;
  /** Whose number his expected score stands on, and Sorare's own projection for his first game. */
  by?: ScoreSource;
  waiting?: "board";
  sorare?: number;
  pStart?: number;
  pOn?: number;
  /** Whose number `pStart` is, and what each of the three says of his first game (Futbol Fantasy's only when it has one). */
  startSource?: StartSource;
  sources?: Partial<Record<StartSource, number>>;
  /** Of the games he does not start, how often he still plays: what the extension splits a changed start chance with. */
  benchedOn?: number;
  benchRecord?: BenchRecord;
  /** The picture behind his score if he starts, and if he comes on (plans/xscore.md, X5a): the chance of a decisive action, the score with and without one, where he lands 8 times in 10, what moves it. */
  shape?: Shape;
  onShape?: Shape;
  /** His expected decisive actions in his better game of the week: from the game when Sofix works it out, else from his own record of starts. */
  xd?: number;
  /**
   * His xG in one game he starts, for an average game of his side, from Understat's season so far (plans/overlay.md, O11):
   * non-penalty and penalty parts, and his team's own average xG per game to scale the game by. Only a midfielder or
   * forward Understat could name has it.
   */
  xg?: { np: number; pen: number; team: number | null };
  games: PlayerGame[];
};

export type GameweekPlan = {
  gameweek: { id: string; slug: string; number: number; name: string; start: string; end: string; lock: string };
  /** Pre-lock forecast time on a frozen plan; absent on the current optimizer payload. */
  builtAt?: string;
  state: "ready" | "waiting" | "none";
  played: boolean;
  projectionsAt: string | null;
  source: "sorare" | "form";
  playing: { cards: number; players: PlayingPlayer[] };
  playable: Option[];
  /** Each leaderboard's leagues (payloads from 3 Nov 2026), so a page about one shows the game that counts there. */
  boards?: Record<string, string[]>;
  /** The Pro leaderboards among them: a card there plays one game, so its number is that game's. */
  perGame?: string[];
  blocked: Blocked[];
  notWorth: AlsoOpen[];
  plans: Plan[];
  /** The week's strategy contest: Sofix's best plan and each contender's, priced on Sofix's numbers, best first. The first leads `plans`. */
  contest?: { key: string; label: string; value: number }[];
  /** A finished week only: the best lineups in hindsight, priced by what really paid (Rooms left out). */
  hindsight?: Plan;
  /** The gameweek being planned only, and only once Futbol Fantasy has told the job something about a player of the owner's. */
  teamNews?: TeamNews;
  /**
   * Only for a LaLiga round Sorare has not opened a gameweek for: an early plan from the calendar and form, with the
   * competitions of the gameweek named in `basedOn`. Nothing in it can be entered.
   */
  projected?: { round: number; basedOn: string; expected?: boolean };
  /** A week not yet played, one per Pro board Sofix can fill: its groups of games starting within an hour, the best first (`pro.windows`). */
  pro?: ProBoard[];
};

export type ProStep = { level: number; target: number; cash: number; essence: number };
export type ProWindow = {
  from: string;
  to: string;
  /** The best five's expected score if they all start, and the Rare prize boost. */
  x: number;
  boost: number;
  /** The chance all five start; each step's chance if they do, and if he enters the best five who do start once the teamsheets are out. */
  allStart: number;
  ifStart: number[];
  wait: number[];
  starters: PlayCard[];
};
export type ProBoard = { comp: string; key: string; steps: ProStep[]; windows: ProWindow[] };

/** The game a team-news row is about, as the plan has it. */
export type NewsGame = { id: string; kickoff: string; team: string | null; opponent: string; venue: "H" | "A" | null };
export type NewsPlayer = { player: string; name: string; pos: "GK" | "DEF" | "MID" | "FWD"; rarity: string; pic: string };
export type NewsRisk = NewsPlayer & { comp: string; captain: boolean; game: NewsGame; p: number; kind: FfStatus["kind"] | null };
export type NewsMove = NewsPlayer & { from: number; to: number; kind: FfStatus["kind"] | null; game: NewsGame };

/**
 * What the Home says about the players' chances of starting (backend/app/sorare/ff_news.py): the players of the week split by
 * how likely Futbol Fantasy makes them, the first plan's starters it puts under 70%, and what moved since a reading about a day old.
 */
export type TeamNews = {
  /** When the newest of its numbers was read. */
  readAt: string | null;
  /** Players with a number from Futbol Fantasy, and how many more have a game this week without one. */
  players: number;
  without: number;
  split: { likely: number; doubtful: number; unlikely: number; out: number };
  atRisk: { total: number; players: NewsRisk[] };
  /** Null until a reading a day old exists to compare with. */
  moved: { since: string; total: number; players: NewsMove[] } | null;
};

/** What the main page says about an early plan: enough for the week picker. The week itself is read apart. */
export type ProjectedHead = { round: number; id: string; from: string; to: string; cards: number; plans: number; expected?: boolean };

export type TimelineWeek = {
  id: string;
  slug: string;
  number: number;
  start: string;
  end: string;
  lock: string;
  status: "done" | "live" | "next" | "later";
  playing?: number;
  won?: number;
  /** The job kept this finished week whole, apart from the page (`loadSorareWeek`). `playing` and `won` are its headline. */
  kept?: boolean;
};

/** How the payload came to be: who built it, when the cloud last managed it, and what the record holds. */
export type Status = {
  builtAt: string;
  where: "cloud" | "pc";
  lastCloudAt: string | null;
  moved: number;
  kept: { gameweeks: number; rows: number; projections: number; scored: number };
};

/** A player's average over a window of games (Sorare's L5 / L10 / L40), and how often he started them. */
export type CardScore = {
  window: "L5" | "L10" | "L40";
  /** The average Sorare score over the window, or null when there aren't enough games. */
  score: number | null;
  /** The share of the window's games he started, 0–100, or null when unknown. */
  started: number | null;
};

/** One card in the owner's collection, as the My cards page (S5) draws it. */
export type CollectionCard = {
  slug: string;
  player: string;
  name: string;
  pos: "GK" | "DEF" | "MID" | "FWD";
  rarity: string;
  inSeason: boolean;
  level: number;
  average: number;
  club: string | null;
  pic: string;
  /** L5 / L10 / L40 hexagon scores with %started. Falls back to `average` (L10) when absent. */
  scores?: CardScore[];
  /** The player's Sorare star tier, 0–5 (the "Icon" row shows 5). Null when the job hasn't got it yet. */
  stars?: number | null;
  /** The Prices page's (absent on older payloads): what you paid in euros (null when you did not buy it), its worth now (the cheapest copy
   * listed, `listed`; else Sorare's estimate), since when it is yours. */
  paid?: number | null;
  value?: number | null;
  listed?: boolean;
  since?: string | null;
};

/** One indexed player, as the Players page draws him, including players you do not own. */
/**
 * His last ten finished games (any competition), for the overlay's "comes on" side (plans/overlay-v2.md 1.6): started, came on,
 * unused, his average minutes when on, and each game oldest first: `games` is one letter a game (S, O or U), `mins` its minutes.
 */
export type BenchRecord = { started: number; on: number; unused: number; minsOn: number | null; games: string; mins: number[] };

export type MarketPlayer = {
  /** Where he plays ("RB"; backend roles.py): Futbol Fantasy's predicted eleven for his first game, else his usual role. */
  role?: string;
  by?: "sofix" | "sorare" | "form";
  waiting?: "board";
  slug: string;
  name: string;
  pos: "GK" | "DEF" | "MID" | "FWD" | "UNK";
  club: string | null;
  crest: string | null;
  average: number | null;
  projection: number | null;
  /** His lowest price: the cheapest in-season Limited card of him listed; with none listed Sorare's market value (`est`), or null. */
  eur: number | null;
  est?: boolean;
  pic: string;
  /**
   * The gameweek being planned, worked out the same way as for your cards (absent when he has no game in it, and on older payloads):
   * his chance of playing and of starting (with whose number it is), his score if he plays and if he starts, his xScore and his first game.
   */
  p?: number;
  pStart?: number;
  startSource?: StartSource;
  ffKind?: "out" | "doubt" | "suspended";
  /** Every source's chance of starting, and his Futbol Fantasy match and id when they are linked (payload 8 on). */
  sources?: Partial<Record<StartSource, number>>;
  ffMatch?: { id: number; url: string };
  ffPlayer?: string;
  mu?: number;
  /** Conditional decisive probability for the first fixture. */
  decisive?: number;
  /** Expected decisive contribution in the first fixture, including starter and substitute chances. */
  xd?: number;
  start?: number;
  x?: number;
  fixture?: MarketFixture;
  /** His first game of the week after, when there is one (payloads from 3 Nov 2026): what the sorare.com overlay draws for it. */
  next?: { p: number; pStart?: number; startSource?: StartSource; start?: number; x: number; fixture: MarketFixture };
  benchRecord?: BenchRecord;
  /** His first game of the week being played still ahead when the refresh ran, from that week's frozen record (plans/overlay-v2.md 1.7.3). */
  now?: {
    p: number; pStart?: number; startSource?: StartSource; start?: number; x: number; fixture: MarketFixture;
    /** v2's and v0's number if he starts, from the same record (payloads from 17 Nov 2026, plans/xscore-versions.md). */
    startPoint?: number; startPrev?: number;
    /** For a game Futbol Fantasy spoke about (payloads from 9 Nov 2026): every source's start % and his FF match, for the live read. */
    sources?: Partial<Record<StartSource, number>>; ffMatch?: { id: number; url: string }; ffPlayer?: string;
  };
};

/**
 * A game in the other xS versions the switch offers (payloads from 17 Nov 2026, plans/xscore-versions.md): v2's most likely
 * score and v0's, if he starts and if he comes on, and the decisive scenario, his chance of a positive decisive action and
 * his whole score if it comes. Absent for a game Sofix v1 did not work out; `decIf` absent when the chance is none.
 */
export type XsVersions = {
  modelVersion?: string;
  startPoint?: number;
  subPoint?: number;
  startPrev?: number;
  subPrev?: number;
  pDec?: number;
  decIf?: number;
  subPDec?: number;
  subDecIf?: number;
  /** Sofix v3 for a starter (payloads from 17 Nov 2026): v0's normal score, or its decisive one from a 75% chance; and v0's
   * decisive scenario while it has not switched. Absent without v0 on file. */
  startV3?: number;
  pDecPrev?: number;
  decPrevIf?: number;
  /** v3's whole model for adding lineups up (24 Nov 2026): [decisive chance, normal score, decisive score, their spreads]. */
  v3Shape?: [number, number, number, number, number];
};

export type MarketFixture = XsVersions & {
  id?: string;
  team?: string | null;
  teamCrest?: string | null;
  competition?: string;
  opponent: string | null;
  opponentCrest: string | null;
  opponentCode?: string | null;
  opponentColor?: string | null;
  teamSlug?: string | null;
  opponentSlug?: string | null;
  venue: "H" | "A" | null;
  kickoff: string | null;
  /** This game on its own, as on `PlayerGame` (payloads from 3 Nov 2026). */
  x?: number;
  start?: number;
};

export type Sorare = {
  generatedAt: string;
  user: string;
  status?: Status;
  timeline: TimelineWeek[];
  /** The LaLiga rounds Sorare has not opened, each with an early plan the job kept apart (`loadProjectedWeek`). */
  projected?: ProjectedHead[];
  /** Every gameweek the job planned, oldest first: the one it replayed, the one being planned, then the ones ahead. */
  weeks: GameweekPlan[];
  nextId: string;
  lastId: string | null;
  cards: {
    total: number;
    usable: number;
    excluded: { name: string; why: string; rarity: string }[];
    byRarity: Record<string, number>;
    byPosition: Record<string, Record<string, number>>;
    inSeason: number;
    rareGoalkeepers: number;
  };
  /** The whole collection, card by card (S5 My cards). Absent until the Sorare job publishes it. */
  collection?: CollectionCard[];
  /** LaLiga players priced right now (S5 Player search). Absent until the Sorare job publishes it. */
  market?: MarketPlayer[];
  /** The essence kinds the plans fill first, as the owner saved them (the default when absent). */
  essenceOrder?: string[];
  /** Sofix's plan against what happened over the audited weeks: paid lineups it expected (chances added up) and paid lineups there were. */
  trackRecord?: TrackRecord;
};

export type TrackRecord = { said: number; paid: number; judged: number; weeks: number; from: number; to: number };

/** Whose way of picking the plan shown follows: Sofix's own xScore, Sorare's projections, or one of the strategies (backend/app/sorare/strategies.py). */
export const LENSES = [
  { key: "keeper-defender", label: "Keeper with defender", title: "A defender of the keeper's own club: nothing, or win big" },
  { key: "club-stack", label: "3 from 1 club", title: "Three players of one club in each lineup" },
  { key: "ceiling", label: "Highest ceiling", title: "Each player at the top of his range, not the middle" },
  { key: "no-clash", label: "No clash", title: "No midfielder or forward plays against his own keeper" },
  { key: "scorers", label: "Likely scorers", title: "Players with the best chance of a goal or an assist count for more" },
  { key: "usual", label: "Usual score", title: "Each player at what he usually scores, with no goal or assist" },
  { key: "surest", label: "Surest starters", title: "Only players with at least a 90% chance of playing" },
  { key: "favourites", label: "Favourites only", title: "Only players whose side is the likeliest to win" },
] as const;
/** The three strategies that built a plan this week (the week's contest), or the first three before any contest was run. */
export const weekLenses = (contest: { key: string }[] | undefined) => {
  const keys = (contest ?? []).map((entry) => entry.key);
  return keys.length ? LENSES.filter((lens) => keys.includes(lens.key)) : LENSES.slice(0, 3);
};
export type PlanBy = "sofix" | "sorare" | (typeof LENSES)[number]["key"];
export const lensKey = (value: string | undefined): (typeof LENSES)[number]["key"] | null => LENSES.find((lens) => lens.key === value)?.key ?? null;

/** The week being planned again on Sorare's own projections (`read_models` key `sorare_alt:<slug>`). */
export type SorarePlans = {
  gameweek: { slug: string; number: number; lock: string };
  builtAt: string;
  /** Players with a Sorare projection, of those with a game: none means Sorare has not published yet. */
  projected: number;
  players: number;
  plans: Plan[];
};

const DAY = 86_400_000;
const HOUR = 3_600_000;

/** How long until a moment, as the head's one hero number: days and hours, or hours and minutes on the day. */
export function timeUntil(when: string, now: Date): { days: number; hours: number; minutes: number; past: boolean } {
  const left = new Date(when).getTime() - now.getTime();
  if (left <= 0) return { days: 0, hours: 0, minutes: 0, past: true };
  return {
    days: Math.floor(left / DAY),
    hours: Math.floor((left % DAY) / HOUR),
    minutes: Math.floor((left % HOUR) / 60_000),
    past: false,
  };
}

/** How long is left, in the words a chip uses: "2 d 7 h", "6 h" or "40 min". */
export function spanLabel(left: { days: number; hours: number; minutes: number }): string {
  return left.days ? `${left.days} d ${left.hours} h` : left.hours ? `${left.hours} h` : `${left.minutes} min`;
}

/** A percentage the way the board writes it: ">99%", "<1%", "43%". */
export function chanceLabel(p: number): string {
  if (p >= 0.995) return ">99%";
  if (p > 0 && p < 0.005) return "<1%";
  return `${Math.round(p * 100)}%`;
}

export function essenceLabel(amount: number): string {
  return `${amount < 0 ? "−" : ""}${Math.abs(Math.round(amount)).toLocaleString("en-GB")}`;
}

export function cashLabel(amount: number): string {
  return amount >= 10 || Number.isInteger(amount) ? `$${Math.round(amount)}` : `$${amount.toFixed(2)}`;
}

/** "5 + 2 subs · 4 in-season" · "7 + 2 subs" · "Room of 10 · cap 260" */
export function formatOf(lineup: Pick<Lineup, "group" | "size" | "subSlots" | "minInSeason" | "cap">): string {
  if (lineup.group === "Room") return `Room of 10${lineup.cap ? ` · cap ${lineup.cap}` : " · no cap"}`;
  const subs = lineup.subSlots ? ` + ${lineup.subSlots} subs` : "";
  const inSeason = lineup.minInSeason ? ` · ${lineup.minInSeason} in-season` : "";
  return `${lineup.size}${subs}${inSeason}`;
}

/** Who gets paid in this competition, in a few words. */
export function paysNote(lineup: Lineup): string {
  if (lineup.group === "Room") return `Top 3 of 10 · ${lineup.fee} to enter`;
  if (lineup.pro) return `Reach ${lineup.pro.target} to clear step ${lineup.pro.level}`;
  const last = paidTiers(lineup).at(-1);
  if (!last?.hi) return "Rewards by rank";
  const entries = lineup.entries ? ` of ≈${lineup.entries.toLocaleString("en-GB")}` : "";
  return `Top ${last.hi.toLocaleString("en-GB")}${entries} pays`;
}

/** Where the numbers sit on a lineup's range bar: bad week, good week, the score that pays, what it scored. */
export function rangeScale(lineup: Lineup, after: boolean): { at: (value: number) => number; from: number; to: number } {
  const marks = [lineup.lo, lineup.hi, lineup.need ?? lineup.lo];
  if (after && lineup.actual) marks.push(lineup.actual.total, lineup.actual.need ?? lineup.actual.total);
  const from = Math.min(...marks) - 20;
  const to = Math.max(...marks) + 20;
  return { from, to, at: (value: number) => ((value - from) / (to - from)) * 100 };
}

/** How many of a plan's lineups landed inside the range it was given. */
export function insideRange(plan: Plan): number {
  return plan.lineups.filter((lineup) => lineup.actual && lineup.actual.total >= lineup.lo && lineup.actual.total <= lineup.hi).length;
}

/** The cards of a plan, split by the kind of competition they went to, plus the ones left at home. */
export function allocation(plan: Plan): { group: Group | "Unused"; cards: number }[] {
  const order: (Group | "Unused")[] = ["In-season", "Classic", "Room"];
  const counts = new Map<Group | "Unused", number>();
  for (const lineup of plan.lineups) {
    const used = lineup.starters.length + lineup.subs.length;
    counts.set(lineup.group, (counts.get(lineup.group) ?? 0) + used);
  }
  const rows = order.filter((group) => counts.has(group)).map((group) => ({ group, cards: counts.get(group) as number }));
  const unused = plan.cardsAvailable - plan.cardsUsed;
  return unused > 0 ? [...rows, { group: "Unused" as const, cards: unused }] : rows;
}

/** What the gameweek is waiting for, in the owner's words, or null when its plans are ready. */
export function waitingFor(gw: GameweekPlan, now: Date): string | null {
  if (gw.state === "ready") return null;
  if (gw.state === "none") return "None of your cards play this gameweek.";
  if (gw.projectionsAt && new Date(gw.projectionsAt) > now) return "Sorare publishes its projections for these games first.";
  return "The chances need a gameweek like this one that has already been played.";
}

/** A lineup's paid levels, best first. A reward is all or nothing: Sorare pays a lineup one of them, whole, or nothing. */
export const paidTiers = (lineup: Pick<Lineup, "tiers">): Tier[] => lineup.tiers.filter((tier) => tier.cash || tier.essence || tier.card);

/**
 * The reward chips a lineup shows: before the games, what its first level pays and the score that reached it ("250 at 320+"),
 * whose chance is the lineup's reward chance; after them, what it actually won.
 */
export function rewardChips(lineup: Lineup, after: boolean): { kind: "essence" | "cash" | "card" | "none"; label: string; won?: boolean }[] {
  if (after && lineup.actual) {
    const { cash, essence, card } = lineup.actual;
    if (cash) return [{ kind: "cash", label: cashLabel(cash), won: true }];
    if (essence > 0) return [{ kind: "essence", label: essenceLabel(essence), won: true }];
    if (card) return [{ kind: "card", label: "Card", won: true }];
    return [{ kind: "none", label: "No reward" }];
  }
  const first = paidTiers(lineup).at(-1);
  if (!first) return [{ kind: "none", label: "No reward" }];
  const chips: { kind: "essence" | "cash" | "card"; label: string }[] = [];
  if (first.cash) chips.push({ kind: "cash", label: cashLabel(first.cash) });
  if (first.essence) chips.push({ kind: "essence", label: essenceLabel(first.essence) });
  if (first.card) chips.push({ kind: "card", label: "Card" });
  const last = chips[chips.length - 1]!;
  if (lineup.need && lineup.group !== "Room") last.label += ` at ${lineup.need}+`;
  return chips;
}

/** What a plan can end the week with: essence won, cash, cards, and the chance of exactly that. Entry fees are a cost, shown apart. */
export type Result = { essence: number; cash: number; cards: number; p: number };

/**
 * The plan's single most likely result for the week. Each lineup is paid one of its levels whole, or nothing (a Room's fee
 * is paid either way); lineups are taken as independent, as the chance of any reward is. Often "nothing" even when some
 * reward is likely, because the ways of winning are split over many amounts.
 */
export function likelyResult(plan: Pick<Plan, "lineups" | "likely">): Result {
  if (plan.likely) return { essence: plan.likely.essence, cash: plan.likely.cash, cards: plan.likely.cards, p: plan.likely.p };
  let results = new Map<string, Result>([["0|0|0", { essence: 0, cash: 0, cards: 0, p: 1 }]]);
  for (const lineup of plan.lineups) {
    const levels = paidTiers(lineup);
    const none = Math.max(0, 1 - levels.reduce((sum, tier) => sum + tier.p, 0));
    const outcomes = [
      ...levels.map((tier) => ({ essence: tier.essence ?? 0, cash: tier.cash ?? 0, cards: tier.card ? 1 : 0, p: tier.p })),
      { essence: 0, cash: 0, cards: 0, p: none },
    ];
    const next = new Map<string, Result>();
    for (const so of results.values()) {
      for (const add of outcomes) {
        const result = {
          essence: so.essence + add.essence, // winnings only: a Room's fee is a cost, shown apart (the owner, 6 Oct 2026)
          cash: Math.round((so.cash + add.cash) * 100) / 100,
          cards: so.cards + add.cards,
          p: so.p * add.p,
        };
        const key = `${result.essence}|${result.cash}|${result.cards}`;
        const seen = next.get(key);
        next.set(key, seen ? { ...seen, p: seen.p + result.p } : result);
      }
    }
    // ponytail: results a hundred thousand times rarer than the likeliest are dropped so a big plan stays quick; they could
    // only overtake it by merging by the thousand, which plans of a handful of lineups never do.
    const top = Math.max(...[...next.values()].map((result) => result.p));
    results = new Map([...next].filter(([, result]) => result.p >= top * 1e-5));
  }
  return [...results.values()].reduce((best, result) => (result.p > best.p ? result : best));
}

/** A result in words: "nothing", "250 essence", "$2 + 250 essence", "a card". */
export function resultLabel(result: Pick<Result, "essence" | "cash" | "cards">): string {
  const parts = [
    result.cash ? cashLabel(result.cash) : "",
    result.essence ? `${essenceLabel(result.essence)} essence` : "",
    result.cards ? (result.cards === 1 ? "a card" : `${result.cards} cards`) : "",
  ].filter(Boolean);
  return parts.length ? parts.join(" + ") : "nothing";
}

/** The gameweek a page opens on: the one being planned. */
export function defaultWeek(data: Sorare): string {
  return data.nextId;
}

/** The gameweek being planned. Every payload has one, so this never has to be guarded. */
export function nextWeek(data: Sorare): GameweekPlan {
  return weekPlan(data, data.nextId) ?? data.weeks[0]!;
}

/** The last gameweek that was played, when the payload still carries its replay. */
export function lastWeek(data: Sorare): GameweekPlan | null {
  return data.lastId ? weekPlan(data, data.lastId) : null;
}

/** The lineups of a plan Sorare lists, which are the ones that can be entered: an expected competition has nothing to enter yet. */
/** Lineups Apply can enter: not a competition Sorare has yet to open, and not Pro, which is entered on Sorare's own Pro board. */
/** A Pro lineup can be entered or changed on Sorare until its first player kicks off (Sorare's "Anytime Entry"). */
export const proOpen = (lineup: Lineup, now: Date): boolean =>
  lineup.pro != null && !(lineup.starters ?? []).some((card) => card.fixture?.kickoff && Date.parse(card.fixture.kickoff) <= now.getTime());
export const enterable = (lineups: Lineup[]): Lineup[] => lineups.filter((lineup) => !lineup.expected && !lineup.pro);

/** "Step 1 · needs 360 · $5": the step a Pro lineup plays for and its prize. */
export function proStep(pro: NonNullable<Lineup["pro"]>): string {
  const prize = pro.ladder[0];
  const pays = prize ? [prize.cash ? cashLabel(prize.cash * pro.boost) : "", prize.essence ? `${essenceLabel(prize.essence * pro.boost)} essence` : ""].filter(Boolean).join(" + ") : "";
  return `Step ${pro.level} · needs ${pro.target}${pays ? ` · ${pays}` : ""}`;
}

/** The gameweek being played right now: its games are on, so it is not yet the last one and its scores are still coming in. */
export function scoringWeek(data: Sorare): TimelineWeek | null {
  return data.timeline.find((week) => week.status === "live") ?? null;
}

/** What the Last gameweek tile says beside the week it compares: that another one is still being scored, when one is. */
export function lastMeta(week: GameweekPlan, scoring: { number: number } | null): string {
  return scoring ? `Sorare GW${week.gameweek.number} · GW${scoring.number} still scoring` : `Sorare GW${week.gameweek.number} · predicted vs actual`;
}

export function weekPlan(data: Sorare, id: string): GameweekPlan | null {
  return data.weeks.find((week) => week.gameweek.id === id) ?? null;
}

/**
 * The plans a page offers for a week: Sofix's own, and once the games are over and you look at what happened, the best
 * lineups in hindsight after them. Before the lock, what it could have been is not the question.
 */
export function plansOf(week: GameweekPlan, after: boolean): Plan[] {
  return after && week.played && week.hindsight ? [...week.plans, week.hindsight] : week.plans;
}

/** Expected essence rewards decide the best plan; equal totals preserve the published order. */
export function bestPlan(plans: Plan[]): Plan | null {
  return plans.reduce<Plan | null>((best, plan) => !best || plan.essence > best.essence ? plan : best, null);
}

/** The chances a plan or lineup is shown with, apart: cash, essence, a card, XP only. Null where the payload predates them. */
export function rewardSplit(item: { pCash?: number; pEss?: number; pXp?: number; pCard?: number }): { kind: "cash" | "essence" | "card" | "xp"; p: number }[] | null {
  if (item.pCash === undefined || item.pEss === undefined || item.pXp === undefined) return null;
  const rows: { kind: "cash" | "essence" | "card" | "xp"; p: number }[] = [
    { kind: "cash", p: item.pCash },
    { kind: "essence", p: item.pEss },
    { kind: "card", p: item.pCard ?? 0 },
    { kind: "xp", p: item.pXp },
  ];
  return rows.filter((row) => row.kind !== "card" || row.p > 0);
}

/** A lineup the plan only plays with cards nothing else wanted: under 5% to be paid. The page folds these. */
export const LONG_SHOT = 0.05;
export const isLongShot = (lineup: Pick<Lineup, "pReturn">): boolean => lineup.pReturn < LONG_SHOT;
