import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

const saved = new Map<string, unknown>(), blocks = new Map<string, unknown>();
let up = true, stored = true;
const sql = vi.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
  if (!strings.join("?").includes("INSERT")) return saved.has(String(values[0])) ? [{ payload: saved.get(String(values[0])) }] : [];
  saved.set(String(values[0]), JSON.parse(String(values[1])));
  return [];
});
vi.mock("../../../lib/db", () => ({ database: () => (up ? sql : null) }));
vi.mock("../../../lib/r2", () => ({ putBlock: async (key: string, payload: unknown) => { if (stored) blocks.set(key, payload); return stored; } }));
vi.mock("../../../lib/priceWatchData", () => ({ loadWatchState: async () => ({ bot: "b", connected: true, code: "c", checkedAt: null, seen: {}, usual: {} }) }));
const { GET, POST } = await import("./route");

const same = { "x-fdr-refresh": "1", "sec-fetch-site": "same-origin" };
const call = (body: unknown, headers: Record<string, string> = same) => POST(new NextRequest("http://localhost/api/price-watch", { method: "POST", headers, body: JSON.stringify(body) }));
const set = { op: "set", slug: "alex-baena", season: "in", limit: 1200, name: "Álex Baena", pic: "https://assets.sorare.com/a.png", crest: null };
beforeEach(() => { saved.clear(); blocks.clear(); up = true; stored = true; });

it("changes nothing for another site's request or a body that is not one of the three changes", async () => {
  expect((await call(set, {})).status).toBe(403);
  for (const bad of [{}, { ...set, limit: -1 }, { ...set, limit: 12.5 }, { ...set, slug: "../x" }, { ...set, pic: "javascript:1" }, { ...set, side: "sideways" }, { op: "connect", code: "short" }]) expect((await call(bad)).status).toBe(400);
  expect(saved.size).toBe(0);
});

it("keeps the list where the clock reads it, and stops a watch", async () => {
  await call(set);
  const both = (await (await call({ ...set, season: "cla", limit: 150 })).json()) as { data: { watches: { season: string }[] } };
  expect(both.data.watches.map((w) => w.season)).toEqual(["cla", "in"]);
  expect(blocks.get("price_watch")).toEqual(saved.get("price_watch"));
  const left = (await (await call({ op: "remove", slug: "alex-baena", season: "in" })).json()) as { data: { watches: { season: string }[] } };
  expect(left.data.watches.map((w) => w.season)).toEqual(["cla"]);
});

it("keeps a price above beside the price below, and reads a change without a choice as below", async () => {
  await call(set);
  const both = (await (await call({ ...set, side: "above", limit: 2000 })).json()) as { data: { watches: { side: string; limit: number }[] } };
  expect(both.data.watches.map((w) => [w.side, w.limit])).toEqual([["above", 2000], ["below", 1200]]);
});

it("does not say saved when there is nowhere to save, or the clock could not see it", async () => {
  up = false;
  expect((await call(set)).status).toBe(503);
  up = true; stored = false;
  expect((await call(set)).status).toBe(502);
});

it("tells the page how Telegram stands, only to the page itself", async () => {
  const get = (headers: Record<string, string>) => GET(new NextRequest("http://localhost/api/price-watch", { headers }));
  expect((await get({})).status).toBe(403);
  expect(await (await get(same)).json()).toMatchObject({ data: { connected: true, code: "c" } });
});
