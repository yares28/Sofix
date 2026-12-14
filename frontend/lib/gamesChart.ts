import { nameMatch } from "./arcadeFdr";
import { competitionName } from "./audit";
import { crestFor } from "./playerDesk";
import type { SavedGame } from "./playerHistory";
import { decisiveOf } from "./xs";

/**
 * His games as one chart (the player page's hero): this season's bars stand on their line with the latest and next games opened up (crest, date), last
 * season's hang from theirs. Each season fills the whole width, one place a game, so a gap is a game he missed. Pure: page.tsx makes the games, GamesChart.tsx draws the layout.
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
  curves: { d: string; down: boolean }[]; end: Point | null; today: { x: number; top: number; height: number } | null; crest: number;
};

/** Below this his season stands in two rows once it is too long to open every game: the games before, then the latest and next. */
export const NARROW = 820;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const TOP = 16; // room over a bar for its number
const MONTH = 20; // a line of month names under a row
const SLOTS = 17; // opened games in one narrow row
const THIN = 8.6, OPEN = 30; // a closed and an opened game's width on a wide plot, before the row is stretched to its full width
const sizes = (narrow: boolean) => (narrow ? { k: 0.8, gap: 10, crest: 17, band: 56 } : { k: 1.55, gap: 20, crest: 22, band: 66 });

/** This season's games in rows: how many past games stand in a row of their own, above the opened ones (narrow only). */
function firstRow(games: ChartGame[], up: number[], narrow: boolean): number {
  const past = up.filter((i) => games[i]!.kind !== "next").length;
  if (!narrow || up.length <= SLOTS) return 0;
  return Math.max(0, past - Math.max(4, Math.min(SLOTS - (up.length - past), past - 8)));
}
export function chartHeight(games: ChartGame[], narrow: boolean): number {
  const { up, down } = splitSeasons(games);
  const { k, band } = sizes(narrow), row = 100 * k;
  return TOP + row + band + (firstRow(games, up, narrow) ? row + MONTH + TOP : 0) + (down.length ? row + MONTH : 0);
}

export function layout(games: ChartGame[], width: number): Chart {
  const narrow = width < NARROW;
  const { up, down } = splitSeasons(games);
  const { k, gap, band, ...size } = sizes(narrow);
  const x0 = narrow ? 0 : 84;
  const isNext = (i: number) => games[i]!.kind === "next";
  const chart: Chart = { height: chartHeight(games, narrow), cols: [], lines: [], months: [], curves: [], end: null, today: null, crest: size.crest };
  const form = new Map([up, down].flatMap((s) => { const line = smooth(s.map((i) => (isNext(i) ? null : games[i]!.score))); return s.map((i, q) => [i, line[q]!] as const); }));

  /** One row over the whole width: its last `open` games opened up, a break where the games to come begin. */
  const draw = (ids: number[], base: number, dir: 1 | -1, open: number) => {
    const split = ids.findIndex(isNext), room = split > 0 ? gap : 0, thin = ids.length - open;
    // Few games do not swell to fill the row.
    const stretch = Math.min((width - x0 - room) / (thin * THIN + open * OPEN), open ? 120 / OPEN : 48 / THIN);
    let x = x0;
    const cols = ids.map((i, q): Col => {
      if (q === split && room) {
        chart.today = { x: x + room / 2, top: base - 100 * k - 2, height: 100 * k + band - 6 };
        x += room;
      }
      const opened = q >= thin, w = (opened ? OPEN : THIN) * stretch;
      const bar = Math.min(44, opened ? w - (narrow ? 3 : 6) : w * 0.78);
      const [top, bottom] = dir === 1 ? [base - 100 * k - TOP, base + (open ? band - 4 : MONTH)] : [base, base + 100 * k + MONTH];
      x += w;
      return { i, x: x - w, w, bar, base, dir, k, open: opened, top, bottom };
    });
    chart.cols.push(...cols);
    chart.lines.push(base);
    const line = cols.flatMap((c): Point[] => (form.get(c.i) == null ? [] : [[c.x + c.w / 2, base - dir * form.get(c.i)! * k]]));
    if (line.length) chart.curves.push({ d: curve(line), down: dir === -1 });
    if (line.length && dir === 1) chart.end = line.at(-1)!;

    // Each month at its first game: beside the line for closed games, under the date of opened ones.
    chart.crest = open ? Math.min(size.crest, Math.floor(OPEN * stretch) - 2) : chart.crest;
    let said = -1, put: Chart["months"][number] | null = null;
    for (const c of cols) {
      const m = new Date(games[c.i]!.date).getUTCMonth();
      if (m === said) continue;
      const before = said;
      said = m;
      const month = c.open ? { x: c.x + c.w / 2, y: base + chart.crest + 21, mid: true as const } : { x: c.x, y: dir === 1 ? base + 6 : base + 100 * k + 6 };
      if (month.x > width - 22 && !c.open) continue;
      // Two that would touch: the later one stays, unless the earlier is the row's first.
      if (put && put.y === month.y && month.x - put.x < 26) { if (before === -1) continue; chart.months.pop(); }
      chart.months.push((put = { ...month, text: MONTHS[m]! }));
    }
  };

  if (!up.length) return chart;
  const next = up.filter(isNext).length;
  const above = firstRow(games, up, narrow);
  let base = TOP + 100 * k;
  if (above) { draw(up.slice(0, above), base, 1, 0); base += MONTH + TOP + 100 * k; }
  // Narrow, every game left is opened; wide, as many as the width takes, the latest four at least.
  const past = up.length - above - next;
  const fits = Math.floor((width - x0 - (next ? gap : 0) - next * OPEN - past * THIN) / (OPEN - THIN));
  draw(up.slice(above), base, 1, next + (narrow ? past : Math.min(past, Math.max(4, fits))));
  if (down.length) draw(down, base + band, -1, 0);
  return chart;
}

/** The game under a pointer: the closest column of the half it is in. */
export function nearest(cols: Col[], x: number, y: number): number {
  const off = (c: Col) => Math.max(0, c.top - y, y - c.bottom) * 100 + Math.max(0, c.x - x, x - c.x - c.w);
  return cols.reduce((a, b) => (off(b) < off(a) ? b : a)).i;
}
