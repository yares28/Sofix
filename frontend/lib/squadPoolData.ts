import { z } from "zod";
import { cache } from "./cache";
import { loadSorare } from "./playData";
import { loadPlayerDesks } from "./playerDeskData";
import { loadPlayerSheets } from "./playerGames";
import type { Sheets } from "./playerSheet";
import { blockVersion } from "./r2";
import { loadRewardBars } from "./rewardBarsData";
import { published, readModel } from "./db";
import { summaryOf, type SquadPlayerSummary } from "./squadPlayers";
import { loadSquadsBlock } from "./squadsData";
import { SQUADS_PREFIX, SQUADS_START_PREFIX, type Season } from "./squads";
import { poolOf, PricesNow, readableTeams, repriced, SQUAD_TEAMS_KEY, type Home, type PoolWire, type SavedTeam, type TeamLine } from "./squadTeam";

/** Serie A's players, read for Champion alone (backend/app/jobs/serie_a.py): their sheets, and who each one is. */
const SerieA = z.object({
  players: z.record(z.string(), z.unknown()),
  people: z.record(z.string(), z.object({ age: z.number().nullable(), nation: z.string().nullable(), form: z.tuple([z.number().nullable(), z.number().nullable(), z.number().nullable()]) })),
});
async function serieA() {
  if (!published()) return null;
  const parsed = SerieA.safeParse((await readModel<unknown>("serie_a_people"))?.payload);
  return parsed.success ? { players: parsed.data.players as Sheets["players"], people: parsed.data.people } : null;
}

/** Champion's prize lines, lowest first: every place paid but the first, whose score is one lineup's week and not a line to aim at. */
async function championLines(): Promise<TeamLine[]> {
  const champion = (await loadRewardBars())?.competitions.find((c) => c.key === "Champion | Limited");
  return (champion?.ladder ?? []).slice(1).flatMap((l) => (l.bar === null ? [] : [{ score: l.bar, cash: l.cash, essence: l.essence, card: l.card }])).reverse();
}

async function build(code: Home, season: Season): Promise<PoolWire | null> {
  const [block, sheets, sorare, champion, italy] = await Promise.all([
    loadSquadsBlock(code, season), loadPlayerSheets(), loadSorare({ market: false }), championLines(), code === "SA" ? serieA() : null,
  ]);
  if (!block) return null;
  const all: Sheets = italy ? { ...sheets, players: { ...sheets.players, ...italy.players } } : sheets;
  const { entries, roles } = await loadPlayerDesks([...new Set(block.clubs.flatMap((c) => Object.keys(c.players)))]);
  const sheetOf = (slug: string): SquadPlayerSummary | null => {
    const s = summaryOf(slug, all, entries[slug] ?? null, roles), who = italy?.people[slug];
    return s && who ? { ...s, age: who.age, nation: who.nation, form: who.form } : s;
  };
  return poolOf(block, season, sheetOf, sorare?.timeline ?? [], champion);
}

// Ranking a league's players reads every stat sheet (two seconds of CPU): worked out once for each version of the league's block, which changes
// once a day. 0.6 MB each, under the 2 MB Next keeps.
const kept = (code: Home, season: Season, version: string) => cache(() => build(code, season), ["squad-pool-v2", code, season, version], { revalidate: 172800 })();

/** One league's players for My team, null until the league is written. */
export async function loadSquadPool(code: Home, season: Season): Promise<PoolWire | null> {
  if (!published()) return build(code, season);
  const [version, prices] = await Promise.all([blockVersion(`${season === "start" ? SQUADS_START_PREFIX : SQUADS_PREFIX}${code}`), readModel<unknown>("prices_now").catch(() => null)]);
  const pool = version ? await kept(code, season, version) : null;
  const now = PricesNow.safeParse(prices?.payload); // read several times a day, the league's block once
  return pool && now.success ? repriced(pool, now.data.players) : pool;
}

/** The owner's saved teams, as they were last saved from any device. */
export async function loadSavedTeams(): Promise<SavedTeam[]> {
  try {
    return published() ? readableTeams((await readModel<unknown>(SQUAD_TEAMS_KEY))?.payload) : [];
  } catch {
    return [];
  }
}
