import type { Sheets } from "./playerSheet";
import { peers, POSITION_WORD, rankGroups, type DeskEntry, type Rank, type Roles } from "./playerDesk";

/**
 * What Squads shows of each player (owner, 10 Dec 2026): his three best ranked stats under his card, and a summary of his player page
 * when the card is tapped. Built on the server from the stat sheets and the player desk, the same numbers as his page; pure and browser-safe.
 */
export type StatRank = { name: string; value: string; rank: number; tone: Rank["tone"] };
export type SquadPlayerSummary = {
  role: string | null;
  age: number | null;
  nation: string | null;
  form: [l5: number | null, l15: number | null, l40: number | null];
  /** all-around a start (his score above the decisive level), signed */
  aa: number | null;
  /** his position in words ("forwards") and how many of it he is ranked among */
  group: string | null;
  of: number;
  best: StatRank[];
  weak: StatRank | null;
  /** his last starts, oldest first: [date, opponent, crest, score] */
  last: [string, string, string | null, number][];
  /** [role, starts, all-around per 90, the role's usual] */
  roles: [string, number, number, number | null][];
  /** each card position Sorare scored him as, best first: [position word, score] */
  positions: [string, number][];
};

/** What a card says of him: the three stats he ranks highest in among his position (owner, 13 Dec 2026), in a few words: his rank
 *  already says whether fewer is better. */
export const cardStats = (s: Pick<SquadPlayerSummary, "best"> | null | undefined): StatRank[] =>
  (s?.best ?? []).slice(0, 3).map((r) => ({ ...r, name: r.name.replace(/^Fewest /, "").toLowerCase() }));

const ZERO = /^0(\.0+)?%?$/;

export function summaryOf(slug: string, sheets: Sheets, desk: DeskEntry | null, roles: Roles | null): SquadPlayerSummary | null {
  const sheet = sheets.players[slug];
  if (!sheet && !desk) return null;
  const among = sheet ? peers(sheets, slug, roles?.leagues ?? {}, false) : [];
  const rows = sheet ? rankGroups(sheets, slug, among).flatMap((g) => g.rows) : [];
  const short = (r: Rank): StatRank => ({ name: r.name, value: r.value, rank: r.rank, tone: r.tone });
  // what he is best and worst at: a stat he has none of says nothing of him
  const real = rows.filter((r) => !ZERO.test(r.value) && r.name !== "Average, last 10").sort((a, b) => a.rank - b.rank);
  const best = real.slice(0, 4);
  const weak = real.length > 4 ? real.at(-1)! : null;
  const p = desk?.profile;
  return {
    role: roles?.usual[slug] ?? null,
    age: p?.age ?? null,
    nation: p?.nation ?? null,
    form: [p?.l5 ?? null, p?.l15 ?? null, p?.l40 ?? null],
    aa: sheet?.p90?.n ? sheet.p90.aa / sheet.p90.n : null,
    group: sheet ? `${(POSITION_WORD[sheet.pos] ?? sheet.pos).toLowerCase()}s` : null,
    of: among.length,
    best: best.map(short),
    weak: weak && weak.tone !== "top" ? short(weak) : null,
    last: (desk?.last ?? []).map(([date, opponent, crest, , score]) => [date, opponent, crest, score]),
    roles: (desk?.roles ?? []).map(([role, n, raw, , norm]) => [role, n, raw, norm]),
    positions: Object.entries(desk?.positions?.avg ?? {}).sort((a, b) => b[1] - a[1]).map(([pos, v]) => [POSITION_WORD[pos] ?? pos, Math.round(v)]),
  };
}
