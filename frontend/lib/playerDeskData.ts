import { z } from "zod";
import { cache } from "./cache";
import { published, readModel } from "./db";
import { SORARE_TAG } from "./play";
import { DeskEntrySchema, RolesSchema, type DeskEntry, type Roles } from "./playerDesk";

const API_BASE = process.env.API_BASE_URL ?? "http://127.0.0.1:8000";
const Shard = z.object({ players: z.record(z.string(), z.unknown()) });
const shardOf = (slug: string) => (/^[a-z]/.test(slug) ? slug[0]! : "0");

/** The local API's copy (end-to-end tests' mock); null when it has none. */
async function local(slug: string): Promise<{ entry: DeskEntry | null; roles: Roles | null } | null> {
  try {
    const res = await fetch(`${API_BASE}/api/player-desk/${slug}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const body = (await res.json()) as { data?: { entry?: unknown; roles?: unknown } };
    const entry = DeskEntrySchema.safeParse(body.data?.entry);
    const roles = RolesSchema.safeParse(body.data?.roles);
    return { entry: entry.success ? entry.data : null, roles: roles.success ? roles.data : null };
  } catch {
    return null;
  }
}

/** His desk entry (`player_desk:<first letter>`) and the shared `player_roles` block, each null until the timelines job has published it. */
export async function loadPlayerDesk(slug: string): Promise<{ entry: DeskEntry | null; roles: Roles | null }> {
  if (!published()) return (await local(slug)) ?? { entry: null, roles: null };
  const shard = cache(async () => {
    const parsed = Shard.safeParse((await readModel<unknown>(`player_desk:${shardOf(slug)}`))?.payload);
    return parsed.success ? parsed.data.players : null;
  }, ["player-desk-v1", shardOf(slug)], { tags: [SORARE_TAG], revalidate: 3600 });
  const roles = cache(async () => {
    const parsed = RolesSchema.safeParse((await readModel<unknown>("player_roles"))?.payload);
    return parsed.success ? parsed.data : null;
  }, ["player-roles-v1"], { tags: [SORARE_TAG], revalidate: 3600 });
  try {
    const [players, shared] = await Promise.all([shard(), roles()]);
    const entry = DeskEntrySchema.safeParse(players?.[slug]);
    return { entry: entry.success ? entry.data : null, roles: shared };
  } catch (error) {
    console.error(`[player desk] could not be read: ${error instanceof Error ? error.message : "unknown"}`);
    return { entry: null, roles: null };
  }
}
