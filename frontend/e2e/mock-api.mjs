// Deterministic stand-in for the FastAPI backend during end-to-end tests: no database, no network.
// Serves a recorded grid (e2e/fixtures/grid-response.json), a Sorare gameweek (e2e/fixtures/sorare-response.json),
// a scripted refresh run, and the two GitHub Actions endpoints the Refresh button uses (the app's
// GITHUB_API_URL points at /github here).
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { leagueFixture } from "./league-fixtures.mjs";
import { allFixture } from "./all-fixture.mjs";

export const MOCK_PORT = Number(process.env.E2E_MOCK_PORT ?? 8765);
const TOKEN = process.env.E2E_REFRESH_TOKEN ?? "";
const GITHUB_TOKEN = process.env.E2E_GITHUB_TOKEN ?? "";
const GITHUB_POLLS = 3; // status checks before the scripted workflow run completes
const recorded = JSON.parse(readFileSync(new URL("./fixtures/grid-response.json", import.meta.url), "utf8"));
const sorareFixture = JSON.parse(readFileSync(new URL("./fixtures/sorare-response.json", import.meta.url), "utf8"));
// Recorded sheets stand in for the daily player_sheets read model; production never imports the manual export.
const playerSheets = JSON.parse(readFileSync(new URL("../lib/data/stat_sheets.json", import.meta.url), "utf8"));
// Minutes were not in the recording: each start is given 80, and his last ten scores split into the 35 base, his decisive rate and the rest.
for (const s of Object.values(playerSheets.players ?? {})) {
  if (s.p90 || !s.last?.length) continue;
  const score = s.last.reduce((sum, row) => sum + row[0], 0) / s.last.length;
  const dec = (s.decAll ?? 0) * 25;
  s.p90 = { n: s.seasonStarts, mins: 80 * s.seasonStarts, score: score * s.seasonStarts, aa: (score - 35 - dec) * s.seasonStarts, dec: dec * s.seasonStarts };
}
// The Stats list's totals (backend app/sorare/sheets.py totals_from_games): each recorded sheet's means over its starts, and every third
// player ten spells of 22 minutes off the bench at his own rate. One with few starts is mostly a substitute, and wins the most duels.
function statTotals() {
  const sheets = Object.entries(playerSheets.players ?? {}).filter(([, s]) => s.p90);
  const keys = [...new Set(sheets.flatMap(([, s]) => Object.keys(s.season ?? {})))].sort();
  const inMarket = new Set((sorareFixture.data.market ?? []).map((p) => p.slug));
  const few = sheets.find(([slug, s]) => s.seasonStarts < 5 && s.season.duel_won && inMarket.has(slug))[0];
  const times = (t, by, n, mins) => ({ n, mins, score: t.score * by, aa: t.aa * by, dec: t.dec * by, v: t.v.map((c) => c * by) });
  const players = Object.fromEntries(sheets.map(([slug, s], i) => {
    const start = { ...s.p90, v: keys.map((k) => (s.season[k]?.[0] ?? 0) * s.seasonStarts) };
    const bench = slug === few ? times(start, 520 / start.mins, 26, 520) : i % 3 === 0 ? times(start, 220 / start.mins, 10, 220) : null;
    if (slug === few) bench.v[keys.indexOf("duel_won")] = 120;
    return [slug, { pos: s.pos, start, bench }];
  }));
  return { asOf: playerSheets.asOf ?? "", keys, players };
}
const STEPS = ["sync", "odds", "predict", "sorare", "publish"]; // the steps the job really runs, in order
const COOLDOWN_S = 600;

// The Sorare page counts down to the lock, so the recorded gameweek is moved forward once, at start-up,
// to lock about two days (1.5 to 2.5) after the machine's clock. Every date in the payload shifts by the same
// amount, so the gameweek that was played stays played. The shift is a whole number of days, so every
// kickoff and lock keeps its real time of day: the tests see the same calendar at 19:00 and at 00:30 (a
// to-the-millisecond shift once moved a round past midnight into the previous gameweek between 00:00 and 02:00 Madrid).
const DAY = 86_400_000;
const wholeDays = (ms) => Math.round(ms / DAY) * DAY;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const plannedWeek = sorareFixture.data.weeks.find((week) => week.gameweek.id === sorareFixture.data.nextId);
const SHIFT = wholeDays(Date.now() + 2 * DAY - new Date(plannedWeek.gameweek.lock).getTime());
const moved = (value) => {
  if (typeof value === "string") return ISO.test(value) ? new Date(new Date(value).getTime() + SHIFT).toISOString() : value;
  if (Array.isArray(value)) return value.map(moved);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, moved(v)]));
  return value;
};
const sorare = { ...sorareFixture, data: moved(sorareFixture.data) };
// The grid moves by the same amount, so each LaLiga round keeps its place among Sorare's weeks whatever the day: the
// planned week holds no round, and rounds 8 and 9 lie beyond Sorare's weeks (their early plans). With the grid left
// where it was recorded, the Sorare weeks slid one day a day onto those rounds, and on 3 Oct 2026 the tests built on
// that broke.
// The recording predates each game's pre-season chances (`opening`): added from the committed projection, as
// services/fixture_grid.py does, so the Table's Predicted view has them.
const projection = JSON.parse(readFileSync(new URL("../../backend/artifacts/opening_projection.json", import.meta.url), "utf8"));
// Decisive actions per game by kind, likewise from the committed file (sorare/team_decisives.py load_groups).
// Sofix's verdict on a few LaLiga defenders (block `verdicts`), Foyth among the good buys.
const verdictRows = [
  ["juan-marcos-foyth", "Juan Foyth", "Good buy", 2.4, 14.8, 44.3, 49.6, 0.89, 2.99],
  ["alejandro-catena-marugan", "Alejandro Catena", "Very good buy", 3.4, 18.9, 39.0, 43.8, 0.89, 2.08],
  ["diego-rico-salguero", "Diego Rico", "Maybe", 1.8, 10.2, 40.1, 46.0, 0.87, 3.93],
  ["victor-chust-garcia", "Víctor Chust", "Sell", 0.9, 5.1, 41.0, 47.5, 0.86, 8.04],
];
const verdictsFixture = {
  at: "2026-12-10T08:00:00Z", cuts: [3.455, 2.268, 1.366], medians: { GK: 0.55, DEF: 5.66, MID: 7.32, FWD: 6.25 },
  players: Object.fromEntries(verdictRows.map(([slug, , ...row]) => [slug, row])),
  cards: Object.fromEntries(verdictRows.map(([slug, name]) => [slug, [name, "Villarreal", null, null, "DEF"]])),
};
// The people of every LaLiga home game of the recorded grid (block `game_previews`), the same three for each side.
const previewSide = (code) => ({
  suits: [1, 2, 3].map((n) => ({ slug: `${code.toLowerCase()}-suit-${n}`, name: `${code} Suit ${n}`, pic: null, role: "CM", xs: 52 - n })),
  pen: { slug: `${code.toLowerCase()}-taker`, name: `${code} Taker`, pic: null, pens: 3, scored: 2 },
  early: [{ slug: `${code.toLowerCase()}-early`, name: `${code} Early`, pic: null, off: 66, of: 6, starts: 9 }],
});
const previewsFixture = () => ({
  at: new Date().toISOString(),
  games: Object.fromEntries(grid.data.teams.flatMap((t) => t.cells.flat().filter((c) => c?.venue === "H").map((c) => [`${t.code}-${c.opponent_code}`, { kickoff: c.kickoff_utc, sides: { [t.code]: previewSide(t.code), [c.opponent_code]: previewSide(c.opponent_code) } }]))),
});
const teamDynamicsFixture = JSON.parse(readFileSync(new URL("./fixtures/team-dynamics-GET.json", import.meta.url), "utf8"));
const decisives = JSON.parse(readFileSync(new URL("../../backend/artifacts/team_decisives.json", import.meta.url), "utf8")).teams;
const groups = (code) => {
  const row = decisives[code];
  const per = (n) => Math.round((n / row.games) * 100) / 100;
  return row ? { games: row.games, attack: per(row.attack), defence: per(row.defence), keeper: per(row.keeper) } : null;
};
const withOpening = (data) => ({
  ...data,
  teams: data.teams.map((team) => ({
    ...team,
    decisives: groups(team.code),
    cells: team.cells.map((column) => column.map((cell) => {
      const home = cell.venue === "H";
      const odds = projection.fixtures[home ? `${team.code}-${cell.opponent_code}` : `${cell.opponent_code}-${team.code}`];
      if (!odds) return cell;
      const [win, draw, loss, goalsHome, goalsAway] = odds;
      return {
        ...cell,
        opening: home
          ? { win, draw, loss, xg_for: goalsHome, xg_against: goalsAway }
          : { win: loss, draw, loss: win, xg_for: goalsAway, xg_against: goalsHome },
      };
    })),
  })),
});
// The Points lens: what each opponent gives away to strikers and full-backs, a fixed made-up figure per club (the
// recording predates the lens). Played games carry none, as on the real board.
const given = (code, role) => 10 + ([...code].reduce((sum, c) => sum + c.charCodeAt(0), 0) * (role === "st" ? 7 : 11)) % 17;
const withPoints = (data) => ({
  ...data,
  lenses: ["overall", "attack", "defence", "odds", "record", "market_record", "pts_st", "pts_fb"],
  lens_scales: {
    ...data.lens_scales,
    points: { st: { cuts: [23, 20, 16, 13], higher_is_easier: true }, fb: { cuts: [23, 20, 16, 13], higher_is_easier: true } },
  },
  teams: data.teams.map((team) => ({
    ...team,
    cells: team.cells.map((column) => column.map((cell) =>
      cell.status === "scheduled" || cell.status === "live"
        ? { ...cell, points: { st: given(cell.opponent_code, "st"), fb: given(cell.opponent_code, "fb") } }
        : cell)),
  })),
});
const grid = { ...recorded, data: withPoints(withOpening(moved(recorded.data))) };

// Two LaLiga rounds Sorare has not opened get an early plan the job kept apart (`read_models` key `sorare_ahead:<round>`):
// the week being planned, built again as an early plan for that round, with one plan.
const planning = sorare.data.weeks.find((week) => week.gameweek.id === sorare.data.nextId);
// Futbol Fantasy's page for each game of the planned week, as the job publishes it (`ffMatch`): the ten matches of the Lineups recording, in turn.
{
  const ids = JSON.parse(readFileSync(new URL("./fixtures/lineups-response.json", import.meta.url), "utf8")).data.matches.map((match) => match.id);
  planning.playing.players.forEach((player, index) => {
    const id = ids[index % ids.length];
    for (const game of player.games) game.ffMatch = { id, url: `https://www.futbolfantasy.com/laliga/partidos/${id}` };
  });
}
// Three of the planned week's playing players are cards of the recorded collection (the recording names others), each with what Futbol Fantasy,
// Sorare and Sofix say of his chance to start: all three, then Sorare's and Sofix's, then Sofix's alone. The rest say nothing.
[
  { pStart: 0.8, startSource: "futbolfantasy", sources: { futbolfantasy: 0.8, sorare: 0.7, sofix: 0.54 } },
  { pStart: 0.7, startSource: "sorare", sources: { sorare: 0.7, sofix: 0.6 } },
  { pStart: 0.6, startSource: "sofix", sources: { sofix: 0.6 } },
].forEach((extra, index) => Object.assign(planning.playing.players[index], { player: sorare.data.collection[index].player }, extra));
// What each card cost and is worth now, as the job publishes them (`sync.card_prices`): every fifth card was not bought, the rest gain or lose.
sorare.data.collection.forEach((card, index) => {
  const paid = index % 5 === 4 ? null : 4 + ((index * 7) % 31);
  Object.assign(card, { paid, value: Math.round((paid ?? 6) * (0.55 + ((index * 13) % 10) / 10) * 100) / 100, since: "2026-09-01T10:00:00Z" });
});
// The first of them carries the picture of his game the panel and the Players page draw (`shape`, `onShape`).
Object.assign(planning.playing.players[0], {
  start: 52,
  shape: { p: 0.28, dec: 84, plain: 51, sdDec: 9, sdPlain: 15, low: 41, high: 80, why: [["Form", 7], ["Attack", 5]] },
  onShape: { p: 0.07, dec: 70, plain: 43, sdDec: 8, sdPlain: 7, low: 33, high: 62, why: [["Minutes", -19]] },
});

// The Home's team news (`teamNews` of the gameweek being planned, built by backend/app/sorare/ff_news.py): four of the first lineup's
// starters under 70%, and five players who moved since a reading a day old, so the tile has something of each to draw.
{
  const first = planning.plans[0]?.lineups?.[0];
  const ago = (hours) => new Date(Date.now() - hours * 3_600_000).toISOString();
  const gameOf = (card, index) => ({
    id: `news-${index}`,
    kickoff: card.fixture?.kickoff ?? planning.gameweek.lock,
    team: card.fixture?.team ?? null,
    opponent: card.fixture?.opponent ?? "Opponent",
    venue: card.fixture?.venue ?? "H",
  });
  const who = (card) => ({ player: card.slug, name: card.name, pos: card.pos, rarity: card.rarity, pic: card.pic });
  const starters = first?.starters ?? [];
  // The first lineup's cards carry a start chance and whose it is, as the job publishes them: FF (with a doubt), SO, then SF.
  [
    { pStart: 0.5, startSource: "futbolfantasy", ffKind: "doubt" },
    { pStart: 0.8, startSource: "sorare" },
    { pStart: 0.54, startSource: "sofix" },
  ].forEach((extra, index) => starters[index] && Object.assign(starters[index], extra));
  const others = planning.playing.players.slice(0, 5);
  planning.teamNews = {
    readAt: ago(0.15),
    players: 73,
    without: 11,
    split: { likely: 35, doubtful: 21, unlikely: 16, out: 1 },
    atRisk: {
      total: Math.min(starters.length, 4),
      players: starters.slice(0, 4).map((card, index) => ({ ...who(card), comp: first.comp, captain: false, game: gameOf(card, index), p: 0.5, kind: index < 2 ? "doubt" : null })),
    },
    moved: {
      since: ago(24), // a reading a day old: "since yesterday" at any hour (20 h ago is still today after 20:00)
      total: others.length,
      players: others.map((player, index) => ({
        player: player.player ?? player.name, name: player.name, pos: player.pos, rarity: player.rarity, pic: player.pic,
        from: index % 2 ? 20 : 80, to: index % 2 ? 40 : index === 0 ? 0 : 50, kind: index === 0 ? "out" : index === 2 ? "doubt" : null,
        game: gameOf({ fixture: player.games[0] ? { ...player.games[0] } : null }, index),
      })),
    },
  };
}
// The same payload when Futbol Fantasy has told the job nothing about the planned week (no `teamNews`): once as a week of club games,
// once as a break whose games are all a national team's (GW19 in October), for the Home's team-news tile.
const idleSorare = Object.fromEntries(
  [["laliga", false], ["national", true]].map(([kind, national]) => {
    const data = structuredClone(sorare.data);
    const week = data.weeks.find((one) => one.gameweek.id === data.nextId);
    delete week.teamNews;
    // The recording names a game's competition by its display name; Sorare's API (and the job) give its slug.
    for (const player of week.playing.players) for (const game of player.games) if (game.competition === "LaLiga") game.competition = "laliga-es";
    if (national) {
      for (const player of week.playing.players) for (const game of player.games) game.competition = "uefa-nations-league";
      // A few players' clubs play on during the break (Segunda, Argentina: 4 of 19 on the first of October): still a national-team week.
      for (const player of week.playing.players.slice(-2)) for (const game of player.games) game.competition = "segunda-division-es";
      // And a week of Sorare's with national-team games only, far from any LaLiga round (GW19 of the real season): the one a Lineups link names.
      const gameweek = { ...week.gameweek, id: "9019", slug: "football-2-6-jan-2030", number: 19, name: "Game Week 19", start: "2030-01-02T14:00:00Z", end: "2030-01-06T14:00:00Z", lock: "2030-01-02T14:00:00Z" };
      data.weeks.push({ ...structuredClone(week), gameweek });
      data.timeline.push({ id: gameweek.id, slug: gameweek.slug, number: 19, start: gameweek.start, end: gameweek.end, lock: gameweek.lock, status: "later" });
    }
    return [kind, { ...sorare, data }];
  }),
);
// The planned week with its last lineup for a competition Sorare has not listed yet (copied from GW15): the mixed case.
idleSorare.expected = (() => {
  const data = structuredClone(sorare.data);
  const week = data.weeks.find((one) => one.gameweek.id === data.nextId);
  const key = week.plans[0].lineups.at(-1).key;
  for (const plan of week.plans) for (const lineup of plan.lineups) if (lineup.key === key) Object.assign(lineup, { expected: true, expectedFrom: "GW15" });
  for (const option of week.playable) if (option.key === key) Object.assign(option, { expected: true, expectedFrom: "GW15" });
  return { ...sorare, data };
})();
const earlyWeeks = new Map(
  recorded.data.matchdays
    .filter((matchday) => matchday.number === 8 || matchday.number === 9)
    .map((matchday) => {
      const gameweek = { ...planning.gameweek, id: `md${matchday.number}`, slug: `projected-md${matchday.number}`, number: 0, name: `LaLiga GW${matchday.number}` };
      const week = { ...structuredClone(planning), gameweek, source: "form", plans: structuredClone(planning.plans.slice(0, 1)), projected: { round: matchday.number, basedOn: "GW15", expected: true } };
      // The early plan's competitions are the ones Sorare is going to open, copied from a finished week (backend/app/sorare/expected.py).
      for (const lineup of week.plans[0]?.lineups ?? []) Object.assign(lineup, { expected: true, expectedFrom: "GW15" });
      for (const option of week.playable) Object.assign(option, { expected: true, expectedFrom: "GW15" });
      return [matchday.number, week];
    }),
);
sorare.data.projected = [...earlyWeeks].map(([round, week]) => ({
  round, id: week.gameweek.id, from: week.gameweek.start, to: week.gameweek.end, cards: week.playing.cards, plans: week.plans.length, expected: true,
}));

// A finished week the job kept apart (`read_models` key `sorare_week:<slug>`): the timeline marks GW14 as kept, and it
// is served here by its slug as the played week with GW14's own dates.
const keptWeeks = new Map(
  sorare.data.timeline
    .filter((item) => item.kept && !sorare.data.weeks.some((week) => week.gameweek.id === item.id))
    .map((item) => {
      const played = sorare.data.weeks.find((week) => week.gameweek.id === sorare.data.lastId);
      const gameweek = { ...played.gameweek, id: item.id, slug: item.slug, number: item.number, name: `Game Week ${item.number}`, start: item.start, end: item.end, lock: item.lock };
      return [item.slug, { ...structuredClone(played), gameweek }];
    }),
);

// Futbol Fantasy's lineups (`read_models` key `lineups`): the ten real round-8 pages of 30 Sep 2026, moved forward once like the
// Sorare week so the first kickoff sits two days ahead; each reading is made a few minutes ago and each side's change a day or so ago.
const lineupsFixture = JSON.parse(readFileSync(new URL("./fixtures/lineups-response.json", import.meta.url), "utf8"));
const firstKickoff = Math.min(...lineupsFixture.data.matches.map((match) => new Date(match.kickoff).getTime()));
const LINEUPS_SHIFT = wholeDays(Date.now() + 2 * DAY - firstKickoff);
// What the site really writes beside an injury (the causes, dates and notes of its 1 Oct pages), on the Real Sociedad match, built from today's
// date so the "return has gone by" case stays true whenever the tests run: began 60 days ago, due back by the end of the month of 45 days ago.
function spanishInjuries(match) {
  const ES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const daysAgo = (days) => new Date(Date.now() - days * 86_400_000);
  const desde = (days) => `Desde ${daysAgo(days).getDate()}/${daysAgo(days).getMonth() + 1} (${days} días)`;
  const by = (name) => (match.home.absent.find((a) => a.name === name) ?? match.away.absent.find((a) => a.name === name));
  Object.assign(by("Álvaro Odriozola"), { cause: "Rotura de lig. cruzado anterior", since: desde(60), note: `Baja hasta finales de ${ES[daysAgo(45).getMonth()]}` });
  Object.assign(by("Igor Zubeldia"), { cause: "Molestias en los isquiotibiales", since: desde(12), note: "Duda para la jornada 8" });
  Object.assign(by("Orri Steinn Óskarsson"), { cause: "Roja directa", note: "Baja confirmada para la jornada 8" });
  Object.assign(by("Marc Casadó"), { cause: "Pubalgia" });
  Object.assign(by("Lorenzo Amatucci"), { cause: "Sobrecarga muscular", note: "Disponible para la jornada 8" });
}
// Two of each side's eleven are called up by their national team; only Deportivo has named its match squad, so only its two show it.
function calledUp(match) {
  for (const side of [match.home, match.away]) side.rows.flatMap((row) => row.players).filter((player) => !player.status?.kind).slice(0, 2).forEach((one, index) => (one.status = { ...one.status, international: true, nat: ["KE", "ES"][index] }));
  match.away.squad = true;
}
const lineupsPayload = (() => {
  const data = structuredClone(lineupsFixture.data);
  const ago = (hours) => new Date(Date.now() - hours * 3_600_000).toISOString();
  data.generatedAt = ago(0.1);
  data.readAt = ago(0.1);
  for (const match of data.matches) {
    match.kickoff = new Date(new Date(match.kickoff).getTime() + LINEUPS_SHIFT).toISOString();
    match.readAt = ago(0.1);
    for (const side of [match.home, match.away]) if (side.changedAt) side.changedAt = ago(20);
  }
  // One match that names none of the owner's players (Levante–Sevilla), so the strip's empty state has something to show.
  const quiet = data.matches.find((match) => match.id === 22496);
  for (const side of [quiet.home, quiet.away]) for (const one of [...side.rows.flatMap((row) => row.players), ...side.alternatives]) delete one.yours;
  // Who the live page of 2 Oct puts under each starter's own card on Alavés–Atlético (read with the parser, ids as the page has them): Valentini
  // under Jonny Castro, Mariano under Toni Martínez, Aleñá under Denis Suárez; and Lookman under both Lee and Grimaldo.
  const next = { home: { 189: ["14979"], 5032: ["3226"], 1778: ["2759"] }, away: { 6337: ["4434"], 12647: ["63"], 9573: ["10287"], 2771: ["4434"] } };
  const slots = data.matches.find((match) => match.id === 22493);
  for (const [place, mapping] of Object.entries(next)) for (const one of slots[place].rows.flatMap((row) => row.players)) if (mapping[one.id]) one.next = mapping[one.id];
  // Where the predicted eleven puts Alavés' keeper and first defender (the job's `role`, roles.py); nobody else carries one.
  slots.home.rows.find((row) => row.line === "GK").players[0].role = "GK";
  slots.home.rows.find((row) => row.line === "DEF").players[0].role = "RB";
  // A real Sorare card for each player of Alavés–Atlético the owner does not have (the job's `art`, by Futbol Fantasy id); the other matches have none.
  data.art = {};
  for (const side of [slots.home, slots.away]) for (const one of [...side.rows.flatMap((row) => row.players), ...side.alternatives]) if (!one.yours) data.art[one.id] = data.art[`so:e2e-${one.id}`] = `https://assets.sorare.com/card/e2e-${one.id}/picture/card.png`;
  const sociedad = data.matches.find((match) => match.id === 22502);
  spanishInjuries(sociedad);
  calledUp(sociedad);
  return { success: true, data };
})();

// Give the three scripted source forecasts their recorded FF match/player identity for the Lineups source switch.
for (const player of planning.playing.players.slice(0, 3)) {
  const first = [...player.games].sort((a, b) => a.kickoff.localeCompare(b.kickoff))[0];
  if (!first) continue;
  for (const match of lineupsPayload.data.matches) for (const side of [match.home, match.away]) {
    const linked = [...side.rows.flatMap((row) => row.players), ...side.alternatives].find((one) => one.yours === player.player);
    if (linked) Object.assign(first, { ffMatch: { id: match.id, url: match.url }, ffPlayer: linked.id });
  }
}

// The Audit page (`read_models` key `audit`): the page the job would publish on 2 Oct as it is (Sofix's chance written down for GW19's games, none
// played yet; the replay of the past from the committed file), and the same page once the record has enough games to give figures, so the figures,
// their wording and the bands have something to draw.
const rewardBarsFixture = JSON.parse(readFileSync(new URL("./fixtures/reward-bars-response.json", import.meta.url), "utf8"));
// The Pro page's block for GW35 (25 Nov 2026), built from the owner's real cards, start chances and the plan research (plans/pro-page.md).
// Recorded on GW35; served as the mock's planned gameweek, so the week in the bar is the week it plans.
const proRecorded = JSON.parse(readFileSync(new URL("./fixtures/pro-response.json", import.meta.url), "utf8"));
const proFixture = { ...proRecorded, data: { ...proRecorded.data, weeks: proRecorded.data.weeks.map((w) => ({ ...w, number: Number(sorareFixture.data.nextId) })) } };
// LaLiga's Squads block (backend/app/sorare/squads.py on the 24 Nov 2026 blocks): Alavés, Celta and Elche whole, the other clubs' picker numbers.
const squadsFixture = JSON.parse(readFileSync(new URL("./fixtures/squads-response.json", import.meta.url), "utf8"));
// Its start-of-season block (squads_next:LALIGA, picked from 2025/26): Celta, Elche (no team at 90% inside €40), Deportivo (promoted).
const squadsStartFixture = JSON.parse(readFileSync(new URL("./fixtures/squads-start-response.json", import.meta.url), "utf8"));
// Two clubs (the nightly squads_pairs:LALIGA): 14 pairs for the picker, and one pair's teams, Alavés + Racing.
const squadsPairsFixture = JSON.parse(readFileSync(new URL("./fixtures/squads-pairs-response.json", import.meta.url), "utf8"));
const squadsPairFixture = JSON.parse(readFileSync(new URL("./fixtures/squads-pair-response.json", import.meta.url), "utf8"));
// Any clubs (the nightly squads_any:LALIGA on the 25 Nov 2026 blocks).
const squadsAnyFixture = JSON.parse(readFileSync(new URL("./fixtures/squads-any-response.json", import.meta.url), "utf8"));
const auditFixture = JSON.parse(readFileSync(new URL("./fixtures/audit-response.json", import.meta.url), "utf8"));
function auditPayload(kind) {
  const data = structuredClone(auditFixture.data);
  data.generatedAt = new Date(Date.now() - 30 * 60_000).toISOString();
  if (kind === "enough") {
    const band = (from, to, n, said, was) => ({ from, to, n, said, was });
    Object.assign(data.starts.live.futbolfantasy, {
      state: "enough", recorded: 140, settled: 120, right: 0.74, brier: 0.17, mean: 0.52, started: 0.5,
      buckets: [band(0, 0.2, 30, 0.1, 0.12), band(0.2, 0.5, 20, 0.35, 0.4), band(0.5, 0.8, 30, 0.65, 0.7), band(0.8, 1, 40, 0.9, 0.88)],
    });
    Object.assign(data.starts.live.sofix, {
      state: "enough", recorded: 64, settled: 1, right: 0, brier: 0.81, mean: 0.9, started: 0,
      buckets: [band(0.8, 1, 1, 0.9, 0)],
      byCompetition: [
        { competition: "uefa-europa-league", recorded: 2, settled: 1, right: 0, brier: 0.81 },
        { competition: "uefa-champions-league", recorded: 9, settled: 0, right: null, brier: null },
      ],
    });
    const eleven = {
      futbolfantasy: { picked: 2, checked: 1, started: 0, rate: 0 },
      sorare: { picked: 2, checked: 0, started: 0, rate: null },
      sofix: { picked: 2, checked: 1, started: 1, rate: 1 },
    };
    data.elevens = { all: eleven, weeks: [{ week: 21, sources: eleven }], clubs: [{ club: "ATL", crest: null, sources: eleven }] };
    data.startFixes = { futbolfantasy: [{ from: 0.5, to: 0.9, said: 0.68, was: 0.73, n: 238, used: true }, { from: 0.95, to: 0.95, said: 0.95, was: 1, n: 12, used: false }] };
    Object.assign(data.xscore.live, { state: "enough", noted: 40, marked: 38, pairs: 130, weeks: 8, rate: 0.64, lo: 0.58, hi: 0.69 });
    // Sorare against Sofix: starts overall, by position and week, and the substitutes apart
    const side = (miss, lean, within) => ({ miss, lean, within, pair: null, pairs: 0 });
    const figures = (starts, sofix, sorare) => ({ starts, sofixCloser: 0.52, sofix: side(sofix, 1.2, 0.31), sorare: side(sorare, -0.8, 0.29) });
    data.versus = {
      all: figures(412, 17.2, 18.6),
      subs: { ...figures(96, 14.1, 21.3), sofix: side(14.1, 3.4, 0.42), sorare: side(21.3, 9.8, 0.2) },
      positions: { GK: figures(40, 15, 16), DEF: figures(140, 16.4, 17.9), MID: figures(132, 17.9, 19.4), FWD: figures(100, 18.3, 19.1) },
      weeks: [{ week: 20, ...figures(206, 17, 18.4) }, { week: 21, ...figures(60, 17.4, 18.8) }],
      recorded: 3,
      settled: 2,
    };
    // each xS version on its own saved numbers (plans/xscore-versions.md step 4): v1 has none settled yet
    data.versions = {
      v0: structuredClone(data.versus),
      v2: { ...structuredClone(data.versus), all: { ...figures(380, 15.8, 18.6), sofix: { ...side(15.8, 0.2, 0.39), within10: 0.5, within15: 0.63 } } },
    };
  }
  const emptySource = () => ({ state: "none", recorded: 0, settled: 0, right: null, brier: null, mean: null, started: null, buckets: null });
  const emptyScope = () => ({ sources: Object.fromEntries(["futbolfantasy", "sorare", "sofix"].map(s => [s, emptySource()])), bands: {}, weeks: [], elevens: { all: { futbolfantasy: { picked: 0, checked: 0, started: 0, rate: null }, sorare: { picked: 0, checked: 0, started: 0, rate: null }, sofix: { picked: 0, checked: 0, started: 0, rate: null } }, weeks: [], clubs: [] } });
  const competitions = ["laliga-es", "premier-league-gb-eng", "bundesliga-de", "ligue-1-fr", "uefa-champions-league", "uefa-europa-league", "uefa-europa-conference-league"];
  data.startsBoard = { version: 1, all: emptyScope(), competitions: Object.fromEntries(competitions.map(c => [c, emptyScope()])) };
  const board = data.startsBoard;
  board.all.sources = structuredClone(data.starts.live);
  board.all.weeks = structuredClone(data.starts.weeks);
  board.competitions["laliga-es"] = structuredClone(board.all);
  if (kind === "enough") {
    const bands = Array.from({ length: 13 }, (_, i) => ({ from: i / 20, to: i / 20, said: i / 20, was: i % 2 === 0 ? 1 : 0, n: 1, used: true }));
    const ff = { ...emptySource(), state: "enough", recorded: 13, settled: 13, right: 7 / 13, brier: .340384615, mean: .3, started: 7 / 13, buckets: [] };
    const correct = { ...emptySource(), state: "enough", recorded: 1, settled: 1, right: 1, brier: .01, mean: .9, started: 1, buckets: [] };
    const wrong = { ...correct, right: 0, brier: .81, started: 0 };
    const sofix = { ...correct, recorded: 2, settled: 2, right: .5, brier: .41, started: .5, buckets: [{ from: .8, to: 1, n: 2, said: .9, was: .5 }] };
    const pending = { ...emptySource(), state: "waiting", recorded: 9 };
    board.all.sources = { futbolfantasy: ff, sorare: pending, sofix };
    board.all.bands = { futbolfantasy: bands, sofix: [{ from: .9, to: .9, said: .9, was: .5, n: 2, used: true }] };
    board.all.elevens = structuredClone(data.elevens);
    board.all.elevens.clubs = ["ALA", "ATH", "ATL", "BAR", "BET", "CEL", "ELC", "ESP", "GET", "GIR", "LEV", "OSA", "OVI", "RAY", "RMA", "RSO", "SEV", "VAL", "VIL", "MLL"].map(club => ({ club, crest: null, sources: structuredClone(data.elevens.all) }));
    const liga = board.competitions["laliga-es"];
    liga.sources = { futbolfantasy: ff, sorare: emptySource(), sofix: correct };
    liga.bands = { futbolfantasy: bands, sofix: [{ from: .9, to: .9, said: .9, was: 1, n: 1, used: true }] };
    liga.elevens = structuredClone(board.all.elevens);
    Object.assign(board.competitions["uefa-europa-league"], { sources: { futbolfantasy: emptySource(), sorare: emptySource(), sofix: wrong }, bands: { sofix: [{ from: .9, to: .9, said: .9, was: 0, n: 1, used: true }] } });
    board.competitions["uefa-champions-league"].sources.sorare = pending;
  }
  return { success: true, data };
}

let state;
function reset() {
  state = { mode: "ok", sorare: "ok", news: null, audit: "ok", nextId: 1, run: null, polls: 0 };
}
reset();

function runOut(run) {
  return {
    id: run.id, trigger: run.trigger, status: run.status, step: run.step,
    started_at: new Date(run.startedAt).toISOString(),
    finished_at: run.finishedAt ? new Date(run.finishedAt).toISOString() : null,
    error: null, steps: run.steps,
  };
}
function status() {
  const run = state.run;
  const retryAfter = run ? Math.max(0, Math.ceil(COOLDOWN_S - (Date.now() - run.startedAt) / 1000)) : 0;
  return { run: run ? runOut(run) : null, retry_after: retryAfter };
}
function finishedRun(trigger) {
  const now = Date.now();
  return { id: state.nextId++, trigger, status: "succeeded", step: null, startedAt: now - COOLDOWN_S * 1000, finishedAt: now, steps: {} };
}

// The Stats charts' read model (backend app/sorare/stat_charts.py) built from the recorded sheets and market: the sheet's
// whole window stands for this season and L40, its last ten for L10 and L5, at 80 minutes a start. Every recorded player is in LaLiga.
let chartModel = null;
function statCharts() {
  if (chartModel) return chartModel;
  const sheets = playerSheets.players ?? {};
  const keys = [...new Set(Object.values(sheets).flatMap((s) => Object.keys(s.season ?? {})))].sort();
  const market = new Map((sorareFixture.data.market ?? []).map((p) => [p.slug, p]));
  const onSheet = {};
  for (const pos of ["GK", "DEF", "MID", "FWD"]) {
    const ps = Object.values(sheets).filter((s) => s.pos === pos);
    onSheet[pos] = keys.filter((k) => ps.filter((s) => k in (s.season ?? {})).length >= ps.length * 0.1);
  }
  const window = (src, starts, avg, pos) => ({ starts, bench: 0, mins: 80 * starts, avg, values: keys.map((k) => (onSheet[pos].includes(k) ? (src[k]?.[0] ?? 0) : null)) });
  const players = Object.entries(sheets)
    .filter(([slug, s]) => market.has(slug) && s.seasonStarts >= 5)
    .map(([slug, s]) => {
      const p = market.get(slug);
      const avg = Math.round((s.last ?? []).reduce((a, r) => a + r[0], 0) / Math.max(1, (s.last ?? []).length) * 10) / 10;
      return { slug, name: p.name, pos: s.pos, league: "LaLiga", club: p.club ?? "", crest: p.crest ?? null, card: p.pic ?? null,
        windows: { cur: window(s.season, s.seasonStarts, avg, s.pos), l5: window(s.l10 ?? {}, 5, avg, s.pos), l10: window(s.l10 ?? {}, 10, avg, s.pos), l40: window(s.season, Math.min(40, s.seasonStarts), avg, s.pos) } };
    });
  chartModel = { asOf: playerSheets.asOf ?? "", keys, onSheet, players };
  return chartModel;
}

function send(res, code, body) {
  res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${MOCK_PORT}`);
  const admin = url.pathname.startsWith("/api/admin/");
  if (admin && req.headers.authorization !== `Bearer ${TOKEN}`) {
    return send(res, 401, { success: false, data: null, error: "Not authorised.", meta: null });
  }

  if (req.method === "GET" && url.pathname === "/api/health") return send(res, 200, { ok: true });
  // One LaLiga club's Team page block (team_dynamics:GET, the real one of 8 Dec 2026 without its hot-linked pictures); other clubs have none yet.
  if (req.method === "GET" && url.pathname.startsWith("/api/team-dynamics/")) {
    return url.pathname.endsWith("/GET") ? send(res, 200, { success: true, data: teamDynamicsFixture }) : send(res, 404, { success: false });
  }

  // R2-only blocks (lib/insightsData.ts): the verdicts, every home game's preview people, and one card's sales line.
  const block = url.pathname.match(/^\/api\/block\/(.+)$/);
  if (req.method === "GET" && block) {
    const key = decodeURIComponent(block[1]);
    if (key === "stat_totals") return send(res, 200, { success: true, data: statTotals() });
    if (key === "verdicts") return send(res, 200, { success: true, data: verdictsFixture });
    if (key === "game_previews") return send(res, 200, { success: true, data: previewsFixture() });
    if (key === "card_prices:j") return send(res, 200, { success: true, data: { "juan-marcos-foyth": Array.from({ length: 40 }, (_, i) => [new Date(Date.UTC(2026, 9, 31 + i)).toISOString().slice(0, 10), 280 + ((i * 37) % 60)]) } });
    if (state.prices?.[key]) return send(res, 200, { success: true, data: state.prices[key] }); // price_watch, price_watch_state
    return send(res, 404, { success: false });
  }
  if (req.method === "GET" && url.pathname === "/api/fixture-grid") {
    if (url.searchParams.get("competition") === "ALL") return send(res, 200, allFixture(grid.meta));
    if (["PL", "BL1", "FL1", "CL", "EL", "CONF"].includes(url.searchParams.get("competition"))) return send(res, 200, leagueFixture(url.searchParams.get("competition"), grid.meta, state.conference === "finished"));
    if (state.mode === "malformed") return send(res, 200, { success: true, data: { season: 2026, teams: "broken" }, meta: null });
    const minutesAgo = (m) => new Date(Date.now() - m * 60_000).toISOString();
    return send(res, 200, {
      ...grid,
      meta: { ...grid.meta, last_synced_at: minutesAgo(12), last_predicted_at: minutesAgo(12) },
    });
  }

  if (req.method === "GET" && url.pathname === "/api/sorare/player-index") return send(res, 200, { success: true, data: { players: Object.entries(state.foreignBlocks ?? {}).flatMap(([league, block]) => block.market.map(p => ({ ...p, league }))) } });
  const foreign = url.pathname.match(/^\/api\/sorare\/players\/(PL|BL1|FL1|CL|EL|CONF)(?:\/([0-9a-f]))?$/);
  if (req.method === "GET" && foreign) {
    const block = state.foreignBlocks?.[foreign[1]];
    const market = block?.market.filter(p => !foreign[2] || ([...p.slug].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 16).toString(16) === foreign[2]);
    return send(res, 200, { success: !!block, data: block ? { ...block, market } : null });
  }

  if (req.method === "GET" && url.pathname === "/api/sorare") {
    if (state.sorare === "missing") {
      return send(res, 200, { success: false, data: null, error: "Sorare has not been synced yet.", meta: null });
    }
    return send(res, 200, state.sorareData ? { ...sorare, data: state.sorareData } : idleSorare[state.news] ?? sorare);
  }

  if (req.method === "GET" && url.pathname === "/api/player-sheets") return send(res, 200, { success: true, data: playerSheets });
  if (req.method === "GET" && url.pathname === "/api/stat-charts") return send(res, 200, { success: true, data: statCharts() });
  if (req.method === "GET" && url.pathname === "/api/my-weeks") return send(res, 200, { success: true, data: state.myWeeks ?? [] });
  // Stats' scouting views (lib/scoutingData.ts): 14 gems from the market (a lead and two pages), Pedri among them so Play's capped
  // lineup marks his card; one comeback back two starts with his card's price, one still out.
  if (req.method === "GET" && url.pathname === "/api/scouting") {
    const market = sorareFixture.data.market ?? [];
    const last = [["B", 30, 20], ["B", 28, 15], ["S", 55, 90], ["B", 31, 25], ["B", 25, 9], ["B", 33, 30], ["S", 61, 84], ["B", 29, 18], ["B", 30, 22], ["B", 27, 12]];
    // the cheapest card falls with each gem: the last one is the cheapest (Lowest price order puts it first)
    const gems = ["pedri-2026", ...market.slice(0, 13).map((p) => p.slug)].map((slug, i) => ({ slug, pos: "MID", level: 52 - i * 0.4, cost: 40, gap: 12 - i * 0.4, starts: 3, per90: 18, eur: 4.5 - i * 0.3, listed: true, last }));
    const comebacks = [
      { slug: market[20].slug, pos: "DEF", level: 50, missed: 5, out: "2026-10-04", back: "2026-11-08", since: [55, 60], share: 115, price: { before: 10, now: 7.5, change: -25 } },
      { slug: market[21].slug, pos: "FWD", level: 58, missed: 6, out: "2026-10-18", back: null, since: [], share: null },
    ];
    return send(res, 200, { success: true, data: { at: new Date().toISOString(), gems, comebacks, record: { gems: { edge: [9.1, 9.5], every: [1.4, 1.9], starts: 304, seasons: "2024-2026" }, comebacks: { level: [97, 103], returns: 266, seasons: "2023-2026", dip: [-9, -18], afterProof: -21 } } } });
  }
  // Why xS missed (lib/missesData.ts): Sofix v2 and v0 over two gameweeks; v1 and v3 checked against nothing yet.
  if (req.method === "GET" && url.pathname === "/api/xs-misses") {
    const lock = (n) => new Date(Date.now() - n * DAY).toISOString();
    const one = (slug, name, xs, score, extra = {}) => ({ slug, name, pic: null, pos: "MID", team: "Villarreal CF", teamCrest: null,
      opponent: "Getafe CF", opponentCrest: null, kickoff: lock(6), xs, score, mins: 90, role: "CM", usual: "CM", ...extra });
    const version = (decisive, flow, role) => ({ cases: 200, missed: decisive + flow + role, causes: { decisive: [decisive, decisive * 22.5, 0], flow: [flow, flow * 14, flow - 2], role: [role, role * 12.4, 3] },
      weeks: [{ week: 11, lock: lock(14), cases: 90, causes: { decisive: 20, flow: 10 } }, { week: 12, lock: lock(7), cases: 110, causes: { decisive: decisive - 20, flow: flow - 10, role } }] });
    const examples = { decisive: [one("juan-marcos-foyth", "Juan Foyth", 41.2, 78.4)], flow: [one("pape-gueye", "Pape Gueye", 58, 31.5)],
      role: [one("santi-comesana", "Santi Comesaña", 55.5, 33, { role: "RM", usual: "CM", mins: 64 })] };
    return send(res, 200, { success: true, data: { limit: 10, early: 60, versions: { v0: version(50, 40, 10), v2: version(30, 20, 10) }, examples: { v0: examples, v2: examples } } });
  }
  // The player desk (lib/playerDeskData.ts): Foyth's last starts, roles, cards of two positions and the best one to buy. One club of the
  // sheets is out of LaLiga, so the ranks' two scopes differ.
  const desk = url.pathname.match(/^\/api\/player-desk\/([a-z0-9-]+)$/);
  if (req.method === "GET" && desk) {
    const day = (n) => new Date(Date.now() - n * DAY).toISOString().slice(0, 10);
    const leagues = Object.fromEntries(Object.values(playerSheets.players).map((s) => [s.team, s.team === "deportivo-la-coruna-a-coruna" ? "L2" : "LL"]));
    const entry = desk[1] !== "juan-marcos-foyth" ? null : {
      club: "Villarreal CF", league: "LL",
      last: Array.from({ length: 10 }, (_, i) => [day(70 - i * 7), i % 2 ? "Real Betis" : "Getafe CF", null, i % 2 ? "A" : "H", 40 + i * 3]),
      profile: { l5: 58, l15: 52, l40: 49, age: 27, shirt: 8, nation: "Argentina", eurIn: 12.5, eurInEst: false, eurClassic: 3.2, eurClassicEst: true, cardPositions: ["DEF", "MID"] },
      roles: [["RB", 12, 31.2, 30.8, 29.5, "4-4-2"], ["CB", 3, 24.1, 26.0, 27.1, "3-5-2"]],
      positions: { avg: { DEF: 55.4, MID: 49.8 }, games: Array.from({ length: 4 }, (_, i) => [day(28 - i * 7), "Getafe CF", null, "H", { DEF: 50 + i * 2, MID: 46 + i }]) },
      cards: [[2024, "MID", false, null], [2026, "DEF", true, null]],
      buy: [["classic", "MID", 49.8, 3.2, 15.6], ["in-season", "DEF", 55.4, 12.5, 4.4]],
    };
    return send(res, 200, { success: true, data: { entry, roles: { usual: { "juan-marcos-foyth": "RB" }, leagues, crests: {}, norms: { RB: 29.5, CB: 27.1 } } } });
  }
  const playerGames = url.pathname.match(/^\/api\/players\/([a-z0-9-]+)\/games$/);
  if (req.method === "GET" && playerGames) {
    const fixture = playerGames[1] === "juan-marcos-foyth";
    const ago = days => new Date(Date.now() - days * DAY).toISOString();
    const game = (days, changes = {}) => ({ game_id: `g-${days}`, date: ago(days), competition: "laliga-es", home: "Villarreal", away: "Real Betis", status: "FINAL", score: 60, played: true, started: true, mins: 90, yellow: 2, red: false, sofix_x: 50, sorare_x: 65, ff_start: 0.95, read_at: ago(0), ...changes });
    return send(res, 200, { success: true, data: {
      games: fixture ? [game(1, { status: "PENDING", played: null, started: null, score: null, yellow: null, red: null }), game(3), game(7, { started: false, mins: 20 }), game(10, { played: false, started: false, mins: 0, score: 0, yellow: 0 })] : [],
      absences: fixture ? [
        { id: 2, kind: "doubt", cause: "Knock", first_seen: ago(2), last_seen: ago(0), back: null, url: "https://www.futbolfantasy.com/jugadores/juan-foyth" },
        { id: 1, kind: "out", cause: "Hamstring", first_seen: ago(30), last_seen: ago(20), back: ago(15), url: "https://www.futbolfantasy.com/jugadores/juan-foyth" },
      ] : [],
    } });
  }

  if (req.method === "GET" && url.pathname === "/api/missions") {
    if (state.missionSource) return send(res, 200, { data: state.missionSource });
    // The three pickers of the Limited tab, as the extension reads them from Sorare's Missions page (`collectMissions` in extension/core.js).
    const picker = (id, title, description) => ({ id, title, description, mode: "DECISIVE", picks: 3, made: 0, period: "DAILY", state: "READY" });
    return send(res, 200, {
      success: true,
      data: {
        limited: {
          seen_at: new Date(Date.now() - (state.missions === "stale" ? 2 * 86_400_000 : 0)).toISOString(),
          missions: [
            picker("t1", "Decisive Picker", "Earn 200 XP for each player you select who gets a positive decisive action in today's matches."),
            picker("t2", "Interception - All Matches", "Classic: Pick a player who makes 2+ interceptions in any match and win 50 All-Star Essence per correct choice."),
            picker("t3", "Assist - All Matches", "Classic: Pick a player who gets an assist in any match and win 50 All-Star Essence per correct choice."),
          ],
        },
      },
    });
  }
  if (req.method === "GET" && url.pathname === "/api/missions/pool") {
    if (state.missionPool) return send(res, 200, { data: state.missionPool });
    const day = new Date(Date.now() - 8 * 3_600_000).toISOString().slice(0, 10);
    const kickoff = new Date(Math.min(Date.now() + 3_600_000, Date.parse(`${day}T08:00:00Z`) + DAY - 60_000)).toISOString();
    const players = planning.playing.players.filter((p) => p.player).slice(0, 6).map((p, i) => ({ ...p, card: `owned-card-${i}`, rarity: "limited", games: [{ id: `Game:test-${i}`, kickoff, team: "Spain", competition: "international", opponent: "France", opponentCrest: null, venue: "H" }], p: 0.9, pStart: 0.8 }));
    const sheets = Object.fromEntries(players.map((p, i) => [p.player, { pos: p.pos, team: "", starts: 12, seasonStarts: 12, season: { interception_won: [1 + i / 2, 0], goal_assist: [.2, 0], goals: [.3, 0] }, l10: {}, decAll: .3 + i / 20, cs: 0, pens: 0, last: Array.from({ length: 8 }, (_, n) => [50 + n, "", n % 3 === 0 ? 1 : 0, "H", n % 4, n % 5 === 0 ? 1 : 0, n % 4 === 0 ? 1 : 0]) }]));
    for (const sheet of Object.values(sheets)) {
      const recent = Array.from({ length: 10 }, (_, n) => ({ date: new Date(Date.now() - (n + 1) * DAY).toISOString(), started: n % 3 !== 0,
        values: { decisive: n % 3 === 0 ? 1 : 0, interception_won: 1 + n % 3, goal_assist: n % 3 === 0 ? 1 : 0, goals: n % 4 === 0 ? 1 : 0, accurate_pass: 40 + n, ontarget_scoring_att: n % 3, won_tackle: 2, score: 50 + n } }));
      const window = (rows) => ({ n: rows.length, means: Object.fromEntries(Object.keys(recent[0].values).map(k => [k, rows.reduce((sum, r) => sum + r.values[k], 0) / rows.length])), samples: Object.fromEntries(Object.keys(recent[0].values).map(k => [k, rows.length])) });
      sheet.form = { before: day + "T08:00:00Z", season: "2026/27", dnp: 2, missing: 0, recent,
        windows: { l5: window(recent.slice(0, 5)), l10: window(recent), season: window(recent), starts: window(recent.filter(r => r.started)), subs: window(recent.filter(r => !r.started)) } };
    }
    return send(res, 200, { data: { generatedAt: new Date().toISOString(), players, sheets: { asOf: new Date().toISOString(), players: sheets }, statsWindow: "Dated appearance form", complete: true } });
  }
  if (req.method === "GET" && url.pathname === "/api/missions/log") {
    if (state.missionLog) return send(res, 200, { data: state.missionLog });
    // The missions log (`read_models` key `missions_log:YYYY-MM`, frontend/lib/missionLog.ts): 6 Oct written down and not yet checked, with your two
    // picks already judged by Sorare; 5 Oct checked, Sofix 1 of 3, with two achievers it left out.
    const cand = (s, n, r) => ({ s, n, pic: "", pos: "MID", g: `Game:${s}`, k: "2026-10-05T19:00:00Z", c: { "Decisive Picker": 0.3 }, ...(r ? { r } : {}) });
    const did = (yes) => ({ played: true, did: { "Decisive Picker": yes } });
    const mission = (sofix, yours) => ({ key: "Decisive Picker", description: "", mode: "DECISIVE", rule: { kind: "decisive", label: "a decisive action" }, stats: [], picks: 3, sofix, yours,
      ...(state.correction === "empty" && yours.length ? { override: { picks: [], note: "I made no picks", revision: 1, at: new Date().toISOString() } } : {}) });
    return send(res, 200, {
      success: true,
      data: [
        {
          days: {
            "2026-10-06": {
              limited: {
                loaded: true,
                missions: [mission(["pedri"], [{ player: "jan-oblak", game: null, rarity: "limited", status: "FAILURE" }, { player: "pedri", game: null, rarity: "limited", status: "READY" }])],
                cands: [cand("pedri", "Pedri")],
              },
            },
            "2026-10-05": {
              limited: {
                loaded: false,
                missions: [mission(["jan-oblak", "unai-simon", "mikel-oyarzabal-ugarte"], []), { ...mission([], []), key: "Shots", title: "Shots", rule: { kind: "shot", atLeast: 2, label: "2+ shots on target" } }],
                cands: [
                  cand("jan-oblak", "Jan Oblak", did(true)),
                  cand("unai-simon", "Unai Simón", did(false)),
                  cand("mikel-oyarzabal-ugarte", "Mikel Oyarzabal", did(false)),
                  cand("arda-guler", "Arda Güler", did(true)),
                  cand("pedri", "Pedri", did(true)),
                ],
              },
            },
          },
        },
      ],
    });
  }
  if (req.method === "GET" && url.pathname === "/api/lineups") {
    if (state.sorare === "missing") return send(res, 200, { success: false, data: null, error: "Futbol Fantasy's lineups have not been read yet." });
    if (state.lineups !== "premier") return send(res, 200, lineupsPayload);
    // A Premier League game as the job adds it from Sorare's schedule (D5): no Futbol Fantasy part, tied to Sorare's game.
    const first = lineupsPayload.data.matches[0];
    const bare = (name) => ({ name, club: null, ffId: null, crest: "https://assets.sorare.com/team/e2e/picture/low_res.png", coach: null, rotations: null, predictability: null, season: null, changedAt: null, published: false, squad: null, formation: "", rows: [], alternatives: [], absent: [], unlinked: [] });
    const premier = { id: 1234567890, url: "", ff: false, competition: "premier-league-gb-eng", competitionName: "Premier League", round: null, kickoff: first.kickoff, score: null, readAt: first.readAt, home: bare("Arsenal"), away: bare("Chelsea"), sorare: { id: "Game:e2e-premier", players: {} } };
    return send(res, 200, { ...lineupsPayload, data: { ...lineupsPayload.data, matches: [...lineupsPayload.data.matches, premier] } });
  }

  if (req.method === "GET" && url.pathname === "/api/pro") {
    if (state.sorare === "missing") return send(res, 200, { success: false, data: null, error: "The Pro week has not been written yet." });
    return send(res, 200, proFixture);
  }

  if (req.method === "GET" && url.pathname === "/api/reward-bars") {
    if (state.sorare === "missing") return send(res, 200, { success: false, data: null, error: "The reward bars have not been written yet." });
    return send(res, 200, rewardBarsFixture);
  }

  if (req.method === "GET" && url.pathname.startsWith("/api/squads/")) {
    if (url.pathname === "/api/squads/LALIGA/any" && url.searchParams.get("season") !== "start") return send(res, 200, squadsAnyFixture);
    if (url.pathname === "/api/squads/LALIGA/pairs") return send(res, 200, squadsPairsFixture);
    if (url.pathname === "/api/squads/LALIGA/pairs/deportivo-alaves~racing-santander") return send(res, 200, squadsPairFixture);
    if (state.sorare === "missing" || url.pathname !== "/api/squads/LALIGA") return send(res, 200, { success: false, data: null, error: "The squads have not been written yet." });
    return send(res, 200, url.searchParams.get("season") === "start" ? squadsStartFixture : squadsFixture);
  }

  if (req.method === "GET" && url.pathname === "/api/audit") {
    if (state.audit === "missing") return send(res, 200, { success: false, data: null, error: "The audit has not been written yet." });
    const body = auditPayload(state.audit);
    return send(res, 200, { ...body, data: { ...body.data, frozenPlans: state.frozenPlans ?? [], playerScores: state.playerScores ?? { weeks: [] } } });
  }

  const earlyWeek = url.pathname.match(/^\/api\/sorare\/ahead\/(\d+)$/);
  if (req.method === "GET" && earlyWeek) {
    const early = state.sorare === "ok" ? earlyWeeks.get(Number(earlyWeek[1])) : undefined;
    return send(res, 200, early ? { success: true, data: early } : { success: false, data: null, error: "There is no early plan for this round." });
  }

  const keptWeek = url.pathname.match(/^\/api\/sorare\/week\/([a-z0-9-]+)$/);
  if (req.method === "GET" && keptWeek) {
    const kept = state.sorare === "ok" ? keptWeeks.get(keptWeek[1]) : undefined;
    return send(res, 200, kept ? { success: true, data: kept } : { success: false, data: null, error: "Sofix did not keep this gameweek." });
  }
  // The week planned again a strategy's way (`read_models` key `sorare_lens:<slug>:<strategy>`): the planned week's best plan, under the strategy's name.
  const lens = url.pathname.match(/^\/api\/sorare\/lens\/([a-z0-9-]+)\/([a-z-]+)$/);
  if (req.method === "GET" && lens) {
    const { slug, number, lock, end } = planning.gameweek;
    return send(res, 200, state.sorare === "ok" && lens[1] === slug
      ? { success: true, data: { gameweek: { slug, number, lock, end }, builtAt: new Date().toISOString(), label: lens[2], plans: planning.plans.slice(0, 1) } }
      : { success: false, data: null, error: "There is no plan of that strategy for this gameweek." });
  }
  if (req.method === "GET" && url.pathname.startsWith("/api/sorare/rewards/")) {
    const slug = url.pathname.split("/").at(-1);
    return send(res, 200, { success: state.playRewards?.slug === slug, data: state.playRewards?.slug === slug ? state.playRewards : null });
  }
  const supporting = url.pathname.match(/^\/api\/sorare\/(plan|record)\/([a-z0-9-]+)$/);
  if (req.method === "GET" && supporting) {
    const kept = supporting[1] === "record" ? state.chanceRecord : state.livePlan?.gameweek.slug === supporting[2] ? state.livePlan : null;
    return send(res, 200, { success: Boolean(kept), data: kept ?? null });
  }

  if (req.method === "POST" && url.pathname === "/api/admin/refresh") {
    const run = state.run;
    if (run?.status === "running") return send(res, 409, { success: false, data: status(), error: "A refresh is already running.", meta: null });
    if (run && status().retry_after > 0) {
      res.setHeader("retry-after", String(status().retry_after));
      return send(res, 429, { success: false, data: status(), error: "Refreshed recently. Try again later.", meta: null });
    }
    state.run = { id: state.nextId++, trigger: "button", status: "running", step: null, startedAt: Date.now(), finishedAt: null, steps: {} };
    state.polls = 0;
    return send(res, 202, { success: true, data: status(), error: null, meta: null });
  }

  if (req.method === "GET" && url.pathname === "/api/admin/refresh/latest") {
    const run = state.run;
    if (run?.status === "running") {
      state.polls += 1;
      if (state.polls > STEPS.length) {
        Object.assign(run, { status: "succeeded", step: null, finishedAt: Date.now() });
      } else {
        const step = STEPS[state.polls - 1];
        for (const done of STEPS.slice(0, state.polls - 1)) run.steps[done] = "succeeded";
        run.step = step;
      }
    }
    return send(res, 200, { success: true, data: status(), error: null, meta: null });
  }

  // GitHub Actions stand-in: start the refresh workflow, and report its latest run.
  const gh = url.pathname.match(/^\/github\/repos\/[^/]+\/[^/]+\/actions\/workflows\/refresh\.yml\/(runs|dispatches)$/);
  if (gh) {
    if (req.headers.authorization !== `Bearer ${GITHUB_TOKEN}`) return send(res, 401, { message: "Bad credentials" });
    if (gh[1] === "dispatches" && req.method === "POST") {
      state.run = { id: state.nextId++, trigger: "button", status: "running", step: null, startedAt: Date.now(), finishedAt: null, steps: {} };
      state.polls = 0;
      res.writeHead(204);
      return res.end();
    }
    if (gh[1] === "runs" && req.method === "GET") {
      const run = state.run;
      if (run?.status === "running") {
        state.polls += 1;
        if (state.polls > GITHUB_POLLS) Object.assign(run, { status: "succeeded", finishedAt: Date.now() });
      }
      const workflow = run && {
        id: run.id,
        status: run.status === "running" ? (state.polls <= 1 ? "queued" : "in_progress") : "completed",
        conclusion: run.status === "running" ? null : "success",
        created_at: new Date(run.startedAt).toISOString(),
        updated_at: new Date(run.finishedAt ?? Date.now()).toISOString(),
      };
      return send(res, 200, { total_count: workflow ? 1 : 0, workflow_runs: workflow ? [workflow] : [] });
    }
  }

  // Test controls. Switching the payload also records a finished run, so the app's refresh route
  // revalidates its cached grid on the next status check.
  if (req.method === "POST" && url.pathname === "/__test/reset") {
    reset();
    state.run = finishedRun("cli");
    return send(res, 200, { ok: true });
  }
  if (req.method === "POST" && url.pathname === "/__test/my-weeks") {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => { const input = JSON.parse(body); state.foreignBlocks = input.foreignBlocks; state.myWeeks = input.weeks; state.frozenPlans = input.frozenPlans; state.playRewards = input.playRewards; state.chanceRecord = input.chanceRecord; state.livePlan = input.livePlan; state.playerScores = input.playerScores; state.sorareData = input.sorareData; state.missionSource = input.missionSource; state.missionPool = input.missionPool; state.missionLog = input.missionLog; send(res, 200, { ok: true }); });
    return;
  }
  // The watched cards and what the clock saw of them, as their two blocks (e2e/price-watch.e2e.ts).
  if (req.method === "POST" && url.pathname === "/__test/prices") {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => { state.prices = JSON.parse(body); send(res, 200, { ok: true }); });
    return;
  }
  if (req.method === "POST" && url.pathname === "/__test/mode") {
    state.mode = url.searchParams.get("mode") === "malformed" ? "malformed" : "ok";
    state.sorare = url.searchParams.get("sorare") === "missing" ? "missing" : "ok";
    state.news = url.searchParams.get("news"); // "laliga" or "national": the planned week with no team news
    state.missions = url.searchParams.get("missions") ?? "ok"; // "stale": the last list was loaded two days ago
    state.correction = url.searchParams.get("correction");
    state.audit = url.searchParams.get("audit") ?? "ok"; // "missing": the page was never written; "enough": the record has enough games for figures
    state.conference = url.searchParams.get("conference"); // "finished": the Conference league phase all played, with a tie
    state.lineups = url.searchParams.get("lineups"); // "premier": a Premier League game joins the Lineups page from Sorare (D5)
    state.run = finishedRun("cli");
    return send(res, 200, { ok: true, mode: state.mode, sorare: state.sorare, news: state.news, audit: state.audit });
  }

  send(res, 404, { success: false, error: "Not found." });
});

server.listen(MOCK_PORT, "127.0.0.1", () => {
  console.info(`[mock-api] listening on http://127.0.0.1:${MOCK_PORT}`);
});
