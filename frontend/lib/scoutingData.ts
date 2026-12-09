import { cache } from "./cache";
import { published, readModel } from "./db";
import { ScoutingSchema, type Scouting } from "./scouting";
import { SORARE_TAG } from "./play";

const API_BASE = process.env.API_BASE_URL ?? "http://127.0.0.1:8000";

const cachedScouting = cache(
  async (): Promise<unknown> => (await readModel<unknown>("scouting"))?.payload ?? null,
  ["scouting-v2"],
  { tags: [SORARE_TAG], revalidate: 3600 },
);

/** Cap gems and comebacks (`scouting`, R2 only), null until the timelines job has published it. */
export async function loadScouting(): Promise<Scouting | null> {
  try {
    const raw = published()
      ? await cachedScouting()
      : await fetch(`${API_BASE}/api/scouting`, { cache: "no-store", signal: AbortSignal.timeout(8000) })
          .then((res) => (res.ok ? (res.json() as Promise<{ data?: unknown }>) : null))
          .then((body) => body?.data ?? null);
    const parsed = ScoutingSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  } catch (error) {
    console.error(`[scouting] could not be read: ${error instanceof Error ? error.message : "unknown"}`);
    return null;
  }
}
