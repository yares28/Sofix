import { z } from "zod";
import { readCopy, shareCopy } from "./chromeCopy";
import { askExtension, extensionAtLeast, pingExtension } from "./extension";
import { REFRESH_HEADER } from "./refresh";
import { madridDate, SETTLES_AFTER_MS, sideIn, type Outlook, type PackOdds, type StartSource } from "./arcadePlan";
export { sideIn };
import { parseTierOdds, type TierOdds } from "./arcadePacks";
import type { PlayerStatus } from "./arcadeTeams";
import { ArcadeAuditSchema, type ArcadeAudit, type ChanceCheck } from "./arcadeLog";
import { ArcadeRecordsSchema, calibrated, firstOf, scoreOrder, startOrder, type ArcadeRecords, type ScoreRank, type StartRank } from "./arcadeRecords";
import { aheadGame, type V3Shape } from "./xsAheadGames";

/**
 * Arcade, step 1 (plans/set.md): your set board, common cards, gems, essence and common missions, read from your signed-in
 * Sorare tab through the extension. Read only, on demand, never polled; the last read is kept in this browser, never in the database.
 */
export const ARCADE_EXTENSION_VERSION = "0.4.5";
/** The first extension whose card read asks for each player's national team. */
export const ARCADE_NATION_VERSION = "0.4.67";
const MAX_CARD_PAGES = 40; // 100 cards a page
const MAX_GAME_PAGES = 10; // 50 games a page

export type ArcadeCard = {
  slug: string;
  player: string;
  name: string;
  team: string | null;
  /** The club's Sorare slug, which ties the card to its games (`games`). */
  teamSlug: string | null;
  teamPicture: string | null;
  /** The club's league as Sorare names it; null for a national team or when Sorare gives none. */
  league: { slug: string; name: string } | null;
  /**
   * The player's national team's Sorare slug, which ties the card to its national games (9 Nov 2026: Arcade lists Nations League
   * games); null when he has none, absent when the extension did not ask (before 0.4.67).
   */
  nation?: string | null;
  positions: string[];
  picture: string | null;
  edition: string | null;
  /** Sorare's edition multiplier (SkinEdition.bonus): 1 for Standard, 1.05 for +5%; null when it gives none. */
  bonus: number | null;
};
/** A card in an entered lineup. `bonus` is Sorare's multiplier for it (1.52 for a captain with a +2% club); `game` its game id. */
export type ArcadeAppearance = { slug: string | null; player: string | null; name: string | null; captain: boolean; score: number | null; locked: boolean; kickoff: string | null; bonus: number | null; game: string | null;
  /** While his game is on: Sorare's minute, its period ("HALF_TIME", "FULL_TIME"…) and whether he is on the pitch ("ON_FIELD", "ON_BENCH", "SUBSTITUTED"…). */
  minute?: number | null; period?: string | null; field?: string | null };
export type ArcadeLineup = { id: string; state: string; score: number | null; cancelled: boolean; live: boolean; updatable: boolean; forfeitable: boolean; draft: boolean; cards: ArcadeAppearance[] };
export type ArcadePack = { slug: string; title: string; price: number; currency: string; cards: number; canBuy: boolean; league: string | null };
export type ArcadeStep = {
  id: string;
  /** 1 for the board's first step. Sorare's own `level` starts at 0. */
  number: number;
  level: number;
  title: string | null;
  target: number;
  originalTarget: number | null;
  state: string;
  rewards: string[];
  /** Sorare's lineup counts for the step (CareerStep), unchanged: null when the step is not a CareerStep. */
  lineups: { max: number; remaining: number; locked: number; pending: number } | null;
  /** The step's scoring settings as Sorare gives them (EngineConfiguration). */
  captain: number | null;
  collection: boolean | null;
  packs: ArcadePack[];
  entered: ArcadeLineup[];
};
export type ArcadeMission = {
  id: string;
  kind: string;
  title: string | null;
  description: string | null;
  state: string | null;
  expired: boolean;
  rewards: string[];
  /** A Decisive Picker's picks so far; null for another kind. */
  picks: number | null;
  maxPicks: number | null;
  /** A streak's progress towards its target (e.g. 2 of 5); null for another kind. */
  progress: number | null;
  target: number | null;
  /** A Decisive Picker's counted stats (Sorare's names, e.g. goals, goal_assist), its day, and the players already picked. */
  stats: string[];
  start: string | null;
  picked: string[];
  /** True once a pick's game has started: Sorare no longer lets it be changed. */
  pickLocked: boolean;
};
/** A game the set board can be played on (`CareerBoard.pickableGames`). */
export type ArcadeGame = {
  id: string;
  kickoff: string;
  /** Sorare has not set its time and no board fixture gives one: "Date TBC", left out of every timed plan (lib/arcadeFdr.ts). */
  tbc?: true;
  status: string;
  competition: { slug: string; name: string };
  /** Sorare's crest (extension 0.4.15); null before, when a card of the club gives one instead. */
  home: { slug: string; name: string; crest: string | null } | null;
  away: { slug: string; name: string; crest: string | null } | null;
};
export type Arcade = {
  owner?: string | null;
  set: { slug: string; name: string; start: string | null; end: string | null; leagues: { slug: string; name: string }[] };
  gems: number | null;
  essence: number | null;
  /** `current` is the number (1 = first) of the step you are on; null when Sorare names none. */
  board: {
    id: string;
    /** Sorare's board config, which names its compose page (`/football/play/boards/pro/<config>/<step>/compose-team`). */
    config: string | null;
    title: string | null;
    end: string | null;
    current: number | null;
    restartable: boolean | null;
    steps: ArcadeStep[];
  } | null;
  /** The board's games from now to the set's end; null when Sorare did not answer for them. */
  games: ArcadeGame[] | null;
  cards: ArcadeCard[];
  /** Common cards of other sets, which Arcade on the current set leaves out. */
  otherSetCards: number;
  /** True when the card read stopped at MAX_CARD_PAGES before Sorare said it was done. */
  cardsCut: boolean;
  missions: ArcadeMission[];
};

const s = z.string();
const n = z.number();
const opt = <T extends z.ZodTypeAny>(t: T) => t.nullish();

const Reward = z.object({
  __typename: s,
  amount: z.union([n, z.object({ eurCents: opt(n), usdCents: opt(n), referenceCurrency: opt(s) })]).nullish(),
  currency: opt(s),
  rarity: opt(s),
  quantity: opt(n),
  quality: opt(s),
  cardPack: opt(z.object({ title: opt(s) })),
});
type Reward = z.infer<typeof Reward>;

const ArcadeData = z.object({
  cardSet: z.object({
    currentSet: z.object({
      slug: s,
      name: s,
      startDate: opt(s),
      endDate: opt(s),
      availableCompetitions: z.array(z.object({ slug: s, displayName: s })),
    }).nullable(),
  }),
  currentUser: z.object({
    slug: opt(s),
    gems: z.array(z.object({ currency: s, amount: n })),
    essence: z.array(z.object({ rarity: s, cardShardsCount: n, cardSet: opt(z.object({ slug: s })) })),
    setBoard: z.object({
      id: s,
      title: opt(s),
      endDate: opt(s),
      configSlug: opt(s),
      restartable: opt(z.boolean()),
      myCurrentStep: opt(z.object({ id: s, level: n })),
      steps: z.array(z.object({
        id: s,
        level: n,
        target: n,
        originalTarget: opt(n),
        state: s,
        title: opt(s),
        engineConfiguration: opt(z.object({ captain: opt(n), collection: opt(z.boolean()) })),
        rewardConfigs: z.array(Reward),
        maxLineupsCount: opt(n),
        remainingLineupsCount: opt(n),
        lockedLineupsCount: opt(n),
        pendingLineupsCount: opt(n),
        cardPacks: opt(z.array(z.object({ slug: s, title: s, effectivePrice: n, currency: s, cardsCount: n, canPurchase: z.boolean(), competition: opt(z.object({ slug: s })) }))),
      })),
    }).nullable(),
  }).nullable(),
});

const Appearance = z.object({
  captain: z.boolean(),
  score: opt(n),
  locked: z.boolean(),
  anyCard: opt(z.object({ slug: s })),
  player: opt(z.object({ slug: s, displayName: s })),
  bonus: opt(n),
  // The live clock and whether he is on the pitch (extension 0.5.34, score timelines step A).
  game: opt(z.object({ id: opt(s), date: opt(s), minute: opt(n), periodType: opt(s) })),
  playerGameScore: opt(z.object({ anyPlayerGameStats: opt(z.object({ fieldStatus: opt(s) })) })),
});
const LineupsData = z.object({
  currentUser: z.object({
    setBoard: z.object({
      steps: z.array(z.object({
        id: s,
        myLineups: z.array(z.object({
          __typename: s,
          id: opt(s),
          draft: opt(z.boolean()),
          aasmState: opt(s),
          score: opt(n),
          cancelledAt: opt(s),
          forfeitable: opt(z.boolean()),
          hasLiveGames: opt(z.boolean()),
          updatable: opt(z.boolean()),
          taskAppearances: opt(z.array(Appearance)),
        })),
      })),
    }).nullable(),
  }).nullable(),
});

/** Sorare's General daily missions (`setPlayTasks`, extension 0.4.16); an older extension sends the dead Common streaks, read as none. */
export const ARCADE_MISSIONS_VERSION = "0.4.16";
const MissionsData = z.object({
  currentUser: z.object({
    setPlayTasks: z.array(z.object({
        __typename: s,
        id: opt(s),
        title: opt(s),
        description: opt(s),
        aasmState: opt(s),
        expired: opt(z.boolean()),
        maxAppearancesCount: opt(n),
        progress: opt(n),
        target: opt(n),
        rewardConfigs: opt(z.array(Reward)),
        taskAppearances: opt(z.array(z.unknown())),
        decisiveStats: opt(z.array(z.object({ name: s }))),
        startDate: opt(s),
      })),
  }).nullable(),
});

const CardsPage = z.object({
  currentUser: z.object({
    cards: z.object({
      nodes: z.array(z.object({
        slug: s,
        pictureUrl: opt(s),
        cardEditionName: opt(s),
        anyPositions: z.array(s),
        cardSet: opt(z.object({ slug: s })),
        skinEdition: opt(z.object({ bonus: opt(n), skinName: opt(s), variantName: opt(s) })),
        anyPlayer: z.object({ slug: s, displayName: s, activeNationalTeam: z.object({ slug: s }).nullable().optional() }),
        anyTeam: opt(z.object({ slug: opt(s), name: opt(s), pictureUrl: opt(s), domesticLeague: opt(z.object({ slug: s, displayName: s })) })),
      })),
      pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: opt(s) }),
      /** All your commons, every set (extension 0.4.15): unchanged with an unchanged first page means the kept pages still hold. */
      totalCount: opt(n),
    }),
  }).nullable(),
});
type CardsPage = z.infer<typeof CardsPage>;

const CARDS_KEY = "sofix-arcade-cards";
type KeptCards = { user: string; total: number; first: string[]; pages: unknown[] };
/** The card pages kept from the last read, when Sorare's count and first page say nothing changed (a pack opened changes the count). */
export function keptCards(kept: KeptCards | null, user: string, firstPage: unknown): unknown[] | null {
  const page = CardsPage.safeParse(firstPage);
  const cards = page.success ? page.data.currentUser?.cards : null;
  if (!kept || !cards || cards.totalCount == null || kept.user !== user || kept.total !== cards.totalCount) return null;
  const first = cards.nodes.map((c) => c.slug);
  // Pages kept before the extension asked for national teams lack them: read again once (extension 0.4.67).
  const asks = (p: unknown) => { const read = CardsPage.safeParse(p); return read.success && read.data.currentUser?.cards.nodes[0]?.anyPlayer.activeNationalTeam !== undefined; };
  if (asks(firstPage) && !asks(kept.pages[0])) return null;
  return first.length === kept.first.length && first.every((slug, i) => slug === kept.first[i]) ? kept.pages : null;
}
function keepCards(user: string, pages: unknown[]) {
  const page = CardsPage.safeParse(pages[0]);
  const cards = page.success ? page.data.currentUser?.cards : null;
  if (!cards || cards.totalCount == null) return;
  try { localStorage.setItem(CARDS_KEY, JSON.stringify({ user, total: cards.totalCount, first: cards.nodes.map((c) => c.slug), pages } satisfies KeptCards)); } catch { /* full or blocked: read next time */ }
}
function readKeptCards(): KeptCards | null {
  try { return JSON.parse(localStorage.getItem(CARDS_KEY) ?? "null") as KeptCards | null; } catch { return null; }
}

/** Sorare's edition multiplier as a bonus: 1.05 → "+5%". Standard (1) and unknown give null. */
export const bonusLabel = (bonus: number | null) => (bonus !== null && bonus > 1 ? `+${Math.round((bonus - 1) * 100)}%` : null);

const Team = z.object({ slug: s, name: s, pictureUrl: opt(s) }).nullish();
const GamesPage = z.object({
  currentUser: z.object({
    setBoard: z.object({
      pickableGames: z.object({
        nodes: z.array(z.object({
          game: z.object({ id: s, date: s, statusTyped: s, competition: z.object({ slug: s, displayName: s }), homeTeam: Team, awayTeam: Team }),
        })),
        pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: opt(s) }),
      }).nullish(),
    }).nullable(),
  }).nullable(),
});

/** The board's games from Sorare's pages of answers, once each, by kick-off. Null when no page could be read. */
export function parseGames(pages: unknown[]): ArcadeGame[] | null {
  const games = new Map<string, ArcadeGame>();
  let read = false;
  for (const page of pages) {
    const parsed = GamesPage.safeParse(page);
    const nodes = parsed.success ? parsed.data.currentUser?.setBoard?.pickableGames?.nodes : null;
    if (!nodes) continue;
    read = true;
    for (const { game } of nodes) {
      games.set(game.id, {
        id: game.id,
        kickoff: game.date,
        status: game.statusTyped,
        competition: { slug: game.competition.slug, name: game.competition.displayName },
        home: game.homeTeam ? { slug: game.homeTeam.slug, name: game.homeTeam.name, crest: game.homeTeam.pictureUrl ?? null } : null,
        away: game.awayTeam ? { slug: game.awayTeam.slug, name: game.awayTeam.name, crest: game.awayTeam.pictureUrl ?? null } : null,
      });
    }
  }
  return read ? [...games.values()].sort((a, b) => a.kickoff.localeCompare(b.kickoff)) : null;
}

/** A card's games on the board: those its club or its national team plays, by kick-off. */
/** A card's games, earliest first; with `now`, without those finished (more than two hours past kick-off: plans/arcade-trust.md step 3). */
export function gamesOf(card: Pick<ArcadeCard, "teamSlug" | "nation">, games: ArcadeGame[], now?: number): ArcadeGame[] {
  return games.filter((g) => sideIn(card, g) !== null && (now === undefined || Date.parse(g.kickoff) + SETTLES_AFTER_MS > now)).sort((a, b) => a.kickoff.localeCompare(b.kickoff));
}

/** The board's games without those of an earlier Madrid day: today's finished games stay, for the missions' picks. */
export function currentGames<G extends Pick<ArcadeGame, "kickoff">>(games: G[], now: number): G[] {
  const today = madridDate(new Date(now).toISOString());
  return games.filter((g) => madridDate(g.kickoff) >= today);
}

const thousands = (value: number) => value.toLocaleString("en-GB");

/** What a reward is, in Sorare's own terms. A kind this does not know is shown by its Sorare name, never guessed. */
export function rewardLabel(reward: Reward): string {
  const amount = typeof reward.amount === "number" ? reward.amount : null;
  switch (reward.__typename) {
    case "MonetaryRewardConfig": {
      const money = typeof reward.amount === "object" ? reward.amount : null;
      if (money?.eurCents != null) return `€${thousands(money.eurCents / 100)}`;
      if (money?.usdCents != null) return `$${thousands(money.usdCents / 100)}`;
      return "cash";
    }
    case "CardShardRewardConfig":
      if (reward.quantity == null) return "essence";
      return reward.rarity === "common" || !reward.rarity
        ? `${thousands(reward.quantity)} essence`
        : `${thousands(reward.quantity)} ${reward.rarity.replace("_", " ").replace(/^./, (c) => c.toUpperCase())} essence`;
    case "InGameCurrencyRewardConfig":
      if (amount === null) return reward.currency ?? "currency";
      return reward.currency === "COMMON_GEM" ? `${thousands(amount)} gems` : `${thousands(amount)} ${(reward.currency ?? "").toLowerCase().replaceAll("_", " ")}`;
    case "CardRewardConfig":
      return `a ${reward.rarity ?? ""} card`.replace("  ", " ");
    case "CardPacksRewardConfig":
      return reward.cardPack?.title ?? "a card pack";
    default:
      return reward.__typename.replace(/RewardConfig$/, "");
  }
}

/** Your lineups on each step, by step id, from Sorare's answer to SofixArcadeLineups (exported for the live refresh). */
export function parseLineups(lineups: unknown): Map<string, ArcadeLineup[]> {
  const lineupsByStep = new Map<string, ArcadeLineup[]>();
  const readLineups = LineupsData.safeParse(lineups);
  for (const step of readLineups.success ? readLineups.data.currentUser?.setBoard?.steps ?? [] : []) {
    lineupsByStep.set(step.id, step.myLineups.filter((l) => l.__typename === "TaskLineup" && l.id).map((l) => ({
      id: l.id as string,
      state: l.aasmState ?? "unknown",
      score: l.score ?? null,
      cancelled: Boolean(l.cancelledAt),
      live: Boolean(l.hasLiveGames),
      updatable: Boolean(l.updatable),
      forfeitable: Boolean(l.forfeitable),
      draft: Boolean(l.draft),
      cards: (l.taskAppearances ?? []).map((a) => ({
        slug: a.anyCard?.slug ?? null,
        player: a.player?.slug ?? null,
        name: a.player?.displayName ?? null,
        captain: a.captain,
        score: a.score ?? null,
        locked: a.locked,
        kickoff: a.game?.date ?? null,
        bonus: a.bonus ?? null,
        game: a.game?.id ?? null,
        minute: a.game?.minute ?? null,
        period: a.game?.periodType ?? null,
        field: a.playerGameScore?.anyPlayerGameStats?.fieldStatus ?? null,
      })),
    })));
  }
  return lineupsByStep;
}

/** Sorare's four answers turned into one model. Null when the main read is not usable (signed out, or a shape we do not know). */
export function parseArcade(arcade: unknown, lineups: unknown, missions: unknown, cardPages: unknown[], gamePages: unknown[] = []): Arcade | null {
  const main = ArcadeData.safeParse(arcade);
  if (!main.success || !main.data.currentUser || !main.data.cardSet.currentSet) return null;
  const set = main.data.cardSet.currentSet;
  const user = main.data.currentUser;

  const lineupsByStep = parseLineups(lineups);

  const board = user.setBoard;
  const steps: ArcadeStep[] = [...(board?.steps ?? [])].sort((a, b) => a.level - b.level).map((step, index) => ({
    id: step.id,
    number: index + 1,
    level: step.level,
    title: step.title ?? null,
    target: step.target,
    originalTarget: step.originalTarget ?? null,
    state: step.state,
    rewards: step.rewardConfigs.map(rewardLabel),
    lineups: step.maxLineupsCount == null || step.remainingLineupsCount == null ? null : {
      max: step.maxLineupsCount,
      remaining: step.remainingLineupsCount,
      locked: step.lockedLineupsCount ?? 0,
      pending: step.pendingLineupsCount ?? 0,
    },
    captain: step.engineConfiguration?.captain ?? null,
    collection: step.engineConfiguration?.collection ?? null,
    packs: (step.cardPacks ?? []).map((p) => ({ slug: p.slug, title: p.title, price: p.effectivePrice, currency: p.currency, cards: p.cardsCount, canBuy: p.canPurchase, league: p.competition?.slug ?? null })),
    entered: lineupsByStep.get(step.id) ?? [],
  }));

  const cards: ArcadeCard[] = [];
  let otherSetCards = 0;
  let cardsCut = false;
  const seen = new Set<string>();
  cardPages.forEach((page, index) => {
    const parsed = CardsPage.safeParse(page);
    const connection: CardsPage["currentUser"] = parsed.success ? parsed.data.currentUser : null;
    if (!connection) return;
    if (index === cardPages.length - 1 && connection.cards.pageInfo.hasNextPage) cardsCut = true;
    for (const card of connection.cards.nodes) {
      if (seen.has(card.slug)) continue;
      seen.add(card.slug);
      if (card.cardSet?.slug !== set.slug) {
        otherSetCards += 1;
        continue;
      }
      cards.push({
        slug: card.slug,
        player: card.anyPlayer.slug,
        name: card.anyPlayer.displayName,
        team: card.anyTeam?.name ?? null,
        teamSlug: card.anyTeam?.slug ?? null,
        teamPicture: card.anyTeam?.pictureUrl ?? null,
        league: card.anyTeam?.domesticLeague ? { slug: card.anyTeam.domesticLeague.slug, name: card.anyTeam.domesticLeague.displayName } : null,
        ...(card.anyPlayer.activeNationalTeam !== undefined ? { nation: card.anyPlayer.activeNationalTeam?.slug ?? null } : {}),
        positions: card.anyPositions,
        picture: card.pictureUrl ?? null,
        edition: card.skinEdition?.variantName ?? card.skinEdition?.skinName ?? card.cardEditionName ?? null,
        bonus: card.skinEdition?.bonus ?? null,
      });
    }
  });

  const readMissions = MissionsData.safeParse(missions);
  const missionList: ArcadeMission[] = (readMissions.success ? readMissions.data.currentUser?.setPlayTasks ?? [] : [])
    .filter((t) => t.id && (t.__typename === "DecisivePlayerPickerTask" || t.__typename === "ThresholdsStreakTask"))
    .map((t) => ({
      id: t.id as string,
      kind: t.__typename,
      title: t.title ?? null,
      description: t.description ?? null,
      state: t.aasmState ?? null,
      expired: Boolean(t.expired),
      rewards: (t.rewardConfigs ?? []).map(rewardLabel),
      picks: t.__typename === "DecisivePlayerPickerTask" ? (t.taskAppearances ?? []).length : null,
      maxPicks: t.maxAppearancesCount ?? null,
      progress: t.progress ?? null,
      target: t.target ?? null,
      stats: (t.decisiveStats ?? []).map((d) => d.name),
      start: t.startDate ?? null,
      picked: (t.taskAppearances ?? []).flatMap((a) => { const p = z.object({ anyPlayer: z.object({ slug: s }) }).safeParse(a); return p.success ? [p.data.anyPlayer.slug] : []; }),
      pickLocked: (t.taskAppearances ?? []).some((a) => z.object({ locked: z.literal(true) }).safeParse(a).success),
    }));

  return {
    owner: user.slug ?? null,
    set: { slug: set.slug, name: set.name, start: set.startDate ?? null, end: set.endDate ?? null, leagues: set.availableCompetitions.map((c) => ({ slug: c.slug, name: c.displayName })) },
    gems: user.gems.find((g) => g.currency === "COMMON_GEM")?.amount ?? null,
    essence: user.essence.find((e) => e.rarity === "common" && e.cardSet?.slug === set.slug)?.cardShardsCount ?? null,
    board: board ? { id: board.id, config: board.configSlug ?? null, title: board.title ?? null, end: board.endDate ?? null, current: steps.find((step) => step.id === board.myCurrentStep?.id)?.number ?? null, restartable: board.restartable ?? null, steps } : null,
    games: parseGames(gamePages),
    cards: cards.sort((a, b) => a.name.localeCompare(b.name)),
    otherSetCards,
    cardsCut,
    missions: missionList,
  };
}

export type ArcadeRead =
  | { state: "ok"; arcade: Arcade; unread: string[] }
  | { state: "no-extension" | "signed-out" | "no-tab" | "unreadable" | "no-set" | "chrome-copy" }
  | { state: "outdated"; version: string }
  | { state: "failed"; detail: string };

const Answer = z.object({ ok: z.literal(true), state: s, data: z.unknown().optional(), errors: z.array(s).optional(), status: z.number().optional() });

/** One read of everything, from the open sorare.com tab. Each of Sorare's questions is asked once; cards page by page. */
export async function readArcade(timeoutMs = 25_000): Promise<ArcadeRead> {
  const extension = await pingExtension();
  if (!extension) return { state: "no-extension" };
  if (!extensionAtLeast(extension.version, ARCADE_EXTENSION_VERSION)) return { state: "outdated", version: extension.version };

  const ask = async (step: string, extra: Record<string, unknown> = {}) => {
    const answer = Answer.safeParse(await askExtension({ type: "sorare", step, ...extra }, timeoutMs));
    if (!answer.success) return { failed: "the extension did not answer" } as const;
    if (answer.data.state === "no-tab") return { failed: "no-tab" } as const;
    if (answer.data.state !== "ok") return { failed: [answer.data.state, answer.data.status, ...(answer.data.errors ?? [])].filter(Boolean).join(": ") } as const;
    return { data: answer.data.data } as const;
  };

  const main = await ask("arcade");
  if ("failed" in main) return main.failed === "no-tab" ? { state: "no-tab" } : { state: "failed", detail: `board: ${main.failed}` };
  const user = z.object({ currentUser: z.unknown() }).safeParse(main.data);
  if (user.success && user.data.currentUser === null) return { state: "signed-out" };
  const [lineups, missions] = await Promise.all([ask("arcade-lineups"), ask("arcade-missions")]);
  const me = z.object({ currentUser: z.object({ slug: s }) }).safeParse(main.data);
  const slug = me.success ? me.data.currentUser.slug : "";
  // Your cards: the first page and Sorare's count each visit; the rest is read again only when they changed (a pack opened).
  let pages: unknown[] = [];
  let after: string | null = null;
  for (let i = 0; i < MAX_CARD_PAGES; i++) {
    const page = await ask("arcade-cards", { after });
    if ("failed" in page) return { state: "failed", detail: `cards: ${page.failed}` };
    if (i === 0) {
      const kept = keptCards(readKeptCards(), slug, page.data);
      if (kept) { pages = kept; break; }
    }
    pages.push(page.data);
    const info = CardsPage.safeParse(page.data);
    if (!info.success || !info.data.currentUser) break;
    const { hasNextPage, endCursor } = info.data.currentUser.cards.pageInfo;
    if (!hasNextPage || !endCursor) { keepCards(slug, pages); break; }
    after = endCursor;
  }

  // The board's games, from now to the set's end (no end: a week).
  const end = z.object({ cardSet: z.object({ currentSet: z.object({ endDate: opt(s) }).nullable() }) }).safeParse(main.data);
  const until = (end.success && end.data.cardSet.currentSet?.endDate) || new Date(Date.now() + 7 * 86_400_000).toISOString();
  const gamePages: unknown[] = [];
  let gamesFailed: string | null = null;
  let cursor: string | null = null;
  for (let i = 0; i < MAX_GAME_PAGES; i++) {
    const page = await ask("arcade-games", { after: cursor, fromDate: new Date().toISOString(), toDate: until });
    if ("failed" in page) {
      gamesFailed = page.failed ?? "no answer";
      break;
    }
    gamePages.push(page.data);
    const info = GamesPage.safeParse(page.data);
    const more = info.success ? info.data.currentUser?.setBoard?.pickableGames?.pageInfo : null;
    if (!more?.hasNextPage || !more.endCursor) break;
    cursor = more.endCursor;
  }

  const arcade = parseArcade(main.data, "data" in lineups ? lineups.data : null, "data" in missions ? missions.data : null, pages, gamePages);
  // Between two sets Sorare names no current set (plans/set.md U2): say so, not "unreadable".
  const between = z.object({ cardSet: z.object({ currentSet: z.null() }) }).safeParse(main.data);
  if (!arcade) return { state: between.success ? "no-set" : "unreadable" };
  // A part Sorare refused is said, never shown as "none".
  const unread = [["your lineups", lineups], ["today's missions", missions]].flatMap(([label, part]) => (typeof part === "object" && "failed" in part ? [`${label} (${part.failed})`] : []));
  if (gamesFailed) unread.push(`the board's games (${gamesFailed})`);
  if (!extensionAtLeast(extension.version, ARCADE_MISSIONS_VERSION)) unread.push(`today's missions (need extension ${ARCADE_MISSIONS_VERSION}: reload it on chrome://extensions)`);
  return { state: "ok", arcade, unread: unread as string[] };
}

const LAST_KEY = "sofix-arcade-last";
/** The last full read, kept in this browser so the next visit shows it at once while Sorare is asked again. */
export type KeptArcade = { at: number; arcade: Arcade; unread: string[] };
/**
 * The kept read, also after its set has ended: between two sets the page still shows your last board, marked ended, instead of an
 * empty page (owner, 29 Oct 2026: "counter productive to block me from looking at the page"). A new set's read replaces it.
 */
export function usableArcade(kept: KeptArcade | null): KeptArcade | null {
  return kept?.arcade?.set && Number.isFinite(kept.at) ? kept : null;
}
/** Whether a board's set has ended. */
export const setEnded = (arcade: Arcade, now = Date.now()) => Date.parse(arcade.set.end ?? "") < now;
export function lastArcade(): KeptArcade | null {
  try { return usableArcade(JSON.parse(localStorage.getItem(LAST_KEY) ?? "null") as KeptArcade | null); } catch { return null; }
}
export function keepArcade(arcade: Arcade, unread: string[], now = Date.now()) {
  try { localStorage.setItem(LAST_KEY, JSON.stringify({ at: now, arcade, unread } satisfies KeptArcade)); } catch { /* full or blocked: read next time */ }
}

/** Two sets of start % readings, the newer reading of each player in each game. */
export function newerChances(a: ArcadeChances | null, b: ArcadeChances): ArcadeChances {
  const out: ArcadeChances = { ...(a ?? {}) };
  for (const [game, players] of Object.entries(b)) {
    const merged = { ...(out[game] ?? {}) };
    for (const [player, reading] of Object.entries(players)) if (!merged[player] || merged[player]![1] <= reading[1]) merged[player] = reading;
    out[game] = merged;
  }
  return out;
}

/** Sorare's start % as saved for these games: game id, then player slug, then [basis points, seen at in epoch seconds]. */
export type ArcadeChances = Record<string, Record<string, [number, number]>>;
const Saved = z.object({ chances: z.record(s, z.record(s, z.tuple([n, n]))) });

/** The saved readings of the board's games (one small read; `null` when the app could not answer). */
export async function loadArcadeChances(games: string[]): Promise<ArcadeChances | null> {
  return (await loadArcadeSaved(games, [])).chances;
}

const CheckSchema = z.object({ settled: z.number(), bands: z.array(z.object({ lo: z.number(), n: z.number(), cleared: z.number() })) });

/**
 * Sorare's saved start % for the board's games and, for your cards' players, their start records and the sources' ranking
 * (lib/arcadeRecords.ts): one call when the page opens and after each start % read; never polled.
 */
export async function loadArcadeSaved(games: string[], players: string[], set?: string): Promise<{ chances: ArcadeChances | null; records: ArcadeRecords | null; check: ChanceCheck | null; audit: ArcadeAudit | null }> {
  if (!games.length && !players.length) return { chances: {}, records: null, check: null, audit: null };
  try {
    const response = await fetch("/api/arcade/chances", { method: "POST", headers: { "content-type": "application/json", [REFRESH_HEADER]: "1" }, body: JSON.stringify({ games: games.slice(0, 300), ...(players.length ? { players: players.slice(0, 3000) } : {}), ...(set ? { set } : {}) }) });
    const body: unknown = await response.json();
    const parsed = Saved.safeParse(body);
    const records = ArcadeRecordsSchema.safeParse((body as { records?: unknown } | null)?.records);
    const check = CheckSchema.safeParse((body as { check?: unknown } | null)?.check);
    const audit = ArcadeAuditSchema.safeParse((body as { audit?: unknown } | null)?.audit);
    return { chances: response.ok && parsed.success ? parsed.data.chances : null, records: response.ok && records.success ? records.data : null, check: response.ok && check.success ? check.data : null, audit: response.ok && audit.success ? audit.data : null };
  } catch {
    return { chances: null, records: null, check: null, audit: null };
  }
}

/** One card's start % in one game, as Sorare gave it; null when Sorare has not shown one. */
export function chanceOf(chances: ArcadeChances | null, game: string, player: string): { percent: number; seenAt: number } | null {
  const reading = chances?.[game]?.[player];
  return reading ? { percent: Math.round(reading[0] / 100), seenAt: reading[1] } : null;
}

export type ArcadeWalk = { state: string; players: number | null; games: number | null };

/** "Read Arcade's start %": the extension walks the board's compose page; a few minutes at most. */
export async function walkArcade(config: string, stepId: string): Promise<ArcadeWalk> {
  const step = stepId.replace(/^.*:/, "");
  const answer = z.object({ ok: z.literal(true), state: s, players: n.optional(), games: n.optional() })
    .safeParse(await askExtension({ type: "read-arcade", config, step }, 240_000));
  if (!answer.success) return { state: "no-answer", players: null, games: null };
  return { state: answer.data.state, players: answer.data.players ?? null, games: answer.data.games ?? null };
}

/** Start % without a tab: the extension that replays Sorare's own bench question (21 Oct 2026). */
export const ARCADE_BENCH_VERSION = "0.4.15";
const BENCH_PAGES = 2; // 30 cards a page, best first: the cards a plan would pick
/** The extras' saved version: one saved under another is never read again (pruneArcadeStorage removes it). */
const EXTRAS_VERSION = 3;
const BENCH_KEEP_MS = 6 * 3_600_000; // Sorare's numbers are saved too; "Read start % again" asks sooner
const BenchAnswer = z.object({ ok: z.literal(true), state: s, data: z.object({ cards: n, after: s.nullable(), rows: z.array(z.object({ game: s, player: s, basisPoints: n })) }).optional() });
export type ArcadeBench = { state: "ok" | "outdated" | "no-extension" | "refused"; chances: ArcadeChances; at: number };

/**
 * Sorare's start % for your best cards in every game to the set's end, asked from your open Sorare tab with the question Sorare's own
 * compose page asks (no page opens). Day by day, each position, the best 60 cards. Kept 6 hours in this browser; Sorare's readings are
 * also saved by the extension like any page reading. "refused" means Sorare no longer knows the question: the tab walk still works.
 */
export async function readArcadeBench(stepId: string, until: string | null, force = false, now = Date.now()): Promise<ArcadeBench> {
  const key = `sofix-arcade-bench:${stepId}`;
  if (!force) {
    try {
      const kept = JSON.parse(localStorage.getItem(key) ?? "null") as ArcadeBench | null;
      if (kept && now - kept.at < BENCH_KEEP_MS) { shareCopy(key, kept); return kept; }
    } catch { /* no storage: read */ }
  }
  const extension = await pingExtension();
  if (!extension) return (await readCopy<ArcadeBench>(key))?.value ?? { state: "no-extension", chances: {}, at: now };
  if (!extensionAtLeast(extension.version, ARCADE_BENCH_VERSION)) return { state: "outdated", chances: {}, at: now };
  const task = stepId.replace(/^.*:/, "");
  const end = Math.min(Date.parse(until ?? "") || now + 7 * 86_400_000, now + 7 * 86_400_000);
  const chances: ArcadeChances = {};
  let refused = 0;
  let asked = 0;
  for (let from = now; from < end; from += 86_400_000) {
    const span = { minDate: new Date(from).toISOString(), maxDate: new Date(Math.min(from + 86_400_000, end)).toISOString() };
    await Promise.all(["Goalkeeper", "Defender", "Midfielder", "Forward"].map(async (position) => {
      let after: string | null = null;
      for (let page = 0; page < BENCH_PAGES; page++) {
        asked += 1;
        const answer = BenchAnswer.safeParse(await askExtension({ type: "sorare", step: "arcade-bench", task, position, ...span, after }, 30_000));
        if (!answer.success || answer.data.state !== "ok" || !answer.data.data) {
          if (answer.success && answer.data.state === "rejected") refused += 1;
          return;
        }
        for (const row of answer.data.data.rows) (chances[row.game] ??= {})[row.player] = [row.basisPoints, Math.floor(now / 1000)]; // seconds, as saved
        after = answer.data.data.after;
        if (!after) return;
      }
    }));
  }
  const read: ArcadeBench = { state: refused && refused >= asked / 2 ? "refused" : "ok", chances, at: now };
  try { if (read.state === "ok") localStorage.setItem(key, JSON.stringify(read)); } catch { /* full or blocked: fine */ }
  if (read.state === "ok") shareCopy(key, read);
  return read;
}

/** Step 3's reads need the extension that asks Sorare for club bonuses, past scores and projections. */
export const ARCADE_PLAN_VERSION = "0.4.12";
/** Sorare publishes projections about two days ahead; asking further ahead returns nothing. */
const PROJECTION_DAYS = 3;
const EXTRAS_KEEP_MS = 6 * 3_600_000;
const MAX_PROJECTION_GAMES = 60;

/** What Sofix knows of a LaLiga player's next game (the Lineups numbers), keyed by Sorare slug. */
export type ArcadeLaLiga = Record<string, { kickoff: string | null; p: number | null; source: StartSource | null; sources: Partial<Record<StartSource, number>>; ffMatch?: { id: number; url: string }; /** Sofix's xScore if he plays. */ mu?: number | null; decisive?: number | null; xd?: number | null; /** v3's model (publish.v3_shape). */ v3?: V3Shape | null }>;
export type ArcadeExtras = {
  /** The club bonus Sorare gives a card of each club, by club slug (0.04 for +4%). */
  club: Record<string, number>;
  /** Each player's scores in his last games he played (minutes > 0), newest first. */
  past: Record<string, number[]>;
  /** Sorare's word on each player: tier, usual role, open injury (extension 0.4.18; absent before). */
  status?: Record<string, PlayerStatus>;
  /** Sorare's L5, L10 (last ten played) and L40 averages, by player (extension 0.4.20; absent before). */
  form?: Record<string, PlayerForm>;
  /** Sorare's projection by game, then player. A game asked that Sorare has not projected is an empty record. */
  projections: Record<string, Record<string, number>>;
  unread: string[];
};

const BonusAnswer = z.object({ currentUser: z.object({ setBoard: z.record(s, z.unknown()).nullable() }).nullable() });
const BonusList = z.array(z.object({ key: s, bonusBasisPoints: n }));
const PastAnswer = z.object({ players: z.array(z.object({ slug: s, playerGameScores: z.array(z.object({ score: n, anyPlayerGameStats: opt(z.object({ minsPlayed: opt(n) })) }).nullable()).nullish() })) });
const FormAnswer = z.object({ players: z.array(z.object({ slug: s, l5: opt(n), l10: opt(n), l40: opt(n) })) });
const ProjectionAnswer = z.object({ anyGame: z.object({ id: s, playerGameScores: z.array(z.object({ projection: opt(z.object({ score: n })), anyPlayer: z.object({ slug: s }) })) }).nullable() });

/** Sorare's answers to the three step-3 questions, as plain numbers (exported for the tests). */
export function parseBonuses(answer: unknown, cards: string[]): Record<string, number> {
  const parsed = BonusAnswer.safeParse(answer);
  const board = parsed.success ? parsed.data.currentUser?.setBoard : null;
  const out: Record<string, number> = {};
  cards.forEach((card, i) => {
    const list = BonusList.safeParse(board?.[`b${i}`]);
    if (list.success) out[card] = list.data.filter((b) => b.key === "collection").reduce((sum, b) => sum + b.bonusBasisPoints, 0) / 10_000;
  });
  return out;
}
const StatusAnswer = z.object({ players: z.array(z.object({ slug: s, gameplayTier: opt(s), playingStatus: opt(s), activeInjuries: opt(z.array(z.object({ active: opt(z.boolean()), expectedEndDate: opt(s) }))) })) });
/** Sorare's tier, usual role and open injury of each player asked; a player Sorare said nothing of is left out. */
export function parseStatus(answer: unknown): Record<string, PlayerStatus> {
  const parsed = StatusAnswer.safeParse(answer);
  if (!parsed.success) return {};
  return Object.fromEntries(parsed.data.players.filter((p) => p.gameplayTier !== undefined || p.playingStatus !== undefined).map((p) => {
    const open = (p.activeInjuries ?? []).filter((i) => i.active !== false);
    return [p.slug, { tier: p.gameplayTier ?? null, playing: p.playingStatus ?? null, injured: open.length > 0, back: open.map((i) => i.expectedEndDate ?? null).find(Boolean) ?? null }];
  }));
}
export type PlayerForm = { l5: number | null; l10: number | null; l40: number | null };

/** Sorare's L5, last-ten-played and L40 averages. A player with no average is kept, as unknown. */
export function parseForm(answer: unknown): Record<string, PlayerForm> {
  const parsed = FormAnswer.safeParse(answer);
  if (!parsed.success) return {};
  return Object.fromEntries(parsed.data.players.map((p) => [p.slug, { l5: p.l5 ?? null, l10: p.l10 ?? null, l40: p.l40 ?? null }]));
}
export function parsePast(answer: unknown): Record<string, number[]> {
  const parsed = PastAnswer.safeParse(answer);
  if (!parsed.success) return {};
  return Object.fromEntries(parsed.data.players.map((p) => [p.slug, (p.playerGameScores ?? []).flatMap((g) => (g && (g.anyPlayerGameStats?.minsPlayed ?? 0) > 0 ? [g.score] : []))]));
}
export function parseProjections(answer: unknown): Record<string, number> | null {
  const parsed = ProjectionAnswer.safeParse(answer);
  if (!parsed.success || !parsed.data.anyGame) return null;
  return Object.fromEntries(parsed.data.anyGame.playerGameScores.flatMap((r) => (r.projection ? [[r.anyPlayer.slug, r.projection.score]] : [])));
}

/** Club bonuses, past scores and the next days' projections, from your Sorare tab. Read once per visit, never polled. */
export async function readArcadeExtras(arcade: Arcade, now = new Date()): Promise<ArcadeExtras | null> {
  const extension = await pingExtension();
  if (!extension) return (await readCopy<ArcadeExtras>(`sofix-arcade-extras:${EXTRAS_VERSION}:${arcade.set.slug}`))?.value ?? null;
  if (!extensionAtLeast(extension.version, ARCADE_PLAN_VERSION)) return null;
  // About 100 questions to Sorare: kept 6 hours in this browser, so reloading the page does not ask them again (Sorare answered
  // 429 on 21 Oct after a few reads in a row).
  const key = `sofix-arcade-extras:${EXTRAS_VERSION}:${arcade.set.slug}`; // :2 added L5/L10/L40, :3 national games' projections: a read saved before is asked again
  try {
    const kept = JSON.parse(localStorage.getItem(key) ?? "null") as { at: number; extras: ArcadeExtras } | null;
    if (kept && now.getTime() - kept.at < EXTRAS_KEEP_MS && !kept.extras.unread.length) { shareCopy(key, kept.extras); return kept.extras; }
  } catch { /* no storage: read */ }
  let slowed = false;
  const ask = async (step: string, extra: Record<string, unknown>) => {
    if (slowed) return undefined;
    const answer = Answer.safeParse(await askExtension({ type: "sorare", step, ...extra }, 25_000));
    if (answer.success && answer.data.status === 429) slowed = true; // stop at once: Sorare asked to slow down
    return answer.success && answer.data.state === "ok" ? answer.data.data : undefined;
  };
  const unread: string[] = [];
  const chunks = <T,>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

  // The club bonus is the club's (seen 21 Oct: every card of a club had the same), so one card per club is asked.
  const perClub = new Map<string, string>();
  for (const card of arcade.cards) if (card.teamSlug && !perClub.has(card.teamSlug)) perClub.set(card.teamSlug, card.slug);
  const club: Record<string, number> = {};
  for (const batch of chunks([...perClub.entries()], 50)) {
    const read = parseBonuses(await ask("arcade-bonuses", { cards: batch.map(([, c]) => c) }), batch.map(([, c]) => c));
    for (const [team, card] of batch) if (read[card] !== undefined) club[team] = read[card]!;
  }
  if (Object.keys(club).length < perClub.size) unread.push(`club bonus for ${perClub.size - Object.keys(club).length} clubs`);

  const past: Record<string, number[]> = {};
  const status: Record<string, PlayerStatus> = {};
  const form: Record<string, PlayerForm> = {};
  const players = [...new Set(arcade.cards.map((c) => c.player))];
  let pastMissing = 0;
  for (const batch of chunks(players, 50)) {
    const answer = await ask("arcade-past", { players: batch });
    Object.assign(status, parseStatus(answer));
    Object.assign(form, parseForm(answer));
    const read = parsePast(answer);
    pastMissing += batch.filter((p) => !read[p]).length;
    Object.assign(past, read);
  }
  if (pastMissing) unread.push(`past scores of ${pastMissing} players`);

  const projections: Record<string, Record<string, number>> = {};
  const horizon = now.getTime() + PROJECTION_DAYS * 86_400_000;
  const near = (arcade.games ?? []).filter((g) => Date.parse(g.kickoff) > now.getTime() && Date.parse(g.kickoff) < horizon
    && arcade.cards.some((c) => sideIn(c, g) !== null)).slice(0, MAX_PROJECTION_GAMES);
  for (const game of near) {
    const read = parseProjections(await ask("arcade-projections", { game: game.id }));
    if (read) projections[game.id] = read;
  }
  if (Object.keys(projections).length < near.length) unread.push(`projections of ${near.length - Object.keys(projections).length} games`);
  if (slowed) unread.unshift("Sorare asked Sofix to slow down, so read again in a few minutes");
  const extras = { club, past, status, form, projections, unread };
  try { localStorage.setItem(key, JSON.stringify({ at: now.getTime(), extras })); } catch { /* full or blocked: fine */ }
  shareCopy(key, extras);
  return extras;
}

/**
 * How often a player a forecast gave 0% to start still came on: 5.0% of 202 games for Sorare's 0%, 6.3% of 475 for Futbol Fantasy's
 * (`player_games`, settled club games to 23 Nov 2026). The same number as `ZERO_START_ON` in backend/app/sorare/forecast.py.
 */
export const ZERO_START_ON = 0.06;

/**
 * A card's outlook in one game. An official eleven overrides every forecast. Otherwise start % uses Sofix's number (when its game is this one),
 * else Sorare's as saved. Score if he plays: Sofix's xScore for that game (each league's model passed its own check), else Sorare's
 * projection, else his own average of the games he played. Nothing is filled in where no source has a number.
 */
export function outlookOf(card: ArcadeCard, game: ArcadeGame, extras: ArcadeExtras | null, chances: ArcadeChances | null, laliga: ArcadeLaLiga, elevens: ArcadeChances | null = null, records: ArcadeRecords | null = null): Outlook {
  const past = extras?.past[card.player] ?? [];
  const projection = extras?.projections[game.id]?.[card.player];
  const kickoff = Date.parse(game.kickoff);
  const sofix = laliga[`${card.player}:${kickoff}`] ?? laliga[card.player];
  const sameGame = !!sofix && !!sofix.kickoff && Date.parse(sofix.kickoff) === kickoff;
  const record = records?.players[card.player] ?? null;
  const saved = chanceOf(chances, game.id, card.player);
  const confirmed = chanceOf(elevens, game.id, card.player);
  const status = extras?.status?.[card.player];
  const injured = !confirmed && !!status?.injured && (!status.back || Date.parse(status.back) > kickoff);
  // Each source's start % for this exact game; the best-ranked one with a number wins (owner, 20 Nov 2026), the record last.
  const said: Partial<Record<StartRank, number | null>> = { ...(sameGame && sofix.source ? { [sofix.source]: sofix.p } : {}), ...(sameGame ? sofix.sources : {}) };
  if (saved) said.sorare = saved.percent / 100;
  said.record = record?.s ?? null;
  const ranked = confirmed ? ([confirmed.percent / 100, "sorare"] as const) : injured ? null : firstOf(startOrder(records, game.competition.slug), said);
  const [said_, startSource]: [number | null, StartSource | null] = injured ? [0, null] : ranked ? [ranked[0], ranked[1]] : [null, null];
  // A source's chance corrected to what happened in this competition, where the job found the correction earned (step 9); the
  // announced eleven and an injury are facts, never corrected.
  const fix = !confirmed && !injured && startSource ? records?.calibration?.[game.competition.slug]?.[startSource]?.points : undefined;
  const start = said_ !== null && fix ? calibrated(fix, said_) : said_;
  // Coming on: his record's chance to come on when he does not start, applied to this game's chance of not starting.
  const benchRate = record && record.s < 1 ? record.o / (1 - record.s) : 0;
  // A forecast's 0% (owner, 23 Nov 2026: an injured Kvaratskhelia had xS 14 from his record's 29% to come on): such players came on in
  // 6% of games, whatever their record; an announced eleven without him keeps his bench chance.
  const zero = !confirmed && start === 0;
  const on = injured || start === null || !record ? 0 : zero ? ZERO_START_ON : startSource === "record" ? record.o : Math.min(1 - start, (1 - start) * benchRate);
  const form = record?.x ?? (past.length >= 3 ? past.reduce((a, b) => a + b, 0) / past.length : null);
  // Sofix's own xS: the next game's from the market, any later one's from xs_ahead (plans/xs-ahead.md), the same model either way.
  const later = sameGame ? null : aheadGame(records?.ahead?.[card.player], game.competition.slug, kickoff);
  // Sofix v3, the default since 24 Nov 2026: its whole model (two scores, the decisive chance, their spreads) when the game has it, and its
  // average then stands for Sofix's score, as v1's did; without it Sofix v1's number stays (no made-up v3).
  const shape: V3Shape | null = (sameGame ? sofix.v3 : later?.[7]) ?? null;
  const v3Mean = shape ? shape[0] * shape[2] + (1 - shape[0]) * shape[1] : null;
  const scores: Partial<Record<ScoreRank, number | null>> = { sofix: v3Mean ?? (sameGame ? sofix.mu ?? null : later?.[4] ?? null), sorare: projection ?? null, form };
  const score = firstOf(scoreOrder(records, game.competition.slug), scores);
  const club = card.teamSlug ? extras?.club[card.teamSlug] ?? null : null;
  return {
    card,
    game,
    score: score?.[0] ?? null,
    decisive: sameGame ? sofix.decisive ?? null : null,
    xd: sameGame ? sofix.xd ?? null : null,
    scoreSource: score?.[1] ?? null,
    ...(shape && score?.[1] === "sofix" ? { shape } : {}),
    start,
    startSource,
    ...(fix && said_ !== null ? { startSaid: said_ } : {}),
    on,
    benchScore: record?.b ?? null,
    ...(injured ? { injured } : {}),
    ...(record?.short ? { short: true } : {}),
    confirmed: confirmed !== null,
    startUrl: sameGame && startSource === "futbolfantasy" ? sofix.ffMatch?.url ?? null : null,
    past,
    bonus: (card.bonus !== null && card.bonus > 1 ? card.bonus - 1 : 0) + (club ?? 0),
    club,
  };
}

/** Arcade step 5 reads the published pack odds through this extension. */
export const ARCADE_PACKS_VERSION = "0.4.14";
const PackOddsAnswer = z.object({ currentUser: z.object({ setBoard: z.object({ myCurrentStep: z.object({ cardPacks: z.array(z.record(s, z.unknown())).nullish() }).nullable() }).nullable() }).nullable() });
const SlotOdds = z.array(z.object({ playerOdds: z.array(z.object({ probabilityBasisPoint: n, player: z.object({ slug: s }) })) }));

/** Merges Sorare's answers (two slots each) into each pack's slots: player → chance. Exported for the tests. */
export function parsePackOdds(answers: unknown[]): PackOdds {
  const out: PackOdds = {};
  for (const answer of answers) {
    const parsed = PackOddsAnswer.safeParse(answer);
    for (const pack of (parsed.success ? parsed.data.currentUser?.setBoard?.myCurrentStep?.cardPacks : null) ?? []) {
      const slug = typeof pack.slug === "string" ? pack.slug : null;
      if (!slug) continue;
      for (const [key, value] of Object.entries(pack)) {
        const index = /^s(\d)$/.exec(key)?.[1];
        const tiers = SlotOdds.safeParse(value);
        if (index === undefined || !tiers.success || !tiers.data.length) continue;
        const slot: Record<string, number> = {};
        for (const tier of tiers.data) for (const o of tier.playerOdds) slot[o.player.slug] = (slot[o.player.slug] ?? 0) + o.probabilityBasisPoint / 10_000;
        (out[slug] ??= [])[Number(index)] = slot;
      }
    }
  }
  for (const slug of Object.keys(out)) out[slug] = out[slug]!.filter(Boolean);
  return out;
}

/** Pack odds with each slot's tiers and each player's club (Icon and Star chances, mission maths): extension 0.4.18. */
export const ARCADE_TIERS_VERSION = "0.4.18";

/** "Work out the packs": the current step's packs' odds, a few large answers (about 2 MB each), on a click only. */
export async function readPackOdds(slots: number): Promise<{ odds: PackOdds; tiers: TierOdds } | "outdated" | null> {
  const extension = await pingExtension();
  if (!extension) return (await readCopy<{ odds: PackOdds; tiers: TierOdds }>("sofix-arcade-pack-odds"))?.value ?? null;
  if (!extensionAtLeast(extension.version, ARCADE_TIERS_VERSION)) return "outdated";
  const answers: unknown[] = [];
  for (let i = 0; i < Math.min(slots, 10); i += 2) {
    const answer = Answer.safeParse(await askExtension({ type: "sorare", step: "arcade-pack-odds", slots: i + 1 < slots ? [i, i + 1] : [i] }, 60_000));
    if (!answer.success || answer.data.state !== "ok") return null;
    answers.push(answer.data.data);
  }
  if (!answers.length) return null;
  const read = { odds: parsePackOdds(answers), tiers: parseTierOdds(answers) };
  shareCopy("sofix-arcade-pack-odds", read);
  return read;
}

/** A collection mission: what it counts (players, clubs or leagues; none named means any card of the set) and how far you are. */
export type ArcadeCollection = { id: string; kind: string; title: string; description: string; progress: number; target: number; expired: boolean; done: boolean; rewards: string[]; players: string[]; teams: { slug: string; name: string }[]; leagues: string[] };
const CollectTask = z.object({
  __typename: s, id: s, title: opt(s), description: opt(s), progress: opt(n), target: opt(n), expired: opt(z.boolean()), aasmState: opt(s),
  rewardConfigs: opt(z.array(Reward)), players: opt(z.array(z.object({ slug: s }))), specifiedTeams: opt(z.array(z.object({ slug: opt(s), name: opt(s) }))), competitions: opt(z.array(z.object({ slug: s }))),
});
const CollectionAnswer = z.object({ currentUser: z.object({ tracks: opt(z.array(z.unknown())), setBoard: opt(z.object({ myCollectionTasks: opt(z.array(z.unknown())) })) }).nullable() });

/** Sorare's collection missions, each once, open ones first. */
export function parseCollection(answer: unknown): ArcadeCollection[] {
  const parsed = CollectionAnswer.safeParse(answer);
  if (!parsed.success || !parsed.data.currentUser) return [];
  const all = [...(parsed.data.currentUser.tracks ?? []), ...(parsed.data.currentUser.setBoard?.myCollectionTasks ?? [])];
  const out = new Map<string, ArcadeCollection>();
  for (const raw of all) {
    const t = CollectTask.safeParse(raw);
    if (!t.success || out.has(t.data.id) || t.data.target == null) continue;
    out.set(t.data.id, {
      id: t.data.id, kind: t.data.__typename, title: t.data.title ?? t.data.__typename, description: t.data.description ?? "", progress: t.data.progress ?? 0, target: t.data.target,
      expired: Boolean(t.data.expired), done: (t.data.progress ?? 0) >= t.data.target || /claim|complete/i.test(t.data.aasmState ?? ""), rewards: (t.data.rewardConfigs ?? []).map(rewardLabel),
      players: (t.data.players ?? []).map((p) => p.slug), teams: (t.data.specifiedTeams ?? []).flatMap((x) => (x.slug ? [{ slug: x.slug, name: x.name ?? x.slug }] : [])), leagues: (t.data.competitions ?? []).map((c) => c.slug),
    });
  }
  return [...out.values()].sort((a, b) => Number(a.done || a.expired) - Number(b.done || b.expired));
}

/** Your collection missions, from your Sorare tab (one question). Null when the extension is older or Sorare did not answer. */
export async function readArcadeCollection(): Promise<ArcadeCollection[] | "outdated" | null> {
  const extension = await pingExtension();
  if (!extension) return (await readCopy<ArcadeCollection[]>("sofix-arcade-collection"))?.value ?? null;
  if (!extensionAtLeast(extension.version, ARCADE_TIERS_VERSION)) return "outdated";
  const answer = Answer.safeParse(await askExtension({ type: "sorare", step: "arcade-collection" }, 25_000));
  if (!answer.success || answer.data.state !== "ok") return null;
  const read = parseCollection(answer.data.data);
  shareCopy("sofix-arcade-collection", read);
  return read;
}

/** Live: your lineups again, from your Sorare tab (one small question). Null when Sorare did not answer. */
export async function readArcadeLineups(): Promise<Map<string, ArcadeLineup[]> | null> {
  const answer = Answer.safeParse(await askExtension({ type: "sorare", step: "arcade-lineups" }, 25_000));
  if (answer.success && answer.data.state === "ok") {
    const read = parseLineups(answer.data.data);
    shareCopy("sofix-arcade-lineups", [...read]);
    return read;
  }
  if (await pingExtension()) return null;
  const copy = await readCopy<[string, ArcadeLineup[]][]>("sofix-arcade-lineups");
  return copy ? new Map(copy.value) : null;
}

export type DecisiveGame = { mins: number; stats: string[] | null; date?: string; started?: boolean | null };
const DecisiveScore = z.object({
  scoreStatus: opt(s), anyGame: opt(z.object({ date: s })),
  anyPlayerGameStats: opt(z.object({ minsPlayed: opt(n), gameStarted: opt(z.union([z.boolean(), n])) })), detailedScore: opt(z.array(z.object({ stat: s, statValue: n }))),
}).nullable();
const DecisiveAnswer = z.object({ players: z.array(z.object({ slug: s, playerGameScores: z.array(DecisiveScore).nullish(), allPlayerGameScores: z.object({ nodes: z.array(DecisiveScore), pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: s.nullable() }).optional() }).nullish() })) });

function decisiveResponse(answer: unknown) {
  const root = answer && typeof answer === "object" ? answer as Record<string, unknown> : {};
  return DecisiveAnswer.safeParse(Array.isArray(root.players) ? root : { players: Object.values(root).filter((v) => v && typeof v === "object" && "slug" in v) });
}

/** Unknown detailed stats stay unknown, rather than becoming a failed target. */
export function parseDecisive(answer: unknown): Record<string, DecisiveGame[]> {
  const parsed = decisiveResponse(answer);
  if (!parsed.success) return {};
  return Object.fromEntries(parsed.data.players.map((p) => [p.slug, (p.allPlayerGameScores?.nodes ?? p.playerGameScores ?? []).flatMap((g) => (g && (!g.scoreStatus || g.scoreStatus === "FINAL") ? [{
    mins: g.anyPlayerGameStats?.minsPlayed ?? 0, date: g.anyGame?.date,
    started: g.anyPlayerGameStats?.gameStarted == null ? null : Boolean(g.anyPlayerGameStats.gameStarted),
    stats: g.detailedScore == null ? null : g.detailedScore.filter((d) => d.statValue > 0).map((d) => d.stat),
  }] : []))]));
}

/** Shared, cached history: queued named-player requests, with pagination until forty appearances or source exhaustion. */
export async function readDecisive(players: string[], before = new Date().toISOString(), signal?: AbortSignal, progress?: (rows: Record<string, DecisiveGame[]>, done: number, total: number) => void): Promise<Record<string, DecisiveGame[]> | null> {
  const key = `sofix-mission-history-v3:${before}:${[...players].sort().join(",")}`;
  try {
    const kept = JSON.parse(localStorage.getItem(key) ?? "null") as { at: number; rows: Record<string, DecisiveGame[]> } | null;
    if (kept && Date.now() - kept.at < 6 * 3_600_000) return kept.rows;
  } catch { /* Browser storage is optional. */ }
  const extension = await pingExtension();
  if (!extension || !extensionAtLeast(extension.version, "0.4.17")) return null;
  const out: Record<string, DecisiveGame[]> = {};
  const after: Record<string, string> = {};
  const pending: string[] = [];
  let done = 0;
  const playerKey = (player: string) => `sofix-mission-player-v1:${before}:${player}`;
  for (const player of players) {
    try {
      const kept = JSON.parse(localStorage.getItem(playerKey(player)) ?? "null") as { at: number; rows: DecisiveGame[]; cursor?: string; complete: boolean } | null;
      if (kept && Date.now() - kept.at < 6 * 3_600_000) {
        out[player] = kept.rows;
        if (kept.complete) { done += 1; continue; }
        if (kept.cursor) after[player] = kept.cursor;
      }
    } catch { /* Optional cache. */ }
    pending.push(player);
  }
  progress?.({ ...out }, done, players.length);
  while (pending.length) {
    if (signal?.aborted) return null;
    const batch = pending.splice(0, 1);
    if (typeof document !== "undefined") await new Promise((done) => setTimeout(done, 350));
    if (signal?.aborted) return null;
    const answer = Answer.safeParse(await askExtension({ type: "sorare", step: "arcade-decisive", players: batch, before, after }, 25_000));
    if (!answer.success || answer.data.state !== "ok") return null;
    const parsed = decisiveResponse(answer.data.data);
    if (!parsed.success || batch.some((p) => !parsed.data.players.some((r) => r.slug === p))) return null;
    const rows = parseDecisive(answer.data.data);
    for (const p of batch) {
      out[p] = [...out[p] ?? [], ...rows[p] ?? []];
      const page = parsed.data.players.find((r) => r.slug === p)?.allPlayerGameScores?.pageInfo;
      if (out[p].filter((g) => g.mins > 0).length < 40 && page?.hasNextPage) {
        if (!page.endCursor || after[p] === page.endCursor) return null;
        after[p] = page.endCursor;
        pending.push(p);
      } else { done += 1; }
      try {
        localStorage.setItem(playerKey(p), JSON.stringify({ at: Date.now(), rows: out[p], cursor: after[p], complete: !pending.includes(p) }));
      } catch { /* A full cache never stops the read. */ }
    }
    progress?.({ ...out }, done, players.length);
  }
  try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), rows: out })); } catch { /* Storage unavailable. */ }
  return out;
}

/**
 * Removes Arcade data this browser can never use again, on load (9 Nov 2026: localStorage was 2.5 M characters full): another set's
 * extras, picks, batch and aim, extras saved under an older version, and start % reads past their 6 hours. Picks of another board of
 * this set stay (a restart can bring its step back). Returns the keys removed.
 */
export function pruneArcadeStorage(storage: Pick<Storage, "length" | "key" | "getItem" | "removeItem">, set: string, now: number): string[] {
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((k): k is string => !!k?.startsWith("sofix-arcade-"));
  const gone = keys.filter((key) => {
    const extras = /^sofix-arcade-extras:(?:(\d+):)?([^:]+)$/.exec(key);
    if (extras) return extras[1] !== String(EXTRAS_VERSION) || extras[2] !== set;
    const picks = /^sofix-arcade-(?:teams|batch|aim):([^:]+):/.exec(key);
    if (picks) return picks[1] !== set;
    if (key.startsWith("sofix-arcade-bench:")) {
      try {
        const at = (JSON.parse(storage.getItem(key) ?? "null") as { at?: unknown } | null)?.at;
        return typeof at !== "number" || now - at >= BENCH_KEEP_MS;
      } catch { return true; }
    }
    return false;
  });
  gone.forEach((key) => storage.removeItem(key));
  return gone;
}
