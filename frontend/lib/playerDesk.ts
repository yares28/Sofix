import { z } from "zod";
import type { Position, Sheet, Sheets } from "./playerSheet";
import { BOARD_OF, fdrOf, nameMatch, type FdrFixture } from "./arcadeFdr";

/**
 * The player desk (plans/score-timelines.md F, J, T; backend app/sorare/player_desk.py, published by the timelines job): who he is, his last ten
 * starts with their crests, his roles, his cards' positions scored by Sorare and the best card to buy. Pure and safe for the browser;
 * lib/playerDeskData.ts reads the blocks.
 */
const Profile = z.object({
  l5: z.number().nullish(), l15: z.number().nullish(), l40: z.number().nullish(),
  age: z.number().nullish(), shirt: z.number().nullish(), nation: z.string().nullish(),
  // the lowest price of each kind; `Est`: none listed, Sorare's market value instead
  eurIn: z.number().nullish(), eurClassic: z.number().nullish(), eurInEst: z.boolean().nullish(), eurClassicEst: z.boolean().nullish(),
  cardPositions: z.array(z.string()).nullish(),
});
/** [date, opponent, crest (null: Sorare has none), H/A, his score] */
const Start = z.tuple([z.string(), z.string(), z.string().nullable(), z.enum(["H", "A"]), z.number()]);
/** [role, starts, all-around per 90, the same pulled to the role's average, the role's average, his usual shape in it] */
const Role = z.tuple([z.string(), z.number(), z.number(), z.number(), z.number().nullable(), z.string().nullable()]);
/** [season, position, in-season, picture] */
const Card = z.tuple([z.number(), z.string(), z.boolean(), z.string().nullable()]);
/** [kind, position, a game as it, € lowest price, points per €] */
const Buy = z.tuple([z.enum(["in-season", "classic"]), z.string(), z.number(), z.number(), z.number()]);
export const DeskEntrySchema = z.object({
  club: z.string().nullish(),
  league: z.string().nullish(),
  last: z.array(Start).default([]),
  profile: Profile.optional(),
  roles: z.array(Role).optional(),
  positions: z.object({
    avg: z.record(z.string(), z.number()),
    games: z.array(z.tuple([z.string(), z.string(), z.string().nullable(), z.enum(["H", "A"]), z.record(z.string(), z.number())])),
  }).optional(),
  cards: z.array(Card).optional(),
  buy: z.array(Buy).optional(),
});
export type DeskEntry = z.infer<typeof DeskEntrySchema>;
export const RolesSchema = z.object({
  usual: z.record(z.string(), z.string()),
  leagues: z.record(z.string(), z.string()),
  crests: z.record(z.string(), z.string()).default({}),
  norms: z.record(z.string(), z.number()),
});
export type Roles = z.infer<typeof RolesSchema>;

export const ROLE_NAME: Record<string, string> = {
  GK: "Goalkeeper", RB: "Right-back", CB: "Centre-back", LB: "Left-back", RWB: "Right wing-back", LWB: "Left wing-back",
  DM: "Holding mid", CM: "Central mid", AM: "Attacking mid", RM: "Right mid", LM: "Left mid", RW: "Right winger", LW: "Left winger", ST: "Striker",
};
/** Where a role stands on a pitch drawn 132 x 196 with his side attacking upwards. */
export const ROLE_SPOT: Record<string, [number, number]> = {
  GK: [66, 180], RB: [110, 142], CB: [66, 150], LB: [22, 142], RWB: [112, 116], LWB: [20, 116], DM: [66, 126],
  CM: [66, 98], RM: [110, 92], LM: [22, 92], AM: [66, 66], RW: [106, 46], LW: [26, 46], ST: [66, 26],
};
export const POSITION_WORD: Record<string, string> = { GK: "Goalkeeper", DEF: "Defender", MID: "Midfielder", FWD: "Forward" };

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * The crest of a club known by a short name ("Real Betis", from xs_ahead) among Sorare's full names ("Real Betis Balompié"): the same name, else
 * the one name that holds every word of it with the fewest words besides ("Barcelona" is FC Barcelona, not Espanyol de Barcelona). Null when two
 * tie or none fits: the page draws a shield rather than a wrong crest.
 */
export function crestFor(name: string, crests: Record<string, string>): string | null {
  const want = fold(name);
  if (!want) return null;
  const words = want.split(" ");
  let best: string | null = null;
  let extra = Infinity;
  let tie = false;
  for (const [full, url] of Object.entries(crests)) {
    const have = fold(full).split(" ");
    if (have.join(" ") === want) return url;
    if (!words.every((w) => have.includes(w))) continue;
    const more = have.length - words.length;
    if (more < extra) [best, extra, tie] = [url, more, false];
    else if (more === extra) tie = true;
  }
  return tie ? null : best;
}

/**
 * His games ahead with the boards' word on each: his side's FDR, and the board's crest where the timelines job saw no such club (a Europa
 * League opponent from Israel). The board fixture is the one of the same league within four days (Sorare times some games at midnight)
 * whose side across from his is named like his opponent, nearest first. A game no board holds is left as it was.
 */
export function withBoards<G extends { kickoff: string; competition: string; venue: "H" | "A"; opponent: string; crest: string | null }>(
  games: G[], fixtures: FdrFixture[], crests: Map<string, string | null>,
): (G & { fdr?: { band: number; title: string } })[] {
  return games.map((g) => {
    const league = BOARD_OF[g.competition];
    const at = Date.parse(g.kickoff);
    const found = fixtures
      .filter((f) => f.league === league && Math.abs(Date.parse(f.kickoff) - at) <= 4 * 86_400_000)
      .map((f) => ({ f, score: nameMatch(g.opponent, (g.venue === "H" ? f.away : f.home).name), gap: Math.abs(Date.parse(f.kickoff) - at) }))
      .filter((m) => m.score > 0)
      .sort((a, b) => b.score - a.score || a.gap - b.gap)[0]?.f;
    if (!found) return g;
    const [his, theirs] = g.venue === "H" ? [found.home, found.away] : [found.away, found.home];
    const { band, title } = fdrOf(his);
    return { ...g, crest: g.crest ?? crests.get(theirs.code) ?? null, ...(band ? { fdr: { band, title } } : {}) };
  });
}

/** One line of where he ranks: the stat, his number per start, his place, how many he is ranked among, and how many times he did it
 *  (null for a share of his duels and for a stat where few is better). */
export type Rank = { name: string; value: string; rank: number; of: number; times: number | null; tone: "top" | "mid" | "low" };
export type RankGroup = { name: string; rows: Rank[] };

const count = (s: Sheet, ...keys: string[]) => keys.reduce((sum, k) => sum + (s.season[k]?.[0] ?? 0), 0);
const L10 = (s: Sheet) => (s.last.length ? s.last.reduce((a, r) => a + r[0], 0) / s.last.length : null);
const share = (s: Sheet) => (s.seasonStarts ? s.cs / s.seasonStarts : null);
/** The duels he wins of all he is in: how few he loses also says how few he is in (13 Dec 2026). */
const duels = (s: Sheet) => { const won = count(s, "duel_won"), all = won + count(s, "duel_lost"); return all ? won / all : null; };
type Metric = { name: string; of: (s: Sheet) => number | null; low?: boolean; pct?: boolean; /** not a count of things done in his starts */ uncounted?: boolean };
const OUTFIELD: { name: string; metrics: Metric[] }[] = [
  { name: "Scoring", metrics: [
    { name: "Average, last 10", of: L10, uncounted: true },
    { name: "Shots on target", of: (s) => count(s, "ontarget_scoring_att") },
    { name: "Assists", of: (s) => count(s, "goal_assist") },
    { name: "Clean sheets", of: share, pct: true },
    { name: "Chances created", of: (s) => count(s, "big_chance_created", "adjusted_total_att_assist") },
    { name: "Decisive starts", of: (s) => s.decAll, pct: true },
    { name: "Goals", of: (s) => count(s, "goals") },
  ] },
  { name: "On the ball", metrics: [
    { name: "Final-third passes", of: (s) => count(s, "successful_final_third_passes") },
    { name: "Possession won", of: (s) => count(s, "poss_won") },
    { name: "Accurate passes", of: (s) => count(s, "accurate_pass") },
    { name: "Fewest duels lost", of: (s) => count(s, "duel_lost"), low: true },
    { name: "Dribbles won", of: (s) => count(s, "won_contest") },
    { name: "Fewest possessions lost", of: (s) => count(s, "poss_lost_ctrl"), low: true },
    { name: "Duels won", of: (s) => count(s, "duel_won") },
    { name: "Duels won %", of: duels, pct: true, uncounted: true },
  ] },
  { name: "Defending", metrics: [
    { name: "Tackles won", of: (s) => count(s, "won_tackle") },
    { name: "Crosses blocked", of: (s) => count(s, "blocked_cross") },
    { name: "Fewest errors to a shot", of: (s) => count(s, "error_lead_to_shot", "error_lead_to_goal"), low: true },
    { name: "Fewest fouls", of: (s) => count(s, "fouls"), low: true },
    { name: "Blocks", of: (s) => count(s, "outfielder_block") },
    { name: "Interceptions", of: (s) => count(s, "interception_won") },
    { name: "Clearances", of: (s) => count(s, "effective_clearance") },
  ] },
];
const KEEPER: { name: string; metrics: Metric[] }[] = [
  { name: "Scoring", metrics: [
    { name: "Average, last 10", of: L10, uncounted: true },
    { name: "Clean sheets", of: share, pct: true },
    { name: "Decisive starts", of: (s) => s.decAll, pct: true },
    { name: "Fewest goals conceded", of: (s) => count(s, "goals_conceded"), low: true },
  ] },
  { name: "Shot-stopping", metrics: [
    { name: "Saves", of: (s) => count(s, "saves") },
    { name: "Saves inside the box", of: (s) => count(s, "saved_ibox") },
    { name: "Dive saves", of: (s) => count(s, "dive_save") },
    { name: "Penalties saved", of: (s) => count(s, "penalty_save") },
  ] },
  { name: "Box and ball", metrics: [
    { name: "High claims", of: (s) => count(s, "good_high_claim") },
    { name: "Sweeper actions", of: (s) => count(s, "accurate_keeper_sweeper") },
    { name: "Accurate passes", of: (s) => count(s, "accurate_pass") },
    { name: "Accurate long balls", of: (s) => count(s, "accurate_long_balls") },
    { name: "Fewest errors to a shot", of: (s) => count(s, "error_lead_to_shot", "error_lead_to_goal"), low: true },
  ] },
];
const shown = (v: number, pct?: boolean) => (pct ? `${Math.round(v * 100)}%` : v.toFixed(v >= 1 ? 1 : 2));

/** The others of his position he is ranked among: at least eight starts (as the comparison strips), in LaLiga's clubs only when `laliga`. */
export function peers(sheets: Sheets, slug: string, leagues: Record<string, string>, laliga: boolean): [string, Sheet][] {
  const mine = sheets.players[slug];
  if (!mine) return [];
  return Object.entries(sheets.players).filter(([key, s]) =>
    s.pos === mine.pos && (key === slug || s.starts >= 8) && (!laliga || key === slug || leagues[s.team] === "LL"));
}

/**
 * Where he ranks among his position, stat by stat per start, each group best rank first. A stat he has no number for is left out; his rank is
 * one plus those better than him; a stat they all share is left out. The top 15% read as strong, the bottom 30% as weak.
 */
export function rankGroups(sheets: Sheets, slug: string, among: [string, Sheet][]): RankGroup[] {
  const mine = sheets.players[slug];
  if (!mine) return [];
  const groups = (mine.pos as Position) === "GK" ? KEEPER : OUTFIELD;
  return groups.map((group) => ({
    name: group.name,
    rows: group.metrics.flatMap((m): Rank[] => {
      const me = m.of(mine);
      if (me === null || !Number.isFinite(me)) return [];
      const values = among.map(([, s]) => m.of(s)).filter((v): v is number => v !== null && Number.isFinite(v));
      if (values.every((v) => v === me)) return []; // a stat nobody of his position differs on (a forward's tackles: none counted) ranks no one
      const rank = 1 + values.filter((v) => (m.low ? v < me : v > me)).length;
      const of = values.length;
      const tone = rank <= Math.max(1, Math.round(of * 0.15)) ? "top" : rank > of * 0.7 ? "low" : "mid";
      return [{ name: m.name, value: shown(me, m.pct), rank, of, times: m.low || m.uncounted ? null : Math.round(me * mine.seasonStarts), tone }];
    }).sort((a, b) => a.rank - b.rank),
  })).filter((g) => g.rows.length);
}

export const ordinal = (n: number): string => {
  const tens = n % 100;
  return tens >= 11 && tens <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
};

/** The card art to draw for a position: his latest card of it (in-season or not as asked), else his latest of any. */
export function cardOf(cards: DeskEntry["cards"], pos: string, inSeason?: boolean): string | null {
  const own = (cards ?? []).filter((c) => c[1] === pos && (inSeason === undefined || c[2] === inSeason) && c[3]);
  return own.at(-1)?.[3] ?? null;
}
