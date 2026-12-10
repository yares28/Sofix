import { cache } from "./cache";
import { SORARE_TAG } from "./play";
import { loadPlayerDesk } from "./playerDeskData";
import { loadPlayerSheets } from "./playerGames";
import { summaryOf, type SquadPlayerSummary } from "./squadPlayers";

/**
 * Each player of a Squads club (or pair) as his card and summary show him. Ranking reads every player's sheet, so the result is cached
 * per club for the hour, and only the small summaries reach the page.
 */
export const loadSquadPlayers = cache(
  async (_club: string, slugs: string[]): Promise<Record<string, SquadPlayerSummary>> => {
    const [sheets, desks] = await Promise.all([loadPlayerSheets(), Promise.all(slugs.map(loadPlayerDesk))]);
    return Object.fromEntries(slugs.flatMap((slug, i) => {
      const found = summaryOf(slug, sheets, desks[i]!.entry, desks[i]!.roles);
      return found ? [[slug, found] as const] : [];
    }));
  },
  ["squad-players-v1"],
  { tags: [SORARE_TAG], revalidate: 3600 },
);
