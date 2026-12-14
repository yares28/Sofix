import { describe, expect, it } from "vitest";
import { applyOp, connection, limitFor, MAX_WATCHES, offsets, readableList, readableState, rowsOf, scaleOf, soldUnder, stepOf, type Watch, type WatchList, type WatchState } from "./priceWatch";

const now = new Date("2026-12-13T21:03:00Z");
const watch = (slug: string, over: Partial<Watch> = {}): Watch => ({ slug, season: "in", limit: 1200, name: slug, pic: null, crest: null, at: now.toISOString(), ...over });
const list = (...watches: Watch[]): WatchList => ({ watches, connect: null });
const state = (seen: WatchState["seen"], over: Partial<WatchState> = {}): WatchState => ({ bot: "sofix_prices_bot", connected: true, code: "a", checkedAt: "2026-12-13T21:00:00Z", seen, usual: {}, ...over });

describe("the saved list", () => {
  const set = { op: "set", slug: "baena", season: "in", limit: 1100, name: "Baena", pic: null, crest: null } as const;
  it("sets a price once per player and season, the newest first, and keeps the rest", () => {
    const one = applyOp(list(watch("olmo"), watch("baena"), watch("baena", { season: "cla", limit: 150 })), set, now)!;
    expect(one.watches.map((w) => [w.slug, w.season, w.limit])).toEqual([["olmo", "in", 1200], ["baena", "in", 1100], ["baena", "cla", 150]]);
    expect(applyOp(list(watch("olmo")), set, now)!.watches.map((w) => w.slug)).toEqual(["baena", "olmo"]);
  });
  it("keeps the codes of the last hour, so a code scanned before Connect was pressed again still works", () => {
    const press = (from: WatchList, code: string, at: string) => applyOp(readableList(from), { op: "connect", code: code.repeat(32) }, new Date(at))!;
    const two = press(press(list(), "a", "2026-12-14T10:00:00Z"), "b", "2026-12-14T10:05:00Z");
    expect(two.connect).toEqual({ code: "b".repeat(32), at: "2026-12-14T10:05:00.000Z", earlier: ["a".repeat(32)] });
    expect(press(two, "c", "2026-12-14T11:06:00Z").connect!.earlier).toEqual([]);
    expect([..."0123456789"].reduce((l, c) => press(l, c, "2026-12-14T10:00:00Z"), list()).connect!.earlier).toHaveLength(4);
  });

  it("stops one watch, and takes a connect code with its time", () => {
    expect(applyOp(list(watch("olmo"), watch("olmo", { season: "cla" })), { op: "remove", slug: "olmo", season: "in" }, now)!.watches.map((w) => w.season)).toEqual(["cla"]);
    expect(applyOp(list(watch("olmo")), { op: "connect", code: "a".repeat(32) }, now)).toEqual({ watches: [watch("olmo")], connect: { code: "a".repeat(32), at: now.toISOString(), earlier: [] } });
  });
  it("refuses one more than the clock can ask about, but still changes one already there", () => {
    const full = list(...Array.from({ length: MAX_WATCHES }, (_, i) => watch(`p${i}`)));
    expect(applyOp(full, set, now)).toBeNull();
    expect(applyOp(full, { ...set, slug: "p3" }, now)!.watches).toHaveLength(MAX_WATCHES);
  });
  it("reads a missing or broken block as nothing watched", () => {
    expect(readableList(null)).toEqual({ watches: [], connect: null });
    expect(readableList({ watches: "x" }).watches).toEqual([]);
  });
});

it("never hands a page the chat's number", () => {
  const read = readableState({ bot: "b", telegram: { chat: 42, code: "c", at: "x" }, checkedAt: "y", offset: 3, seen: {}, usual: {} });
  expect(read).toEqual({ bot: "b", connected: true, code: "c", checkedAt: "y", seen: {}, usual: {} });
  expect(JSON.stringify(read)).not.toContain("42");
});

it("says what Telegram needs next", () => {
  expect(connection(state({}))).toBe("on");
  expect(connection(state({}, { connected: false }))).toBe("off");
  expect(connection(state({}, { connected: false, bot: null }))).toBe("nobot");
  expect(connection(readableState(null))).toBe("nobot");
});

it("puts the cards under their price first, then the nearest, then those with nothing on sale or not read yet", () => {
  const seen = (cents: number | null) => ({ now: cents, card: "c", pic: null });
  const rows = rowsOf([watch("far"), watch("none"), watch("new"), watch("near"), watch("under")], state({ "far.in": seen(2400), "none.in": seen(null), "near.in": seen(1200), "under.in": seen(1120) }));
  expect(rows.map((r) => [r.slug, r.kind])).toEqual([["under", "under"], ["near", "over"], ["far", "over"], ["none", "none"], ["new", "unread"]]);
});

it("moves a card further from the line the further its price is, under it below", () => {
  expect(offsets("over", 1200, 1200)).toEqual({ down: -18, side: 12 });
  expect(offsets("over", 9000, 1200).down).toBe(-127); // never off the picture
  expect(offsets("under", 1120, 1200)).toEqual({ down: 31, side: -54 });
  expect(offsets("none", null, 1200)).toEqual({ down: -16, side: 12 });
});

describe("the price panel's chart", () => {
  const sales: [number, number][] = [[29727000, 900], [29727300, 1150], [29727600, 1800]];
  it("counts the sales under the price and finds the last one", () => {
    expect(soldUnder(sales, 1200)).toEqual({ under: 2, total: 3, last: 29727300 * 60_000 });
    expect(soldUnder(sales, 500)).toEqual({ under: 0, total: 3, last: null });
  });
  it("steps in amounts that suit the price", () => {
    expect([100, 194, 500, 1700, 9000, 40000].map(stepOf)).toEqual([5, 5, 10, 50, 100, 500]);
  });
  it("keeps today's price, the sales and the price chosen inside the picture, on round ticks", () => {
    const s = scaleOf(sales.map((x) => x[1]), 1700, 1200);
    expect(s.min).toBeLessThan(900);
    expect(s.max).toBeGreaterThan(1800);
    expect(s.min % s.step + s.max % s.step).toBe(0);
    expect(s.ticks.length).toBeGreaterThanOrEqual(3);
    expect(s.ticks.length).toBeLessThanOrEqual(6);
    expect(s.ticks.every((t) => t >= s.min && t <= s.max)).toBe(true);
  });
  it("one mad sale does not flatten the rest", () => {
    const many = [...Array.from({ length: 99 }, (_, i) => 900 + i * 5), 90000];
    expect(scaleOf(many, 1200, 1100).max).toBeLessThan(2500);
  });
  it("works with nothing sold and nothing on sale", () => {
    const s = scaleOf([], null, limitFor([], null));
    expect(s.max).toBeGreaterThan(s.min);
  });
  it("starts a tenth under the cheapest card on sale, else under the usual sale", () => {
    expect(limitFor([900, 1100, 1300], 1700)).toBe(1500);
    expect(limitFor([900, 1100, 1300], null)).toBe(950);
    expect(limitFor([], null)).toBe(100);
  });
});
