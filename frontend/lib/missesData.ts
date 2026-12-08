import { cache } from "./cache";
import { published, readModel } from "./db";
import { MissesSchema, type Misses } from "./misses";
import { SORARE_TAG } from "./play";

const API_BASE = process.env.API_BASE_URL ?? "http://127.0.0.1:8000";

const cachedMisses = cache(
  async (): Promise<unknown> => (await readModel<unknown>("xs_misses"))?.payload ?? null,
  ["xs-misses-v1"],
  { tags: [SORARE_TAG], revalidate: 3600 },
);

/** Why each saved xS missed (`xs_misses`, R2 only), null until the timelines job has published it. */
export async function loadMisses(): Promise<Misses | null> {
  try {
    const raw = published()
      ? await cachedMisses()
      : await fetch(`${API_BASE}/api/xs-misses`, { cache: "no-store", signal: AbortSignal.timeout(8000) })
          .then((res) => (res.ok ? (res.json() as Promise<{ data?: unknown }>) : null))
          .then((body) => body?.data ?? null);
    const parsed = MissesSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  } catch (error) {
    console.error(`[xs misses] could not be read: ${error instanceof Error ? error.message : "unknown"}`);
    return null;
  }
}
