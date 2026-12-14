import { nameMatch } from "./arcadeFdr";
import { competitionName } from "./audit";
import { crestFor } from "./playerDesk";
import type { SavedGame } from "./playerHistory";
import { decisiveOf } from "./xs";

/**
 * His games as one chart (the player page's hero): this season's bars stand on the line, last season's hang under them on the same days of the
 * year, and the latest and next games are opened up with their crest and date. Pure: page.tsx makes the games, GamesChart.tsx draws the layout.
 */
export type ChartGame = {
  id: string; date: string; competition: string; venue: "H" | "A"; opponent: string;
  /** started, came on, did not play, played and nobody read whether he started, no result read, still to come */
  kind: "start" | "on" | "out" | "played" | "unread" | "next";
  /** What he scored, or Sofix's xS if he starts for a game to come. */
  score: number | null;
  /** Sorare is still checking this score. */
  review?: true;
  mins?: number | null; yellow?: number | null; red?: boolean | null; sofix?: number | null; sorare?: number | null; ff?: number | null;
  low?: number | null; high?: number | null; chance?: { pct: number; score: number } | null; fdr?: { band: number; label: string };
};

type Ahead = { kickoff: string; competition: string; venue: "H" | "A"; opponent: string; xs: number; crest: string | null; fdr?: { band: number; title: string } };
type Next = { kickoff: string; opponent: string; crest: string | null; venue: "H" | "A"; score: number; low: number | null; high: number | null; game: Parameters<typeof decisiveOf>[0] };

const DAY = 86_400_000;
const at = (g: { date: string }) => Date.parse(g.date);
/** The season a day belongs to, from 1 July (as playerHistory's): 2026 is 2026/27. */
const seasonOf = (t: number) => { const d = new Date(t); return d.getUTCFullYear() - (d.getUTCMonth() < 6 ? 1 : 0); };
export const seasonName = (year: number) => `${year}/${String((year + 1) % 100).padStart(2, "0")}`;

/** Whether he was at home: his side is the one that plays again and again within weeks of the game (a club he left, his country), then his club. */
function homeSide(g: SavedGame, games: SavedGame[], club: string | null): boolean {
  const weight = (side: string | null) => {
    if (!side) return -1;
    let near = 0, all = 0;
    for (const o of games) if (o !== g && (o.home === side || o.away === side)) { all++; if (Math.abs(at(o) - at(g)) < 45 * DAY) near++; }
    return near + all / 1000 + (club && nameMatch(side, club) ? 0.5 : 0);
  };
  return weight(g.home) >= weight(g.away);
}

export function chartGames({ history, club, crests, ahead, next, now }: { history: SavedGame[]; club: string | null; crests: Record<string, string>; ahead: Ahead[]; next: Next[]; now: Date }): { games: ChartGame[]; crests: Record<string, string> } {
  const known: Record<string, string> = {};
  const past = history.filter((g) => at(g) <= now.getTime()).sort((a, b) => a.date.localeCompare(b.date)).map((g): ChartGame => {
    const home = homeSide(g, history, club);
    const missed = g.played === false && (g.status === "FINAL" || g.status === "DID_NOT_PLAY");
    const scored = g.played === true && g.score !== null;
    return {
      id: g.game_id, date: g.date, competition: competitionName(g.competition), venue: home ? "H" : "A", opponent: (home ? g.away : g.home) ?? "opponent not read",
      kind: missed ? "out" : !scored ? "unread" : g.started === null ? "played" : g.started ? "start" : "on",
      score: scored ? g.score : null, ...(scored && g.status !== "FINAL" ? { review: true as const } : {}),
      mins: g.mins, yellow: g.yellow, red: g.red, sofix: g.sofix_x, sorare: g.sorare_x, ff: g.ff_start ?? null,
    };
  });
  const to = ahead.length ? ahead : next.map((g) => ({ ...g, competition: "", xs: g.score }));
  const coming = to
    // A game being played is both saved and still ahead: its saved one counts once it has a score.
    .filter((g) => !past.some((p) => p.score !== null && Math.abs(at(p) - Date.parse(g.kickoff)) < 3 * 3_600_000))
    .map((g): ChartGame => {
      const plan = next.find((n) => n.kickoff.slice(0, 10) === g.kickoff.slice(0, 10));
      const fdr = "fdr" in g ? g.fdr : undefined;
      const crest = g.crest ?? plan?.crest;
      if (crest) known[g.opponent] = crest;
      return {
        id: g.kickoff, date: g.kickoff, competition: g.competition && competitionName(g.competition), venue: g.venue, opponent: g.opponent, kind: "next", score: g.xs,
        low: plan?.low ?? null, high: plan?.high ?? null, chance: decisiveOf(plan?.game, { pStart: 1, pOn: 0 }), ...(fdr ? { fdr: { band: fdr.band, label: fdr.title.split(" · ")[0]! } } : {}),
      };
    });
  const games = [...past.filter((p) => p.score !== null || !coming.some((c) => Math.abs(at(p) - at(c)) < 3 * 3_600_000)), ...coming].sort((a, b) => a.date.localeCompare(b.date));
  for (const name of new Set(games.map((g) => g.opponent))) {
    const crest = known[name] ?? crestFor(name, crests);
    if (crest) known[name] = crest;
  }
  return { games, crests: known };
}

/** The season of his latest game (indexes into `games`, oldest first) and the one before it. */
export function splitSeasons(games: ChartGame[]): { year: number; up: number[]; down: number[] } {
  const year = games.length ? seasonOf(at(games.at(-1)!)) : 0;
  const of = (y: number) => games.flatMap((g, i) => (seasonOf(at(g)) === y ? [i] : []));
  return { year, up: of(year), down: of(year - 1) };
}

/** His average over scored games Sorare has finished with, as the season strip counts it. */
export const average = (games: ChartGame[]): number | null => {
  const scores = games.flatMap((g) => (g.kind !== "next" && g.score !== null && !g.review ? [g.score] : []));
  return scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
};

/** Each game's form: the scores around it, the nearest counting most (a bell 1.6 games wide). */
export function smooth(scores: (number | null)[]): (number | null)[] {
  const seen = scores.flatMap((s, i) => (s === null ? [] : [i]));
  const out: (number | null)[] = scores.map(() => null);
  seen.forEach((i, p) => {
    let sum = 0, weight = 0;
    seen.forEach((j, q) => { const w = Math.exp(-((p - q) ** 2) / 5.12); weight += w; sum += w * scores[j]!; });
    out[i] = sum / weight;
  });
  return out;
}

export type Point = [x: number, y: number];
/** A smooth line through the points: each bend leaves at the slope between its neighbours. */
export function curve(p: Point[]): string {
  if (!p.length) return "";
  const n = (v: number) => `${Math.round(v * 10) / 10}`;
  const slope = (a: Point, b: Point) => (b[0] === a[0] ? 0 : (b[1] - a[1]) / (b[0] - a[0]));
  return p.slice(1).reduce((d, c, i) => {
    const a = p[i - 1] ?? p[i]!, b = p[i]!, e = p[i + 2] ?? c, h = (c[0] - b[0]) / 3;
    return `${d}C${n(b[0] + h)} ${n(b[1] + slope(a, c) * h)} ${n(c[0] - h)} ${n(c[1] - slope(b, e) * h)} ${n(c[0])} ${n(c[1])}`;
  }, `M${n(p[0]![0])} ${n(p[0]![1])}`);
}

/** One game's column: where its bar stands (`base`, up or down from it) and the part of the plot that selects it. */
export type Col = { i: number; x: number; w: number; bar: number; base: number; dir: 1 | -1; k: number; open: boolean; top: number; bottom: number };
export type Chart = {
  height: number; cols: Col[]; lines: number[]; months: { x: number; y: number; text: string; mid?: true }[];
  curves: { d: string; down: boolean }[]; end: Point | null; today: { x: number; top: number; height: number } | null;
  /** The room the opened games have under their bars. */
  crest: number; band: number;
};

/** Below this the two seasons stand in two rows: the season so far, then the latest and next games. */
export const NARROW = 820;
const YEAR = 365 * DAY;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const TOP = 16; // room over a bar for its number

type Row = { up: number[]; down: number[]; from: number; to: number; x0: number; x1: number; top: number; k: number; band: number; wide: number; next: number; thin: number; open: number; least: number; stretch: number; gap: number };

/** Two rows on a narrow plot, once the games so far are more than one row can open up. */
const twoRows = (games: ChartGame[], narrow: boolean) => {
  const { up, down } = splitSeasons(games);
  return narrow && up.filter((i) => games[i]!.kind !== "next").length > 6 && (down.length > 0 || up.length > 17);
};
export function chartHeight(games: ChartGame[], narrow: boolean): number {
  const both = splitSeasons(games).down.length > 0;
  if (!narrow) return both ? 412 : 247;
  return twoRows(games, narrow) ? (both ? 462 : 284) : both ? 256 : 166;
}

export function layout(games: ChartGame[], width: number, now: Date): Chart {
  const narrow = width < NARROW;
  const { year, up, down } = splitSeasons(games);
  const times = games.map(at);
  const T = (i: number) => times[i]!;
  const past = up.filter((i) => games[i]!.kind !== "next");
  const form = new Map([up, down].flatMap((s) => { const line = smooth(s.map((i) => (games[i]!.kind === "next" ? null : games[i]!.score))); return s.map((i, q) => [i, line[q]!] as const); }));
  const chart: Chart = { height: chartHeight(games, narrow), cols: [], lines: [], months: [], curves: [], end: null, today: null, crest: narrow ? Math.min(17, Math.floor(Math.min(30, width / 18)) - 2) : 22, band: narrow ? 66 : 72 };
  if (!up.length) return chart;

  // Where one row's games go for a thin width, a number of opened ones and a stretch; `end` is the room it all takes.
  const place = (r: Row, thin: number, open: number, stretch: number) => {
    const before = (t: number) => r.down.filter((i) => T(i) + YEAR < t).length * thin; // last season's bars before a day need their room too
    const rows = r.up.filter((i) => games[i]!.kind !== "next").length;
    let x = r.x0, today: number | null = null;
    const out = r.up.map((i, q) => {
      const next = q >= rows, wide = q >= rows - open;
      if (q && T(i) - T(r.up[q - 1]!) > 28 * DAY && !wide) x += 14; // a summer, an injury
      x = Math.max(x, r.x0 + before(T(i)));
      if (q === rows) { today = x + r.gap / 2; x += r.gap; }
      const w = (next ? r.next : wide ? r.wide : thin) * (wide ? stretch : 1);
      x += w;
      return { i, x: x - w, w, wide };
    });
    const last = r.up.at(-1);
    return { out, today, end: x + r.down.filter((i) => last === undefined || T(i) + YEAR >= T(last)).length * thin };
  };
  const fit = (r: Row) => {
    const fits = (thin: number, open: number, stretch = 1) => place(r, thin, open, stretch).end <= r.x1;
    for (let thin = r.thin; thin > 2.4; thin -= 0.2) for (let open = r.open; open >= (thin > 6 ? Math.min(r.open, r.least * 2) : r.least); open--) if (fits(thin, open)) {
      let stretch = open === r.open ? r.stretch : 1;
      while (stretch > 1 && !fits(thin, open, stretch)) stretch -= 0.05;
      return { thin, ...place(r, thin, open, Math.max(1, stretch)) };
    }
    return null;
  };

  const draw = (r: Row) => {
    const { thin, out, today } = fit(r) ?? { thin: 2.4, ...place({ ...r, wide: 14, next: 14 }, 2.4, r.least, 1) };
    const base = r.top + 100 * r.k, under = base + r.band;
    // days to x: this row's own games, the rest of the calendar spread over the room left
    const pins: Point[] = out.map((c) => [T(c.i), c.x + c.w / 2]);
    if (!pins.length || pins[0]![0] > r.from) pins.unshift([r.from, r.x0]);
    if (pins.at(-1)![0] < r.to) pins.push([r.to, r.x1 - 3]);
    const xOf = (t: number) => {
      const q = Math.max(1, pins.findIndex((p, n) => n > 0 && p[0] >= t)), a = pins[q - 1]!, b = pins[q] ?? a;
      return a[1] + ((t - a[0]) / (b[0] - a[0] || 1)) * (b[1] - a[1]);
    };
    for (const c of out) chart.cols.push({ i: c.i, x: c.x, w: c.w, bar: c.wide ? c.w - (narrow ? 3 : 6) : c.w - Math.min(1.8, c.w * 0.25), base, dir: 1, k: r.k, open: c.wide, top: r.top - TOP, bottom: under - 2 });
    const xs = r.down.map((i) => xOf(T(i) + YEAR) - thin / 2);
    xs.forEach((x, q) => { xs[q] = Math.max(x, q ? xs[q - 1]! + thin : r.x0); });
    for (let q = xs.length - 1; q >= 0; q--) xs[q] = Math.min(xs[q]!, (q === xs.length - 1 ? r.x1 : xs[q + 1]!) - thin);
    r.down.forEach((i, q) => chart.cols.push({ i, x: xs[q]!, w: thin, bar: thin - Math.min(1.8, thin * 0.25), base: under, dir: -1, k: r.k, open: false, top: under, bottom: under + 100 * r.k + 12 }));

    chart.lines.push(base, ...(down.length ? [under] : []));
    if (today !== null) chart.today = { x: today, top: r.top - 2, height: (down.length ? under + 100 * r.k : under) - r.top + 4 };
    const line = (ids: { i: number; x: number }[], y: (v: number) => number) => ids.flatMap(({ i, x }): Point[] => (form.get(i) == null ? [] : [[x, y(form.get(i)!)]]));
    const now1 = line(out.map((c) => ({ i: c.i, x: c.x + c.w / 2 })), (v) => base - v * r.k);
    const then = line(r.down.map((i, q) => ({ i, x: xs[q]! + thin / 2 })), (v) => under + v * r.k);
    if (now1.length) { chart.curves.push({ d: curve(now1), down: false }); chart.end = now1.at(-1)!; }
    if (then.length) chart.curves.push({ d: curve(then), down: true });

    // Months: along the calendar beside the thin games, under the date of the opened ones.
    const wide = out.filter((c) => c.wide);
    const left = wide[0]?.x ?? Infinity, right = out.length ? out.at(-1)!.x + out.at(-1)!.w : r.x0;
    const y = base + r.band / 2 - 8;
    let px = -99;
    const d = new Date(r.from);
    for (let m = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); m < r.to; m = Date.UTC(new Date(m).getUTCFullYear(), new Date(m).getUTCMonth() + 1, 1)) {
      const past1 = wide.length > 0 && m >= T(wide[0]!.i);
      const x = m <= r.from ? r.x0 : past1 ? Math.max(xOf(m), right + 6) : xOf(m);
      const end = xOf(Date.UTC(new Date(m).getUTCFullYear(), new Date(m).getUTCMonth() + 1, 1));
      if (x < px + 26 || x > r.x1 - 22 || (x + 24 > left && x < right) || (past1 && (end < right + 34 || m + 31 * DAY < T(out.at(-1)!.i)))) continue;
      chart.months.push({ x, y, text: MONTHS[new Date(m).getUTCMonth()]! });
      px = x;
    }
    let said = -1, put: Chart["months"][number] | null = null;
    for (const c of wide) {
      const m = new Date(T(c.i)).getUTCMonth();
      if (m === said) continue;
      said = m;
      const x = c.x + c.w / 2;
      if (put && x - put.x < 26) chart.months.splice(chart.months.indexOf(put), 1);
      chart.months.push((put = { x, y: base + chart.crest + 21, text: MONTHS[m]!, mid: true }));
    }
  };

  const first = Math.min(T(up[0]!), down.length ? T(down[0]!) + YEAR : Infinity);
  // The calendar runs to the last game either season has, and to the end of May while his season is on.
  const last = Math.max(T(up.at(-1)!), down.length ? T(down.at(-1)!) + YEAR : 0, seasonOf(now.getTime()) === year ? Date.UTC(year + 1, 5, 1) : 0) + DAY;
  if (!narrow) {
    draw({ up, down, from: first, to: last, x0: 84, x1: width, top: TOP, k: 1.55, band: 72, wide: 28, next: 34, thin: 8.6, open: past.length, least: 4, stretch: 1.7, gap: 20 });
    return chart;
  }
  const slot = Math.min(30, width / 18);
  const row = { x0: 0, x1: width, k: 0.8, gap: 10, wide: slot, next: slot };
  if (!twoRows(games, narrow)) {
    draw({ ...row, up, down, from: first, to: last, top: TOP, band: 66, thin: 8.6, open: past.length, least: past.length, stretch: 1.7 });
    return chart;
  }
  // The lower row opens the latest games, as many as leave last season's rest of the year its room (four at least).
  const coming = up.slice(past.length);
  let lower: Row | null = null;
  for (let n = Math.min(14, past.length - 1); n >= 4 && !lower; n--) {
    const cut = T(past[past.length - n]!) - DAY;
    const one: Row = { ...row, up: [...past.slice(-n), ...coming], down: down.filter((i) => T(i) + YEAR >= cut), from: cut, to: last, top: down.length ? 224 : 134, band: 66, thin: n > 4 ? 6.2 : 8.6, open: n, least: n, stretch: 1.7 };
    const got = fit(one);
    if ((got && got.thin > 5.5) || n === 4) lower = one;
  }
  const cut = lower!.from;
  draw({ ...row, up: past.filter((i) => T(i) < cut), down: down.filter((i) => T(i) + YEAR < cut), from: first, to: cut, top: TOP, band: 22, thin: 14, open: 0, least: 0, stretch: 1, gap: 0 });
  draw(lower!);
  return chart;
}

/** The game under a pointer: the closest column of the half it is in. */
export function nearest(cols: Col[], x: number, y: number): number {
  const off = (c: Col) => Math.max(0, c.top - y, y - c.bottom) * 100 + Math.max(0, c.x - x, x - c.x - c.w);
  return cols.reduce((a, b) => (off(b) < off(a) ? b : a)).i;
}
