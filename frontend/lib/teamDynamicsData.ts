import { cache } from "./cache";
import { published, readModel } from "./db";
import { SORARE_TAG } from "./play";
import { TeamDynamicsSchema, type TeamDynamics } from "./teamDynamics";

const API_BASE = process.env.API_BASE_URL ?? "http://127.0.0.1:8000";

/** The local API's copy (end-to-end tests' mock); null when it has none. */
async function local(code: string): Promise<TeamDynamics | null> {
  try {
    const res = await fetch(`${API_BASE}/api/team-dynamics/${code}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const parsed = TeamDynamicsSchema.safeParse(((await res.json()) as { data?: unknown }).data);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** A LaLiga club's coach sheet and Team page figures (`team_dynamics:<CODE>`), null until the timelines job has published them. */
export async function loadTeamDynamics(code: string): Promise<TeamDynamics | null> {
  if (!published()) return local(code);
  const read = cache(async () => {
    const row = await readModel<unknown>(`team_dynamics:${code}`);
    if (!row) return null;
    const parsed = TeamDynamicsSchema.safeParse(row.payload);
    if (!parsed.success) console.error(`[team dynamics] ${code} does not match its schema at ${parsed.error.issues[0]?.path.join(".")}`);
    return parsed.success ? parsed.data : null;
  }, ["team-dynamics-v1", code], { tags: [SORARE_TAG], revalidate: 3600 });
  try {
    return await read();
  } catch (error) {
    console.error(`[team dynamics] could not be read: ${error instanceof Error ? error.message : "unknown"}`);
    return null;
  }
}
