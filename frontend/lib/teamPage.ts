import { leaguePhaseGrid } from "./competitions";
import { currentTable, type Outcome } from "./table";
import type { FixtureGrid, GridCell, GridTeam } from "./types";

/**
 * What the LaLiga Team page reads off the fixture grids (its club's league and European cup): the table and the club's
 * place in it, the clubs around it, every game with its result or forecast, the next game, the run-in and the
 * league-phase race. The kept-game figures come from `team_dynamics:<CODE>` (lib/teamDynamics.ts).
 */

const POINTS: Record<Outcome, number> = { W: 3, D: 1, L: 0 };

export type Club = Pick<GridTeam, "code" | "name" | "color" | "crest_url">;

export interface Row {
  club: Club;
  pos: number;
  pts: number;
  played: number;
  gf: number;
  ga: number;
  gd: number;
  form: Outcome[];
  won: number;
  drawn: number;
  lost: number;
  xgf: number; // pre-game expected goals over the played games (the forecasts the grid kept)
  xga: number;
  cs: number; // clean sheets
  fts: number; // games without a goal
  home: [number, number]; // points, games
  away: [number, number];
  left: Fixture[]; // league games still to play, soonest first
}

export interface Fixture {
  opp: Club;
  venue: "H" | "A";
  kickoff: string;
  played: boolean;
  outcome: Outcome | null;
  gf: number | null;
  ga: number | null;
  xp: number | null; // Sofix's expected points (games to come)
  bucket: number | null; // 1 easiest … 5 hardest
  win: number | null; // chance to win, 0–1
  round: string | null;
}

export interface NextGame {
  opp: Club;
  venue: "H" | "A";
  kickoff: string;
  comp: string;
  win: number;
  draw: number;
  loss: number;
  label: string;
  xgf: number | null;
  xga: number | null;
  xp: number;
  cs: number | null;
  market: number | null; // the bookmakers' chance to win, when priced
}

const club = (team: GridTeam): Club => ({ code: team.code, name: team.name, color: team.color, crest_url: team.crest_url });

function fixture(cell: GridCell, opp: Club): Fixture {
  const played = cell.status === "finished" && !!cell.result;
  return {
    opp,
    venue: cell.venue,
    kickoff: cell.kickoff_utc,
    played,
    outcome: played ? cell.result!.outcome : null,
    gf: played ? cell.result!.goals_for : null,
    ga: played ? cell.result!.goals_against : null,
    xp: !played && cell.prediction ? cell.prediction.expected_points : null,
    bucket: cell.prediction?.bucket ?? null,
    win: cell.prediction?.probabilities.win ?? null,
    round: cell.round_name ?? null,
  };
}

/** Every game of one club in a grid, in kickoff order (league phase only for a European cup). */
export function games(grid: FixtureGrid, code: string): Fixture[] {
  const phase = leaguePhaseGrid(grid);
  const byCode = new Map(grid.teams.map((t) => [t.code, club(t)]));
  const team = phase.teams.find((t) => t.code === code);
  if (!team) return [];
  return team.cells
    .flat()
    .map((cell) => fixture(cell, byCode.get(cell.opponent_code) ?? { code: cell.opponent_code, name: cell.opponent_code, color: "#8e8e93", crest_url: null }))
    .sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff));
}

/** The table (the competition's own tie rules, lib/table.ts) with what the page ranks clubs on. */
export function table(grid: FixtureGrid): Row[] {
  const phase = leaguePhaseGrid(grid);
  return currentTable(grid).map((row) => {
    const mine = games(grid, row.team.code);
    const done = phase.teams
      .find((t) => t.code === row.team.code)!
      .cells.flat()
      .filter((c) => c.status === "finished" && c.result);
    const split = (venue: "H" | "A"): [number, number] => {
      const these = mine.filter((g) => g.played && g.venue === venue);
      return [these.reduce((s, g) => s + POINTS[g.outcome!], 0), these.length];
    };
    return {
      club: club(row.team),
      pos: row.position,
      pts: row.points,
      played: row.played,
      gf: row.goalsFor,
      ga: row.goalsAgainst,
      gd: row.goalDifference,
      form: row.form,
      won: row.won,
      drawn: row.drawn,
      lost: row.lost,
      xgf: done.reduce((s, c) => s + (c.prediction?.xg_for ?? 0), 0),
      xga: done.reduce((s, c) => s + (c.prediction?.xg_against ?? 0), 0),
      cs: done.filter((c) => c.result!.goals_against === 0).length,
      fts: done.filter((c) => c.result!.goals_for === 0).length,
      home: split("H"),
      away: split("A"),
      left: mine.filter((g) => !g.played),
    };
  });
}

/** `size` rows around the club's place, `above` of them above it where the table allows; at the top or the bottom the
 * window slides so it stays `size` long (the run-in's two above and two below: the leader gets the four below). */
export function around<T extends { club: Club }>(rows: T[], code: string, size: number, above: number): T[] {
  const at = rows.findIndex((r) => r.club.code === code);
  if (at < 0) return [];
  const start = Math.max(0, Math.min(at - above, rows.length - size));
  return rows.slice(start, start + size);
}

/** 1 + the clubs strictly better on a per-game rate (a tie shares the place). */
export function rankBy(rows: Row[], code: string, value: (r: Row) => number, high: boolean): number {
  const me = rows.find((r) => r.club.code === code);
  if (!me) return 0;
  const mine = value(me);
  return 1 + rows.filter((r) => (high ? value(r) > mine : value(r) < mine)).length;
}

const perGame = (n: number, games: number) => (games ? n / games : 0);

export interface GridRanks {
  goals: number;
  xgf: number;
  fts: number;
  conceded: number;
  xga: number;
  cs: number;
  home: number;
  away: number;
  ppg: number;
}

export function gridRanks(rows: Row[], code: string): GridRanks {
  const rank = (value: (r: Row) => number, high: boolean) => rankBy(rows, code, value, high);
  return {
    goals: rank((r) => perGame(r.gf, r.played), true),
    xgf: rank((r) => perGame(r.xgf, r.played), true),
    fts: rank((r) => perGame(r.fts, r.played), false),
    conceded: rank((r) => perGame(r.ga, r.played), false),
    xga: rank((r) => perGame(r.xga, r.played), false),
    cs: rank((r) => perGame(r.cs, r.played), true),
    home: rank((r) => perGame(r.home[0], r.home[1]), true),
    away: rank((r) => perGame(r.away[0], r.away[1]), true),
    ppg: rank((r) => perGame(r.pts, r.played), true),
  };
}

/** The next game still to play, with Sofix's chances and the bookmakers' when the game is priced. */
export function nextGame(grid: FixtureGrid, code: string, comp: string, now = Date.now()): NextGame | null {
  const byCode = new Map(grid.teams.map((t) => [t.code, club(t)]));
  const cell = grid.teams
    .find((t) => t.code === code)
    ?.cells.flat()
    .filter((c) => c.status !== "finished" && c.prediction && Date.parse(c.kickoff_utc) > now - 3 * 3600_000)
    .sort((a, b) => Date.parse(a.kickoff_utc) - Date.parse(b.kickoff_utc))[0];
  if (!cell?.prediction) return null;
  const p = cell.prediction;
  return {
    opp: byCode.get(cell.opponent_code) ?? { code: cell.opponent_code, name: cell.opponent_code, color: "#8e8e93", crest_url: null },
    venue: cell.venue,
    kickoff: cell.kickoff_utc,
    comp,
    win: p.probabilities.win,
    draw: p.probabilities.draw,
    loss: p.probabilities.loss,
    label: p.label,
    xgf: p.xg_for,
    xga: p.xg_against,
    xp: p.expected_points,
    cs: p.clean_sheet,
    market: cell.market?.win ?? null,
  };
}

export interface RunInRow {
  club: Club;
  pos: number;
  pts: number;
  me: boolean;
  xp: number;
  games: Fixture[];
}

/** The run-in: the club and the two clubs above and below it (four on one side at the top or bottom), each with its next
 * five league games, ordered by Sofix's expected points from them. */
export function runIn(rows: Row[], code: string): RunInRow[] {
  return around(rows, code, 5, 2)
    .map((r) => {
      const next = r.left.filter((g) => g.xp !== null).slice(0, 5);
      return { club: r.club, pos: r.pos, pts: r.pts, me: r.club.code === code, xp: next.reduce((s, g) => s + g.xp!, 0), games: next };
    })
    .sort((a, b) => b.xp - a.xp || a.pos - b.pos);
}

export type Zone = "r16" | "po" | "out";
export const zoneOf = (pos: number): Zone => (pos <= 8 ? "r16" : pos <= 24 ? "po" : "out");

export interface Race {
  size: number;
  pos: number;
  pts: number;
  left: number; // league-phase games still to play
  cut: { pos: number; pts: number; name: string } | null; // the last play-off place
  max: number; // the most points the club can still reach
  canReach: boolean;
  rows: (Row & { max: number; me: boolean })[];
  zones: { code: string; pos: number; zone: Zone; me: boolean }[];
  knockout: Fixture[]; // the club's knockout games, played or drawn
}

/** The league phase of a European cup: the 36 cut into their three zones, the clubs around the play-off cut and the club. */
export function race(grid: FixtureGrid, code: string): Race | null {
  const rows = table(grid);
  const me = rows.find((r) => r.club.code === code);
  if (!me) return null;
  const cutRow = rows[23];
  const max = me.pts + 3 * me.left.length;
  const near = new Set(rows.filter((r) => r.pos >= 22 && r.pos <= 27).map((r) => r.club.code));
  const byCode = new Map(grid.teams.map((t) => [t.code, club(t)]));
  const knockout = (grid.teams.find((t) => t.code === code)?.cells.flat() ?? [])
    .filter((c) => c.phase === "knockout")
    .map((c) => fixture(c, byCode.get(c.opponent_code) ?? { code: c.opponent_code, name: c.opponent_code, color: "#8e8e93", crest_url: null }))
    .sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff));
  return {
    size: rows.length,
    pos: me.pos,
    pts: me.pts,
    left: me.left.length,
    cut: cutRow ? { pos: cutRow.pos, pts: cutRow.pts, name: cutRow.club.name } : null,
    max,
    canReach: me.pos <= 24 || !cutRow || max >= cutRow.pts,
    rows: rows.filter((r) => near.has(r.club.code) || r.club.code === code).map((r) => ({ ...r, max: r.pts + 3 * r.left.length, me: r.club.code === code })),
    zones: rows.map((r) => ({ code: r.club.code, pos: r.pos, zone: zoneOf(r.pos), me: r.club.code === code })),
    knockout,
  };
}

/** Goals for and against beside Sofix's pre-game expected goals over the same played games. */
export type Standing = Omit<Row, "left">;
export interface CompView {
  name: string;
  clubs: number;
  me: Standing;
  ladder: Standing[]; // six rows around the club
  season: Fixture[];
  next: NextGame | null;
  ranks: GridRanks;
  aheadXp: number; // expected points from the next five games (all that is left in a league phase shorter than that)
}
export interface TeamView {
  code: string;
  club: Club;
  league: CompView & { runIn: RunInRow[] };
  europe: (CompView & { race: Race }) | null;
}

const standing = (row: Row): Standing => {
  const { left, ...rest } = row;
  void left;
  return rest;
};

function compView(grid: FixtureGrid, code: string, name: string, now: number): CompView | null {
  const rows = table(grid);
  const me = rows.find((r) => r.club.code === code);
  if (!me) return null;
  return {
    name,
    clubs: rows.length,
    me: standing(me),
    ladder: around(rows, code, 6, 3).map(standing),
    season: games(grid, code),
    next: nextGame(grid, code, name, now),
    ranks: gridRanks(rows, code),
    aheadXp: me.left.filter((g) => g.xp !== null).slice(0, 5).reduce((s, g) => s + g.xp!, 0),
  };
}

/** Everything the Team page reads off the grids, for one LaLiga club and (when it plays one) its European cup. */
export function teamView(league: FixtureGrid, europe: FixtureGrid | null, europeName: string | null, code: string, now = Date.now()): TeamView | null {
  const team = league.teams.find((t) => t.code === code);
  const view = compView(league, code, "LaLiga", now);
  if (!team || !view) return null;
  const cup = europe && europeName ? compView(europe, code, europeName, now) : null;
  const run = europe && cup ? race(europe, code) : null;
  return {
    code,
    club: club(team),
    league: { ...view, runIn: runIn(table(league), code) },
    europe: cup && run ? { ...cup, race: run } : null,
  };
}
