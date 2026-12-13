import { NextResponse, type NextRequest } from "next/server";
import { database } from "../../../lib/db";
import { putBlock } from "../../../lib/r2";
import { isSameOriginRequest } from "../../../lib/refresh";
import { mergeTeams, readableTeams, SavedTeams, SQUAD_TEAMS_KEY } from "../../../lib/squadTeam";

// The teams the owner saves in Squads' My team (read model `squad_teams`). What is saved is merged into what is there, team by team, so
// two devices never undo each other. Same-origin only, like /api/settings, and the whole site sits behind Vercel's login.
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request.headers)) return NextResponse.json({ success: false, error: "Forbidden." }, { status: 403 });
  const parsed = SavedTeams.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, error: "Those teams can't be saved." }, { status: 400 });
  const sql = database();
  if (!sql) return NextResponse.json({ success: false, error: "No database configured." }, { status: 503 });
  const rows = (await sql`SELECT payload FROM read_models WHERE key = ${SQUAD_TEAMS_KEY}`) as { payload: unknown }[];
  const teams = mergeTeams(readableTeams(rows[0]?.payload), parsed.data.teams);
  await sql`
    INSERT INTO read_models (key, payload, updated_at)
    VALUES (${SQUAD_TEAMS_KEY}, ${JSON.stringify({ teams })}::json, now())
    ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at`;
  await putBlock(SQUAD_TEAMS_KEY, { teams }, new Date()); // pages read R2 alone
  return NextResponse.json({ success: true, data: { teams } }, { headers: { "Cache-Control": "no-store" } });
}
