import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import type { SavedTeam } from "../../../lib/squadTeam";

const saved = new Map<string, unknown>(), blocks = new Map<string, unknown>();
let up = true;
const sql = vi.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
  if (!strings.join("?").includes("INSERT")) return saved.has(String(values[0])) ? [{ payload: saved.get(String(values[0])) }] : [];
  saved.set(String(values[0]), JSON.parse(String(values[1])));
  return [];
});
vi.mock("../../../lib/db", () => ({ database: () => (up ? sql : null) }));
vi.mock("../../../lib/r2", () => ({ putBlock: async (key: string, payload: unknown) => { blocks.set(key, payload); return true; } }));
const { POST } = await import("./route");

const team = (id: string, at: number, name = id): SavedTeam => ({ id, name, league: "LALIGA", cards: [], at, gone: false });
const call = (teams: unknown, same = true) => POST(new NextRequest("http://localhost/api/squad-teams", {
  method: "POST", headers: same ? { "x-fdr-refresh": "1", "sec-fetch-site": "same-origin" } : {}, body: JSON.stringify({ teams }),
}));
beforeEach(() => { saved.clear(); blocks.clear(); up = true; });

it("writes nothing for another site's request or a body that is not teams", async () => {
  expect((await call([team("a", 1)], false)).status).toBe(403);
  expect((await call([{ id: "a" }])).status).toBe(400);
  expect(saved.size).toBe(0);
});

it("keeps every device's teams, and of one team the copy changed last", async () => {
  await call([team("a", 5, "from the computer"), team("b", 2)]);
  const answer = (await (await call([team("a", 3, "an old copy"), team("c", 9)])).json()) as { data: { teams: SavedTeam[] } };
  expect(answer.data.teams.map((t) => [t.id, t.name])).toEqual([["c", "c"], ["a", "from the computer"], ["b", "b"]]);
  expect(blocks.get("squad_teams")).toEqual(saved.get("squad_teams")); // pages read the block alone
});

it("says so when there is nowhere to save", async () => {
  up = false;
  expect((await call([team("a", 1)])).status).toBe(503);
});
