import { NextResponse, type NextRequest } from "next/server";
import { database } from "../../../lib/db";
import { applyOp, LIST_KEY, OpSchema, readableList } from "../../../lib/priceWatch";
import { loadWatchState } from "../../../lib/priceWatchData";
import { putBlock } from "../../../lib/r2";
import { isSameOriginRequest } from "../../../lib/refresh";

// The cards whose price the owner watches (read model `price_watch`), one change at a time so two devices never undo each other.
// The clock reads the block (clock/src/prices.js). Same-origin only, like /api/settings, and the whole site sits behind Vercel's login.
export const dynamic = "force-dynamic";
const fail = (error: string, status: number) => NextResponse.json({ success: false, error }, { status });

/** How Telegram and the last check stand: asked while the owner is connecting, never on a timer otherwise. */
export async function GET(request: NextRequest) {
  if (!isSameOriginRequest(request.headers)) return fail("Forbidden.", 403);
  return NextResponse.json({ success: true, data: await loadWatchState() }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request.headers)) return fail("Forbidden.", 403);
  const parsed = OpSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("That price can't be saved.", 400);
  const sql = database();
  if (!sql) return fail("No database configured.", 503);
  const rows = (await sql`SELECT payload FROM read_models WHERE key = ${LIST_KEY}`) as { payload: unknown }[];
  const list = applyOp(readableList(rows[0]?.payload), parsed.data, new Date());
  if (!list) return fail("You watch 100 cards already. Stop one first.", 409);
  await sql`
    INSERT INTO read_models (key, payload, updated_at)
    VALUES (${LIST_KEY}, ${JSON.stringify(list)}::json, now())
    ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at`;
  // The clock and the pages read R2 alone: without it nothing is watched yet, so it does not count as saved.
  if (!(await putBlock(LIST_KEY, list, new Date()))) return fail("Not saved. Try again.", 502);
  return NextResponse.json({ success: true, data: { watches: list.watches } }, { headers: { "Cache-Control": "no-store" } });
}
