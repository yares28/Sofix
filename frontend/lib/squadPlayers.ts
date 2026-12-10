import type { Sheets } from "./playerSheet";
import { peers, POSITION_WORD, rankGroups, type DeskEntry, type Rank, type Roles } from "./playerDesk";

/**
 * What Squads shows of each player (owner, 10 Dec 2026): two stats of his position ranked under his card, and a summary of his player page
 * when the card is tapped. Built on the server from the stat sheets and the player desk, the same numbers as his page; pure and browser-safe.
 */
export type StatRank = { name: string; value: string; rank: number; tone: Rank["tone"] };
export type SquadPlayerSummary = {
  role: string | null;
  age: number | null;
  nation: string | null;
  eurIn: number | null;
  eurClassic: number | null;
  form: [l5: number | null, l15: number | null, l40: number | null];
  /** all-around a start (his score above the decisive level), signed */
  aa: number | null;
  /** his position in words ("forwards") and how many of it he is ranked among */
  group: string | null;
  of: number;
  stats: StatRank[];
  best: StatRank[];
  weak: StatRank | null;
  /** his last starts, oldest first: [date, opponent, crest, score] */
  last: [string, string, string | null, number][];
  /** [role, starts, all-around per 90, the role's usual] */
  roles: [string, number, number, number | null][];
  /** each card position Sorare scored him as, best first: [position word, score] */
  positions: [string, number][];
};

/** The two stats his position is judged on, as named in the rank groups. */
export const CARD_STATS: Record<string, [string, string]> = {
  GK: ["Saves", "Clean sheets"],
  DEF: ["Clearances", "Duels won"],
  MID: ["Chances created", "Duels won"],
  FWD: ["Goals", "Shots on target"],
};
const ZERO = /^0(\.0+)?%?$/;

export function summaryOf(slug: string, sheets: Sheets, desk: DeskEntry | null, roles: Roles | null): SquadPlayerSummary | null {
  const sheet = sheets.players[slug];
  if (!sheet && !desk) return null;
  const among = sheet ? peers(sheets, slug, roles?.leagues ?? {}, false) : [];
  const rows = sheet ? rankGroups(sheets, slug, among).flatMap((g) => g.rows) : [];
  const short = (r: Rank): StatRank => ({ name: r.name, value: r.value, rank: r.rank, tone: r.tone });
  const named = new Map(rows.map((r) => [r.name, r]));
  // what he is best and worst at: a stat he has none of says nothing of him
  const real = rows.filter((r) => !ZERO.test(r.value) && r.name !== "Average, last 10").sort((a, b) => a.rank - b.rank);
  const best = real.slice(0, 4);
  const weak = real.length > 4 ? real.at(-1)! : null;
  const p = desk?.profile;
  return {
    role: roles?.usual[slug] ?? null,
    age: p?.age ?? null,
    nation: p?.nation ?? null,
    eurIn: p?.eurIn ?? null,
    eurClassic: p?.eurClassic ?? null,
    form: [p?.l5 ?? null, p?.l15 ?? null, p?.l40 ?? null],
    aa: sheet?.p90?.n ? sheet.p90.aa / sheet.p90.n : null,
    group: sheet ? `${(POSITION_WORD[sheet.pos] ?? sheet.pos).toLowerCase()}s` : null,
    of: among.length,
    stats: sheet ? (CARD_STATS[sheet.pos] ?? []).flatMap((n) => (named.get(n) ? [short(named.get(n)!)] : [])) : [],
    best: best.map(short),
    weak: weak && weak.tone !== "top" ? short(weak) : null,
    last: (desk?.last ?? []).map(([date, opponent, crest, , score]) => [date, opponent, crest, score]),
    roles: (desk?.roles ?? []).map(([role, n, raw, , norm]) => [role, n, raw, norm]),
    positions: Object.entries(desk?.positions?.avg ?? {}).sort((a, b) => b[1] - a[1]).map(([pos, v]) => [POSITION_WORD[pos] ?? pos, Math.round(v)]),
  };
}
