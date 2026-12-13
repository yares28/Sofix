import { fives, validFive, validSeven, type SquadPlayer, type SquadSeven } from "./squads";

/**
 * The lineup behind a bar of Squads' chart (owner, 12 Dec 2026): the five that made the score, and the score of a team with someone who
 * did not play. The same rules as the backend (squads.series, squads.arena_series): an in-season card carries the season bonus, the
 * classic none, the captain adds his raw score times the bonus.
 */
export type Measure = "best" | "median" | "average" | "xsReal" | "xsExp";
export type Seat = { slug: string; pos: SquadPlayer["pos"]; state: "S" | "B" | "-"; mins: number; score: number; xs: number | null; captain: boolean; sub: boolean };
export type Lineup = {
  /** the bar's number; the lineup's own `total` is the nearest to it for the median and the average */
  value: number;
  total: number;
  /** what Sofix's xS said of this five, when every one had a number */
  expected: number | null;
  /** one of the five did not start (Pro) or did not play (Arena) */
  dnp: boolean;
  seats: Seat[];
  /** the Arena's two not counted: a sub not needed, or who a sub came in for */
  bench: Seat[];
};
export type Rules = {
  captain: number; season: number; classic: string | null; /** any clubs: xS picks before the teamsheets */ blind: boolean;
  /** My team: whoever came off the bench with a score counts as one who started */ bench?: boolean;
  /** Champion (lib/squadTeam.ts): the cards bought as classics, each card's club, and the bonus with no more than two cards of one club */
  champion?: { classics: Set<string>; club: (slug: string) => number; apart: number };
};
/** The cards a lineup is read from: a club of the published block, or the owner's own team. */
export type Roster = { players: Record<string, SquadPlayer> };

const ORDER = ["GK", "DEF", "MID", "FWD"];
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const round = (v: number) => Math.round(v * 10) / 10;
const byPos = (a: Seat, b: Seat) => ORDER.indexOf(a.pos) - ORDER.indexOf(b.pos);

function seat(slug: string, p: SquadPlayer, i: number): Seat {
  const state = p.played[i] === "S" ? "S" : p.played[i] === "B" ? "B" : "-";
  return { slug, pos: p.pos, state, mins: p.mins[i] ?? 0, score: state === "-" ? 0 : p.scores[i] ?? 0, xs: p.xs?.[i] ?? null, captain: false, sub: false };
}

/** A five's total with this captain, on what they scored or on their xS. */
function total(five: Seat[], captain: Seat, o: Rules, of: (s: Seat) => number): number {
  const c = o.champion;
  const apart = c && !five.some((s) => five.filter((x) => c.club(x.slug) === c.club(s.slug)).length > 2) ? c.apart : 0;
  return sum(five.map((s) => of(s) * (apart + (s.slug === o.classic || c?.classics.has(s.slug) ? 1 : 1 + o.season)))) + o.captain * of(captain);
}
const points = (s: Seat) => s.score;
const expected = (s: Seat) => s.xs ?? 0;
const top = (five: Seat[], of: (s: Seat) => number) => five.reduce((m, s) => (of(s) > of(m) ? s : m));

/** The try a bar shows: the best, the middle or the mean of them all, and the one nearest to it. */
function nearest<T extends { total: number }>(tries: T[], m: Measure): { value: number; of: T } {
  const sorted = [...tries].sort((a, b) => a.total - b.total);
  const mid = sorted.length >> 1;
  const value = m === "best" ? sorted.at(-1)!.total
    : m === "average" ? sum(sorted.map((t) => t.total)) / sorted.length
    : sorted.length % 2 ? sorted[mid]!.total : (sorted[mid - 1]!.total + sorted[mid]!.total) / 2;
  return { value, of: sorted.reduce((a, b) => (Math.abs(b.total - value) <= Math.abs(a.total - value) ? b : a)) };
}

function made(five: Seat[], captain: Seat, value: number | null, m: Measure, o: Rules, dnp: boolean, bench: Seat[] = []): Lineup {
  const scored = total(five, captain, o, points);
  const said = five.every((s) => s.xs !== null) ? total(five, captain, o, expected) : null;
  return {
    value: round(value ?? (m === "xsExp" ? said! : scored)), total: round(scored), expected: said === null ? null : round(said), dnp, bench,
    seats: five.map((s) => ({ ...s, captain: s === captain })).sort(byPos),
  };
}

/** A Pro try: over the valid fives of the team's starters; with no five starters, over those with the most starters the game
 * allowed, 0 for who did not play. Null when no five can be made, nobody played, or (xS) one of them has no saved number. */
export function proLineup(club: Roster, cards: string[], i: number, m: Measure, o: Rules): Lineup | null {
  const cast = cards.flatMap((s) => { const p = club.players[s]; return p && p.played[i] !== "x" ? [seat(s, p, i)] : []; });
  if (cast.every((s) => s.state === "-")) return null;
  const xs = m === "xsReal" || m === "xsExp";
  const early = xs && o.blind;
  const all = [...fives(early ? cast.filter((s) => s.xs !== null) : cast)].filter((f) => validFive(f.map((s) => s.pos)));
  if (!all.length) return null;
  const starters = (f: Seat[]) => f.filter((s) => s.state === "S" || (o.bench && s.state === "B")).length;
  const most = Math.max(...all.map(starters));
  const tries = early ? all : all.filter((f) => starters(f) === most);
  if (xs) {
    if (tries.some((f) => f.some((s) => s.xs === null))) return null;
    const five = tries.reduce((a, b) => (total(b, top(b, expected), o, expected) > total(a, top(a, expected), o, expected) ? b : a));
    return made(five, top(five, expected), null, m, o, starters(five) < 5);
  }
  const { value, of } = nearest(tries.map((five) => ({ five, total: total(five, top(five, points), o, points) })), m);
  return made(of.five, top(of.five, points), value, m, o, most < 5);
}

/** An Arena round: the five after the subs, and the captain who made the score. Two clubs: each card in the first of his own
 * club's games of the round he played. Null only for xS without a saved number. */
export function arenaLineup(club: Roster, seven: Pick<SquadSeven, "gk" | "outs" | "gsub" | "osub">, games: number[], m: Measure, o: Rules): Lineup | null {
  const of = (slug: string): Seat => {
    const p = club.players[slug]!;
    return seat(slug, p, games.find((j) => p.played[j] === "S" || p.played[j] === "B") ?? games[0]!);
  };
  const gk = of(seven.gk), outs = seven.outs.map(of);
  const gsub = seven.gsub ? of(seven.gsub) : null, osub = seven.osub ? of(seven.osub) : null;
  const five = [gk.state === "-" && gsub && gsub.state !== "-" ? { ...gsub, sub: true } : gk, ...outs];
  const missing = outs.filter((s) => s.state === "-").slice(0, o.champion ? outs.length : 1);
  if (osub && osub.state !== "-") for (const out of missing) {
    const swapped = [...five.filter((s) => s !== out), { ...osub, sub: true }];
    if ((o.champion ? validSeven : validFive)(swapped.map((s) => s.pos))) { five.splice(0, five.length, ...swapped); break; }
  }
  const bench = [gk, ...outs, gsub, osub].filter((s): s is Seat => !!s && !five.some((f) => f.slug === s.slug)).sort(byPos);
  const dnp = five.some((s) => s.state === "-");
  if (m === "xsReal" || m === "xsExp") return five.some((s) => s.xs === null) ? null : made(five, top(five, expected), null, m, o, dnp, bench);
  const { value, of: best } = nearest(five.map((captain) => ({ captain, total: total(five, captain, o, points) })), m);
  return made(five, best.captain, value, m, o, dnp, bench);
}
