import { beforeEach, describe, expect, it, vi } from "vitest";

// The missions log after a publish (plans/vercel-limits.md, owner's yes of 8 Dec 2026): at most once an hour, but on every
// publish while a game of the day's candidates kicks off within the hour, and always for a day not yet recorded.
const gate = { ran: null as string | null, soon: false, any: true, fails: false };
const queries: string[] = [];
const sql = async (strings: TemplateStringsArray) => {
  const text = strings.join("?");
  queries.push(text);
  if (text.includes("AS soon")) {
    if (gate.fails) throw new Error("bad kick-off");
    return [{ ran: gate.ran, soon: gate.soon, any: gate.any }];
  }
  return [];
};
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("./db", () => ({ database: () => sql, published: () => true, readModelAt: async () => null }));
vi.mock("./r2", () => ({ blockVersions: async () => new Map() }));
const loadSorare = vi.fn(async () => ({ weeks: [], collection: [] }));
vi.mock("./playData", () => ({ loadSorare: () => loadSorare() }));
vi.mock("./missionsData", () => ({ loadMissions: async () => null }));
vi.mock("./missionsPool", () => ({ loadMissionPool: async () => null }));
vi.mock("./playerGames", () => ({ loadPlayerSheets: async () => ({ players: {} }) }));

const { logDue, recordAfterPublish } = await import("./missionLog");
const NOW = new Date("2026-12-08T13:00:00Z");
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

beforeEach(() => {
  Object.assign(gate, { ran: ago(30), soon: false, any: true, fails: false });
  queries.length = 0;
  loadSorare.mockClear();
});

describe("logDue", () => {
  it("records once an hour, on every publish when a game is near, and always for a new day", () => {
    expect(logDue({ ran: ago(30), soon: false, any: true }, NOW)).toBe(false);
    expect(logDue({ ran: ago(60), soon: false, any: true }, NOW)).toBe(true);
    expect(logDue({ ran: ago(5), soon: true, any: true }, NOW)).toBe(true);
    expect(logDue({ ran: ago(5), soon: false, any: false }, NOW)).toBe(true);
    expect(logDue({ ran: null, soon: false, any: true }, NOW)).toBe(true);
  });
});

describe("recordAfterPublish", () => {
  it("does no planning when the log was written in the last hour and no game is near", async () => {
    expect(await recordAfterPublish(NOW)).toBe(false);
    expect(loadSorare).not.toHaveBeenCalled();
    expect(queries.some((q) => q.includes("INSERT"))).toBe(false);
  });
  it("records and notes the time when a game of the day kicks off within the hour", async () => {
    gate.soon = true;
    expect(await recordAfterPublish(NOW)).toBe(true);
    expect(loadSorare).toHaveBeenCalledTimes(1);
    expect(queries.some((q) => q.includes("INSERT"))).toBe(true);
  });
  it("records as before when the check itself cannot be read", async () => {
    gate.fails = true;
    expect(await recordAfterPublish(NOW)).toBe(true);
    expect(loadSorare).toHaveBeenCalledTimes(1);
  });
  it("does not note the time when the log could not be written, so the next publish tries again", async () => {
    gate.soon = true;
    loadSorare.mockResolvedValueOnce(null as never);
    expect(await recordAfterPublish(NOW)).toBe(false);
    expect(queries.some((q) => q.includes("INSERT"))).toBe(false);
  });
});
