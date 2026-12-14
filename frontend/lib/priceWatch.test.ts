import { describe, expect, it } from "vitest";
import { applyOp, connection, limitFor, MAX_WATCHES, offsets, OpSchema, readableList, readableState, rowsOf, scaleOf, soldPast, stepOf, type Watch, type WatchList, type WatchState } from "./priceWatch";

const now = new Date("2026-12-13T21:03:00Z");
const watch = (slug: string, over: Partial<Watch> = {}): Watch => ({ slug, season: "in", side: "below", limit: 1200, name: slug, pic: null, crest: null, at: now.toISOString(), ...over });
const list = (...watches: Watch[]): WatchList => ({ watches, connect: null });
const state = (seen: WatchState["seen"], over: Partial<WatchState> = {}): WatchState => ({ bot: "sofix_prices_bot", connected: true, code: "a", checkedAt: "2026-12-13T21:00:00Z", seen, usual: {}, ...over });

describe("the saved list", () => {
  const set = { op: "set", slug: "baena", season: "in", side: "below", limit: 1100, name: "Baena", pic: null, crest: null } as const;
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
    expect(applyOp(list(watch("olmo"), watch("olmo", { season: "cla" })), { op: "remove", slug: "olmo", season: "in", side: "below" }, now)!.watches.map((w) => w.season)).toEqual(["cla"]);
    expect(applyOp(list(watch("olmo")), { op: "connect", code: "a".repeat(32) }, now)).toEqual({ watches: [watch("olmo")], connect: { code: "a".repeat(32), at: now.toISOString(), earlier: [] } });
  });
  it("keeps a price below and a price above apart on the same card", () => {
    const both = applyOp(list(watch("baena")), { ...set, side: "above", limit: 2000 }, now)!;
    expect(both.watches.map((w) => [w.side, w.limit])).toEqual([["above", 2000], ["below", 1200]]);
    expect(applyOp(both, { op: "remove", slug: "baena", season: "in", side: "below" }, now)!.watches.map((w) => w.side)).toEqual(["above"]);
  });
  it("reads a watch saved before there was a choice as below", () => {
    const old = { ...watch("olmo"), side: undefined };
    expect(readableList({ watches: [old] }).watches).toEqual([watch("olmo")]);
    expect(OpSchema.parse({ op: "remove", slug: "olmo", season: "in" })).toMatchObject({ side: "below" });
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

it("a card watched for a price above has reached it over the line, and waits under it", () => {
  const seen = (cents: number) => ({ now: cents, card: "c", pic: null }), above = { side: "above" } as const;
  const rows = rowsOf([watch("far", above), watch("at", above), watch("near", above), watch("over", above), watch("under")], state({ "far.in.above": seen(400), "at.in.above": seen(1200), "near.in.above": seen(1100), "over.in.above": seen(1300), "under.in": seen(600) }));
  expect(rows.map((r) => [r.slug, r.kind, r.hit])).toEqual([["under", "under", true], ["over", "over", true], ["at", "over", false], ["near", "under", false], ["far", "under", false]]);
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
    expect(soldPast(sales, 1200, "below")).toEqual({ past: 2, total: 3, last: 29727300 * 60_000 });
    expect(soldPast(sales, 500, "below")).toEqual({ past: 0, total: 3, last: null });
    expect(soldPast(sales, 1150, "above")).toEqual({ past: 1, total: 3, last: 29727600 * 60_000 });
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
    const s = scaleOf([], null, limitFor([], null, "below"));
    expect(s.max).toBeGreaterThan(s.min);
  });
  it("starts a tenth under the cheapest card on sale, else under the usual sale", () => {
    expect(limitFor([900, 1100, 1300], 1700, "below")).toBe(1500);
    expect(limitFor([900, 1100, 1300], null, "below")).toBe(950);
    expect(limitFor([], null, "below")).toBe(100);
  });
  it("starts a tenth over it for a price above", () => {
    expect(limitFor([900, 1100, 1300], 1700, "above")).toBe(1900);
    expect(limitFor([], 1000, "above")).toBe(1100);
    expect(limitFor([], 80, "above")).toBe(90);
  });
});
