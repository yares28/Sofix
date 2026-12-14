import { z } from "zod";
import { published, readModel } from "./db";
import { GamePreviewsSchema, type GamePreviews } from "./gamePreview";
import { PriceLineSchema, VerdictsSchema, type PricePoint, type Verdicts } from "./verdict";

const API_BASE = process.env.API_BASE_URL ?? "http://127.0.0.1:8000";

/** One R2-only block, or the local API's copy (end-to-end tests' mock); null until its job has published it. */
export async function block<T>(key: string, schema: z.ZodType<T>): Promise<T | null> {
  try {
    const raw = published()
      ? (await readModel<unknown>(key))?.payload ?? null
      : await fetch(`${API_BASE}/api/block/${encodeURIComponent(key)}`, { cache: "no-store", signal: AbortSignal.timeout(8000) })
          .then((res) => (res.ok ? (res.json() as Promise<{ data?: unknown }>) : null))
          .then((body) => body?.data ?? null);
    const parsed = schema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  } catch (error) {
    console.error(`[${key}] could not be read: ${error instanceof Error ? error.message : "unknown"}`);
    return null;
  }
}

export const loadVerdicts = (): Promise<Verdicts | null> => block("verdicts", VerdictsSchema);
export const loadGamePreviews = (): Promise<GamePreviews | null> => block("game_previews", GamePreviewsSchema);

/** Only the previews of the games a page shows, so its client part gets no more than it draws. */
export const previewsOf = (block: GamePreviews | null, games: { home: { code: string }; away: { code: string } }[]): GamePreviews["games"] =>
  Object.fromEntries(games.flatMap((g) => { const key = `${g.home.code}-${g.away.code}`, p = block?.games[key]; return p ? [[key, p]] : []; }));

/** His current card's price line, [day, euros], oldest first; empty until the daily games job has kept his sales. */
export async function loadPriceLine(slug: string): Promise<PricePoint[]> {
  const shard = /^[a-z]/.test(slug) ? slug[0]! : "0";
  const lines = await block(`card_prices:${shard}`, PriceLineSchema);
  return (lines?.[slug] ?? []).map(([day, cents]) => [day, cents / 100]);
}

const CardArtSchema = z.object({ players: z.record(z.string(), z.object({ url: z.string().nullish() }).passthrough()) });
/** His Limited card of this season from Sorare's public listing (`sorare_card_art`, backend/app/sorare/card_art.py), whoever owns it. */
export async function loadSeasonCard(slug: string): Promise<string | null> {
  return (await block("sorare_card_art", CardArtSchema))?.players[slug]?.url ?? null;
}
