import { NextResponse, type NextRequest } from "next/server";
import { loadSquadPool } from "../../../../lib/squadPoolData";
import { seasonOf } from "../../../../lib/squads";
import { HOMES } from "../../../../lib/squadTeam";

/**
 * One league's players for Squads' My team, fetched by the page once per league it shows. Prices move with each full refresh, so a
 * browser keeps an answer for ten minutes and Vercel's edge for an hour, and neither shows an older one while it asks again.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const home = HOMES.find((h) => h === code);
  if (!home) return NextResponse.json({ error: "Unknown league." }, { status: 404 });
  const pool = await loadSquadPool(home, seasonOf(request.nextUrl.searchParams.get("season") ?? undefined));
  // a league not written yet is asked for again soon: it can appear with the next run
  if (!pool) return NextResponse.json({ error: "Not written yet." }, { status: 404, headers: { "cache-control": "public, max-age=60, s-maxage=600" } });
  return NextResponse.json(pool, { headers: { "cache-control": "public, max-age=600, s-maxage=3600" } });
}
