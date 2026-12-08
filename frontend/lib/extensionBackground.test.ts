import { readFileSync } from "node:fs";
import vm from "node:vm";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The extension's background worker, as it is (extension/background.js), with the browser's `chrome.*` and `fetch`
 * stood in for. What it does for the overlay is what keeps a page of 200 cards from asking the app 200 times, and
 * what decides which addresses a content script may send you to, so it is worth running rather than reading.
 */

const APP = "https://sofix.example";
const TOKEN = "t".repeat(48);
// The worker imports core.js for its side effect (the page reader the overlay shares); the harness runs it first in the same context.
const CORE = readFileSync(new URL("../../extension/core.js", import.meta.url), "utf8");
const SOURCE = readFileSync(new URL("../../extension/background.js", import.meta.url), "utf8")
  .replace(/import \{ CONFIG \} from "\.\/config\.js";/, `const CONFIG = { appUrl: "${APP}", allowedOrigins: ["${APP}", "https://alias.sofix.example"], token: "${TOKEN}", bypass: "bypass-secret" };`)
  .replace('import "./core.js";', "");

type Message = Record<string, unknown>;
type Handler = (message: Message, sender: unknown, reply: (answer: unknown) => void) => unknown;
type Call = { url: string; init: { headers: Record<string, string>; body: string; credentials?: string; referrerPolicy?: string } };

function load(options: { disk?: string | null; sorareTab?: boolean; tabs?: { id: number; active: boolean }[]; tabResult?: (tab: number) => unknown; missionData?: unknown; operationData?: (operation: string, variables: Record<string, unknown>) => unknown } = {}) {
  const session = new Map<string, unknown>();
  const local = new Map<string, unknown>();
  const created: { url: string; active?: boolean }[] = [];
  const removed: number[] = [];
  const calls: Call[] = [];
  /** What the page bridge was asked to put to Sorare, when a signed-in sorare.com tab is stood in for. */
  const asked: { operation: string; variables: Record<string, unknown> }[] = [];
  const tabMessages: Message[] = [];
  let respond: (call: Call) => { ok: boolean; status: number; body?: unknown; text?: string } | "network" = () => ({ ok: true, status: 200, body: { ok: true, cards: {}, players: {} } });
  const store = (map: Map<string, unknown>) => ({
    get: async (keys?: string | string[]) => Object.fromEntries((Array.isArray(keys) ? keys : [keys]).filter((k) => k !== undefined && map.has(k as string)).map((k) => [k, map.get(k as string)])),
    set: async (values: Record<string, unknown>) => void Object.entries(values).forEach(([k, v]) => map.set(k, v)),
  });
  const handlers: Handler[] = [];
  const outside: Handler[] = [];
  const alarms: { name: string; periodInMinutes?: number }[] = [];
  const onAlarm: ((alarm: { name: string }) => void)[] = [];
  let reloads = 0;
  const nothing = { addListener() {}, create() {} };
  // The page bridge in a sorare.com tab: it answers its ping and records each question it is given for Sorare.
  const bridge = (_tab: number, message: Message, answer?: (response: unknown) => void) => {
    tabMessages.push(message);
    if (!options.sorareTab || !answer) return;
    if (message.type === "sofix-ping-9") answer({ ok: true, version: 9 });
    else if (message.type === "sofix-ask-9") {
      asked.push({ operation: String(message.operation), variables: message.variables as Record<string, unknown> });
      answer(options.tabResult?.(_tab) ?? { state: "ok", data: options.operationData?.(String(message.operation), message.variables as Record<string, unknown>) ?? options.missionData ?? null });
    } else answer(undefined);
  };
  const chrome = {
    runtime: {
      id: "sofix",
      getManifest: () => ({ version: "0.2.0" }),
      getURL: (path: string) => `chrome-extension://sofix/${path}`,
      reload: () => void (reloads += 1),
      onInstalled: nothing,
      onStartup: nothing,
      onMessage: { addListener: (fn: Handler) => handlers.push(fn) },
      onMessageExternal: { addListener: (fn: Handler) => outside.push(fn) },
    },
    alarms: {
      create: (name: string, info: { periodInMinutes?: number }) => void alarms.push({ name, ...info }),
      onAlarm: { addListener: (fn: (alarm: { name: string }) => void) => onAlarm.push(fn) },
    },
    storage: { session: store(session), local: store(local) },
    tabs: {
      // Answers like Chrome does: the new tab, numbered from 101.
      create: (options: { url: string; active?: boolean }) => { created.push(options); return Promise.resolve({ id: 100 + created.length }); },
      remove: async (id: number) => void removed.push(id),
      query: async () => options.tabs ?? (options.sorareTab ? [{ id: 7, active: true }] : []),
      sendMessage: bridge,
      reload() {},
      onUpdated: nothing,
    },
    scripting: { executeScript: async () => [], insertCSS: async () => undefined },
  };
  const fetch = async (url: string, init: Call["init"]) => {
    // The extension's own folder: the manifest on disk, which `configure.mjs` rewrites with each release.
    if (url === "chrome-extension://sofix/manifest.json") {
      if (options.disk === null) throw new TypeError("unreadable");
      return { ok: true, status: 200, json: async () => ({ version: options.disk ?? "0.2.0" }) };
    }
    const call = { url, init };
    calls.push(call);
    const answer = respond(call);
    if (answer === "network") throw new TypeError("network");
    // The app answers JSON; Vercel's "deployment disabled" page is text.
    const type = answer.body !== undefined ? "application/json" : "text/html";
    return { ok: answer.ok, status: answer.status, headers: { get: (name: string) => (name.toLowerCase() === "content-type" ? type : null) }, json: async () => answer.body, text: async () => answer.text ?? "" };
  };
  const context = vm.createContext({ chrome, fetch, console, setTimeout, clearTimeout, URL, Date });
  vm.runInContext(CORE, context, { filename: "core.js" });
  vm.runInContext(SOURCE, context, { filename: "background.js" });
  const listener = handlers[0]!;
  const SORARE = { id: "sofix", tab: { id: 7 }, url: "https://sorare.com/football/home" };
  return {
    calls,
    created,
    removed,
    session,
    local,
    asked,
    tabMessages,
    respondWith: (fn: typeof respond) => void (respond = fn),
    alarms,
    reloads: () => reloads,
    /** One tick of an alarm, as Chrome would fire it, and the work it started. */
    fire: async (name: string) => {
      onAlarm.forEach((fn) => fn({ name }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
    /** A message to the worker, and what it answered (null when it stayed silent). */
    send: (message: Message, sender: unknown = SORARE) =>
      new Promise<unknown>((resolve) => {
        const handled = listener(message, sender, (answer) => resolve(JSON.parse(JSON.stringify(answer ?? null))));
        if (handled !== true) resolve(null);
      }),
    /** A message from a web page that is allowed to reach the extension (the app), by the address it was sent from. */
    sendFrom: (url: string | undefined, message: Message) =>
      new Promise<unknown>((resolve) => {
        const handled = outside[0]!(message, { id: "sofix", url }, (answer) => resolve(JSON.parse(JSON.stringify(answer ?? null))));
        if (handled !== true) resolve(null);
      }),
    body: (call: Call) => JSON.parse(call.init.body) as { cards: string[]; players: string[]; plan?: boolean },
  };
}

let worker: ReturnType<typeof load>;
beforeEach(() => {
  vi.useRealTimers();
  worker = load();
});

describe("updating itself", () => {
  it("looks at its folder once a minute and reloads when the version there is newer than the one running", async () => {
    const w = load({ disk: "0.2.1" });
    expect(w.alarms).toContainEqual({ name: "self-update", periodInMinutes: 1 });
    await w.fire("self-update");
    expect(w.reloads()).toBe(1);
    await w.fire("checkin");
    expect(w.reloads()).toBe(1); // only its own alarm
  });

  it("stays as it is when the folder holds the same, an older or an unreadable version", async () => {
    for (const disk of ["0.2.0", "0.1.9", "0.10.0-x", null]) {
      const w = load({ disk });
      await w.fire("self-update");
      expect(w.reloads(), String(disk)).toBe(0);
    }
    const tenth = load({ disk: "0.10.0" }); // compared as numbers: 0.10.0 is after 0.2.0
    await tenth.fire("self-update");
    expect(tenth.reloads()).toBe(1);
  });
});

describe("mission import completeness", () => {
  it("versions the tab request so an old content listener cannot repeat a draft after extension reload", async () => {
    const w = load({ sorareTab: true });
    await w.sendFrom(APP, { type: "sorare", step: "draft", boardId: "board", appearances: [], name: "Plan" });
    expect(w.tabMessages.find((m) => m.operation === "SofixSaveDraft")?.type).toBe("sofix-ask-9");
  });
  it("reads source chances for one validated game through the signed-in tab", async () => {
    const game = "Game:00000000-0000-0000-0000-000000000001";
    const w = load({ sorareTab: true, tabResult: () => ({ state: "unseen" }) });
    expect(await w.sendFrom(APP, { type: "lineup-chances", game })).toMatchObject({ state: "unseen" });
    expect(w.asked).toEqual([{ operation: "SofixLineupChances", variables: { id: game } }]);
    expect(await w.sendFrom(APP, { type: "lineup-chances", game: "query { currentUser { slug } }" })).toBeNull();
    expect(await w.sendFrom("https://sofix.example.evil.test", { type: "lineup-chances", game })).toBeNull();
  });
  it("combines native odds across tabs, taking the newest exact-game reading and rejecting expired rows", async () => {
    const game = "Game:00000000-0000-0000-0000-000000000001";
    const row = (slug: string, n: number, observedAt = Date.now()) => ({ anyPlayer: { slug }, observedAt, anyPlayerGameStats: { footballPlayingStatusOdds: { starterOddsBasisPoints: n } } });
    const w = load({ sorareTab: true, tabs: [{ id: 7, active: true }, { id: 8, active: false }, { id: 9, active: false }], tabResult: tab => ({ state: "ok", native: true, data: { anyGame: {
      id: tab === 9 ? "wrong-game" : game,
      playerGameScores: tab === 7 ? [row("one", 3000, Date.now() - 1000), row("old", 8000, Date.now() - 16 * 60_000)] : [row("one", 0), row("two", 8000)],
    } } }) });
    const answer = await w.sendFrom(APP, { type: "lineup-chances", game }) as { data: { anyGame: { playerGameScores: ReturnType<typeof row>[] } } };
    expect(answer.data.anyGame.playerGameScores.map(r => [r.anyPlayer.slug, r.anyPlayerGameStats.footballPlayingStatusOdds.starterOddsBasisPoints])).toEqual([["one", 0], ["two", 8000]]);
    expect(w.asked).toHaveLength(3);
    expect(w.calls).toHaveLength(0);
  });
  it("discovers games from Sorare and reads all task/game batches plus subsequent card pages", async () => {
    const task = { __typename: "DecisivePlayerPickerTask", id: "task-1", title: "Decisive Picker", mode: "DECISIVE", maxAppearancesCount: 3, rarity: "limited", taskAppearances: [] };
    const games = Array.from({ length: 30 }, (_, i) => ({ game: { id: `Game:00000000-0000-0000-0000-${String(i).padStart(12, "0")}` } }));
    const w = load({ sorareTab: true, operationData: (operation, v) => {
      if (operation === "SofixMissions") return { currentUser: { slug: "owner", limited: { myTasks: [task] }, rare: { myTasks: [] }, super_rare: { myTasks: [] }, unique: { myTasks: [] } } };
      if (operation === "SofixMissionGames") return { currentUser: { t0: { pickableGames: { nodes: games, pageInfo: { hasNextPage: false } } } } };
      if (operation === "SofixMissionCards") return { currentUser: Object.fromEntries((v.pairs as { after?: string }[]).map((p, i) => [`t${i}`, { pickableCards: { nodes: [{ slug: p.after ? "second-card" : "first-card" }], pageInfo: { hasNextPage: !p.after, endCursor: "page-2" } } }])) };
      return null;
    } });
    await w.sendFrom(APP, { type: "load-missions" });
    expect(w.asked.some((a) => a.operation === "SofixMissionGames")).toBe(true);
    const body = JSON.parse(w.calls.find((c) => c.url.endsWith("/missions"))!.init.body);
    expect(Object.keys(body.outcomes.limited.missions[0].eligibleCards)).toHaveLength(30);
    expect(Object.values(body.outcomes.limited.missions[0].eligibleCards)[0]).toEqual(["first-card", "second-card"]);
    // Sorare refuses a query over 30,000 complexity; 24 pairs cost ~41,000 (20 Oct 2026).
    expect(Math.max(...w.asked.filter((a) => a.operation === "SofixMissionCards").map((a) => (a.variables.pairs as unknown[]).length))).toBeLessThanOrEqual(12);
  });
  it("answers only configured aliases and rejects the original app from a separate installation", async () => {
    const w = load({ sorareTab: true });
    expect(await w.sendFrom("https://alias.sofix.example/play", { type: "sorare", step: "week-entered", slug: "football-9-13-oct-2026" })).toMatchObject({ state: "ok" });
    expect(w.asked).toContainEqual({ operation: "SofixFixtureLineups", variables: { slug: "football-9-13-oct-2026" } });
    expect(await w.sendFrom("https://sofix-livid.vercel.app.evil.example/play", { type: "sorare", step: "draft" })).toBeNull();
    expect(await w.sendFrom("https://sofix-livid.vercel.app/play", { type: "ping" })).toBeNull();
  });
  it("does not replace selections with an empty list when an appearance is malformed", async () => {
    const task = { __typename: "DecisivePlayerPickerTask", id: "task-1", title: "Decisive Picker", mode: "DECISIVE", maxAppearancesCount: 3, taskAppearances: [{}] };
    const w = load({ sorareTab: true, missionData: { currentUser: { slug: "owner", limited: { myTasks: [task] }, rare: { myTasks: [] }, super_rare: { myTasks: [] }, unique: { myTasks: [] } } } });
    expect(await w.sendFrom(APP, { type: "load-missions" })).toMatchObject({ state: "incomplete" });
    expect(w.calls.filter((c) => c.url.endsWith("/missions"))).toHaveLength(0);
  });
  it("never uploads empty lists when Sorare omitted the collection", async () => {
    const w = load({ sorareTab: true, missionData: { currentUser: { slug: "owner" } } });
    expect(await w.sendFrom(APP, { type: "load-missions" })).toMatchObject({ state: "incomplete" });
    expect(w.calls.filter((c) => c.url.endsWith("/missions"))).toHaveLength(0);
  });
  it("resolves nullable rarity only inside the requested scope and sends one verified envelope", async () => {
    const task = { __typename: "DecisivePlayerPickerTask", id: "task-1", title: "Decisive Picker", mode: "DECISIVE", maxAppearancesCount: 3, rarity: null, taskAppearances: [] };
    const w = load({ sorareTab: true, missionData: { currentUser: { slug: "owner", limited: { myTasks: [task] }, rare: { myTasks: [] }, super_rare: { myTasks: [] }, unique: { myTasks: [] } } } });
    expect(await w.sendFrom(APP, { type: "load-missions" })).toMatchObject({ state: "ok", loaded: { limited: 1 } });
    const imports = w.calls.filter((c) => c.url.endsWith("/missions"));
    expect(imports).toHaveLength(1);
    expect(JSON.parse(imports[0]!.init.body)).toMatchObject({ version: 2, outcomes: { limited: { complete: true, missions: [{ id: "task-1" }] } } });
  });
});

const known = (slugs: string[]) => (call: Call) => {
  const asked = worker.body(call);
  return {
    ok: true,
    status: 200,
    body: { ok: true, week: 17, cards: {}, players: Object.fromEntries(asked.players.filter((s) => slugs.includes(s)).map((s) => [s, { x: 50 }])) },
  };
};

describe("the overlay's numbers", () => {
  it("asks your app with the extension's token, and sends nothing but slugs", async () => {
    worker.respondWith(known(["unai-simon"]));
    const answer = await worker.send({ type: "overlay-numbers", cards: ["pedri-2026-limited-7"], players: ["unai-simon"] });
    expect(answer).toEqual({ state: "ok", cards: {}, players: { "unai-simon": { x: 50 } } });
    expect(worker.calls).toHaveLength(1);
    const call = worker.calls[0]!;
    expect(call.url).toBe(`${APP}/api/ext/overlay`);
    expect(call.init.headers.Authorization).toBe(`Bearer ${TOKEN}`);
    expect(worker.body(call)).toEqual({ cards: ["pedri-2026-limited-7"], players: ["unai-simon"] });
  });

  it("prices your gallery with what you actually paid, read once from your Sorare payments page by page", async () => {
    const w = load({
      sorareTab: true,
      operationData: (operation, variables) => operation !== "SofixPayments" ? null : { currentUser: { accountEntries: variables.after === null
        ? { nodes: [{ aasmState: "CONFIRMED", amounts: { eurCents: -7699 }, tokenOperation: { anyCards: [{ slug: "rodri" }] } }], pageInfo: { hasNextPage: true, endCursor: "c1" } }
        : { nodes: [{ aasmState: "CONFIRMED", amounts: { eurCents: -85 }, tokenOperation: { senderSide: { anyCards: [{ slug: "arnau" }] } } }], pageInfo: { hasNextPage: false, endCursor: null } } } },
    });
    w.respondWith(() => ({ ok: true, status: 200, body: { ok: true, cards: {}, players: {}, worth: { user: "yares", at: "x", paid: 155.1, worth: 76.65, profit: -78.45, bought: 2,
      cards: { rodri: [154.09, 75.99, true], arnau: [1.01, 0.66, true] } } } }));
    const answer = (await w.send({ type: "overlay-worth" })) as { state: string; worth: { cards: Record<string, unknown>; paid: number } };
    expect(answer.state).toBe("ok");
    expect(answer.worth.cards).toEqual({ rodri: [76.99, 75.99, true], arnau: [0.85, 0.66, true] });
    expect(answer.worth.paid).toBeCloseTo(77.84, 6);
    expect(w.asked.map((a) => a.variables.after)).toEqual([null, "c1"]);
    await w.send({ type: "overlay-worth" });
    expect(w.asked).toHaveLength(2); // kept for the browser session: not read again on the next gallery page
  });

  it("keeps Sorare's recorded prices when your payments cannot be read", async () => {
    const w = load({ sorareTab: true, tabResult: () => ({ state: "rejected", errors: ["no"] }) });
    w.respondWith(() => ({ ok: true, status: 200, body: { ok: true, cards: {}, players: {}, worth: { user: "yares", at: "x", paid: 1, worth: 2, profit: 1, bought: 1, cards: { a: [1, 2, true] } } } }));
    const answer = (await w.send({ type: "overlay-worth" })) as { worth: { cards: Record<string, unknown> } };
    expect(answer.worth.cards).toEqual({ a: [1, 2, true] });
  });

  it("remembers answers, unknown ones included, so scrolling a gallery never asks twice", async () => {
    worker.respondWith(known(["unai-simon"]));
    await worker.send({ type: "overlay-numbers", cards: [], players: ["unai-simon", "someone-else"] });
    const again = await worker.send({ type: "overlay-numbers", cards: [], players: ["someone-else", "unai-simon"] });
    expect(again).toEqual({ state: "ok", cards: {}, players: { "unai-simon": { x: 50 } } });
    expect(worker.calls).toHaveLength(1);
    // Only what is new is asked.
    await worker.send({ type: "overlay-numbers", cards: [], players: ["unai-simon", "pedri"] });
    expect(worker.calls).toHaveLength(2);
    expect(worker.body(worker.calls[1]!).players).toEqual(["pedri"]);
  });

  it("asks again once what it kept is older than fifteen minutes", async () => {
    worker.respondWith(known(["unai-simon"]));
    await worker.send({ type: "overlay-numbers", cards: [], players: ["unai-simon"] });
    const key = "ov:now:-:-:p:unai-simon";
    worker.session.set(key, { at: Date.now() - 14 * 60_000, entry: { x: 50 } });
    await worker.send({ type: "overlay-numbers", cards: [], players: ["unai-simon"] });
    expect(worker.calls).toHaveLength(1);
    worker.session.set(key, { at: Date.now() - 16 * 60_000, entry: { x: 50 } });
    await worker.send({ type: "overlay-numbers", cards: [], players: ["unai-simon"] });
    expect(worker.calls).toHaveLength(2);
  });

  it("keeps what it is told per gameweek, and sends the gameweek a page's address names", async () => {
    worker.respondWith(known(["unai-simon"]));
    const ask = (fixture?: unknown) => worker.send({ type: "overlay-numbers", cards: [], players: ["unai-simon"], fixture });
    await ask();
    await ask("football-18-22-sep-2026"); // another week is another question, not this week's answer
    expect(worker.calls).toHaveLength(2);
    expect(worker.body(worker.calls[0]!)).toEqual({ cards: [], players: ["unai-simon"] });
    expect(worker.body(worker.calls[1]!)).toEqual({ cards: [], players: ["unai-simon"], fixture: "football-18-22-sep-2026" });
    // Each is remembered on its own.
    await ask();
    await ask("football-18-22-sep-2026");
    expect(worker.calls).toHaveLength(2);
  });

  it("keeps a lineup's card per game and per builder, and sends only well-formed hints", async () => {
    worker.respondWith(known(["unai-simon"]));
    const ask = (games?: unknown, board?: unknown) => worker.send({ type: "overlay-numbers", cards: [], players: ["unai-simon"], games, board });
    await ask({ "p:unai-simon": "Game:0b0c1f2e-aaaa-4bbb-8ccc-000000000001" });
    await ask({ "p:unai-simon": "Game:0b0c1f2e-aaaa-4bbb-8ccc-000000000002" }); // the same player in a lineup of another game is another question
    await ask({ "p:unai-simon": "Game:0b0c1f2e-aaaa-4bbb-8ccc-000000000001" });
    expect(worker.calls).toHaveLength(2);
    expect(worker.body(worker.calls[0]!)).toEqual({ cards: [], players: ["unai-simon"], games: { "p:unai-simon": "Game:0b0c1f2e-aaaa-4bbb-8ccc-000000000001" } });
    await ask(undefined, "football-6-10-nov-2026-seasonal-spain-in_season_spain_limited");
    expect(worker.body(worker.calls[2]!)).toEqual({ cards: [], players: ["unai-simon"], board: "football-6-10-nov-2026-seasonal-spain-in_season_spain_limited" });
    // A hint for a slug not asked about, or not shaped like a game, and a board not shaped like one, go nowhere.
    await ask({ "p:someone-else": "Game:cccc", "p:unai-simon": "<script>" }, "../x");
    expect(worker.calls).toHaveLength(4);
    expect(worker.body(worker.calls[3]!)).toEqual({ cards: [], players: ["unai-simon"] });
  });

  it("ignores a gameweek that is not shaped like one", async () => {
    worker.respondWith(known([]));
    for (const fixture of ["../../x", "football-", "soccer-18-22-sep-2026", "football-18-22-sep-26", 7, {}])
      await worker.send({ type: "overlay-numbers", cards: [], players: ["a-player"], fixture });
    expect(worker.calls).toHaveLength(1); // all six were the page of no named week, answered once
    expect(worker.body(worker.calls[0]!)).toEqual({ cards: [], players: ["a-player"] });
  });

  it("splits a long list into calls the app will accept", async () => {
    const players = Array.from({ length: 130 }, (_, i) => `player-${i}`);
    await worker.send({ type: "overlay-numbers", cards: [], players });
    expect(worker.calls.map((call) => worker.body(call).players.length)).toEqual([120, 10]);
  });

  it("drops anything that is not a slug, and duplicates", async () => {
    await worker.send({ type: "overlay-numbers", cards: ["../../x", "Not A Slug", 5], players: ["ok-one", "ok-one", "https://evil.example"] });
    expect(worker.calls.map((call) => worker.body(call))).toEqual([{ cards: [], players: ["ok-one"] }]);
    expect(await worker.send({ type: "overlay-numbers", cards: [], players: [] })).toEqual({ state: "ok", cards: {}, players: {} });
  });

  it("says the app is unreachable, marks it so, and leaves it alone for a moment", async () => {
    worker.respondWith(() => "network");
    expect(await worker.send({ type: "overlay-numbers", cards: [], players: ["a-player"] })).toEqual({ state: "unreachable" });
    expect(worker.local.get("appReachable")).toBe(false);
    expect(await worker.send({ type: "overlay-numbers", cards: [], players: ["another"] })).toEqual({ state: "unreachable" });
    expect(worker.calls.map((c) => new URL(c.url).origin)).toEqual([APP, "https://alias.sofix.example"]); // each address once; the second question never left the browser
  });

  it("reaches the app wherever it answers, and remembers it (2 Nov 2026: Vercel blocked, the app on this computer)", async () => {
    // The first address is Vercel's "deployment disabled" page (text, 402); the second is the app.
    worker.respondWith((call) => (call.url.startsWith(APP) ? { ok: false, status: 402, text: "Payment required" } : { ok: true, status: 200, body: { ok: true, cards: {}, players: {} } }));
    expect(await worker.send({ type: "overlay-numbers", cards: [], players: ["a-player"] })).toMatchObject({ state: "ok" });
    expect(worker.local.get("appBase")).toBe("https://alias.sofix.example");
    await worker.send({ type: "overlay-numbers", cards: [], players: ["another"] });
    expect(new URL(worker.calls.at(-1)!.url).origin).toBe("https://alias.sofix.example"); // asked first next time
    await worker.send({ type: "open-app", path: "/play" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(worker.created.at(-1)?.url).toBe("https://alias.sofix.example/play");
  });

  it("says when the app does not accept the extension's token, without calling it unreachable", async () => {
    worker.respondWith(() => ({ ok: false, status: 401 }));
    expect(await worker.send({ type: "overlay-numbers", cards: [], players: ["a-player"] })).toEqual({ state: "auth" });
    expect(worker.local.get("appReachable")).toBeUndefined();
    expect(worker.local.get("lastError")).toBe("HTTP 401");
  });

  it("does not remember a failure as an answer", async () => {
    worker.respondWith(() => ({ ok: false, status: 503 }));
    await worker.send({ type: "overlay-numbers", cards: [], players: ["a-player"] });
    expect([...worker.session.keys()]).toEqual([]);
  });

  it("answers only the extension's own sorare.com pages", async () => {
    const message = { type: "overlay-numbers", cards: [], players: ["a-player"] };
    expect(await worker.send(message, { id: "someone-else", tab: { id: 1 }, url: "https://sorare.com/" })).toBeNull();
    expect(await worker.send(message, { id: "sofix", tab: { id: 1 }, url: "https://evil.example/" })).toBeNull();
    expect(await worker.send(message, { id: "sofix", url: "https://sorare.com/" })).toBeNull(); // not from a tab
    expect(worker.calls).toHaveLength(0);
  });
});

describe("the dock's plan and missions", () => {
  const plan = { state: "ready", week: 17, x: 417 };

  it("asks for the plan once and keeps it", async () => {
    worker.respondWith(() => ({ ok: true, status: 200, body: { ok: true, week: 17, cards: {}, players: {}, plan } }));
    expect(await worker.send({ type: "overlay-plan" })).toEqual({ state: "ok", plan, missions: null });
    expect(await worker.send({ type: "overlay-plan" })).toEqual({ state: "ok", plan, missions: null });
    expect(worker.calls).toHaveLength(1);
    expect(worker.body(worker.calls[0]!)).toEqual({ cards: [], players: [], plan: true });
  });

  it("asks for the plan of the gameweek a page's address names, and keeps each week's plan apart (3 Oct: GW21's page showed GW20)", async () => {
    worker.respondWith(() => ({ ok: true, status: 200, body: { ok: true, week: 21, cards: {}, players: {}, plan } }));
    await worker.send({ type: "overlay-plan", fixture: "football-9-13-oct-2026" });
    await worker.send({ type: "overlay-plan" });
    expect(worker.calls).toHaveLength(2);
    expect(worker.body(worker.calls[0]!)).toEqual({ cards: [], players: [], plan: true, fixture: "football-9-13-oct-2026" });
    expect(worker.body(worker.calls[1]!)).toEqual({ cards: [], players: [], plan: true });
    // Each is remembered on its own.
    await worker.send({ type: "overlay-plan", fixture: "football-9-13-oct-2026" });
    await worker.send({ type: "overlay-plan" });
    expect(worker.calls).toHaveLength(2);
  });

  it("ignores a plan's gameweek that is not shaped like one", async () => {
    worker.respondWith(() => ({ ok: true, status: 200, body: { ok: true, week: 17, cards: {}, players: {}, plan } }));
    for (const fixture of ["../../x", "football-", "soccer-18-22-sep-2026", 7, {}]) await worker.send({ type: "overlay-plan", fixture });
    expect(worker.calls).toHaveLength(1); // all five were the page of no named week, answered once
    expect(worker.body(worker.calls[0]!)).toEqual({ cards: [], players: [], plan: true });
  });

  it("asks for today's missions with the plan when the dock wants them, and keeps that answer apart", async () => {
    const missions = { status: "today", seenAt: null, rarity: "limited", missions: [] };
    worker.respondWith(() => ({ ok: true, status: 200, body: { ok: true, week: 17, cards: {}, players: {}, plan, missions } }));
    expect(await worker.send({ type: "overlay-plan", missions: true })).toEqual({ state: "ok", plan, missions });
    expect(worker.body(worker.calls[0]!)).toEqual({ cards: [], players: [], plan: true, missions: true });
    await worker.send({ type: "overlay-plan", missions: true });
    expect(worker.calls).toHaveLength(1);
  });

  it("does not invent a plan the app did not send, and tells a refused token from an app that is away", async () => {
    worker.respondWith(() => ({ ok: true, status: 200, body: { ok: true, week: 17, cards: {}, players: {} } }));
    expect(await worker.send({ type: "overlay-plan" })).toEqual({ state: "unreachable" });
    worker.respondWith(() => ({ ok: false, status: 401 }));
    expect(await worker.send({ type: "overlay-plan" })).toEqual({ state: "auth" });
  });
});

describe("what a page may ask the worker to do", () => {
  it("opens the app, the Play page of one gameweek, or Control, and nothing else", async () => {
    for (const path of ["/", "/play", "/play?gw=17", "/control"]) await worker.send({ type: "open-app", path });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(worker.created.map((tab) => tab.url).sort()).toEqual([APP + "/", APP + "/control", APP + "/play", APP + "/play?gw=17"]);
  });

  it("sends anything else to the front page of the app, never to an address a page chose", async () => {
    for (const path of ["/api/refresh", "//evil.example", "/play?gw=1;drop", "/play?gw=12345", "https://evil.example/", undefined, 5])
      await worker.send({ type: "open-app", path });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(worker.created.every((tab) => tab.url === APP + "/")).toBe(true);
    expect(worker.created).toHaveLength(7);
  });

  it("keeps the count of recognised cards for the popup, and the gameweek the page named", async () => {
    await worker.send({ type: "overlay-stats", seen: 8, matched: 7, fixture: "football-25-29-sep-2026" });
    expect(worker.local.get("overlayStats")).toMatchObject({ seen: 8, matched: 7, fixture: "football-25-29-sep-2026" });
    await worker.send({ type: "overlay-stats", seen: 8, matched: 7, fixture: "nonsense" });
    expect(worker.local.get("overlayStats")).toMatchObject({ fixture: null });
  });
});


describe("Futbol Fantasy, read live for the overlay", () => {
  const MATCH = "https://www.futbolfantasy.com/partidos/22502-real-sociedad-deportivo";
  const PAGE = readFileSync(new URL("../../backend/tests/fixtures/futbolfantasy/match_real_sociedad_deportivo.html", import.meta.url), "utf8");
  const ask = (matches: unknown) => worker.send({ type: "ff-live", matches });
  const ff = (calls: Call[]) => calls.filter((call) => call.url.includes("futbolfantasy.com"));
  const page = () => ({ ok: true, status: 200, text: PAGE });

  type Live = { state: string; live: Record<string, { at: string; players: Record<string, { p: number; lesion: number }> }> };

  it("reads a match page and answers each player's chance and injury code by his number", async () => {
    worker.respondWith(page);

    const answer = (await ask([{ id: 22502, url: MATCH }])) as Live;

    expect(answer.state).toBe("ok");
    expect(answer.live["22502"]!.players["2675"]).toEqual({ p: 0.9, lesion: -1 });
    expect(answer.live["22502"]!.players["2802"]).toEqual({ p: 0.5, lesion: 1 });
    expect(Date.parse(answer.live["22502"]!.at)).toBeGreaterThan(Date.now() - 5000);
  });

  it("reads it as a visitor would: no credentials, no referrer", async () => {
    worker.respondWith(page);

    await ask([{ id: 22502, url: MATCH }]);

    const [call] = ff(worker.calls);
    expect(call!.init).toMatchObject({ credentials: "omit", referrerPolicy: "no-referrer" });
    expect(call!.init.headers).toBeUndefined();
  });

  it("does not ask the site again within ten minutes, however often it is asked", async () => {
    worker.respondWith(page);

    await ask([{ id: 22502, url: MATCH }]);
    await ask([{ id: 22502, url: MATCH }]);
    const third = (await ask([{ id: 22502, url: MATCH }])) as Live;

    expect(ff(worker.calls)).toHaveLength(1);
    expect(third.live["22502"]!.players["2675"]!.p).toBe(0.9);
  });

  it("reads it again once the reading is ten minutes old", async () => {
    worker.respondWith(page);
    await ask([{ id: 22502, url: MATCH }]);
    const held = worker.session.get("ff:22502") as { at: number; players: unknown };
    worker.session.set("ff:22502", { ...held, at: Date.now() - 11 * 60_000 });

    await ask([{ id: 22502, url: MATCH }]);

    expect(ff(worker.calls)).toHaveLength(2);
  });

  it("names nothing for a page the site refuses, and leaves it alone for five minutes", async () => {
    worker.respondWith(() => ({ ok: false, status: 403 }));

    const first = (await ask([{ id: 22502, url: MATCH }])) as Live;
    const second = (await ask([{ id: 22502, url: MATCH }])) as Live;

    expect(first).toEqual({ state: "ok", live: {} });
    expect(second).toEqual({ state: "ok", live: {} });
    expect(ff(worker.calls)).toHaveLength(1);
  });

  it("keeps the last reading when a later one fails", async () => {
    worker.respondWith(page);
    await ask([{ id: 22502, url: MATCH }]);
    const held = worker.session.get("ff:22502") as { at: number; players: unknown };
    worker.session.set("ff:22502", { ...held, at: Date.now() - 11 * 60_000 });
    worker.respondWith(() => ({ ok: false, status: 500 }));

    const answer = (await ask([{ id: 22502, url: MATCH }])) as Live;

    expect(answer.live["22502"]!.players["2675"]!.p).toBe(0.9);
  });

  it("does not take a page that is not a lineup page for one", async () => {
    worker.respondWith(() => ({ ok: true, status: 200, text: "<html><body>Mantenimiento</body></html>" }));

    expect(await ask([{ id: 22502, url: MATCH }])).toEqual({ state: "ok", live: {} });
  });

  it("reads only match pages of Futbol Fantasy, named by the number they carry", async () => {
    worker.respondWith(page);

    const answer = (await ask([
      { id: 1, url: "https://evil.example/partidos/1-x" },
      { id: 2, url: "https://www.futbolfantasy.com/jugadores/alex-remiro/laliga-26-27" },
      { id: 3, url: "https://www.futbolfantasy.com/partidos/4-the-wrong-number" },
      { id: 22502, url: "http://www.futbolfantasy.com/partidos/22502-x" },
      "not a match",
      null,
    ])) as Live;

    expect(answer).toEqual({ state: "ok", live: {} });
    expect(worker.calls).toHaveLength(0);
  });

  it("reads each page once however it is named twice, one after another with a pause", async () => {
    vi.useFakeTimers();
    worker = load();
    worker.respondWith(page);
    const other = "https://www.futbolfantasy.com/partidos/22493-alaves-atletico";

    const pending = ask([{ id: 22502, url: MATCH }, { id: 22502, url: MATCH }, { id: 22493, url: other }]);
    await vi.advanceTimersByTimeAsync(2500);
    const answer = (await pending) as Live;

    expect(ff(worker.calls).map((call) => call.url)).toEqual([MATCH, other]);
    expect(Object.keys(answer.live).sort()).toEqual(["22493", "22502"]);
  });

  it("answers no one who is not a sorare.com tab", async () => {
    worker.respondWith(page);

    const answer = await worker.send({ type: "ff-live", matches: [{ id: 22502, url: MATCH }] }, { id: "sofix", tab: { id: 9 }, url: "https://evil.example/" });

    expect(answer).toBeNull();
    expect(worker.calls).toHaveLength(0);
  });
});

describe("who may ask the extension to do something from a web page (roadmap 7.4)", () => {
  const INPUT = {
    slug: "football-2-6-oct-2026-limited",
    boardId: "board-1",
    appearances: [{ cardSlug: "pedri-2026-limited-7", captain: true, index: 0 }],
    lineupIds: ["lineup-1"],
  };
  // Any page that is not the app, Sorare's own pages included: none of them may reach the extension from outside.
  const OTHERS = ["https://evil.example/", `${APP}.evil.example/`, "http://sofix.example/", "https://localhost:3000/", "https://sorare.com/", "javascript:alert(1)", "not a url", undefined];

  beforeEach(() => {
    worker = load({ sorareTab: true });
  });

  it("answers the app's ping from its own address or a local development server, and from nowhere else", async () => {
    for (const url of [`${APP}/play`, "http://localhost:3000/", "http://127.0.0.1:8765/play"]) {
      expect(await worker.sendFrom(url, { type: "ping" }), url).toMatchObject({ ok: true, version: "0.2.0" });
    }
    for (const url of OTHERS) expect(await worker.sendFrom(url, { type: "ping" }), String(url)).toBeNull();
  });

  it("turns each step the app may name into one fixed question for Sorare, and nothing else", async () => {
    const question: Record<string, string> = {
      entered: "SofixMyLineups",
      "week-entered": "SofixFixtureLineups",
      "pro-entered": "SofixProLineups",
      "arcade-elevens": "SofixArcadeElevens",
      check: "SofixPreviewLineup",
      draft: "SofixSaveDraft",
      enter: "SofixConfirmLineups",
    };
    for (const [step, operation] of Object.entries(question)) {
      worker.asked.length = 0;
      expect(await worker.sendFrom(`${APP}/play`, { type: "sorare", step, ...INPUT }), step).toMatchObject({ ok: true, step, state: "ok" });
      expect(worker.asked.map((one) => one.operation), step).toEqual([operation]);
    }
  });

  it("ignores a step that is not in the table, even one named like an operation or like something every object has", async () => {
    for (const step of ["whoami", "SofixConfirmLineups", "SofixSaveDraft", "mutation", "__proto__", "constructor", "toString", "hasOwnProperty", ""]) {
      expect(await worker.sendFrom(`${APP}/play`, { type: "sorare", step, ...INPUT }), step).toBeNull();
    }
    expect(worker.asked).toEqual([]);
  });

  it("lets no other address start a step, the two that write included", async () => {
    for (const url of OTHERS) for (const step of ["entered", "draft", "enter"]) expect(await worker.sendFrom(url, { type: "sorare", step, ...INPUT }), `${url} ${step}`).toBeNull();
    expect(worker.asked).toEqual([]);
  });

  it("saves a draft as a draft whatever the page says, and keeps an input to what a lineup can hold", async () => {
    const twenty = Array.from({ length: 20 }, (_, index) => ({ cardSlug: `card-${index}`, captain: index === 0, index }));
    await worker.sendFrom(`${APP}/play`, { type: "sorare", step: "draft", ...INPUT, draft: false, appearances: twenty });
    const saved = worker.asked[0]!.variables.input as { draft: boolean; so5Appearances: unknown[] };
    expect(saved.draft).toBe(true);
    expect(saved.so5Appearances).toHaveLength(12);

    worker.asked.length = 0;
    await worker.sendFrom(`${APP}/play`, { type: "sorare", step: "enter", ...INPUT, lineupIds: Array.from({ length: 12 }, (_, index) => `lineup-${index}`) });
    expect((worker.asked[0]!.variables.input as { so5LineupIds: string[] }).so5LineupIds).toHaveLength(8);
  });
});

describe("Apply from the dock on sorare.com", () => {
  const INPUT = { slug: "board", boardId: "Board:1", appearances: [{ cardSlug: "a-card", captain: true, index: 0 }], lineupIds: ["lineup-1"] };

  it("runs Apply's steps in the tab that asked, one per message, and nothing else", async () => {
    worker = load({ sorareTab: true });
    const question: Record<string, string> = { entered: "SofixMyLineups", check: "SofixPreviewLineup", draft: "SofixSaveDraft", enter: "SofixConfirmLineups", "week-entered": "SofixFixtureLineups" };
    for (const [step, operation] of Object.entries(question)) {
      worker.asked.length = 0;
      expect(await worker.send({ type: "dock-step", step, ...INPUT }), step).toMatchObject({ ok: true, step, state: "ok" });
      expect(worker.asked.map((one) => one.operation), step).toEqual([operation]);
    }
    for (const step of ["pro-entered", "whoami", "SofixConfirmLineups", "__proto__", ""]) {
      expect(await worker.send({ type: "dock-step", step, ...INPUT }), step).toBeNull();
    }
  });

  it("takes no step from a page that is not sorare.com, nor from outside a tab", async () => {
    worker = load({ sorareTab: true });
    expect(await worker.send({ type: "dock-step", step: "enter", ...INPUT }, { id: "sofix", tab: { id: 7 }, url: "https://evil.example/" })).toBeNull();
    expect(await worker.send({ type: "dock-step", step: "enter", ...INPUT }, { id: "sofix", url: "https://sorare.com/" })).toBeNull();
    expect(worker.asked).toEqual([]);
  });
});

describe("Sorare's starting chances, kept beyond the tab (plans/sorare-start-chances.md)", () => {
  const GAME = "Game:00000000-0000-0000-0000-000000000001";
  const OTHER = "Game:00000000-0000-0000-0000-000000000002";
  const from = (tab: number) => ({ id: "sofix", tab: { id: tab }, url: "https://sorare.com/football/players/a" });

  it("sends a page's readings to the app with the extension's token, and nothing that is not a reading", async () => {
    vi.useFakeTimers();
    const w = load();
    await w.send({ type: "chances-seen", games: [GAME], rows: [
      { game: GAME, player: "a", basisPoints: 8000 }, { game: GAME, player: "b", basisPoints: 0 },
      { game: "Game:nope", player: "a", basisPoints: 1 }, { game: GAME, player: "c", basisPoints: null }, { game: GAME, player: "d", basisPoints: 10001 },
    ] });
    await vi.advanceTimersByTimeAsync(4000);
    expect(w.calls).toHaveLength(1);
    expect(w.calls[0]?.url).toBe(`${APP}/api/ext/chances`);
    expect(w.calls[0]?.init.headers.Authorization).toBe(`Bearer ${TOKEN}`);
    expect(JSON.parse(w.calls[0]?.init.body ?? "{}")).toEqual({ version: 1, rows: [{ game: GAME, player: "a", basisPoints: 8000 }, { game: GAME, player: "b", basisPoints: 0 }] });
    await w.send({ type: "chances-seen", games: [GAME], rows: [] }); // Sorare has no number yet: nothing to save
    await w.send({ type: "chances-seen", games: [GAME], rows: [{ game: GAME, player: "a", basisPoints: 8000 }] }, { id: "sofix", tab: { id: 9 }, url: "https://evil.test/" });
    await vi.advanceTimersByTimeAsync(5000);
    expect(w.calls).toHaveLength(1);
  });

  it("sends a burst of answers from any tab as one call, and a number the app already has only after five minutes", async () => {
    vi.useFakeTimers();
    const w = load();
    const rows = () => w.calls.map((call) => (JSON.parse(call.init.body) as { rows: unknown[] }).rows);
    for (let i = 0; i < 20; i++) await w.send({ type: "chances-seen", games: [GAME], rows: [{ game: GAME, player: `p${i}`, basisPoints: 100 * i }] }, from(7 + (i % 2)));
    await vi.advanceTimersByTimeAsync(4000);
    expect(w.calls).toHaveLength(1);
    expect(rows()[0]).toHaveLength(20);
    // The same numbers again, from another tab: the app has them. A changed one goes, alone.
    await w.send({ type: "chances-seen", games: [GAME], rows: [{ game: GAME, player: "p1", basisPoints: 100 }, { game: GAME, player: "p2", basisPoints: 9000 }] }, from(9));
    await vi.advanceTimersByTimeAsync(4000);
    expect(rows()).toHaveLength(2);
    expect(rows()[1]).toEqual([{ game: GAME, player: "p2", basisPoints: 9000 }]);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await w.send({ type: "chances-seen", games: [GAME], rows: [{ game: GAME, player: "p1", basisPoints: 100 }] }, from(9));
    await vi.advanceTimersByTimeAsync(4000);
    expect(rows()[2]).toEqual([{ game: GAME, player: "p1", basisPoints: 100 }]);
  });

  it("sends a reading again when the app did not take it", async () => {
    vi.useFakeTimers();
    const w = load();
    w.respondWith(() => ({ ok: false, status: 503, body: { ok: false } }));
    await w.send({ type: "chances-seen", games: [GAME], rows: [{ game: GAME, player: "a", basisPoints: 8000 }] }, from(7));
    await vi.advanceTimersByTimeAsync(4000);
    w.respondWith(() => ({ ok: true, status: 200, body: { ok: true } }));
    await w.send({ type: "chances-seen", games: [GAME], rows: [{ game: GAME, player: "a", basisPoints: 8000 }] }, from(8));
    await vi.advanceTimersByTimeAsync(4000);
    expect(w.calls).toHaveLength(2);
  });

  it("reads a round one background tab at a time, closes each once Sorare's page has answered, and says what each match gave", async () => {
    vi.useFakeTimers();
    const w = load();
    w.local.set("sorareUser", "manager");
    const answer = w.sendFrom(APP, { type: "read-round", games: [{ id: GAME, player: "a" }, { id: OTHER, player: "b" }] });
    await vi.advanceTimersByTimeAsync(10);
    expect(w.created).toEqual([{ url: `https://sorare.com/football/players/a?game=${encodeURIComponent(GAME)}`, active: false }]);
    await w.send({ type: "chances-seen", games: [GAME, OTHER], rows: [{ game: GAME, player: "a", basisPoints: 8000 }, { game: OTHER, player: "a", basisPoints: 100 }] }, from(101));
    await w.send({ type: "chances-seen", games: [GAME], rows: [{ game: GAME, player: "z", basisPoints: 0 }] }, from(101));
    await vi.advanceTimersByTimeAsync(2600); // the grace after the first answer
    expect(w.removed).toEqual([101]);
    expect(w.created).toHaveLength(2); // the second match only once the first is closed
    await vi.advanceTimersByTimeAsync(12100); // its page never answers: it is given up on, and counted as nothing
    expect(await answer).toEqual({ ok: true, state: "ok", read: { [GAME]: 2, [OTHER]: 0 } });
    expect(w.removed).toEqual([101, 102]);
    const sent = w.calls.filter((call) => call.url.endsWith("/api/ext/chances")); // both answers of the first page, in one call
    expect(sent).toHaveLength(1);
    expect((JSON.parse(sent[0]!.init.body) as { rows: unknown[] }).rows).toHaveLength(3);
  });

  it("opens nothing when signed out, for an address that is not the app, or for a list that is not games", async () => {
    const w = load();
    expect(await w.sendFrom(APP, { type: "read-round", games: [{ id: GAME, player: "a" }] })).toEqual({ ok: true, state: "signed-out" });
    w.local.set("sorareUser", "manager");
    expect(await w.sendFrom("https://sofix.example.evil.test", { type: "read-round", games: [{ id: GAME, player: "a" }] })).toBeNull();
    expect(await w.sendFrom(APP, { type: "read-round", games: [{ id: GAME, player: "../../settings" }] })).toBeNull();
    expect(await w.sendFrom(APP, { type: "read-round", games: [{ id: "https://evil.test", player: "a" }] })).toBeNull();
    expect(await w.sendFrom(APP, { type: "read-round", games: [] })).toBeNull();
    expect(w.created).toHaveLength(0);
  });
});

describe("points needed on sorare.com", () => {
  const STEP = "Tasks::Task:step-3";
  const appearance = (slug: string, score: number, bonus: number, captain = false, date = "2026-11-02T19:45:00Z") => ({ captain, score, bonus, anyCard: { slug }, game: { date } });
  const answers = (operation: string) => operation === "SofixArcade"
    ? { currentUser: { setBoard: { configSlug: "football-divination-chapter-1", myCurrentStep: { id: STEP }, steps: [{ id: STEP, level: 2, target: 360, state: "LINEUP_SET", engineConfiguration: { captain: 0.5, collection: null } }] } } }
    : operation === "SofixArcadeLineups"
      ? { currentUser: { setBoard: { steps: [{ id: STEP, myLineups: [
          { __typename: "TaskLineup", id: "open", draft: false, aasmState: "READY", taskAppearances: [appearance("c1", 0, 1), appearance("c2", 0, 1.5, true)] },
          { __typename: "TaskLineup", id: "done", draft: false, aasmState: "FAILED", taskAppearances: [appearance("c9", 40, 1)] }] }] } } }
      : operation === "SofixSquadLineups"
        ? { currentUser: { slug: "yares", setBoard: { steps: [{ id: "BoardStep:q", target: 700, totalScore: 300, squadLeaderboardLineups: [
            { ranking: 1, lineup: { id: "a", score: 120, user: { slug: "a" } } }, { ranking: 2, lineup: { id: "b", score: 90, user: { slug: "b" } } },
            { ranking: 3, lineup: { id: "mine", score: 90, user: { slug: "yares" } } }, { ranking: 4, lineup: { id: "c", score: 10, user: { slug: "c" } } }],
          myLineups: [{ __typename: "TaskLineup", id: "mine", draft: false, aasmState: "READY", taskAppearances: [appearance("s1", 90, 1)] }] }] } } }
      : operation === "SofixProLineups"
        ? { currentUser: { boards: [{ title: "LaLiga", steps: [{ __typename: "CareerProStep", level: 2, target: 380, myLineups: [
            { __typename: "TaskLineup", id: "pro", draft: false, aasmState: "READY", taskAppearances: [appearance("p1", 66, 1.1)] }] }] }] } }
        : { currentUser: { cards: { nodes: [{ slug: "c1", skinEdition: { bonus: 1.3 } }, { slug: "c3", skinEdition: { bonus: 1 } }] } } };

  it("keeps the board and your open lineups from the reads the app makes, nothing from settled lineups", async () => {
    const w = load({ sorareTab: true, operationData: (operation) => answers(operation) });
    for (const step of ["arcade", "arcade-lineups", "pro-entered"]) await w.sendFrom(APP, { type: "sorare", step });
    await new Promise((resolve) => setTimeout(resolve, 0));
    type Kept = { arcade: { steps: Record<string, unknown> }; arcadeLineups: { id: string; cards: unknown[] }[]; proLineups: unknown[] };
    const kept = w.local.get("needData") as Kept;
    expect(kept.arcade.steps[STEP]).toMatchObject({ target: 360, captain: 0.5 });
    expect(kept.arcadeLineups.map((l) => l.id)).toEqual(["open"]);
    expect(kept.arcadeLineups[0]!.cards[1]).toMatchObject({ slug: "c2", bonus: 1.5, captain: true });
    expect(kept.proLineups[0]).toMatchObject({ target: 380, cards: [{ slug: "p1", score: 66, bonus: 1.1 }] });
  });

  it("marks a card whose score can no longer move: taken off, his game over or Sorare's score final; not one on the bench of a live game, nor REVIEWING (Sorare's state during a game)", async () => {
    const card = (slug: string, extra: Record<string, unknown>) => ({ captain: false, score: 30, bonus: 1, anyCard: { slug }, ...extra });
    const field = (fieldStatus: string) => ({ playerGameScore: { anyPlayerGameStats: { fieldStatus } } });
    const w = load({ sorareTab: true, operationData: (operation) => operation === "SofixArcadeLineups"
      ? { currentUser: { setBoard: { steps: [{ id: STEP, myLineups: [{ __typename: "TaskLineup", id: "open", draft: false, aasmState: "READY", taskAppearances: [
          card("subbed", { game: { id: "Game:00000000-0000-0000-0000-000000000001", date: "2026-11-04T17:45:00Z", statusTyped: "playing" }, scoreStatus: "PENDING", ...field("SUBSTITUTED") }),
          card("over", { game: { date: "2026-11-04T17:45:00Z", statusTyped: "played" }, scoreStatus: "PENDING" }),
          card("final", { game: { date: "2026-11-04T17:45:00Z" }, scoreStatus: "FINAL" }),
          card("absent", { game: { date: "2026-11-04T17:45:00Z", statusTyped: "playing" }, ...field("NOT_ON_GAME_SHEET") }),
          card("bench", { game: { date: "2026-11-04T17:45:00Z", statusTyped: "playing" }, scoreStatus: "REVIEWING", ...field("ON_BENCH") }),
          card("playing", { game: { date: "2026-11-04T17:45:00Z", statusTyped: "playing" }, scoreStatus: "REVIEWING", ...field("ON_FIELD") }),
          card("waiting", { game: { date: "2026-11-05T20:00:00Z", statusTyped: "scheduled" }, scoreStatus: "REVIEWING" }),
        ] }] }] } } }
      : answers(operation) });
    await w.sendFrom(APP, { type: "sorare", step: "arcade-lineups" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const kept = w.local.get("needData") as { arcadeLineups: { cards: { slug: string; done?: boolean }[] }[] };
    expect(kept.arcadeLineups[0]!.cards.filter((c) => c.done).map((c) => c.slug)).toEqual(["subbed", "over", "final", "absent"]);
  });

  it("answers the overlay from what it keeps, and reads your lineups again only while a game is live, at most every 2 minutes", async () => {
    const w = load({ sorareTab: true, operationData: (operation) => answers(operation) });
    const now = Date.now();
    w.local.set("needData", { arcade: { steps: {} }, arcadeAt: now, arcadeLineupsAt: now - 3 * 60_000, squadLineupsAt: now - 3 * 60_000, proLineupsAt: now - 3 * 60_000,
      arcadeLineups: [{ id: "x", kind: "arcade", step: STEP, cards: [{ slug: "c1", score: 10, bonus: 1, captain: false, kickoff: new Date(now - 30 * 60_000).toISOString() }] }], proLineups: [] });
    await w.send({ type: "need-data" });
    expect(w.asked.map((a) => a.operation)).toEqual(["SofixArcadeLineups", "SofixSquadLineups", "SofixProLineups"]); // a game is live and the copy is 3 minutes old
    await w.send({ type: "need-data" });
    expect(w.asked).toHaveLength(3); // just read: not again
  });

  it("keeps every read when the app's reads land at once", async () => {
    const w = load({ sorareTab: true, operationData: (operation) => answers(operation) });
    await Promise.all(["arcade", "arcade-lineups", "pro-entered"].map((step) => w.sendFrom(APP, { type: "sorare", step })));
    await new Promise((resolve) => setTimeout(resolve, 10));
    const kept = w.local.get("needData") as { arcade?: unknown; arcadeLineups?: unknown[]; proLineups?: unknown[] };
    expect(kept.arcade).toBeTruthy();
    expect(kept.arcadeLineups).toHaveLength(1);
    expect(kept.proLineups).toHaveLength(1);
  });

  it("reads your lineups afresh each time you open a lineup page, at most every 15 seconds", async () => {
    const w = load({ sorareTab: true, operationData: (operation) => answers(operation) });
    const now = Date.now();
    w.local.set("needData", { arcade: { steps: {} }, arcadeAt: now, arcadeLineupsAt: now - 60_000, squadLineupsAt: now - 60_000, proLineupsAt: now - 60_000, arcadeLineups: [], proLineups: [] });
    await w.send({ type: "need-data" });
    expect(w.asked).toHaveLength(0); // read a minute ago, nothing live: the copy will do
    await w.send({ type: "need-data", fresh: true });
    expect(w.asked.map((a) => a.operation)).toEqual(["SofixArcadeLineups", "SofixSquadLineups", "SofixProLineups"]);
    await w.send({ type: "need-data", fresh: true });
    expect(w.asked).toHaveLength(3); // just read
  });

  it("reads your lineups again every 10 minutes with no game live, so a lineup entered since shows its pills", async () => {
    const w = load({ sorareTab: true, operationData: (operation) => answers(operation) });
    const now = Date.now();
    const kept = (age: number) => ({ arcade: { steps: {} }, arcadeAt: now, arcadeLineupsAt: now - age, squadLineupsAt: now - age, proLineupsAt: now - age, arcadeLineups: [], proLineups: [] });
    w.local.set("needData", kept(5 * 60_000));
    await w.send({ type: "need-data" });
    expect(w.asked).toHaveLength(0); // nothing live and read 5 minutes ago
    w.local.set("needData", kept(11 * 60_000));
    await w.send({ type: "need-data" });
    expect(w.asked.map((a) => a.operation)).toEqual(["SofixArcadeLineups", "SofixSquadLineups", "SofixProLineups"]);
  });

  it("keeps your open Squad mode lineups with what each must reach: the target less the others' best two (17 Nov 2026)", async () => {
    const w = load({ sorareTab: true, operationData: (operation) => answers(operation) });
    await w.send({ type: "need-data", fresh: true });
    const kept = w.local.get("needData") as { squadLineups: { id: string; kind: string; target: number; squad: number; cards: { slug: string }[] }[] };
    // 700 to reach, the best three count (300 = 120 + 90 + 90), the others' best two have 210 and may still score: the 400 missing
    // are shared three ways, so yours aims at 90 + 133.33.
    expect(kept.squadLineups).toEqual([expect.objectContaining({ id: "mine", kind: "squad", target: 223.33, squad: 700 })]);
    expect(kept.squadLineups[0]!.cards.map((c) => c.slug)).toEqual(["s1"]);
  });
});
