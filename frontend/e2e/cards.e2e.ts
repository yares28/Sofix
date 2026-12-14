import { expect, test } from "@playwright/test";
import { offline, resetBackend, smallText, sorare } from "./helpers";

// The Cards and Players pages draw what the Sorare job publishes (e2e/fixtures/sorare-response.json, served by the mock API, which makes
// three of the planned week's players cards of the collection and gives them a chance to start from one, two and three sources).

test.beforeEach(async ({ page, request }) => {
  await resetBackend(request);
  await offline(page);
});

const cards = sorare.collection!;
const tile = (index: number) => `#p-${cards[index]!.player}`;

test("compact Gallery cards retain each exact game's sources in details", async ({ page }) => {
  for (const [index, chance, sources] of [[0, 80, [80,70,54]], [1,70,[70,60]], [2,60,[60]]] as const) {
    await page.goto(`/cards#p-${cards[index]!.player}`);
    const card = page.locator(tile(index));
    await expect(card.getByLabel(`Start chance ${chance}%`, { exact: true })).toBeVisible();
    await expect(card.locator(".s5-hexrow, .s5-return, .nm")).toHaveCount(0);
    await card.locator(".s5-info-btn").click();
    const tip = page.getByRole("tooltip");
    for (const percent of sources) await expect(tip.getByRole("group", { name: "Chance to start" })).toContainText(`${percent}%`);
    await expect(tip.getByRole("group", { name: "Average score by window" })).toContainText("L5");
    await page.keyboard.press("Escape");
    await expect(tip).toHaveCount(0);
  }
  await page.goto(`/cards#p-${cards[10]!.player}`);
  await expect(page.locator(tile(10)).locator(".s5-next")).toHaveText("No game yet");
});

test("Gallery pages preserve every card, reload the selected page and reset with filters", async ({ page }) => {
  await page.goto("/cards");
  const seen: string[] = [];
  while (true) {
    await expect(page.locator(".s5-pc")).not.toHaveCount(0);
    expect(await page.locator(".s5-pc").count()).toBeLessThanOrEqual(12);
    seen.push(...await page.locator(".s5-pc").evaluateAll(cards => cards.map(c => c.getAttribute("data-card")!)));
    const next = page.getByRole("navigation", { name: "Gallery pages" }).getByRole("button", { name: "Next", exact: true });
    if (!await next.count() || !await next.isEnabled()) break;
    await next.click();
  }
  expect(seen.sort()).toEqual(cards.map(c => c.slug).sort());
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Gallery pages" }).getByRole("button", { name: "Next", exact: true })).toBeDisabled();
  await page.getByRole("searchbox", { name: "Find a player or club" }).fill(cards[0]!.name);
  await expect(page.locator(tile(0))).toBeVisible();
  await expect(page).not.toHaveURL(/page=/);
  await page.goto(`/cards#p-${cards.at(-1)!.player}`);
  await expect(page.locator(tile(cards.length - 1))).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("a dash under Projected says why, once on the page and on each card", async ({ page }) => {
  await page.goto("/players");

  const note = /^A dash: Sorare has not published its projection for his next game yet \(due \w{3} \d{2}:\d{2}, Madrid time\)\.$/;
  await expect(page.locator(".s5-dash")).toHaveText(note);
  const dash = page.locator(".s5-stat", { hasText: "Projected" }).filter({ hasText: "—" }).first();
  await expect(dash).toHaveAttribute("title", note);
});

test("Cards and Players keep every text at 11 px or more", async ({ page }) => {
  for (const route of ["/cards", "/players"]) {
    await page.goto(route);
    await page.waitForTimeout(600); // past the tiles' entrance
    expect(await smallText(page, 11), route).toEqual([]);
  }
});

test("with reduced motion the cards and search results still show (their rise is only a fade in, never the resting state)", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [path, item] of [["/cards", ".s5-pc"], ["/players", ".s5-res"]] as const) {
    await page.goto(path);
    await expect(page.locator(item).first()).toBeVisible();
    expect(await page.locator(item).first().evaluate((el) => getComputedStyle(el).opacity), path).toBe("1");
  }
});

test("every player card grows on hover: the Recap, the Gallery, Players, Play and Lineups", async ({ page }) => {
  for (const [path, card] of [["/", ".rx-fc.on .rx-art"], ["/cards", ".s5-pc .art"], ["/players", ".s5-res .art"], ["/play", ".pl-lu .rc-art"], ["/lineups?m=22502", ".lu-face"]] as const) {
    await page.goto(path);
    const art = page.locator(card).first();
    await art.scrollIntoViewIfNeeded();
    await art.hover({ force: path.startsWith("/lineups") }); // on Lineups a link covers the card: hovering it is hovering the card
    // a transform, or the Recap hand's `scale` property
    await expect.poll(() => art.evaluate((el) => Math.max(new DOMMatrix(getComputedStyle(el).transform).a, Number.parseFloat(getComputedStyle(el).scale) || 1)), { message: path }).toBeGreaterThan(1.1);
  }
});

test("a Gallery card opens the player's page", async ({ page }) => {
  await page.goto("/cards");
  const first = page.locator(".s5-pc a.art").first();
  const href = (await first.getAttribute("href"))!;
  expect(href).toMatch(/^\/players\/[a-z0-9-]+$/);
  await first.click();
  await expect(page).toHaveURL(new RegExp(`${href}$`), { timeout: 30_000 });
});

test("Players switches between the best and the best value for the money", async ({ page }) => {
  await page.goto("/players");
  const order = page.getByRole("group", { name: "Order" });
  await expect(order.getByRole("button", { name: "Best", exact: true })).toHaveAttribute("aria-pressed", "true");
  await order.getByRole("button", { name: "Best value" }).click();
  await expect(order.getByRole("button", { name: "Best value" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".s5-res .s5-gain").first()).toContainText(/a €10$/);
});

test("every LaLiga player has a start chance and an xScore, not only yours, priced or not", async ({ page }) => {
  await page.goto("/players");
  const search = page.getByRole("searchbox").or(page.getByRole("textbox")).first();

  await search.fill("Raphinha");
  const raphinha = page.locator(".s5-res", { hasText: "Raphinha" });
  await expect(raphinha.locator(".s5-stat", { hasText: "Starts" })).toContainText("85%");
  await expect(raphinha.locator(".s5-stat", { hasText: "xScore" }).locator("b:visible")).toHaveText("64"); // v3, the default since 24 Nov 2026

  await search.fill("Unpriced");
  const kid = page.locator(".s5-res", { hasText: "Unpriced Kid" });
  await expect(kid.locator(".s5-stat", { hasText: "Starts" })).toContainText("4%");
  await expect(kid.locator(".s5-stat", { hasText: "Lowest price" }).locator("b")).toHaveText("—");

  await page.goto("/players/unpriced-kid");
  const hero = page.locator(".pd-hero");
  await expect(hero).toContainText(/v\s*Sevilla/);
  await expect(hero).toContainText(/xS\s*if he plays/); // no conditional starting score was published for this player
  await expect(hero.locator(".pd-s")).toHaveText("4%");
});

test("the xS switch top right shows every card in the picked version, keeps it after a reload, and goes back to v3, the default", async ({ page }) => {
  await page.goto("/players");
  await page.getByRole("searchbox").or(page.getByRole("textbox")).first().fill("Raphinha");
  const xs = page.locator(".s5-res", { hasText: "Raphinha" }).locator(".s5-stat", { hasText: "xScore" }).locator("b:visible");
  await expect(xs).toHaveText("64"); // v3, the default since 24 Nov 2026: v0's normal score for a starter
  const pick = async (version: string) => {
    await page.locator(".xs-switch-btn").click();
    await page.getByRole("radio", { name: new RegExp(`Sofix ${version}`) }).click();
  };
  await pick("v2");
  await expect(page.locator("html")).toHaveAttribute("data-xs", "v2");
  await expect(xs).toHaveText("61"); // his most likely score if he starts, the likelier role
  await page.reload(); // kept in this browser, set before the first paint
  await page.getByRole("searchbox").or(page.getByRole("textbox")).first().fill("Raphinha");
  await expect(xs).toHaveText("61");
  await expect(page.locator(".xs-switch-btn")).toHaveAccessibleName("xS version: v2");
  await pick("v0");
  await expect(xs).toHaveText("72"); // the old formula: 0.85 × 80 + 0.08 × 45
  await pick("v1");
  await expect(page.locator("html")).toHaveAttribute("data-xs", "v1");
  await expect(xs).toHaveText("67"); // his expected points
  await pick("v3");
  await expect(page.locator("html")).not.toHaveAttribute("data-xs", /./);
  await expect(xs).toHaveText("64"); // v0's normal score, the job's v3 for a starter
});

test("Stats ranks LaLiga players per 90: the first five on a staircase, 1st on the left, the next five as big cards, then a wall", async ({ page }) => {
  await page.goto("/stats?stat=goals");
  await expect(page.getByRole("link", { name: "Stats", exact: true })).toBeVisible();
  const podium = page.locator(".sx-podium li");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Most Goals per 90");
  await expect(podium).toHaveCount(5);
  await expect(podium.first()).toHaveAttribute("data-rank", "1");
  await expect(podium.first().locator(".sx-name")).toHaveText("Raphinha");
  await expect(podium.first().locator(".sx-value")).toHaveText(/^\d\.\d\d$/);
  // 1st stands left of 2nd, on the taller step
  const [one, two] = [await podium.nth(0).locator(".sx-plinth").boundingBox(), await podium.nth(1).locator(".sx-plinth").boundingBox()];
  expect(one!.x).toBeLessThan(two!.x);
  expect(one!.height).toBeGreaterThan(two!.height);
  await expect(page.locator(".sx-close li")).toHaveCount(5);
  await expect(page.locator(".sx-close li").first().locator(".sx-rank")).toHaveText("6");
  await expect(page.locator(".sx-list li").first().locator(".sx-rank")).toHaveText("11");
  expect(await page.locator(".sx-tile").count()).toBeLessThanOrEqual(45);
  await expect(page.locator(".sx-field")).toContainText(/^\d+ players, average \d+\.\d+/);

  // the stat word opens a palette of every stat; typing narrows it
  await page.getByRole("button", { name: "Goals", exact: true }).click();
  const palette = page.getByRole("dialog", { name: "Choose a stat" });
  await palette.getByRole("searchbox", { name: "Find a stat" }).fill("accurate p");
  await palette.getByRole("button", { name: "Accurate passes", exact: true }).click();
  await expect(palette).toBeHidden();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Most Accurate passes per 90");
  await expect(podium.first().locator(".sx-name")).toHaveText("Pau Cubarsí");
  await page.getByRole("button", { name: "Next stat" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Most Accurate long balls per 90");

  const leader = podium.first().locator(".sx-value");
  await expect(leader).toHaveText(/^\d/);
  await expect(async () => {
    // the leader's number counts up, so wait for it to settle before reading the order
    const values = (await page.locator(".sx-podium .sx-value, .sx-tile .sx-value").allInnerTexts()).map(Number);
    expect(values).toEqual([...values].sort((a, b) => b - a));
  }).toPass();
  await page.getByLabel("Fewest minutes").selectOption({ label: "1,800+ minutes" });
  await expect(page).toHaveURL(/mins=1800/);

  // the sentence's "among" word narrows the ranking to one position
  await page.goto("/stats?stat=goals");
  await page.getByLabel("Who is ranked").selectOption("DEF");
  await expect(page).toHaveURL(/pos=DEF/);
  await expect(podium.first().locator(".sx-name")).not.toHaveText("Raphinha");

  await podium.first().getByRole("link").first().click();
  await expect(page).toHaveURL(/\/players\/[a-z0-9-]+$/, { timeout: 30_000 });
});

test("Stats opens on points per 90, and per € and the decisive share say what they count", async ({ page }) => {
  await page.goto("/stats");
  const podium = page.locator(".sx-podium li");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Most All-around points per 90");
  await expect(podium).toHaveCount(5);
  await expect(podium.first().locator(".sx-unit")).toHaveText("per 90");
  await expect(podium.first().locator(".sx-who small")).toHaveText(/^\d+ starts · (\d+ off the bench|[\d,]+ min)$/);
  await expect(async () => {
    const values = (await page.locator(".sx-podium .sx-value").allInnerTexts()).map(Number);
    expect(values.every((v) => /^-?\d+\.\d$/.test(String(v.toFixed(1))))).toBe(true);
    expect(values).toEqual([...values].sort((a, b) => b - a));
  }).toPass();

  await page.getByRole("button", { name: "All-around points", exact: true }).click();
  const palette = page.getByRole("dialog", { name: "Choose a stat" });
  await expect(palette.getByRole("group", { name: "Points" }).getByRole("button")).toHaveText(["All-around points per 90", "Score per 90", "All-around per 90 per €", "Share from decisive actions"]);
  await palette.getByRole("button", { name: "All-around per 90 per €" }).click();
  await expect(page).toHaveURL(/stat=aa90eur/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Most All-around points per 90, per €");
  await expect(page.locator(".sx-field")).toContainText(/players with a price, average \d+\.\d\d/);
  await expect(podium.first().locator(".sx-price")).toHaveText(/^€\d+\.\d\d$/);

  await page.goto("/stats?stat=decShare");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Most of his score from Decisive actions");
  await expect(podium.first().locator(".sx-value")).toHaveText(/^-?\d+%$/);
  await expect(podium.first().getByRole("img", { name: /of his score from decisive actions$/ })).toBeVisible();
});

test("Stats keeps the text floor and fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/stats");
  await expect(page.locator(".sx-podium li")).toHaveCount(5);
  expect(await smallText(page, 10)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("Stats counts minutes off the bench: a substitute who does the most is first, and the list can be his starts or his spells alone", async ({ page }) => {
  await page.goto("/stats?stat=duel_won");
  const podium = page.locator(".sx-podium li");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Most Duels won per 90");
  await expect(page.getByLabel("Fewest minutes").locator("option:checked")).toHaveText("450+ minutes");
  await expect(podium.first().locator(".sx-who small")).toHaveText(/^[34] starts · 26 off the bench$/);
  const name = (await podium.first().locator(".sx-name").innerText()).trim();

  await page.getByLabel("Which minutes count").selectOption("start"); // three or four starts are not 450 minutes
  await expect(page).toHaveURL(/from=start/);
  await expect(podium.first().locator(".sx-who small")).toHaveText(/^\d+ starts · [\d,]+ min$/);
  await expect(podium.first().locator(".sx-name")).not.toHaveText(name);

  await page.getByLabel("Which minutes count").selectOption("bench");
  await expect(page.getByLabel("Fewest minutes").locator("option")).toHaveText(["200+ minutes", "400+ minutes", "600+ minutes"]);
  await expect(podium.first().locator(".sx-name")).toHaveText(name);
  await expect(podium.first().locator(".sx-who small")).toHaveText("26 off the bench · 520 min");

  // the score per 90 is judged on starts alone, whatever was chosen, and the choice comes back with the next stat
  await page.goto("/stats?stat=score90&from=bench");
  await expect(page.getByLabel("Which minutes count")).toHaveCount(0);
  await expect(page.locator(".sx-sub")).toContainText("as a starter");
  await page.getByRole("button", { name: "Previous stat" }).click();
  await expect(page.getByLabel("Which minutes count")).toHaveValue("bench");
});

test("Stats keeps the chosen stat and minutes in the address", async ({ page }) => {
  await page.goto("/stats?stat=accurate_pass&mins=1800");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Most Accurate passes per 90");
  await expect(page.getByLabel("Fewest minutes").locator("option:checked")).toHaveText("1,800+ minutes");
  await page.getByRole("button", { name: "Previous stat" }).click();
  await expect(page).toHaveURL(/stat=assist_penalty_won&mins=1800$/);
});

test("Prices says how far the gallery is up or down, stands each bought card on what it cost, and keeps the cards not bought apart", async ({ page }) => {
  // the mock API prices the recorded collection: every fifth card not bought (e2e/mock-api.mjs)
  const notBought = cards.filter((_, i) => i % 5 === 4).length;
  await page.goto("/prices");
  await expect(page.getByRole("link", { name: "Prices", exact: true })).toHaveAttribute("aria-current", "page");
  // the headline counts up to the whole gallery's gain or loss on what was paid
  const signed = (texts: string[]) => texts.map((t) => Number(t.replace(/\s|up|down/g, "").replace(/^−/, "-").replace(/[+€]/g, "")));
  const total = signed(await page.locator(".px-wall").first().locator(".px-badge").allInnerTexts()).reduce((a, b) => a + b, 0);
  await expect(async () => {
    expect(Math.abs(signed([await page.locator(".px-total").innerText()])[0]! - total)).toBeLessThan(0.1);
  }).toPass();
  await expect(page.locator(".px-total")).toHaveText(total > 0 ? /^up \+€\d+\.\d\d$/ : /^down −€\d+\.\d\d$/);
  await expect(page.locator(".px-tide li")).toHaveCount(cards.length - notBought);
  // a gain stands above the line, a loss hangs below it
  const up = page.locator(".px-tide li.up").first();
  const down = page.locator(".px-tide li.down").first();
  const line = (await page.locator(".px-tide ol").boundingBox())!;
  expect((await up.locator(".px-bar").boundingBox())!.y).toBeLessThan(line.y + line.height / 2);
  expect((await down.locator(".px-bar").boundingBox())!.y).toBeGreaterThanOrEqual(line.y + line.height / 2 - 2);
  // the wall follows the chosen order
  const badges = () => page.locator(".px-wall").first().locator(".px-badge").allInnerTexts();
  const euros = (texts: string[]) => texts.map((t) => Number(t.replace("\u2212", "-").replace(/[+€]/g, "")));
  expect(euros(await badges())).toEqual([...euros(await badges())].sort((a, b) => b - a));
  await page.getByLabel("Order").selectOption("loss");
  expect(euros(await badges())[0]).toBeLessThan(0);
  await expect(page.getByRole("heading", { name: /Not bought/ })).toBeVisible();
  await expect(page.locator(".px-wall").nth(1).locator(".px-tile")).toHaveCount(notBought);
  // the season switch (owner, 17 Nov 2026: "how much I spent on in-season cards, not three years of them"): every figure follows it
  const season = page.getByRole("group", { name: "Season" });
  await expect(season.getByRole("button", { name: "Any season" })).toHaveAttribute("aria-pressed", "true");
  await season.getByRole("button", { name: "In season" }).click();
  const inSeason = cards.filter((c, i) => i % 5 !== 4 && c.inSeason).length;
  expect(inSeason).toBeGreaterThan(0);
  expect(inSeason).toBeLessThan(cards.length - notBought);
  await expect(page.locator(".px-tide li")).toHaveCount(inSeason);
  await expect(page.locator(".px-hero h1")).toContainText("Your in-season cards are");
  await expect(page.locator(".px-sub")).toContainText(`for ${inSeason} cards`);
  await season.getByRole("button", { name: "Classic" }).click();
  await expect(page.locator(".px-tide li")).toHaveCount(cards.length - notBought - inSeason);
  // the choice is remembered for the next visit
  await page.reload();
  await expect(page.getByRole("group", { name: "Season" }).getByRole("button", { name: "Classic" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("group", { name: "Season" }).getByRole("button", { name: "Any season" }).click();
  await page.waitForTimeout(900);
  expect(await smallText(page, 11)).toEqual([]);
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/prices-1440.png`, fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/prices");
  await page.waitForTimeout(900);
  expect(await smallText(page, 10)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/prices-390.png`, fullPage: true });
});
