// The Stats list: who does the most of one action per 90 minutes, from the start and off the bench. Pure: the page reads the daily
// `stat_totals` model (backend app/sorare/sheets.py totals_from_games) and the Sorare market, and the view ranks what these give it.
import { ACTION_LABELS, type Position, type Sheets } from "./playerSheet";
import type { CollectionCard, MarketPlayer } from "./play";

/** Sorare's actions, grouped as the selector shows them. Labels the stat sheet already has are reused. */
export const STAT_GROUPS: { name: string; keys: string[] }[] = [
  { name: "Points", keys: ["aa90", "score90", "aa90eur", "decShare"] },
  { name: "Attacking", keys: ["goals", "goal_assist", "ontarget_scoring_att", "big_chance_created", "big_chance_missed", "adjusted_total_att_assist", "won_contest", "pen_area_entries", "was_fouled", "penalty_won", "assist_penalty_won"] },
  { name: "Passing", keys: ["accurate_pass", "accurate_long_balls", "successful_final_third_passes", "long_pass_own_to_opp_success", "missed_pass", "poss_lost_ctrl"] },
  { name: "Defending", keys: ["won_tackle", "interception_won", "effective_clearance", "outfielder_block", "blocked_cross", "poss_won", "duel_won", "duel_lost", "last_man_tackle", "clearance_off_line", "clean_sheet_60"] },
  { name: "Goalkeeping", keys: ["saves", "saved_ibox", "dive_save", "dive_catch", "penalty_save", "goals_conceded", "good_high_claim", "punches", "gk_smother", "accurate_keeper_sweeper", "cross_not_claimed"] },
  { name: "Bonuses", keys: ["double_double", "triple_double", "triple_triple"] },
  { name: "Mistakes and cards", keys: ["fouls", "error_lead_to_shot", "error_lead_to_goal", "penalty_conceded", "penalty_kick_missed", "own_goals", "yellow_card", "red_card"] },
];

/** Points per 90 (plans/score-timelines.md Feature D): made from his known minutes, never from a guess; missing is left out, not nought. */
export const POINTS = new Set(["aa90", "score90", "aa90eur", "decShare"]);
/** Given once a game, whatever he plays: counted per start. */
export const PER_START = new Set(["clean_sheet_60", "double_double", "triple_double", "triple_triple"]);
/** Judged on his starts alone: every game begins at 35 points, so a short spell off the bench would make a huge score per 90. */
export const STARTS_ONLY = new Set(["score90", "decShare", ...PER_START]);

/** Which of his minutes count, and the fewest he needs: off the bench few players have many, so its list starts lower and is rougher. */
export const SPELLS = [
  { key: "all", label: "in total", floors: [450, 900, 1800] },
  { key: "start", label: "as a starter", floors: [450, 900, 1800] },
  { key: "bench", label: "off the bench", floors: [200, 400, 600] },
] as const;
export type Spell = (typeof SPELLS)[number]["key"];

const MORE_LABELS: Record<string, string> = {
  aa90: "All-around points per 90", score90: "Score per 90", aa90eur: "All-around per 90 per €", decShare: "Share from decisive actions",
  penalty_won: "Penalties won", assist_penalty_won: "Penalties won for a goal", clearance_off_line: "Clearances off the line",
  clean_sheet_60: "Clean sheets (60 min)", dive_catch: "Dive catches", cross_not_claimed: "Crosses not claimed",
  double_double: "Double-doubles", triple_double: "Triple-doubles", triple_triple: "Triple-triples",
  penalty_conceded: "Penalties conceded", penalty_kick_missed: "Penalties missed", own_goals: "Own goals",
};

/** A key with no label of its own still shows, by its words ("big_chance_lost" → "Big chance lost"). */
export const statLabel = (key: string): string => ACTION_LABELS[key] ?? MORE_LABELS[key] ?? (key.charAt(0).toUpperCase() + key.slice(1)).replace(/_/g, " ");

/** Games, minutes, score, its all-around and decisive parts, and the count of every action (in the order of the model's `keys`). */
export type Tally = { n: number; mins: number; score: number; aa: number; dec: number; v: number[] };
export type StatTotals = { asOf: string; keys: string[]; players: Record<string, { pos: Position; start: Tally | null; bench: Tally | null }> };

/** One player of the list: his card (yours when you own one), crest, Limited in-season price when known, and his two tallies. */
export type StatPlayer = {
  slug: string; name: string; club: string | null; crest: string | null; pic: string; mine: boolean; pos: Position; eur: number | null;
  start: Tally | null; bench: Tally | null;
};
/** What the list is asked: the stat, which minutes count, the fewest he needs and the position (all when left out). */
export type Ask = { key: string; spell: Spell; min: number; pos?: Position };
export type Ranked = StatPlayer & { value: number; mins: number; starts: number; subs: number };
export type StatGroup = { name: string; stats: { key: string; label: string }[] };

const RARITY = ["unique", "super_rare", "rare", "limited"];
const rank = (card: CollectionCard) => (RARITY.indexOf(card.rarity) + 1 || 9) * 2 + (card.inSeason ? 0 : 1);

/** Until the daily job has published `stat_totals`, the same numbers from the stat sheets, which hold starts only. */
export function totalsFromSheets(sheets: Sheets): StatTotals {
  const keys = [...new Set(Object.values(sheets.players).flatMap((sheet) => Object.keys(sheet.season)))].sort();
  const timed = Object.entries(sheets.players).filter(([, sheet]) => sheet.p90?.mins);
  return {
    asOf: sheets.asOf,
    keys,
    players: Object.fromEntries(timed.map(([slug, sheet]) => [slug, { pos: sheet.pos, bench: null, start: { ...sheet.p90!, v: keys.map((key) => (sheet.season[key]?.[0] ?? 0) * sheet.p90!.n) } }])),
  };
}

/**
 * Every current LaLiga player (the market) with the minutes some list asks for; one who left the league is left out. A player you
 * own is drawn as your own card, the rarest (in-season first).
 */
export function statPlayers(totals: StatTotals, market: MarketPlayer[], collection: CollectionCard[] = []): StatPlayer[] {
  const yours = new Map<string, CollectionCard>();
  for (const card of collection) {
    const held = yours.get(card.player);
    if (!held || rank(card) < rank(held)) yours.set(card.player, card);
  }
  const out: StatPlayer[] = [];
  for (const player of market) {
    const did = totals.players[player.slug];
    if (!did || !SPELLS.some(({ key, floors }) => (tally(did, key)?.mins ?? 0) >= floors[0])) continue;
    const card = yours.get(player.slug);
    out.push({ slug: player.slug, name: player.name, club: player.club, crest: player.crest, pic: card?.pic ?? player.pic, mine: !!card, pos: did.pos, eur: player.eur ?? null, start: did.start, bench: did.bench });
  }
  return out;
}

/** His sums over the minutes asked for: his starts, his spells off the bench, or both together. */
function tally({ start, bench }: Pick<StatPlayer, "start" | "bench">, spell: Spell): Tally | null {
  if (spell !== "all") return spell === "start" ? start : bench;
  if (!start || !bench) return start ?? bench;
  return { n: start.n + bench.n, mins: start.mins + bench.mins, score: start.score + bench.score, aa: start.aa + bench.aa, dec: start.dec + bench.dec, v: start.v.map((count, i) => count + (bench.v[i] ?? 0)) };
}

/** His number for the stat over these minutes, undefined when there is none (an action never done, no price). */
export function statOf(player: StatPlayer, keys: string[], key: string, spell: Spell): number | undefined {
  const sum = tally(player, STARTS_ONLY.has(key) ? "start" : spell);
  if (!sum?.mins) return undefined;
  const per90 = (total: number) => (total / sum.mins) * 90;
  if (key === "aa90") return per90(sum.aa);
  if (key === "score90") return per90(sum.score);
  if (key === "aa90eur") return player.eur ? per90(sum.aa) / player.eur : undefined;
  if (key === "decShare") return sum.score > 0 ? sum.dec / sum.score : undefined;
  const count = sum.v[keys.indexOf(key)];
  return count ? (PER_START.has(key) ? count / sum.n : per90(count)) : undefined;
}

/** The selector's groups: only the actions some player has done, unknown ones in "Other". */
export function statGroups(players: StatPlayer[], keys: string[]): StatGroup[] {
  const seen = new Set([...POINTS, ...keys].filter((key) => players.some((player) => statOf(player, keys, key, "all") !== undefined)));
  const known = new Set(STAT_GROUPS.flatMap((group) => group.keys));
  const other = [...seen].filter((key) => !known.has(key)).sort();
  return [...STAT_GROUPS, { name: "Other", keys: other }]
    .map((group) => ({ name: group.name, stats: group.keys.filter((key) => seen.has(key)).map((key) => ({ key, label: statLabel(key) })) }))
    .filter((group) => group.stats.length > 0);
}

/** Who is ranked: players with the minutes asked for, of one position or all, each with his number (if any) and what it rests on. */
function field(players: StatPlayer[], keys: string[], { key, spell, min, pos }: Ask): (Omit<Ranked, "value"> & { value?: number })[] {
  const over = STARTS_ONLY.has(key) ? "start" : spell;
  return players
    .filter((player) => !pos || player.pos === pos)
    .map((player) => ({
      ...player,
      value: statOf(player, keys, key, over),
      mins: tally(player, over)?.mins ?? 0,
      starts: over === "bench" ? 0 : (player.start?.n ?? 0),
      subs: over === "start" ? 0 : (player.bench?.n ?? 0),
    }))
    .filter((player) => player.mins >= min);
}

/** The players with the minutes asked for and a number for the stat, highest first (more minutes first on a tie). */
export function leaders(players: StatPlayer[], keys: string[], ask: Ask, limit = 50): Ranked[] {
  return field(players, keys, ask)
    .filter((player): player is Ranked => player.value !== undefined)
    .sort((a, b) => b.value - a.value || b.mins - a.mins || a.name.localeCompare(b.name))
    .slice(0, limit);
}

/**
 * How many players are ranked and their average; a player with no number for the action never did it, so counts as none. A points
 * number missing (no price kept) is unknown, not nought: that player is left out.
 */
export function fieldAverage(players: StatPlayer[], keys: string[], ask: Ask): { players: number; mean: number } {
  const ranked = field(players, keys, ask).filter((player) => !POINTS.has(ask.key) || player.value !== undefined);
  return { players: ranked.length, mean: ranked.reduce((sum, player) => sum + (player.value ?? 0), 0) / (ranked.length || 1) };
}

/** What his number rests on: "7 starts · 27 off the bench"; minutes beside it when there is only one of the two. */
export function playedLine({ starts, subs, mins }: { starts: number; subs: number; mins?: number }): string {
  const parts = [starts ? `${starts} ${starts === 1 ? "start" : "starts"}` : "", subs ? `${subs} off the bench` : ""].filter(Boolean);
  return parts.length === 1 && mins ? `${parts[0]} · ${mins.toLocaleString("en-GB")} min` : parts.join(" · ");
}

/** A mean as the page prints it: two decimals under ten (0.92 goals), one above (84.5 passes). */
export const statValue = (value: number): string => value.toFixed(value >= 10 ? 1 : 2);

/** A number in its own unit: points per 90 with one decimal, per € with two, a share as a percentage, an action as `statValue`. */
export const statShown = (key: string, value: number): string =>
  key === "decShare" ? `${Math.round(value * 100)}%` : key === "aa90eur" ? value.toFixed(2) : key === "aa90" || key === "score90" ? value.toFixed(1) : statValue(value);

/** What the sentence says around the stat word: "Most [all-around points] per 90", "Most of his score from [decisive actions]". */
export function statSentence(key: string, label: string): { lead: string; word: string; per: string } {
  if (key === "aa90") return { lead: "Most", word: "All-around points", per: "per 90" };
  if (key === "score90") return { lead: "Most", word: "Score", per: "per 90" };
  if (key === "aa90eur") return { lead: "Most", word: "All-around points", per: "per 90, per €" };
  if (key === "decShare") return { lead: "Most of his score from", word: "Decisive actions", per: "" };
  return { lead: "Most", word: label, per: PER_START.has(key) ? "per start" : "per 90" };
}
