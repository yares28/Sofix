import { NextResponse, type NextRequest } from "next/server";
import { database } from "../../../../lib/db";
import { authorised } from "../../../../lib/extAuth";
import { PAID_KEY, PaidUpload } from "../../../../lib/prices";
import { putBlock } from "../../../../lib/r2";

// What you paid for each card, market credits off, read by the extension from your Sorare account's payments (extension/background.js
// `sendPaid`). Sent only when it changed. The Prices page puts it in place of Sorare's public record (lib/prices.ts `withPaid`).
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(request: NextRequest) {
  if (!authorised(request)) return NextResponse.json({ ok: false, error: "Not authorised." }, { status: 401 });
  const parsed = PaidUpload.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "Not a list of payments." }, { status: 400 });
  const sql = database();
  if (!sql) return NextResponse.json({ ok: false, error: "No database configured." }, { status: 503 });
  const payload = { ...parsed.data, at: new Date().toISOString() };
  await sql`
    INSERT INTO read_models (key, payload, updated_at)
    VALUES (${PAID_KEY}, ${JSON.stringify(payload)}::json, now())
    ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at`;
  // Pages read R2 alone; a failed upload is copied by the next job's R2 sync, but say so, so the extension sends it again.
  if (!(await putBlock(PAID_KEY, payload, new Date()))) return NextResponse.json({ ok: false, error: "Not published yet." }, { status: 502 });
  return NextResponse.json({ ok: true, cards: Object.keys(payload.paid).length }, { headers: { "Cache-Control": "no-store" } });
}
