import { NextResponse, type NextRequest } from "next/server";
import { loadPlayerSales } from "../../../../../lib/priceWatchData";
import { isSameOriginRequest } from "../../../../../lib/refresh";

/** One player's cheapest cards on sale now and his sales of 30 days, read from Sorare when his price panel opens (kept five minutes). */
export const maxDuration = 30;
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  if (!isSameOriginRequest(request.headers)) return NextResponse.json({ success: false, error: "Forbidden." }, { status: 403 });
  const { slug } = await params;
  if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(slug)) return NextResponse.json({ success: false, error: "No such player." }, { status: 404 });
  try {
    return NextResponse.json({ success: true, data: await loadPlayerSales(slug) }, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch (error) {
    console.error(`[price-sales] ${error instanceof Error ? error.message.slice(0, 200) : "unknown"}`);
    return NextResponse.json({ success: false, error: "Sorare did not answer." }, { status: 502 });
  }
}
