import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WatchOp } from "../lib/priceWatch";
import { MOCK, offline, resetBackend, smallText, sorare } from "./helpers";

// Price alerts (plans/price-alerts.md): the bell and panel of a player's page, and Prices' Watching side. Sorare, Telegram and the
// database are never reached: the two blocks come from the mock API, and the app's own routes are answered here.
const SLUG = "juan-marcos-foyth";
const people = sorare.market!.filter((p) => p.slug !== SLUG);
const at = "2026-12-13T12:00:00Z";
const watch = (i: number, limit: number, season: "in" | "cla" = "in") => ({ slug: people[i]!.slug, name: people[i]!.name, pic: people[i]!.pic, crest: null, season, limit, at });
const key = (i: number, season = "in") => `${people[i]!.slug}.${season}`;
const telegram = { code: "0".repeat(32), chat: 1, name: "x" };

const blocks = (request: APIRequestContext, list: unknown[], state: object = {}) =>
  request.post(`${MOCK}/__test/prices`, { data: { price_watch: { watches: list, connect: null }, price_watch_state: { bot: "sofix_test_bot", telegram, checkedAt: new Date().toISOString(), seen: {}, usual: {}, ...state } } });

/** Every change the page saves, newest last; `fail` answers the next ones with an error. */
async function saves(page: Page) {
  const ops: WatchOp[] = [];
  const server = { ops, fail: false, connected: false };
  await page.route("**/api/price-watch", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { success: true, data: { connected: server.connected } } });
    if (server.fail) return route.fulfill({ status: 502, json: { success: false, error: "Not saved. Try again." } });
    ops.push(route.request().postDataJSON() as WatchOp);
    return route.fulfill({ json: { success: true, data: { watches: [] } } });
  });
  return server;
}

/** 60 sales over 30 days between €4.00 and €6.95, the cheapest on sale €5.20 in-season and none classic. */
async function sales(page: Page) {
  const minute = Math.floor(Date.now() / 60_000);
  const sold = Array.from({ length: 60 }, (_, i) => [minute - (60 - i) * 700, 400 + ((i * 37) % 60) * 5]);
  const server = { fail: false };
  await page.route("**/api/price-watch/sales/**", (route) => (server.fail
    ? route.fulfill({ status: 502, json: { success: false } })
    : route.fulfill({ json: { success: true, data: { in: { now: 520, sales: sold }, cla: { now: null, sales: [] } } } })));
  return server;
}

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const serious = async (page: Page, within: string) =>
  (await new AxeBuilder({ page }).include(within).analyze()).violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`);
const shot = async (page: Page, name: string) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: true }); };

test.beforeEach(async ({ page, request }) => { await resetBackend(request); await offline(page); });

test("his page's bell opens the price panel: a price is set, moved, saved, moved again and stopped", async ({ page, request }) => {
  await blocks(request, []);
  const server = await saves(page);
  await sales(page);
  await page.goto(`/players/${SLUG}`);
  await page.getByRole("button", { name: "Set a price alert" }).click();
  const panel = page.getByRole("region", { name: "Price alert" });
  const price = panel.locator("output");
  await expect(price).toHaveText("€4.60"); // a tenth under the cheapest on sale
  await expect(panel.locator(".wp-dots i")).toHaveCount(60);
  await expect(panel.locator(".wp-fact")).toContainText("12 of 60 sold for less in 30 days");
  await expect(panel.locator(".wp-dots i.in")).toHaveCount(12);

  await panel.getByRole("button", { name: "Higher" }).click();
  await expect(price).toHaveText("€4.70");
  await panel.getByRole("button", { name: "Lower" }).click();
  await panel.getByRole("button", { name: "Lower" }).click();
  await expect(price).toHaveText("€4.50");
  await panel.getByRole("slider", { name: "Your price" }).press("ArrowUp");
  await expect(price).toHaveText("€4.60");
  // dragging the line: pressing higher on the chart asks for more
  const plot = (await panel.locator(".wp-plot").boundingBox())!;
  await page.mouse.move(plot.x + plot.width / 2, plot.y + plot.height * 0.75);
  await page.mouse.down();
  await page.mouse.move(plot.x + plot.width / 2, plot.y + 40, { steps: 6 });
  await page.mouse.up();
  expect(Number((await price.textContent())!.replace("€", ""))).toBeGreaterThan(5.2);
  await expect(panel.locator(".wp-now.hit")).toBeVisible();
  expect(server.ops).toEqual([]); // nothing is saved before he asks to be told

  await panel.getByRole("slider", { name: "Your price" }).fill("450");
  await panel.getByRole("button", { name: "Tell me on Telegram" }).click();
  await expect(panel.getByRole("button", { name: "Watching, tap to stop" })).toBeVisible();
  await expect.poll(() => server.ops.length).toBe(1);
  expect(server.ops[0]).toMatchObject({ op: "set", slug: SLUG, season: "in", limit: 450 });
  await expect(page.getByRole("button", { name: "Price alert below €4.50" })).toBeVisible();
  // a watched price saves itself once it rests: three presses, one save
  for (let i = 0; i < 3; i++) await panel.getByRole("button", { name: "Higher" }).click();
  await expect.poll(() => server.ops.length).toBe(2);
  expect(server.ops[1]).toMatchObject({ op: "set", limit: 480 });
  await page.waitForTimeout(500);
  expect(await smallText(page, 11)).toEqual([]);
  expect(await serious(page, ".pd-top, .wp")).toEqual([]);
  await shot(page, "alert-1440");

  // classic has its own price; none is on sale and none sold
  await panel.getByRole("button", { name: "Classic" }).click();
  await expect(panel.getByRole("button", { name: "Tell me on Telegram" })).toBeVisible();
  await expect(panel.locator(".wp-now")).toContainText("None");
  await expect(panel.locator(".wp-fact")).toContainText("No classic card sold in 30 days");
  await panel.getByRole("button", { name: "In-season" }).click();
  await panel.getByRole("button", { name: "Watching, tap to stop" }).click();
  await expect.poll(() => server.ops.at(-1)).toEqual({ op: "remove", slug: SLUG, season: "in", side: "below" });
  await expect(page.getByRole("button", { name: "Set a price alert" })).toBeVisible();
});

test("Price above is its own alert beside the price below", async ({ page, request }) => {
  await blocks(request, [{ ...watch(0, 450), slug: SLUG, name: "Foyth" }]);
  const server = await saves(page);
  await sales(page);
  await page.goto(`/players/${SLUG}?alert=1`);
  const panel = page.getByRole("region", { name: "Price alert" }), price = panel.locator("output");
  const way = panel.getByRole("group", { name: "When his price goes" });
  await expect(price).toHaveText("€4.50");
  await expect(way.getByRole("button", { name: "Price below" })).toHaveAttribute("aria-pressed", "true");
  await way.getByRole("button", { name: "Price above" }).click();
  await expect(price).toHaveText("€5.80"); // a tenth over the cheapest on sale
  await expect(panel.locator(".wp-fact")).toContainText(/\d+ of 60 sold for more in 30 days/);
  const shade = async () => ({ shade: (await panel.locator(".wp-shade").boundingBox())!, line: (await panel.locator(".wp-line").boundingBox())! });
  const above = await shade();
  expect(above.shade.y + above.shade.height).toBeLessThanOrEqual(above.line.y + 2); // the dots that count are over the line
  await panel.getByRole("button", { name: "Tell me on Telegram" }).click();
  await expect.poll(() => server.ops).toHaveLength(1);
  expect(server.ops[0]).toMatchObject({ op: "set", slug: SLUG, season: "in", side: "above", limit: 580 });
  await page.waitForTimeout(500);
  expect(await serious(page, ".pd-top, .wp")).toEqual([]);
  expect(await smallText(page, 11)).toEqual([]);
  await shot(page, "above-1440");
  await panel.getByRole("slider", { name: "Your price" }).fill("500");
  await expect(panel.locator(".wp-now.hit")).toBeVisible(); // €5.20 is above €5.00
  await way.getByRole("button", { name: "Price below" }).click();
  await expect(price).toHaveText("€4.50"); // untouched
  await expect(panel.locator(".wp-now.hit")).toHaveCount(0);
  await way.getByRole("button", { name: "Price above" }).click();
  await panel.getByRole("button", { name: "Watching, tap to stop" }).click();
  await expect.poll(() => server.ops.at(-1)).toEqual({ op: "remove", slug: SLUG, season: "in", side: "above" });
  await expect(page.getByRole("button", { name: "Price alert below €4.50" })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  expect(await fits(page)).toBe(true);
  expect(await smallText(page, 10)).toEqual([]);
  for (const b of await way.getByRole("button").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await shot(page, "above-390");
});

test("a watched card's name opens the alert it was picked for", async ({ page, request }) => {
  await blocks(request, [{ ...watch(0, 450), slug: SLUG, name: "Foyth" }, { ...watch(0, 900), slug: SLUG, name: "Foyth", side: "above" }]);
  await saves(page);
  await sales(page);
  await page.goto(`/prices?show=watching&card=${SLUG}.in.above`);
  const strip = page.getByRole("region", { name: "The card you picked" });
  await expect(strip).toContainText("tell me above");
  await strip.getByRole("link", { name: "Foyth" }).click();
  const panel = page.getByRole("region", { name: "Price alert" });
  await expect(panel.locator("output")).toHaveText("€9.00");
  await expect(panel.getByRole("button", { name: "Price above" })).toHaveAttribute("aria-pressed", "true");
});

test("his panel says when Sorare or the saving fails, and both can be tried again", async ({ page, request }) => {
  await blocks(request, []);
  const server = await saves(page);
  const sorareApi = await sales(page);
  sorareApi.fail = true;
  await page.goto(`/players/${SLUG}?alert=1`); // the way Watch a player opens it
  const panel = page.getByRole("region", { name: "Price alert" });
  await expect(panel.getByRole("alert")).toContainText("Sorare did not answer.");
  await expect(panel.getByRole("button", { name: "Tell me on Telegram" })).toBeDisabled();
  sorareApi.fail = false;
  await panel.getByRole("button", { name: "Try again" }).click();
  await expect(panel.locator("output")).toHaveText("€4.60");
  server.fail = true;
  await panel.getByRole("button", { name: "Tell me on Telegram" }).click();
  await expect(panel.getByRole("alert")).toContainText("Not saved.");
  server.fail = false;
  await panel.getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => server.ops.length).toBe(1);
  await expect(panel.getByRole("alert")).toHaveCount(0);
});

test("on a computer Connect shows a QR code for the phone, opens nothing, and turns on when Start is pressed there", async ({ page, request, context }) => {
  await blocks(request, [], { telegram: null });
  const server = await saves(page);
  await sales(page);
  await page.goto(`/players/${SLUG}`);
  await page.getByRole("button", { name: "Connect Telegram for price alerts" }).click();
  const panel = page.getByRole("region", { name: "Price alert" }), code = panel.getByRole("img", { name: "QR code" });
  await expect(code).toBeVisible();
  const url = (await panel.getByRole("link", { name: "Open on this computer" }).getAttribute("href"))!;
  expect(url).toMatch(/^https:\/\/t\.me\/sofix_test_bot\?start=[a-f0-9]{32}$/);
  expect(server.ops).toEqual([{ op: "connect", code: url.split("=")[1] }]);
  expect(context.pages()).toHaveLength(1);
  await shot(page, "connect-1440");
  server.connected = true;
  await page.bringToFront();
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(code).toHaveCount(0);
});

test("a code that could not be saved is never shown, and can be asked for again", async ({ page, request }) => {
  await blocks(request, [watch(0, 500)], { telegram: null });
  const server = await saves(page);
  server.fail = true;
  await page.goto("/prices?show=watching");
  const connect = page.getByRole("region", { name: "Telegram" });
  await connect.getByRole("button", { name: "Connect Telegram" }).click();
  await expect(connect.getByRole("status")).toHaveText("Not saved. Try again.");
  await expect(connect.getByRole("img")).toHaveCount(0);
  server.fail = false;
  await connect.getByRole("button", { name: "Connect Telegram" }).click();
  await expect(connect.getByRole("img", { name: "QR code" })).toBeVisible();
  expect(await serious(page, ".wa-conn")).toEqual([]);
  await page.waitForTimeout(500);
  await shot(page, "connect-watching-1440");
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  expect(await fits(page)).toBe(true);
  await shot(page, "connect-watching-390-dark");
});

test("the price panel fits a phone", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await blocks(request, [{ ...watch(0, 560), slug: SLUG, name: "Foyth" }], { seen: { [`${SLUG}.in`]: { now: 520, card: "foyth-2026-limited-1", pic: null } } });
  await saves(page);
  await sales(page);
  await page.goto(`/players/${SLUG}`);
  await page.getByRole("button", { name: "Price alert below €5.60, reached" }).click();
  await expect(page.locator(".wp-dots i")).toHaveCount(60);
  await page.waitForTimeout(600);
  expect(await smallText(page, 10)).toEqual([]);
  expect(await fits(page)).toBe(true);
  for (const box of await Promise.all((await page.locator(".pd-bell, .wp-step, .wp-go").all()).map((b) => b.boundingBox()))) expect(box!.height).toBeGreaterThanOrEqual(44);
  await shot(page, "alert-390");
});

test.describe("with a finger", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test("Connect opens the bot's chat itself, with no QR code", async ({ page, request, context }) => {
    await blocks(request, [], { telegram: null });
    const server = await saves(page);
    await context.route("https://t.me/**", (route) => route.fulfill({ body: "telegram" }));
    await page.goto("/prices?show=watching");
    const chat = context.waitForEvent("page");
    await page.getByRole("button", { name: "Connect Telegram" }).click();
    const url = (await chat).url();
    await expect.poll(() => server.ops).toEqual([{ op: "connect", code: url.split("=")[1] }]);
    await expect(page.getByRole("region", { name: "Telegram" })).toContainText("Press Start in Telegram.");
    await expect(page.getByRole("img", { name: "QR code" })).toHaveCount(0);
    await shot(page, "connect-390");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390); // a phone widens innerWidth to what overflows
  });
  test("the line itself drags, and a scroll over the chart leaves the price alone", async ({ page, request }) => {
    await blocks(request, []);
    await saves(page);
    await sales(page);
    await page.goto(`/players/${SLUG}?alert=1`);
    const price = page.locator(".wp output"), line = page.locator(".wp-line");
    await expect(price).toHaveText("€4.60");
    await page.locator(".wp-plot").evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(600);
    const touch = await page.context().newCDPSession(page);
    const swipe = async (from: number, to: number) => {
      const x = 180, point = (y: number) => [{ x, y }];
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(from) });
      for (let i = 1; i <= 8; i++) await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: point(from + ((to - from) * i) / 8) });
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    const at = (await line.boundingBox())!.y, still = await page.evaluate(() => scrollY);
    await swipe(at, at - 70);
    await expect.poll(async () => Number((await price.textContent())!.replace("€", ""))).toBeGreaterThan(4.7);
    expect(await page.evaluate(() => scrollY)).toBe(still);
    const moved = (await price.textContent())!, plot = (await page.locator(".wp-plot").boundingBox())!;
    await swipe(plot.y + plot.height - 10, plot.y + plot.height - 130);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(still);
    await expect(price).toHaveText(moved);
  });
});

const PRICES = [[560, 520], [300, 290], [400, 410], [250, 300], [900, 1100], [150, 210], [1200, 1900], [5000, 5600], [80, 90], [700, null], [220, 260], [330, 480], [640, 650], [100, undefined]] as const;
const ABOVE = [1, 7]; // one waits under its price, one is over it
const fourteen = PRICES.map(([limit], i) => ({ ...watch(i, limit, i === 3 ? "cla" : "in"), ...(ABOVE.includes(i) ? { side: "above" } : {}) }));
const seen = Object.fromEntries(PRICES.flatMap(([, now], i) => (now === undefined ? [] : [[key(i, i === 3 ? "cla" : "in") + (ABOVE.includes(i) ? ".above" : ""), { now, card: now === null ? null : `card-${i}-2026-limited-7`, pic: null }]])));

test("Watching stands every card above or under its price, and the picked one can be moved, stopped and brought back", async ({ page, request }) => {
  await blocks(request, fourteen, { seen, usual: { [people[2]!.slug]: { in: 455, cla: null } } });
  const server = await saves(page);
  await page.goto("/prices");
  await page.getByRole("navigation", { name: "Prices shown" }).getByRole("link", { name: "Watching" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("2 of 14 hit your price");
  await expect(page.getByText("Telegram on")).toBeVisible();
  const cards = page.locator(".wa-i");
  await expect(cards).toHaveCount(12);
  // under the price hangs below the line, over it stands above
  const line = async (li: ReturnType<Page["locator"]>) => { const pill = (await li.locator(".wa-pill").boundingBox())!, art = (await li.locator(".wa-pic").boundingBox())!; return art.y + art.height / 2 - (pill.y + pill.height / 2); };
  await page.waitForTimeout(1200);
  for (const li of await cards.all()) {
    const under = (await li.getAttribute("class"))!.includes("under");
    expect(await line(li) > 0).toBe(under);
  }
  // green is the price reached the way he asked: one fell below, one rose above, and one under its "above" price still waits
  await expect(page.locator(".wa-i.hit")).toHaveCount(2);
  const of = (i: number) => cards.filter({ hasText: people[i]!.name });
  await expect(of(1)).toHaveClass("wa-i under");
  await expect(of(7)).toHaveClass("wa-i over hit");
  await expect(of(7).locator(".wa-pill")).toContainText("tell me above ↑€50");
  const arrows = (await page.getByRole("navigation", { name: "Watched cards" }).boundingBox())!;
  for (const name of await page.locator(".wa-i.under .wa-name").all()) { const b = (await name.boundingBox())!; expect(b.y + b.height).toBeLessThanOrEqual(arrows.y); }
  expect(await smallText(page, 11)).toEqual([]);
  expect(await serious(page, ".wa")).toEqual([]);
  await shot(page, "watching-1440");

  const strip = page.getByRole("region", { name: "The card you picked" });
  const third = people[2]!; // €4.10 on sale, €4.00 asked
  await page.getByRole("button", { name: new RegExp(third.name) }).click();
  await expect(strip).toContainText("€4.10");
  await expect(strip).toContainText("€4.55");
  await expect(strip.getByRole("link", { name: "Open on Sorare" })).toHaveAttribute("href", "https://sorare.com/football/cards/card-2-2026-limited-7");
  const order = await cards.locator(".wa-name").allInnerTexts();
  await strip.getByRole("button", { name: "Higher" }).click();
  await strip.getByRole("button", { name: "Higher" }).click();
  await expect(strip.locator("output")).toHaveText("€4.20");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("3 of 14 hit your price");
  expect(await cards.locator(".wa-name").allInnerTexts()).toEqual(order); // the card never jumps away under the finger
  await expect.poll(() => server.ops).toHaveLength(1);
  expect(server.ops[0]).toMatchObject({ op: "set", slug: third.slug, limit: 420 });

  await strip.getByRole("button", { name: `Stop watching ${third.name}` }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("2 of 13 hit your price");
  await expect.poll(() => server.ops.at(-1)).toEqual({ op: "remove", slug: third.slug, season: "in", side: "below" });
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("3 of 14 hit your price");
  await expect(strip).toContainText(third.name);
  await expect.poll(() => server.ops.at(-1)).toMatchObject({ op: "set", slug: third.slug, limit: 420 });

  await page.getByRole("button", { name: "Next page" }).click();
  await expect(cards).toHaveCount(2);
  await expect(page.getByText("None on sale").first()).toBeVisible();
  await expect(page.getByText("Not read yet").first()).toBeVisible();
});

test("the message's link opens on its card, and a late check says so", async ({ page, request }) => {
  await blocks(request, fourteen, { seen, checkedAt: new Date(Date.now() - 40 * 60_000).toISOString() });
  await page.goto(`/prices?show=watching&card=${key(9)}`); // none on sale: on the second page
  await expect(page.getByRole("region", { name: "The card you picked" })).toContainText(people[9]!.name);
  await expect(page.locator(".wa-sub")).toContainText("last checked");
  await page.getByRole("button", { name: "Watch a player" }).click();
  await page.getByRole("combobox", { name: "Player name" }).fill("raphin");
  await page.getByRole("option", { name: /Raphinha/ }).click();
  await expect(page).toHaveURL(/\/players\/raphael-dias-belloli\?.*alert=1/);
  await expect(page.getByRole("region", { name: "Price alert" })).toBeVisible();
});

test("nothing watched yet offers the search and Telegram", async ({ page, request }) => {
  await blocks(request, [], { telegram: null });
  await page.goto("/prices?show=watching");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Nothing watched yet");
  await expect(page.getByRole("button", { name: "Connect Telegram" })).toBeVisible();
  expect(await serious(page, ".wa")).toEqual([]);
  await page.getByLabel("Watch a player").fill("pedri");
  await expect(page.getByRole("option", { name: /Pedri/ }).first()).toBeVisible();
  await shot(page, "watching-empty-1440");
  await blocks(request, [], { telegram: null, bot: null });
  await page.reload();
  await expect(page.getByRole("region", { name: "Telegram" })).toContainText("Telegram has no bot yet");
});

test("Watching fits a phone, light and dark", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await blocks(request, fourteen, { seen, telegram: null });
  await page.goto("/prices?show=watching");
  await expect(page.locator(".wa-i")).toHaveCount(12);
  await page.waitForTimeout(1200);
  expect(await smallText(page, 10)).toEqual([]);
  expect(await fits(page)).toBe(true);
  // under the price stands left of the line, the rest right of it; no name runs under its price
  const row = async (li: ReturnType<Page["locator"]>) => ({ art: (await li.locator(".wa-pic").boundingBox())!, pill: (await li.locator(".wa-pill").boundingBox())!, name: (await li.locator(".wa-name").boundingBox())!, under: (await li.getAttribute("class"))!.includes("under") });
  const left = (await page.locator(".wa-fig").boundingBox())!.x + 75;
  for (const li of await page.locator(".wa-i").all()) {
    const { art, pill, name, under } = await row(li);
    expect(art.x < left).toBe(under);
    expect(name.x + name.width).toBeLessThanOrEqual(pill.x + 1);
    expect(name.x).toBeGreaterThanOrEqual(art.x + art.width);
  }
  const who = (await page.locator(".wa-sel-who").boundingBox())!, figure = (await page.locator(".wa-sel-n").first().boundingBox())!;
  expect(figure.y).toBeGreaterThanOrEqual(who.y + who.height); // the name has the strip's first line
  await shot(page, "watching-390");
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  expect(await serious(page, ".wa")).toEqual([]);
  await shot(page, "watching-390-dark");
});
