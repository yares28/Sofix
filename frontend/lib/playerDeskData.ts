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

const shard = (letter: string) => cache(async () => {
  const parsed = Shard.safeParse((await readModel<unknown>(`player_desk:${letter}`))?.payload);
  return parsed.success ? parsed.data.players : null;
}, ["player-desk-v1", letter], { tags: [SORARE_TAG], revalidate: 3600 })();
const sharedRoles = cache(async () => {
  const parsed = RolesSchema.safeParse((await readModel<unknown>("player_roles"))?.payload);
  return parsed.success ? parsed.data : null;
}, ["player-roles-v1"], { tags: [SORARE_TAG], revalidate: 3600 });

/** Each player's desk entry (`player_desk:<first letter>`, read once per letter) and the shared `player_roles` block, each null until the
 * timelines job has published it. */
export async function loadPlayerDesks(slugs: string[]): Promise<{ entries: Record<string, DeskEntry | null>; roles: Roles | null }> {
  if (!published()) {
    const found = await Promise.all(slugs.map(local));
    return { entries: Object.fromEntries(slugs.map((s, i) => [s, found[i]?.entry ?? null])), roles: found.find((f) => f?.roles)?.roles ?? null };
  }
  const letters = [...new Set(slugs.map(shardOf))];
  try {
    const [roles, ...shards] = await Promise.all([sharedRoles(), ...letters.map(shard)]);
    const by = new Map(letters.map((l, i) => [l, shards[i] ?? null]));
    return {
      entries: Object.fromEntries(slugs.map((s) => { const e = DeskEntrySchema.safeParse(by.get(shardOf(s))?.[s]); return [s, e.success ? e.data : null]; })), roles,
    };
  } catch (error) {
    console.error(`[player desk] could not be read: ${error instanceof Error ? error.message : "unknown"}`);
    return { entries: {}, roles: null };
  }
}

export async function loadPlayerDesk(slug: string): Promise<{ entry: DeskEntry | null; roles: Roles | null }> {
  const { entries, roles } = await loadPlayerDesks([slug]);
  return { entry: entries[slug] ?? null, roles };
}
