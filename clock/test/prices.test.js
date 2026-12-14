// Price alerts (plans/price-alerts.md): every 5 minutes the cheapest card on sale of each watched player; one Telegram message when it
// goes under the owner's price, another only if it drops further; a failed read or nothing on sale says nothing.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cents, LIST, priceWatch, STATE } from "../src/prices.js";

const at = (iso) => new Date(iso);
const TOKEN = "123:secret";
const watch = (over = {}) => ({ slug: "alex-baena", season: "in", limit: 1200, name: "Álex Baena", pic: null, ...over });
const telegram = { chat: 7, code: "abc", at: "2026-12-13T10:00:00Z" };

/** An R2 bucket that remembers, so one check's state is the next one's start. */
function setup(list, state, token = TOKEN) {
  const kept = new Map();
  if (list) kept.set(LIST, { updatedAt: "u", payload: list });
  if (state) kept.set(STATE, { updatedAt: "u", payload: state });
  return {
    kept,
    state: () => kept.get(STATE)?.payload,
    env: {
      TELEGRAM_TOKEN: token,
      APP_URL: "https://sofix.example",
      PAGES: {
        get: async (key) => (kept.has(key) ? { json: async () => structuredClone(kept.get(key)) } : null),
        put: async (key, body) => kept.set(key, JSON.parse(body)),
      },
    },
  };
}

const card = (amounts, slug = "card-1") => (amounts ? { slug, pictureUrl: `https://assets.sorare.com/${slug}.png`, liveSingleSaleOffer: { receiverSide: { amounts } }, livePrimaryOffer: null } : null);
const RATES = { eurCents: 200000, gbpCents: 160000, usdCents: 250000 };

/** Sorare and Telegram. `ins`/`cla` are amounts (or null: none on sale); `sales` are [cents, in season]. */
function apis({ ins = null, cla = null, sales = [], sorare = 200, missing = false, send = 200, photo = 200, updates = [], me = 200 } = {}) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    const body = init.body && JSON.parse(init.body);
    calls.push({ url, body });
    if (url.startsWith("https://api.sorare.com/")) {
      if (sorare !== 200) return new Response(null, { status: sorare });
      if (body.variables.slug) {
        const nodes = sales.map(([eurCents, inSeasonEligible]) => ({ amounts: { eurCents }, card: { inSeasonEligible } }));
        return Response.json({ data: { anyPlayer: { tokenPrices: { pageInfo: { hasNextPage: false }, nodes } } } });
      }
      return Response.json({ data: { players: missing ? [] : body.variables.slugs.map((slug) => ({ slug, ins: card(ins), cla: card(cla, "card-2") })), config: { exchangeRate: { ethRates: RATES } } } });
    }
    const method = url.split("/").at(-1);
    const status = { getMe: me, sendPhoto: photo === 200 ? send : photo, sendMessage: send }[method] ?? 200;
    if (status !== 200) return Response.json({ ok: false, description: status === 403 ? "Forbidden: bot was blocked by the user" : "Bad Request" }, { status });
    return Response.json({ ok: true, result: { getMe: { username: "sofix_prices_bot" }, getUpdates: updates }[method] ?? {} });
  };
  const said = () => calls.filter((c) => /\/send(Photo|Message)$/.test(c.url));
  return { fetch, calls, said };
}
const eur = (eurCents) => ({ eurCents });

test("a price in any currency becomes euro cents through Sorare's own rates", () => {
  assert.equal(cents({ eurCents: 1120 }, RATES), 1120);
  assert.equal(cents({ gbpCents: 800 }, RATES), 1000);
  assert.equal(cents({ usdCents: 1250 }, RATES), 1000);
  assert.equal(cents({ wei: "5000000000000000" }, RATES), 1000);
  assert.equal(cents({ wei: "5000000000000000" }, {}), null);
  assert.equal(cents(null, RATES), null);
});

test("under the price: one message with his card, price, usual sale and both links; the same price again says nothing", async () => {
  const s = setup({ watches: [watch()] }, { telegram });
  const a = apis({ ins: eur(1120), sales: [[1500, true], [1574, true], [1600, true], [100, false]] });
  await priceWatch(s.env, at("2026-12-13T21:00:00Z"), a.fetch);
  assert.equal(a.said().length, 1);
  const { url, body } = a.said()[0];
  assert.match(url, /sendPhoto$/);
  assert.equal(body.chat_id, 7);
  assert.equal(body.photo, "https://assets.sorare.com/card-1.png");
  assert.equal(body.caption, "<b>Álex Baena €11.20</b>\nBelow your €12.00, in-season\nUsually sells at €15.74");
  assert.deepEqual(body.reply_markup.inline_keyboard[0], [
    { text: "Open on Sorare", url: "https://sorare.com/football/cards/card-1" },
    { text: "Open in Sofix", url: "https://sofix.example/prices?show=watching&card=alex-baena.in" },
  ]);
  await priceWatch(s.env, at("2026-12-13T21:05:00Z"), a.fetch);
  assert.equal(a.said().length, 1);
  assert.equal(s.state().seen["alex-baena.in"].now, 1120);
  assert.equal(s.state().checkedAt, "2026-12-13T21:05:00.000Z");
});

test("a further drop is said; a rise that stays under is not; back above his price it can be said again", async () => {
  const s = setup({ watches: [watch()] }, { telegram });
  const said = [];
  const times = ["00", "05", "10", "15", "20", "25"];
  for (const [i, price] of [1120, 1100, 1150, 1120, 1200, 1190].entries()) {
    const a = apis({ ins: eur(price) });
    await priceWatch(s.env, at(`2026-12-13T21:${times[i]}:00Z`), a.fetch);
    if (a.said().length) said.push(price);
  }
  assert.deepEqual(said, [1120, 1100, 1190]); // €12.00 is not under €12.00
});

test("above the price: one message, another only when it rises further; nothing on sale does not arm it again, back below does", async () => {
  const s = setup({ watches: [watch({ side: "above" })] }, { telegram });
  const said = [];
  for (const [i, price] of [1200, 1250, 1230, 1300, null, 1300, 1100, 1210].entries()) {
    const a = apis({ ins: price === null ? null : eur(price) });
    await priceWatch(s.env, new Date(Date.parse("2026-12-13T21:00:00Z") + i * 300_000), a.fetch);
    if (a.said().length) said.push([price, a.said()[0].body]);
  }
  assert.deepEqual(said.map(([price]) => price), [1250, 1300, 1210]); // €12.00 is not above €12.00
  assert.equal(said[0][1].caption, "<b>Álex Baena €12.50</b>\nAbove your €12.00, in-season");
  assert.equal(said[0][1].reply_markup.inline_keyboard[0][1].url, "https://sofix.example/prices?show=watching&card=alex-baena.in.above");
});

test("one card can be watched both ways, each with its own price and message", async () => {
  const s = setup({ watches: [watch({ limit: 1000, side: "below" }), watch({ limit: 1500, side: "above" })] }, { telegram });
  const texts = [];
  for (const [i, price] of [1200, 900, 1600].entries()) {
    const a = apis({ ins: eur(price) });
    await priceWatch(s.env, new Date(Date.parse("2026-12-13T21:00:00Z") + i * 300_000), a.fetch);
    texts.push(a.said().map((c) => c.body.caption.split("\n")[1]));
  }
  assert.deepEqual(texts, [[], ["Below your €10.00, in-season"], ["Above your €15.00, in-season"]]);
});

test("in-season and classic are watched apart", async () => {
  const s = setup({ watches: [watch({ limit: 1000 }), watch({ season: "cla", limit: 300 })] }, { telegram });
  const a = apis({ ins: eur(1120), cla: eur(204) });
  await priceWatch(s.env, at("2026-12-13T21:00:00Z"), a.fetch);
  assert.equal(a.said().length, 1);
  assert.match(a.said()[0].body.caption, /€2\.04<\/b>\nBelow your €3\.00, classic/);
  assert.equal(a.calls.filter((c) => c.body?.variables?.slugs).length, 1); // one question for both
});

test("nothing on sale, a failed read or a player Sorare leaves out: no message, and a failure keeps the last price", async () => {
  const before = { telegram, checkedAt: "x", seen: { "alex-baena.in": { at: "x", now: 1300, card: "c", pic: null, told: null } } };
  for (const bad of [{ sorare: 429 }, { missing: true }, { ins: { wei: null } }]) {
    const s = setup({ watches: [watch()] }, structuredClone(before));
    const a = apis(bad);
    await priceWatch(s.env, at("2026-12-13T21:00:00Z"), a.fetch);
    assert.equal(a.said().length, 0);
    assert.equal(s.state().seen["alex-baena.in"].now, 1300);
    if (bad.sorare) assert.equal(s.state().checkedAt, "x");
  }
  const s = setup({ watches: [watch()] }, structuredClone(before));
  const a = apis({ ins: null });
  await priceWatch(s.env, at("2026-12-13T21:00:00Z"), a.fetch);
  assert.equal(a.said().length, 0);
  assert.equal(s.state().seen["alex-baena.in"].now, null);
});

test("a message that did not go out is tried again; a picture Telegram refuses goes out as text", async () => {
  const s = setup({ watches: [watch()] }, { telegram });
  await priceWatch(s.env, at("2026-12-13T21:00:00Z"), apis({ ins: eur(1120), send: 500 }).fetch);
  const a = apis({ ins: eur(1120), photo: 400 });
  await priceWatch(s.env, at("2026-12-13T21:05:00Z"), a.fetch);
  assert.deepEqual(a.said().map((c) => c.url.split("/").at(-1)), ["sendPhoto", "sendMessage"]);
  assert.equal(s.state().seen["alex-baena.in"].told, 1120);
});

test("a blocked bot is no longer connected", async () => {
  const s = setup({ watches: [watch()] }, { telegram });
  await priceWatch(s.env, at("2026-12-13T21:00:00Z"), apis({ ins: eur(1120), send: 403 }).fetch);
  assert.equal(s.state().telegram, null);
});

test("Telegram not connected, or no token: prices are still kept and the message waits for the connection", async () => {
  const s = setup({ watches: [watch()] }, null, undefined);
  const a = apis({ ins: eur(1120) });
  await priceWatch({ ...s.env, TELEGRAM_TOKEN: undefined }, at("2026-12-13T21:00:00Z"), a.fetch);
  assert.equal(a.said().length, 0);
  assert.equal(s.state().bot, null);
  assert.equal(s.state().seen["alex-baena.in"].now, 1120);
  assert.equal(s.state().seen["alex-baena.in"].told, null);
});

test("Start in the bot's chat connects it: only with the code Sofix gave, within the hour, on any minute", async () => {
  const start = (text, id = 1, date = "2026-12-13T21:00:50Z") => ({ update_id: id, message: { date: Date.parse(date) / 1000, chat: { id: 42, type: "private" }, text } });
  const list = { watches: [], connect: { code: "right", at: "2026-12-13T21:00:30Z", earlier: ["first"] } };
  const wrong = setup(list, {});
  const b = apis({ updates: [start("/start wrong"), start("/start", 2)] });
  await priceWatch(wrong.env, at("2026-12-13T21:01:00Z"), b.fetch);
  assert.equal(wrong.state().telegram ?? null, null);
  assert.equal(b.said().length, 1); // told once how to connect, never left in silence
  assert.match(b.said()[0].body.text, /scan the code/);
  const stale = setup(list, {}), old = apis({ updates: [start("/start", 3, "2026-12-13T20:00:00Z")] });
  await priceWatch(stale.env, at("2026-12-13T21:01:00Z"), old.fetch);
  assert.equal(old.said().length, 0); // sent before he pressed Connect
  const twice = setup(list, {}), first = apis({ updates: [start("/start first", 4)] });
  await priceWatch(twice.env, at("2026-12-13T21:01:00Z"), first.fetch);
  assert.equal(twice.state().telegram.code, "first"); // Connect pressed again after he scanned: the first code still works
  const done = apis();
  await priceWatch(twice.env, at("2026-12-13T21:02:00Z"), done.fetch);
  assert.equal(done.calls.length, 0);
  assert.equal(wrong.state().offset, 3);

  const s = setup(list, {});
  const a = apis({ updates: [start("/start right", 9)] });
  await priceWatch(s.env, at("2026-12-13T21:01:00Z"), a.fetch);
  assert.deepEqual(s.state().telegram, { chat: 42, code: "right", at: "2026-12-13T21:01:00.000Z" });
  assert.deepEqual(a.said().map((c) => c.body.text), ["Connected. Your price alerts come here."]);

  const again = apis({ updates: [start("/start right", 10)] });
  await priceWatch(s.env, at("2026-12-13T21:02:00Z"), again.fetch);
  assert.equal(again.calls.length, 0); // connected: Telegram is not asked between checks
  const late = setup(list, {});
  const c = apis({ updates: [start("/start right")] });
  await priceWatch(late.env, at("2026-12-13T22:31:00Z"), c.fetch);
  assert.equal(c.calls.length, 0);
});

test("the bot's name is published for the Connect button, and nothing runs with no token and no list", async () => {
  const s = setup(null, null);
  await priceWatch(s.env, at("2026-12-13T21:00:00Z"), apis().fetch);
  assert.equal(s.state().bot, "sofix_prices_bot");
  const none = setup(null, null);
  const a = apis();
  await priceWatch({ ...none.env, TELEGRAM_TOKEN: "" }, at("2026-12-13T21:00:00Z"), a.fetch);
  assert.equal(a.calls.length, 0);
  assert.equal(none.kept.size, 0);
});

test("a card no longer watched leaves the state, and no log line carries the token", async () => {
  const s = setup({ watches: [watch()] }, { telegram, seen: { "gone.in": { now: 1, told: 1 } }, usual: { gone: { at: "x", in: 1, cla: 1 } } });
  const log = await priceWatch(s.env, at("2026-12-13T21:00:00Z"), async (url) => { throw new Error(`could not reach ${url}`); });
  assert.ok(log.length > 0);
  assert.ok(!log.join().includes("secret"));
  assert.deepEqual(Object.keys(s.state().seen), []);
  assert.deepEqual(Object.keys(s.state().usual), []);
});

test("a name with a < in it cannot break the message", async () => {
  const s = setup({ watches: [watch({ name: "A <b> & C" })] }, { telegram });
  const a = apis({ ins: eur(1000) });
  await priceWatch(s.env, at("2026-12-13T21:00:00Z"), a.fetch);
  assert.match(a.said()[0].body.caption, /^<b>A &lt;b&gt; &amp; C €10\.00<\/b>/);
});
