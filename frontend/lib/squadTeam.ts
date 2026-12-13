import { z } from "zod";
import type { SquadPlayerSummary } from "./squadPlayers";
import { saving, type Fixture, type LeagueCode, type Season, type SquadClub, type SquadPlayer, type SquadsBlock, type SquadSeven, type SquadTeam, type Step } from "./squads";

/**
 * Squads' My team (the owner, 12 Dec 2026): a team of any cards he picks, from one league or from the top five (Champion). Its price, its
 * rounds and its gaps follow the same rules as the published teams (lib/squads.ts, lib/squadLineup.ts); only who is in it is his.
 * Pure and browser-safe: the players come from /api/squads-pool, one league at a time.
 */
export const POS = ["GK", "DEF", "MID", "FWD"] as const;
export type Pos = (typeof POS)[number];
export const ONE: Record<Pos, string> = { GK: "goalkeeper", DEF: "defender", MID: "midfielder", FWD: "forward" };
export const LABEL: Record<Pos, string> = { GK: "Goalkeeper", DEF: "Defenders", MID: "Midfielders", FWD: "Forwards" };

/** The leagues a Champion card can come from; Serie A is read for Champion only (backend/app/jobs/serie_a.py). */
export const HOMES = ["LALIGA", "PL", "BL1", "FL1", "SA"] as const;
export type Home = (typeof HOMES)[number];
export type TeamLeague = LeagueCode | "CH";
const logo = (path: string) => `https://assets.sorare.com/competition/${path}.png`;
export const LEAGUE: Record<TeamLeague | Home, { name: string; logo: string | null }> = {
  LALIGA: { name: "LaLiga", logo: logo("9d7d05aa-3557-439e-a803-d943a52ff2bd/picture/low_res-54636e4ca3aba3641c78f4cb3641b15a") },
  PL: { name: "Premier League", logo: logo("c61cbd9a-7ecc-4c0b-b428-08d54410fa54/picture/low_res-040920124818687f13e95d7b14456dad") },
  BL1: { name: "Bundesliga", logo: logo("590d8036-59d3-4fac-a2aa-b160fa864ccc/picture/low_res-b3269efd76a412a5143257f0a3f1beac") },
  FL1: { name: "Ligue 1", logo: logo("52401eea-5a8f-4e71-831d-12bda72fe352/picture/low_res-1a8626408841e0a0c495cd38e7c7f686") },
  SA: { name: "Serie A", logo: logo("a907331e-92f0-4080-8f39-eaeb2d08b947/picture/low_res-387b210886636e9cd426b1f7df2a10f8") },
  CH: { name: "Champion", logo: null }, // the five leagues' own logos stand for it
};
export const TEAM_LEAGUES = ["LALIGA", "PL", "BL1", "FL1", "CH"] as const satisfies readonly TeamLeague[];
export const teamLeagueOf = (raw: string | undefined): TeamLeague => TEAM_LEAGUES.find((l) => l === raw) ?? "LALIGA";
export const homesOf = (league: TeamLeague): readonly Home[] => (league === "CH" ? HOMES : [league]);

/** A lineup: five cards, or Champion's seven. `size` less the positions' own is the one more outfielder. */
export type Shape = Record<Pos, number> & { size: number; word: string; week: string };
const FIVE: Shape = { GK: 1, DEF: 1, MID: 1, FWD: 1, size: 5, word: "five", week: "gameweek" };
const SEVEN: Shape = { GK: 1, DEF: 2, MID: 2, FWD: 1, size: 7, word: "seven", week: "gameweek" };
export const shapeOf = (league: TeamLeague): Shape => (league === "CH" ? SEVEN : FIVE);

// ---- what /api/squads-pool sends ----

/** A prize line; `card` when it pays a card (Champion). */
export type TeamLine = { score: number; cash: number; essence: number; card: boolean };
/** His club's game of each round: [opponent among the clubs (-1 for none of them), 1 at home, date], null when it has none. */
type RoundGame = [number, 0 | 1, string] | null;
export type PoolClub = Pick<SquadClub, "crest" | "run" | "europe"> & { name: string; games: RoundGame[] };
export type PoolCard = Omit<SquadPlayer, "from" | "crest"> & { slug: string; club: number; sheet: Omit<SquadPlayerSummary, "last"> | null };
export type PoolWire = {
  version: 1; code: Home; season: Season; generatedAt: string; captain: number; seasonBonus: number; board: Step[] | null;
  arenaLines: Omit<TeamLine, "card">[]; champion: TeamLine[];
  /** `key` is the round's place in the calendar, shared by every league; `gw` the Sorare gameweek holding it */
  rounds: { key: number; date: string; gw: number | null }[];
  clubs: PoolClub[]; players: PoolCard[];
};

const DAY = 864e5;
/** The half of the week a game falls in, the same for every league: Friday to Monday, or Tuesday to Thursday. */
export function roundKey(iso: string): number {
  const t = Date.parse(iso) - 2 * 36e5;
  const friday = (new Date(t).getUTCDay() + 2) % 7;
  return (Math.floor(t / DAY) - friday) * 10 + (friday >= 4 ? 1 : 0);
}
/** Every player's prices at the last full refresh (read model `prices_now`): [listed in-season, in-season market value, listed classic]. */
export const PricesNow = z.object({ players: z.record(z.string(), z.tuple([z.number().nullable(), z.number().nullable(), z.number().nullable()])) });
/** The pool at those prices: the cheapest card listed now, the market value only when none is. A player they leave out keeps the day's. */
export function repriced(pool: PoolWire, now: z.infer<typeof PricesNow>["players"]): PoolWire {
  return {
    ...pool, players: pool.players.map((p) => {
      const price = now[p.slug];
      if (!price) return p;
      const [listed, est, classic] = price;
      return { ...p, eur: listed ?? est ?? p.eur, listed: listed !== null, classic };
    }),
  };
}
const weekend = (key: number) => key % 10 === 0;
const middle = (dates: string[]) => [...dates].sort()[dates.length >> 1]!;

/** A league's published block as one pool: every player with a game or a card of yours, on the rounds at least half the clubs played. */
export function poolOf(
  b: SquadsBlock, season: Season, sheetOf: (slug: string) => SquadPlayerSummary | null,
  weeks: { number: number; start: string; end: string }[], champion: TeamLine[],
): PoolWire {
  const days = new Map<number, string[]>();
  for (const c of b.clubs) for (const g of c.games) days.set(roundKey(g.date), [...(days.get(roundKey(g.date)) ?? []), g.date]);
  const rounds = [...days].filter(([, d]) => d.length >= b.clubs.length / 2).sort((a, z) => a[0] - z[0]).map(([key, d]) => {
    const date = middle(d);
    return { key, date, gw: weeks.find((w) => w.start <= date && date <= w.end)?.number ?? null };
  });
  const at = new Map(b.clubs.map((c, i) => [c.club, i]));
  const players = new Map<string, PoolCard>();
  b.clubs.forEach((c, club) => {
    const ix = rounds.map((r) => c.games.findIndex((g) => roundKey(g.date) === r.key));
    const on = <T,>(xs: ArrayLike<T>, none: T): T[] => ix.map((i) => (i < 0 ? none : xs[i] ?? none));
    for (const [slug, p] of Object.entries(c.players)) {
      const yours = p.owned || p.ownedClassic;
      if (players.has(slug) || !(yours || p.listed || p.classic !== null || p.eur > 0) || !(yours || /[SB]/.test(p.played))) continue;
      const s = sheetOf(slug);
      players.set(slug, {
        slug, club, name: p.name, pos: p.pos, eur: p.eur, owned: p.owned, art: p.art, listed: p.listed, classic: p.classic, ownedClassic: p.ownedClassic,
        out: p.out, played: on(p.played, "x").join(""), scores: on(p.scores, 0), mins: on(p.mins, 0),
        xs: p.xs?.some((v) => v !== null) ? on<number | null>(p.xs, null) : null, eu: c.europe.length ? p.eu : null,
        sheet: s && { role: s.role, age: s.age, nation: s.nation, form: s.form, aa: s.aa, group: s.group, of: s.of, stats: s.stats, best: s.best, weak: s.weak, roles: s.roles, positions: s.positions },
      });
    }
  });
  return {
    version: 1, code: b.code as Home, season, generatedAt: b.generatedAt, captain: b.captain, seasonBonus: b.seasonBonus,
    board: b.board, arenaLines: b.arenaLines, champion, rounds,
    clubs: b.clubs.map((c) => ({
      name: c.club, crest: c.crest, run: c.run, europe: c.europe,
      games: rounds.map((r) => { const g = c.games.find((x) => roundKey(x.date) === r.key); return g ? [at.get(g.opponent) ?? -1, g.home ? 1 : 0, g.date] : null; }),
    })),
    players: [...players.values()],
  };
}

// ---- the pool as the page uses it ----

/** A player as a team takes him. In Champion `eur` is his cheapest card of any season and `cl` says it is a classic one (no season bonus). */
export type Pooled = PoolCard & {
  home: Home; homeIx: number; cl: boolean; starts: number; had: number; /** his average a start, in his league */ avg: number | null; find: string;
};
export type Pool = {
  league: TeamLeague; season: Season; shape: Shape; captain: number; seasonBonus: number; /** Champion's bonus, at most two cards of a club */ apart: number;
  board: Step[] | null; lines: TeamLine[]; rounds: { date: string; name: string; tag: string }[];
  clubs: (PoolClub & { home: Home })[]; players: Pooled[]; by: Map<string, Pooled>;
  /** each league's own pool: a player's last starts are his league's, whatever the team plays in */
  wires: Partial<Record<Home, PoolWire>>;
};

export const plain = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** He has a score that round: he started, or came off the bench (the owner, 13 Dec 2026: either fills the round). */
export const scored = (p: Pick<SquadPlayer, "played">, i: number) => p.played[i] === "S" || p.played[i] === "B";
const without = (played: string, what: RegExp) => played.replace(what, "").length;

function pooled(w: PoolWire): Pooled[] {
  return w.players.map((p, homeIx) => {
    const on = [...p.played].flatMap((s, i) => (s === "S" ? [p.scores[i] ?? 0] : []));
    return {
      ...p, home: w.code, homeIx, cl: false, starts: on.length, had: without(p.played, /x/g),
      avg: on.length ? on.reduce((a, b) => a + b, 0) / on.length : null, find: plain(`${p.name} ${w.clubs[p.club]!.name}`),
    };
  });
}
const index = (players: Pooled[]) => new Map(players.map((p) => [p.slug, p]));

/** The start of a season, picked from last season's games, with whoever is in the league now: a new player has no games but can be bought. */
export function withNewcomers(start: PoolWire, now: PoolWire): PoolWire {
  const here = new Set(start.players.map((p) => p.slug)), clubs = [...start.clubs], n = start.rounds.length;
  const at = new Map(clubs.map((c, i) => [c.name, i]));
  const fresh = now.players.filter((p) => !here.has(p.slug)).map((p): PoolCard => {
    const c = now.clubs[p.club]!;
    let club = at.get(c.name);
    if (club === undefined) { club = clubs.push({ ...c, games: Array<null>(n).fill(null), europe: [] }) - 1; at.set(c.name, club); }
    return { ...p, club, played: "x".repeat(n), scores: Array<number>(n).fill(0), mins: Array<number>(n).fill(0), xs: null, eu: null };
  });
  return { ...start, clubs, players: [...start.players, ...fresh] };
}

export function leaguePool(w: PoolWire): Pool {
  const players = pooled(w);
  const cash = w.arenaLines.find((l) => l.cash);
  return {
    league: w.code as LeagueCode, season: w.season, shape: FIVE, captain: w.captain, seasonBonus: w.seasonBonus, apart: 0, board: w.board,
    // the lines the published teams' chart draws: the first three essence ones and the first cash one
    lines: [...w.arenaLines.filter((l) => !l.cash).slice(0, 3), ...(cash ? [cash] : [])].sort((a, z) => a.score - z.score).map((l) => ({ ...l, card: false })),
    rounds: w.rounds.map((r, i) => ({ date: r.date, name: `Gameweek ${i + 1}`, tag: `GW${i + 1}` })),
    clubs: w.clubs.map((c) => ({ ...c, home: w.code })), players, by: index(players), wires: { [w.code]: w },
  };
}

/** Sorare's Champion: the captain counts half again, an in-season card 5% more, and 2% with no more than two cards of one club. */
export const CHAMPION = { captain: 0.5, season: 0.05, apart: 0.02 };

/** The leagues together on Champion's weekends (those at least three leagues play), every player with the cheapest card of him there is. */
export function championPool(wires: PoolWire[]): Pool {
  const keys = new Map<number, string[]>();
  for (const w of wires) for (const r of w.rounds) if (weekend(r.key)) keys.set(r.key, [...(keys.get(r.key) ?? []), r.date]);
  const shared = [...keys].filter(([, d]) => d.length >= Math.min(3, wires.length)).sort((a, z) => a[0] - z[0]);
  const gws = new Map(wires.flatMap((w) => w.rounds.map((r) => [r.key, r.gw] as const)));
  const clubs: Pool["clubs"] = [], players: Pooled[] = [];
  for (const w of wires) {
    const off = clubs.length;
    const at = shared.map(([k]) => w.rounds.findIndex((r) => r.key === k));
    const on = <T,>(xs: ArrayLike<T>, none: T): T[] => at.map((i) => (i < 0 ? none : xs[i] ?? none));
    clubs.push(...w.clubs.map((c) => ({ ...c, home: w.code, games: on<RoundGame>(c.games, null) })));
    for (const p of pooled(w)) {
      const sale = [...(p.listed ? [{ eur: p.eur, cl: false }] : []), ...(p.classic !== null ? [{ eur: p.classic, cl: true }] : [])].sort((a, z) => a.eur - z.eur)[0];
      const card = p.owned ? { eur: p.eur, cl: false } : p.ownedClassic ? { eur: p.classic ?? p.eur, cl: true } : sale ?? { eur: p.eur, cl: false };
      const played = on(p.played, "x").join("");
      players.push({
        ...p, ...card, club: off + p.club, listed: !!sale, classic: null, owned: p.owned || p.ownedClassic, ownedClassic: false, played,
        scores: on(p.scores, 0), mins: on(p.mins, 0), xs: p.xs ? on<number | null>(p.xs, null) : null, starts: without(played, /[^S]/g), had: without(played, /x/g),
      });
    }
  }
  return {
    league: "CH", season: "now", shape: SEVEN, captain: CHAMPION.captain, seasonBonus: CHAMPION.season, apart: CHAMPION.apart, board: null,
    lines: [...(wires[0]?.champion ?? [])].sort((a, z) => a.score - z.score),
    rounds: shared.map(([k, d], i) => { const gw = gws.get(k); return { date: middle(d), name: gw ? `Gameweek ${gw}` : `Weekend ${i + 1}`, tag: gw ? `GW${gw}` : `W${i + 1}` }; }),
    clubs, players, by: index(players), wires: Object.fromEntries(wires.map((w) => [w.code, w])),
  };
}

/** His last ten league starts, as his player sheet draws them: [date, opponent, crest, score]. */
export function lastStarts(pool: Pool, p: Pooled): SquadPlayerSummary["last"] {
  const w = pool.wires[p.home], his = w?.players[p.homeIx];
  if (!w || !his) return [];
  return [...his.played].flatMap((s, i): SquadPlayerSummary["last"] => {
    const g = w.clubs[his.club]?.games[i];
    const opponent = g && g[0] >= 0 ? w.clubs[g[0]] : undefined;
    return s === "S" ? [[(g?.[2] ?? w.rounds[i]!.date).slice(0, 10), opponent?.name ?? "another club", opponent?.crest ?? null, his.scores[i] ?? 0]] : [];
  }).slice(-10);
}

// ---- a team ----

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
export const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** An older card of his is known: on sale, or yours. Champion's cards are already his cheapest of any season. */
export const canBeClassic = (p: Pooled) => !p.cl && (p.classic !== null || p.ownedClassic);
export type Cost = { full: number; toBuy: number; own: number; /** the one older card an in-season lineup may take */ classic: Pooled | null; pick: ClassicPick };
/** The classic card he chose by its player, null for none; undefined leaves the one that saves most. */
export type ClassicPick = string | null | undefined;
export function cost(team: Pooled[], mine: boolean, pick?: ClassicPick): Cost {
  const chosen = team.find((p) => p.slug === pick && canBeClassic(p)) ?? null;
  if (pick === null || chosen) { // that card at its classic price, dearer or not
    const at = (p: Pooled) => (p === chosen ? p.classic ?? p.eur : p.eur), has = (p: Pooled) => (p === chosen ? p.ownedClassic : p.owned);
    const full = sum(team.map(at));
    return { full, toBuy: mine ? sum(team.map((p) => (has(p) ? 0 : at(p)))) : full, own: team.filter(has).length, classic: chosen, pick };
  }
  const best = (counted: boolean) => team.reduce<Pooled | null>((b, p) => (saving(p, counted) > (b ? saving(b, counted) : 0) ? p : b), null);
  const free = best(false), paid = best(true);
  const full = Math.max(0, sum(team.map((p) => p.eur)) - (free ? saving(free, false) : 0));
  const buy = Math.max(0, sum(team.map((p) => (p.owned ? 0 : p.eur))) - (paid ? saving(paid, true) : 0));
  return { full, toBuy: mine ? buy : full, own: team.filter((p) => p.owned || (p === paid && p.ownedClassic)).length, classic: mine ? paid : free, pick };
}

export type Split = { main: Pooled[]; subs: Pooled[]; missing: Pos[]; need: string; full: boolean };
/** The first cards that make a lineup are the team; whoever comes after them is a substitute. */
export function split(team: Pooled[], shape: Shape): Split {
  const main: Pooled[] = [];
  const n = (x: Pos) => main.filter((q) => q.pos === x).length;
  for (const p of team) {
    if (p.pos === "GK") { if (!n("GK")) main.push(p); continue; }
    const still = sum((["DEF", "MID", "FWD"] as const).map((x) => Math.max(0, shape[x] - n(x) - (x === p.pos ? 1 : 0))));
    if (main.length - n("GK") + 1 + still <= shape.size - 1) main.push(p);
  }
  const lack = POS.map((x) => [x, shape[x] - n(x)] as const).filter(([, k]) => k > 0);
  const need = lack.map(([x, k]) => (k > 1 ? `${k} ${ONE[x]}s` : `a ${ONE[x]}`));
  if (main.length + sum(lack.map(([, k]) => k)) < shape.size) need.push("one more outfielder");
  return { main, subs: team.filter((p) => !main.includes(p)), missing: lack.map(([x]) => x), need: list(need), full: main.length === shape.size };
}

/** Two cards of a club at most earns Champion's bonus. */
const apart = (five: Pooled[], pool: Pool) => (pool.apart && !five.some((p) => five.filter((q) => q.club === p.club).length > 2) ? pool.apart : 0);

export type Week = { total: number; five: Pooled[] };
/** The best lineup among a round's scores, null when they make none. Whoever outscored the greedy pick's best is tried as captain too, so
 * it is the same best five the chart shows. ponytail: Champion's two-of-a-club bonus is added, not searched for. */
function bestOf(on: Pooled[], i: number, pool: Pool, classic: Pooled | null): Week | null {
  const { shape } = pool;
  if (on.length < shape.size) return null;
  const val = (p: Pooled) => (p.scores[i] ?? 0) * (p === classic || p.cl ? 1 : 1 + pool.seasonBonus);
  const order = [...on].sort((a, z) => val(z) - val(a));
  const build = (captain?: Pooled): Week | null => {
    const got = captain ? [captain] : [];
    for (const x of POS) {
      const lack = Math.max(0, shape[x] - got.filter((p) => p.pos === x).length);
      const best = order.filter((p) => p.pos === x && p !== captain).slice(0, lack);
      if (best.length < lack) return null;
      got.push(...best);
    }
    for (const p of order) if (got.length < shape.size && p.pos !== "GK" && !got.includes(p)) got.push(p);
    if (got.length < shape.size) return null;
    const raw = got.map((p) => p.scores[i] ?? 0);
    return { total: sum(got.map(val)) + apart(got, pool) * sum(raw) + pool.captain * Math.max(...raw), five: got };
  };
  let best = build();
  if (!best) return null;
  const high = Math.max(...best.five.map((p) => p.scores[i] ?? 0));
  for (const p of on) if ((p.scores[i] ?? 0) > high) { const other = build(p); if (other && other.total > best.total) best = other; }
  return best;
}

export type Weighed = Cost & {
  weeks: (Week | null)[]; gaps: number[]; /** rounds with a score from a whole lineup */ five: number; rounds: number;
  /** points a round, 0 for a round without a lineup */ mean: number; over: number;
};
/** The score a lineup has to pass to be paid first: Pro's first step, else the first prize line. */
export const floorOf = (pool: Pool): number | null => pool.board?.[0]?.target ?? pool.lines[0]?.score ?? null;

/** `was`: the same team before its last card, so only the rounds that card played are worked out again. */
export function weigh(team: Pooled[], pool: Pool, mine: boolean, pick?: ClassicPick, was?: Weighed): Weighed {
  const c = cost(team, mine, pick), floor = floorOf(pool), last = team.at(-1);
  const weeks = pool.rounds.map((_, i) => (was && was.classic === c.classic && !scored(last!, i) ? was.weeks[i]!
    : bestOf(team.filter((p) => scored(p, i)), i, pool, c.classic)));
  const known = weeks.filter((w): w is Week => w !== null);
  return {
    ...c, weeks, gaps: weeks.flatMap((w, i) => (w ? [] : [i])), five: known.length, rounds: weeks.length,
    mean: weeks.length ? sum(known.map((w) => w.total)) / weeks.length : 0, over: floor === null ? 0 : known.filter((w) => w.total >= floor).length,
  };
}

export type Seven = Pick<SquadSeven, "gk" | "outs" | "gsub" | "osub">;
/** The Arena's (or Champion's) lineup: the team and its first two substitutes, a keeper and an outfielder. */
export function sevenOf(s: Split): Seven | null {
  const gk = s.main.find((p) => p.pos === "GK");
  if (!s.full || !gk) return null;
  return {
    gk: gk.slug, outs: s.main.filter((p) => p !== gk).map((p) => p.slug),
    gsub: s.subs.find((p) => p.pos === "GK")?.slug ?? null, osub: s.subs.find((p) => p.pos !== "GK")?.slug ?? null,
  };
}

export type More = { p: Pooled | null; x: number; y: number };
/** What one more card buys: the best single addition at each price, at most nine points, the team itself first. */
export function oneMore(team: Pooled[], pool: Pool, mine: boolean, now: Weighed): More[] {
  const all = pool.players.filter((p) => !team.includes(p) && !p.out && (p.listed || (mine && p.owned)))
    .map((p) => { const w = weigh([...team, p], pool, mine, now.pick, now); return { p, x: w.toBuy, y: w.mean }; }).sort((a, z) => a.x - z.x || z.y - a.y);
  const top: More[] = [{ p: null, x: now.toBuy, y: now.mean }];
  for (const c of all) if (c.y > top.at(-1)!.y + 0.8) top.push(c);
  while (top.length > 9) {
    let k = 1;
    for (let i = 2; i < top.length - 1; i++) if (top[i]!.y - top[i - 1]!.y < top[k]!.y - top[k - 1]!.y) k = i;
    top.splice(k, 1);
  }
  return top;
}

/** The team as the page's own sections read a club: Who played, the replay and its lineups. The European games of one midweek, whichever of
 * the team's clubs played them, share a column. */
export function asClub(pool: Pool, team: Pooled[]): SquadClub {
  const mids = new Map<number, { club: number; j: number }[]>();
  for (const club of new Set(team.map((p) => p.club))) {
    pool.clubs[club]!.europe.forEach((g, j) => { const k = roundKey(g.date); mids.set(k, [...(mids.get(k) ?? []), { club, j }]); });
  }
  const cups = [...mids].sort((a, z) => a[0] - z[0]).map(([key, on]) => ({ key, on, games: on.map((x) => pool.clubs[x.club]!.europe[x.j]!) }));
  const player = (p: Pooled): SquadPlayer => {
    const his = cups.map((m) => m.on.find((x) => x.club === p.club)?.j), c = pool.clubs[p.club]!;
    const eu = <T,>(xs: ArrayLike<T> | undefined, none: T) => his.map((j) => (j === undefined ? none : xs?.[j] ?? none));
    return {
      name: p.name, pos: p.pos, eur: p.eur, owned: p.owned, art: p.art, listed: p.listed, classic: p.classic, ownedClassic: p.ownedClassic, from: c.name, crest: c.crest,
      played: p.played, scores: p.scores, mins: p.mins, xs: p.xs, out: p.out,
      eu: { played: his.map((j) => (j === undefined ? "x" : p.eu?.played[j] ?? "-")).join(""), scores: eu(p.eu?.scores, 0), mins: eu(p.eu?.mins, 0) },
    };
  };
  return {
    club: "My team", crest: null, games: pool.rounds.map((r) => ({ id: r.tag, date: r.date, home: true, opponent: "", crest: null })),
    players: Object.fromEntries(team.map((p) => [p.slug, player(p)])), teams: [], pro: {}, sevens: [], arena: {}, run: [], newcomers: [], promoted: false,
    europe: cups.map(({ key, games }) => {
      const only = games.length === 1 ? games[0]! : null;
      return {
        id: `eu${key}`, date: games.map((g) => g.date).sort()[0]!, comp: new Set(games.map((g) => g.comp)).size === 1 ? games[0]!.comp : "",
        home: only?.home ?? true, opponent: only?.opponent ?? "", crest: only?.crest ?? null,
      };
    }),
  };
}

export type Versus = { home: boolean; opponent: string; crest: string | null };
/** Who a player's club met in a round, or in a European midweek by its column's id. A league's clubs know each other by their place in it. */
export function versusOf(pool: Pool, slug: string, at: number | string): Versus | null {
  const p = pool.by.get(slug), club = p && pool.clubs[p.club];
  if (!p || !club) return null;
  if (typeof at === "string") {
    const g = club.europe.find((x) => `eu${roundKey(x.date)}` === at);
    return g ? { home: g.home, opponent: g.opponent, crest: g.crest } : null;
  }
  const g = club.games[at], other = g && g[0] >= 0 ? pool.wires[p.home]?.clubs[g[0]] : undefined;
  return g && other ? { home: g[1] === 1, opponent: other.name, crest: other.crest } : null;
}

const UNPUBLISHED = { best: [], median: [], average: [], xsReal: [], xsExp: [] };
/** The team as the replay plays it: all its cards in Pro, the five and two substitutes in the Arena (Champion: the seven and two). */
export function replayOf(pool: Pool, base: Base, mine: boolean): { team: SquadTeam | null; seven: SquadSeven | null; xs: { pro: boolean; arena: boolean } } {
  const { split: s, w, team } = base, seats = sevenOf(s);
  if (!seats) return { team: null, seven: null, xs: { pro: false, arena: false } };
  const cards = [seats.gk, ...seats.outs, seats.gsub, seats.osub].flatMap((x) => (x ? [pool.by.get(x)!] : [])), c = cost(cards, mine, w.pick);
  const one = (x: Pooled | null) => ({ classic: x?.slug ?? null, classicToBuy: x?.slug ?? null });
  return {
    team: pool.board && {
      id: 0, cards: team.map((p) => p.slug), full: w.full, toBuy: w.toBuy, mean: w.mean, cov: w.five / w.rounds, over: w.over, ...UNPUBLISHED, ...one(w.classic), proof: null, ladder: null,
    },
    seven: pool.lines.length ? { id: 0, ...seats, full: c.full, toBuy: c.toBuy, mean: 0, started: 0, ...UNPUBLISHED, ...one(c.classic), subIn: [], allStarted: [] } : null,
    xs: { pro: team.some((p) => p.xs), arena: cards.every((p) => p.xs) },
  };
}

// ---- finding a player ----

export const EDGE = [0, 0.5, 1, 1.5, 2, 3, 4, 5, 7, 10, 15, 20, 30, 50, 100, Infinity];
export const BINS = EDGE.length - 1;
export const FLAGS = [
  ["last3", "Started his last 3"], ["own", "My cards"], ["listed", "On sale now"], ["ins", "In-season card (+5%)"], ["fit", "No injury or ban"],
  ["noeu", "No European games"], ["u23", "Under 23"],
] as const;
export type Flag = (typeof FLAGS)[number][0];
/** The in-season switch means something only where a team takes any season's cards. */
export const flagsOf = (league: TeamLeague) => FLAGS.filter(([k]) => league === "CH" || k !== "ins");
export const FINDS = [
  ["fit", "Best for this team"], ["cheap", "Cheapest"], ["avg", "Best average"], ["starts", "Most starts"], ["value", "Points for the price"], ["next", "Easiest next games"],
] as const;
export type Find = (typeof FINDS)[number][0];
export type Filters = {
  q: string; pos: Pos | ""; home: Home | ""; clubs: number[]; lo: number; hi: number; avg: number; starts: number; roles: string[];
  /** rounds he must have started: the ones the team had no lineup in */ weeks: number[]; flags: Flag[];
};
export const NO_FILTERS: Filters = { q: "", pos: "", home: "", clubs: [], lo: 0, hi: BINS, avg: 0, starts: 0, roles: [], weeks: [], flags: [] };
export const roleOf = (p: Pooled) => p.sheet?.role ?? p.pos;
export const usedFilters = (f: Filters) =>
  (f.pos ? 1 : 0) + (f.home && !f.clubs.length ? 1 : 0) + f.clubs.length + f.roles.length + f.weeks.length + f.flags.length
  + (f.avg ? 1 : 0) + (f.starts ? 1 : 0) + (f.lo > 0 || f.hi < BINS ? 1 : 0);

const priceOf = (p: Pooled, mine: boolean) => (mine && p.owned ? 0 : p.eur);
const binOf = (v: number) => Math.max(0, EDGE.findIndex((_, i) => v < (EDGE[i + 1] ?? Infinity)));

/** Who passes every filter: how many sit in each price step, and who is inside the price asked for. */
export function matches(pool: Pool, from: Pooled[], f: Filters, mine: boolean): { bins: number[]; hits: Pooled[] } {
  const words = plain(f.q).split(/\s+/).filter(Boolean);
  const is: Record<Flag, (p: Pooled) => boolean> = {
    last3: (p) => p.played.replace(/x/g, "").endsWith("SSS"), own: (p) => p.owned || p.ownedClassic, listed: (p) => p.listed, ins: (p) => !p.cl,
    fit: (p) => !p.out, noeu: (p) => !pool.clubs[p.club]!.europe.length, u23: (p) => (p.sheet?.age ?? 99) < 23,
  };
  const all = from.filter((p) => (!f.pos || p.pos === f.pos) && words.every((w) => p.find.includes(w))
    && (f.clubs.length ? f.clubs.includes(p.club) : !f.home || p.home === f.home) && (p.avg ?? 0) >= f.avg && (p.had ? p.starts / p.had : 0) >= f.starts
    && (!f.roles.length || f.roles.includes(roleOf(p))) && f.weeks.every((i) => scored(p, i)) && f.flags.every((k) => is[k](p)));
  const bins = Array<number>(BINS).fill(0);
  for (const p of all) bins[binOf(priceOf(p, mine))]! += 1;
  return { bins, hits: all.filter((p) => { const b = binOf(priceOf(p, mine)); return b >= f.lo && b < f.hi; }) };
}

export type Gain = { /** the team's gaps he fills */ fills: number; /** points a round he adds */ gain: number; /** points a round he brings alone */ brings: number };
export type Base = { team: Pooled[]; split: Split; w: Weighed };
export const baseOf = (team: Pooled[], pool: Pool, mine: boolean, pick?: ClassicPick): Base => ({ team, split: split(team, pool.shape), w: weigh(team, pool, mine, pick) });

export function gains(pool: Pool, base: Base, from: Pooled[], mine: boolean): Map<Pooled, Gain> {
  return new Map(from.map((p) => {
    const w = weigh([...base.team, p], pool, mine, base.w.pick, base.w);
    return [p, {
      fills: base.split.full ? base.w.gaps.filter((i) => w.weeks[i]).length : 0, gain: w.mean - base.w.mean,
      brings: pool.rounds.length ? sum(pool.rounds.map((_, i) => (scored(p, i) ? p.scores[i] ?? 0 : 0))) / pool.rounds.length : 0,
    }];
  }));
}

/** How hard his club's next games are, 1 easiest; a club without any comes last. */
const ease = (run: Fixture[]) => (run.length ? sum(run.map((g) => g.bucket ?? 3)) / run.length : 9);

export function sortPlayers(hits: Pooled[], by: Find, pool: Pool, base: Base, rate: Map<Pooled, Gain>, mine: boolean): Pooled[] {
  const of = (p: Pooled) => rate.get(p) ?? { fills: 0, gain: 0, brings: 0 };
  const avg = (a: Pooled, z: Pooled) => (z.avg ?? 0) - (a.avg ?? 0);
  const cheap = (a: Pooled, z: Pooled) => priceOf(a, mine) - priceOf(z, mine);
  const need = (p: Pooled) => Number(base.split.missing.includes(p.pos));
  const value = (p: Pooled) => of(p).brings / Math.max(0.35, priceOf(p, mine));
  const fit = (a: Pooled, z: Pooled) => (base.split.full
    ? of(z).fills - of(a).fills || of(z).gain - of(a).gain || cheap(a, z)
    : need(z) - need(a) || of(z).gain - of(a).gain || of(z).brings - of(a).brings);
  const order: Record<Find, (a: Pooled, z: Pooled) => number> = {
    fit, cheap: (a, z) => cheap(a, z) || avg(a, z), avg, starts: (a, z) => z.starts - a.starts || avg(a, z), value: (a, z) => value(z) - value(a),
    next: (a, z) => ease(pool.clubs[a.club]!.run) - ease(pool.clubs[z.club]!.run) || avg(a, z),
  };
  return [...hits].sort(order[by]);
}

/** What he does for the team, in a few words: "fills 3 of 5 gaps", "adds 12 a gameweek". */
export function gainText(p: Pooled, g: Gain, base: Base, shape: Shape): { text: string; good: boolean } {
  const gaps = base.w.gaps.length;
  if (!base.split.full) {
    const starts = base.split.missing.includes(p.pos) || split([...base.team, p], shape).main.includes(p);
    return { text: starts ? `${Math.round(g.brings)} a ${shape.week}` : "a substitute", good: false };
  }
  if (g.fills) return { text: gaps === 1 ? "fills your gap" : `fills ${g.fills} of ${gaps} gaps`, good: true };
  return { text: g.gain >= 0.5 ? `adds ${Math.round(g.gain)} a ${shape.week}` : "adds nothing yet", good: false };
}
const priceStep = (i: number) => (EDGE[i]! % 1 ? `€${EDGE[i]!.toFixed(2)}` : `€${EDGE[i]}`);
export const priceRange = (lo: number, hi: number) =>
  lo === 0 && hi === BINS ? "Any" : hi === BINS ? `${priceStep(lo)} or more` : lo === 0 ? `up to ${priceStep(hi)}` : `${priceStep(lo)} to ${priceStep(hi)}`;

// ---- the teams he saved ----

const savedTeam = z.object({
  id: z.string().min(1).max(40), league: z.enum(TEAM_LEAGUES), name: z.string().max(60),
  cards: z.array(z.object({ slug: z.string().regex(/^[a-z0-9-]{1,120}$/), name: z.string().max(120) })).max(40),
  /** whose classic card he plays; null: none; left out: the cheapest choice */ classic: z.string().regex(/^[a-z0-9-]{1,120}$/).nullable().optional(),
  at: z.number().int().nonnegative(), /** deleted: kept as a mark so another device drops it too */ gone: z.boolean().default(false),
});
export const SavedTeams = z.object({ teams: z.array(savedTeam).max(600) });
export type SavedTeam = z.infer<typeof savedTeam>;
export const SQUAD_TEAMS_KEY = "squad_teams";
export const readableTeams = (raw: unknown): SavedTeam[] => { const p = SavedTeams.safeParse(raw); return p.success ? p.data.teams : []; };

/** Two copies of his teams as one: of each team, the copy changed last (a phone and a computer never undo each other). */
export function mergeTeams(a: SavedTeam[], b: SavedTeam[]): SavedTeam[] {
  const by = new Map<string, SavedTeam>();
  for (const t of [...a, ...b]) { const was = by.get(t.id); if (!was || t.at > was.at) by.set(t.id, t); }
  return [...by.values()].sort((x, y) => y.at - x.at);
}

export const SAVED_SORTS = [
  ["recent", "Last changed"], ["cheap", "Cheapest to complete"], ["full", "Whole team's price"], ["points", "Most points"], ["gaps", "Fewest gaps"],
] as const;
export type SavedSort = (typeof SAVED_SORTS)[number][0];
export type Row = Base & { t: SavedTeam; pool: Pool };
export type SavedFilters = { league: TeamLeague | ""; club: string; max: string; five: string; sort: SavedSort };
export const clubName = (pool: Pool, p: Pooled) => pool.clubs[p.club]!.name;
export function savedRows(rows: Row[], f: SavedFilters): Row[] {
  const max = f.max.trim() ? Number(f.max.replace(",", ".")) : NaN;
  const share = (r: Row) => (r.w.rounds ? r.w.five / r.w.rounds : 0);
  const order: Record<SavedSort, (a: Row, z: Row) => number> = {
    recent: (a, z) => z.t.at - a.t.at, cheap: (a, z) => a.w.toBuy - z.w.toBuy, full: (a, z) => a.w.full - z.w.full,
    points: (a, z) => z.w.mean - a.w.mean, gaps: (a, z) => share(z) - share(a),
  };
  return rows.filter((r) => (!f.league || r.t.league === f.league) && (!f.club || r.team.some((p) => clubName(r.pool, p) === f.club))
    && (Number.isNaN(max) || r.w.toBuy <= max) && (!f.five || share(r) >= Number(f.five))).sort(order[f.sort]);
}
