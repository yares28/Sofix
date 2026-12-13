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
  /** the three on his card */ card: StatRank[];
  best: StatRank[];
  weak: StatRank | null;
  /** his last starts, oldest first: [date, opponent, crest, score] */
  last: [string, string, string | null, number][];
  /** [role, starts, all-around per 90, the role's usual] */
  roles: [string, number, number, number | null][];
  /** each card position Sorare scored him as, best first: [position word, score] */
  positions: [string, number][];
};

/** What a card says of him (owner, 13 Dec 2026): the three things he does that rank highest among his position. A "fewest" stat is left
 *  out (few duels lost can mean few duels), and duels are said once. `ranks`: best first. */
export function cardStats(ranks: Rank[]): StatRank[] {
  const said = new Set<string>();
  return ranks.flatMap(({ name, value, rank, tone }) => {
    const words = name.replace(/ %$/, "").toLowerCase();
    if (name.startsWith("Fewest ") || said.has(words)) return [];
    said.add(words);
    return [{ name: words, value, rank, tone }];
  }).slice(0, 3);
}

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
    card: cardStats(real),
    best: best.map(short),
    weak: weak && weak.tone !== "top" ? short(weak) : null,
    last: (desk?.last ?? []).map(([date, opponent, crest, , score]) => [date, opponent, crest, score]),
    roles: (desk?.roles ?? []).map(([role, n, raw, , norm]) => [role, n, raw, norm]),
    positions: Object.entries(desk?.positions?.avg ?? {}).sort((a, b) => b[1] - a[1]).map(([pos, v]) => [POSITION_WORD[pos] ?? pos, Math.round(v)]),
  };
}
