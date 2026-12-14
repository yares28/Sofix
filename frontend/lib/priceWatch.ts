import { z } from "zod";

/**
 * Price alerts (plans/price-alerts.md): the owner's list is the block `price_watch`, written by /api/price-watch; what the clock saw of
 * it (clock/src/prices.js, every 5 minutes) is `price_watch_state`. Prices are euro cents. The clock sends the Telegram messages.
 */
export const LIST_KEY = "price_watch";
export const STATE_KEY = "price_watch_state";
export const MAX_WATCHES = 100; // ten questions to Sorare a check
export const PAGE = 12;
export const STALE_MS = 15 * 60_000; // three checks missed: say so

const Slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,80}$/);
const Season = z.enum(["in", "cla"]);
const Side = z.enum(["below", "above"]).default("below"); // a watch saved before 14 Dec 2026 has none: all were below
const Picture = z.string().max(400).startsWith("https://").nullable();
const Card = { slug: Slug, season: Season, side: Side, limit: z.number().int().min(5).max(10_000_000), name: z.string().min(1).max(80), pic: Picture, crest: Picture };
const WatchSchema = z.object({ ...Card, at: z.string() });
const ListSchema = z.object({ watches: z.array(WatchSchema), connect: z.object({ code: z.string(), at: z.string(), earlier: z.array(z.string()).default([]) }).nullish() });
export const OpSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("set"), ...Card }),
  z.object({ op: z.literal("remove"), slug: Slug, season: Season, side: Side }),
  z.object({ op: z.literal("connect"), code: z.string().regex(/^[a-f0-9]{32}$/) }),
]);
const SeenSchema = z.object({ now: z.number().nullable(), card: z.string().nullable(), pic: z.string().nullable() });
const StateSchema = z.object({
  bot: z.string().nullish(),
  telegram: z.object({ code: z.string() }).nullish(),
  checkedAt: z.string().nullish(),
  seen: z.record(z.string(), SeenSchema).nullish(),
  usual: z.record(z.string(), z.object({ in: z.number().nullable(), cla: z.number().nullable() })).nullish(),
});
export const SalesSchema = z.object({ now: z.number().nullable(), sales: z.array(z.tuple([z.number(), z.number()])) });

export type Season = z.infer<typeof Season>;
/** Which way past the price he is told: the cheapest card on sale goes below it, or above it. */
export type Side = z.infer<typeof Side>;
export type Watch = z.infer<typeof WatchSchema>;
/** `earlier` are the codes Connect gave just before `code`: one may already be scanned when it is pressed again. */
export type WatchList = { watches: Watch[]; connect: { code: string; at: string; earlier: string[] } | null };
export type WatchOp = z.infer<typeof OpSchema>;
export type Seen = z.infer<typeof SeenSchema>;
/** What a page may know of the clock's block: whether Telegram is connected, never the chat. `code` is the one that connected it. */
export type WatchState = { bot: string | null; connected: boolean; code: string | null; checkedAt: string | null; seen: Record<string, Seen>; usual: Record<string, { in: number | null; cla: number | null }> };
/** One player's cheapest card on sale now and every sale of 30 days, [minutes since 1970, cents], oldest first. */
export type Sales = z.infer<typeof SalesSchema>;
export type PlayerSales = Record<Season, Sales>;

export const keyOf = (w: { slug: string; season: Season; side: Side }) => `${w.slug}.${w.season}${w.side === "above" ? ".above" : ""}`; // as clock/src/prices.js
/** Whether the cheapest card on sale is past his price, the way he asked. */
export const reached = (now: number | null | undefined, w: { limit: number; side: Side }) => now != null && (w.side === "above" ? now > w.limit : now < w.limit);
export const seasonName = (season: Season) => (season === "in" ? "in-season" : "classic");
export const price = (cents: number) => `€${(cents / 100).toFixed(2)}`;
/** "€12" or "€12.50", where room is short. */
export const shortPrice = (cents: number) => `€${cents % 100 ? (cents / 100).toFixed(2) : cents / 100}`;

export function readableList(payload: unknown): WatchList {
  const parsed = ListSchema.safeParse(payload);
  return parsed.success ? { watches: parsed.data.watches, connect: parsed.data.connect ?? null } : { watches: [], connect: null };
}

export function readableState(payload: unknown): WatchState {
  const parsed = StateSchema.safeParse(payload);
  const s = parsed.success ? parsed.data : {};
  return { bot: s.bot ?? null, connected: !!s.telegram, code: s.telegram?.code ?? null, checkedAt: s.checkedAt ?? null, seen: s.seen ?? {}, usual: s.usual ?? {} };
}

/** The list after one change, or null when it is full. */
export function applyOp(list: WatchList, op: WatchOp, now: Date): WatchList | null {
  if (op.op === "connect") {
    const last = list.connect, fresh = last && +now - Date.parse(last.at) < 3_600_000; // as long as the clock waits (clock/src/prices.js)
    return { ...list, connect: { code: op.code, at: now.toISOString(), earlier: fresh ? [last.code, ...last.earlier].slice(0, 4) : [] } };
  }
  if (op.op === "remove") return { ...list, watches: list.watches.filter((w) => keyOf(w) !== keyOf(op)) };
  const { slug, season, side, limit, name, pic, crest } = op;
  const next: Watch = { slug, season, side, limit, name, pic, crest, at: now.toISOString() };
  if (list.watches.some((w) => keyOf(w) === keyOf(op))) return { ...list, watches: list.watches.map((w) => (keyOf(w) === keyOf(op) ? next : w)) };
  return list.watches.length >= MAX_WATCHES ? null : { ...list, watches: [next, ...list.watches] };
}

/** What stands between the owner and his messages: nothing, his Start in the chat, or the bot's token. */
export const connection = (state: Pick<WatchState, "bot" | "connected">): "on" | "off" | "nobot" => (state.connected ? "on" : state.bot ? "off" : "nobot");

export type Kind = "under" | "over" | "none" | "unread";
export const kindOf = (seen: Seen | undefined, limit: number): Kind => (!seen ? "unread" : seen.now === null ? "none" : seen.now < limit ? "under" : "over");
export type Row = Watch & { kind: Kind; hit: boolean; seen: Seen | undefined };

/** Every watched card: those that reached their price first, then the nearest to it, then nothing on sale, then not read yet. */
export function rowsOf(watches: Watch[], state: WatchState): Row[] {
  const rank = (r: Row) => (r.hit ? 0 : r.kind === "none" ? 2 : r.kind === "unread" ? 3 : 1);
  const gap = (r: Row) => { const part = (r.seen?.now ?? 0) / r.limit; return r.side === "above" && part ? 1 / part : part; };
  return watches
    .map((w) => { const seen = state.seen[keyOf(w)]; return { ...w, seen, kind: kindOf(seen, w.limit), hit: reached(seen?.now, w) }; })
    .sort((a, b) => rank(a) - rank(b) || gap(a) - gap(b) || a.name.localeCompare(b.name));
}

const between = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));

/** How far a card sits from the "your price" line, in px: `down` on a wide screen (negative is above), `side` on a phone (negative is left). */
export function offsets(kind: Kind, now: number | null, limit: number): { down: number; side: number } {
  if (now === null || kind === "none" || kind === "unread") return { down: -16, side: 12 };
  const gap = now / limit - 1;
  return kind === "under"
    ? { down: Math.round(between(18 - gap * 200, 20, 50)), side: -Math.round(between(50 - gap * 60, 50, 58)) }
    : { down: -Math.round(18 + Math.min(gap, 0.42) * 260), side: Math.round(12 + Math.min(gap, 0.6) * 110) };
}

// ---------- the price panel

/** How much one press of − or + moves a price. */
export const stepOf = (cents: number) => (cents < 300 ? 5 : cents < 800 ? 10 : cents < 5000 ? 50 : cents < 20_000 ? 100 : 500);

const median = (values: number[]) => (values.length ? [...values].sort((a, b) => a - b)[values.length >> 1]! : null);

/** The price the panel opens on: a tenth below (or above) the cheapest card on sale, else the usual sale. */
export function limitFor(sold: number[], now: number | null, side: Side): number {
  const from = now ?? median(sold);
  if (from === null) return 100;
  const step = stepOf(from);
  return side === "above" ? Math.ceil((from * 11) / (10 * step)) * step : Math.max(5, Math.floor((from * 0.9) / step) * step);
}

/** The chart's bounds, its step and three to six round ticks. The top fiftieth of sales may sit on the upper edge. */
export function scaleOf(sold: number[], now: number | null, limit: number): { min: number; max: number; step: number; ticks: number[] } {
  const sorted = [...sold].sort((a, b) => a - b);
  const typical = sorted.length ? sorted[Math.floor((sorted.length - 1) * 0.98)]! : limit;
  const step = stepOf(now ?? median(sold) ?? limit);
  const low = Math.min(sorted[0] ?? limit, now ?? limit, limit), high = Math.max(typical, now ?? limit, limit);
  const min = Math.max(step, Math.floor((low * 0.7) / step) * step), max = Math.ceil((high * 1.12) / step) * step + step;
  const unit = [1, 2, 5].flatMap((m) => [1, 10, 100, 1000, 10_000, 100_000].map((k) => m * k)).sort((a, b) => a - b).find((u) => Math.floor(max / u) - Math.ceil(min / u) + 1 <= 6) ?? max;
  const ticks = [];
  for (let t = Math.ceil(min / unit) * unit; t <= max; t += unit) ticks.push(t);
  return { min, max, step, ticks };
}

/** How many sales were past a price, and when the last one was. */
export function soldPast(sales: [number, number][], limit: number, side: Side): { past: number; total: number; last: number | null } {
  const past = sales.filter(([, cents]) => reached(cents, { limit, side }));
  return { past: past.length, total: sales.length, last: past.length ? Math.max(...past.map(([at]) => at)) * 60_000 : null };
}
