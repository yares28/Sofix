import type { Sheets } from "./playerSheet";
import { peers, POSITION_WORD, rankGroups, type DeskEntry, type Rank, type Roles } from "./playerDesk";

/**
 * What Squads shows of each player (owner, 10 Dec 2026): his three best ranked stats under his card, and a summary of his player page
 * when the card is tapped. Built on the server from the stat sheets and the player desk, the same numbers as his page; pure and browser-safe.
 */
export type StatRank = { name: string; value: string; /** his place among his position, 0 to 1, lowest best */ place: number; tone: Rank["tone"] };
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

const STRONG = 0.3; // the share of his position a strength stands in
const ENOUGH = 3; // one goal puts a defender above half of them, who have none: what he did fewer times says nothing of him
const LUCK = "Penalties saved"; // hardly any of it is the player: over 124 keepers, nine tenths of the gaps between them are chance

/** A stat he is really good at (owner, 13 Dec 2026): the top 30% of his position, at something he did at least three times. */
export const strong = (r: Rank) => r.name !== LUCK && r.rank <= r.of * STRONG && (r.times === null || r.times >= ENOUGH);

/** "top 8%" or "bottom 18%", rounded up so he never reads better (or worse) than he is. */
export const placeText = (place: number) => (place <= 0.5 ? `top ${Math.max(1, Math.ceil(place * 100))}%` : `bottom ${Math.max(1, Math.ceil((1 - place) * 100))}%`);

const short = (r: Rank): StatRank => ({ name: r.name, value: r.value, place: r.rank / r.of, tone: r.tone });

/** What a card says of him (owner, 13 Dec 2026): the three things he does that rank highest among his position, fewer when he has
 *  fewer strengths. A "fewest" stat is left out (few duels lost can mean few duels), and duels are said once. `ranks`: best first. */
export function cardStats(ranks: Rank[]): StatRank[] {
  const said = new Set<string>();
  return ranks.flatMap((r) => {
    const name = r.name.replace(/ %$/, "").toLowerCase();
    if (!strong(r) || name.startsWith("fewest ") || said.has(name)) return [];
    said.add(name);
    return [{ ...short(r), name }];
  }).slice(0, 3);
}

const ZERO = /^0(\.0+)?%?$/;

export function summaryOf(slug: string, sheets: Sheets, desk: DeskEntry | null, roles: Roles | null): SquadPlayerSummary | null {
  const sheet = sheets.players[slug];
  if (!sheet && !desk) return null;
  const among = sheet ? peers(sheets, slug, roles?.leagues ?? {}, false) : [];
  const rows = sheet ? rankGroups(sheets, slug, among).flatMap((g) => g.rows) : [];
  // what he is best and worst at: a stat he has none of says nothing of him
  const real = rows.filter((r) => !ZERO.test(r.value) && r.name !== "Average, last 10").sort((a, b) => a.rank - b.rank);
  const best = real.filter(strong).slice(0, 4);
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
    weak: weak && !strong(weak) ? short(weak) : null,
    last: (desk?.last ?? []).map(([date, opponent, crest, , score]) => [date, opponent, crest, score]),
    roles: (desk?.roles ?? []).map(([role, n, raw, , norm]) => [role, n, raw, norm]),
    positions: Object.entries(desk?.positions?.avg ?? {}).sort((a, b) => b[1] - a[1]).map(([pos, v]) => [POSITION_WORD[pos] ?? pos, Math.round(v)]),
  };
}
