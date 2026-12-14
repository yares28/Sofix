import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { MOCK, resetBackend, servedGrid, smallText } from "./helpers";
import type { Sorare } from "../lib/play";
import { seasonWeeks } from "../lib/weeks";

// The first planned player of the recording carries the picture of his game and a recorded daily stat sheet.
const SLUG = "juan-marcos-foyth";

test.describe("one player's page", () => {
  test.beforeEach(async ({ request }) => { await resetBackend(request); });
  test("restores the selected GW for owned players and player search after the optimizer moves on", async ({ page, request }) => {
    const served = (await (await request.get(`${MOCK}/api/sorare`)).json()).data as Sorare;
    const selected = seasonWeeks(await servedGrid(request), served, new Date()).find(week => week.gw && !week.kept && !served.weeks.some(plan => plan.gameweek.id === week.gw))!;
    expect(selected).toBeTruthy();
    const frozen = structuredClone(served.weeks.find(week => week.playing.players.some(player => player.player === SLUG))!);
    frozen.gameweek = { ...frozen.gameweek, ...served.timeline.find(week => week.id === selected.gw)! };
    const player = frozen.playing.players.find(player => player.player === SLUG)!;
    player.start = 37;
    player.x = 29.6;
    frozen.playing.players = [player];
    const market = served.market!.find(row => row.slug === "raphael-dias-belloli")!;
    const record = { gameweek: frozen.gameweek, players: { [market.slug]: { mu: 50, pPlay: 0.8, pStart: 0.7,
      games: [{ kickoff: frozen.gameweek.start, home: "FC Barcelona", away: "Getafe", competition: "laliga-es", sofix: 55 }] } } };
    await request.post(`${MOCK}/__test/my-weeks`, { data: { livePlan: frozen, chanceRecord: record } });
    await page.goto(`/players/${SLUG}?w=${selected.id}`);
    await expect(page.locator(".pd-x")).toHaveText("37");
    await page.goto(`/players?w=${selected.id}`);
    await page.getByRole("searchbox").fill(market.name);
    const row = page.getByRole("article").filter({ has: page.getByRole("link", { name: market.name, exact: true }) });
    await expect(row.locator(".s5-stat").filter({ hasText: "xScore" }).locator("b")).toHaveText("40");
    await row.getByRole("link", { name: market.name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`\\?w=${selected.id}$`));
    await expect(page.locator(".pd-x")).toHaveText("55");
  });
  test("shows the picture of his game, the stat sheet with its picker, how he compares and his last starts", async ({ page }) => {
    await page.goto(`/players/${SLUG}`);
    const root = page.getByTestId("player-page");
    await expect(root).toBeVisible();
    await expect(root.locator(".pd-x")).toHaveText("52");
    await expect(root.locator(".pd-bars i")).toHaveCount(40);
    await expect(root.locator(".pd-range")).toContainText("Lands between 41 and 80, 8 times in 10");

    // The stat sheet opens on the next game when the game is priced, and one press moves it: one window at a time, never three side by side.
    const picker = root.getByRole("group", { name: "Which games" });
    await expect(picker.getByRole("button", { name: "Last 10" })).toBeVisible();
    await expect(picker.getByRole("button", { name: "Saved starts" })).toBeVisible();
    await picker.getByRole("button", { name: "Last 10" }).click();
    await expect(picker.getByRole("button", { name: "Last 10" })).toHaveAttribute("aria-pressed", "true");
    await expect(root.locator(".pd-row").first()).toBeVisible();
    await expect(root.locator(".pd-tot")).toContainText("All-around points");

    // His four saved games and his next three stand in one chart; where he ranks, LaLiga first, one press widens it to every league.
    await expect(root.getByTestId("games-chart").locator(".gc-col")).toHaveCount(7);
    const scope = root.getByRole("group", { name: "Ranked among" });
    const laliga = scope.getByRole("button", { name: /LaLiga/ });
    const all = scope.getByRole("button", { name: /All leagues/ });
    await expect(laliga).toHaveAttribute("aria-pressed", "true");
    const among = async () => (await root.locator(".pd-rk b").first().getAttribute("aria-label"))!.replace(/^\d+\w+ of /, "");
    const fewer = Number(await among());
    await all.click();
    await expect(all).toHaveAttribute("aria-pressed", "true");
    expect(Number(await among())).toBeGreaterThan(fewer);
    await expect(root.locator(".pd-rank-cols > div")).toHaveCount(3);
    await expect(root.locator(".pd-season")).toContainText("starts");
  });

  test("shows his roles, his cards' positions and the best card to buy", async ({ page }) => {
    await page.goto(`/players/${SLUG}`);
    await expect(page.locator(".pd-specs .pd-role")).toHaveText("RB");
    const roles = page.getByRole("region", { name: "Roles" });
    await expect(roles.getByRole("img", { name: /Right-back, 12 starts, [0-9.]+ a 90.*; Centre-back, 3 starts/ })).toBeVisible();
    const cards = page.getByRole("region", { name: "Card position" });
    await expect(cards).toContainText("Defender");
    await expect(cards).toContainText("Midfielder");
    const buy = page.getByRole("region", { name: "Best card to buy" });
    await expect(buy.locator(".pd-buy-row--best")).toContainText("Midfielder");
    await expect(buy.locator(".pd-buy-row--best")).toContainText("15.6");
    await expect(buy.locator(".pd-best")).toHaveText("Best buy");
    // the lowest price on the market, and an estimate only where no card is listed (owner, 12 Dec 2026)
    await expect(buy).toContainText("Limited · lowest price");
    await expect(page.locator(".pd-eur").first()).toHaveText("€12.50lowest in-season");
    await expect(page.locator(".pd-eur").nth(1)).toHaveText("€3.20classic, est.");
  });

  test("shows saved games, source misses and absence spells without inventing missing results", async ({ page }) => {
    await page.goto(`/players/${SLUG}`);
    // The season's totals sit in the strip under his ranks; the saved games below list each one.
    const strip = page.locator(".pd-season");
    await expect(strip).toContainText("one away from a ban");
    await expect(strip).toContainText("mean miss, Sofix v Sorare");
    // One column a saved game; the latest with a score is open at first, and a press, the arrow keys, Home and End open another.
    const chart = page.getByTestId("games-chart");
    const columns = chart.locator(".gc-col");
    const readout = chart.getByTestId("game-readout");
    await expect(columns).toHaveCount(7);
    await expect(chart.locator('.gc-col[aria-pressed="true"]')).toHaveAttribute("aria-label", /, scored \d+/);
    for (const [i, said] of ["did not play", "came on", "started", "result not read"].entries()) {
      await columns.nth(i).click();
      await expect(columns.nth(i)).toHaveAttribute("aria-pressed", "true");
      await expect(readout).toContainText(said);
      await expect(readout).toContainText("v Real Betis");
    }
    await page.keyboard.press("ArrowLeft");
    await expect(columns.nth(2)).toBeFocused();
    await expect(readout).toContainText("started");
    await page.keyboard.press("Home");
    await expect(readout).toContainText("did not play");
    await page.keyboard.press("End");
    await expect(columns.last()).toBeFocused();
    await expect(readout).toContainText("8 times in 10");
    const injuries = page.getByRole("region", { name: "Injuries and suspensions" });
    await expect(injuries).toContainText("Returned by");
    await expect(injuries).toContainText("Still reported");
    await expect(injuries.getByRole("link", { name: "Futbol Fantasy" })).toHaveCount(2);
    await expect(injuries.getByRole("link", { name: "Futbol Fantasy" }).first()).toHaveAttribute("href", "https://www.futbolfantasy.com/jugadores/juan-foyth");
  });

  test("gives Sofix's verdict with his price, and opens every player with a label in a dialog", async ({ page }) => {
    await page.goto(`/players/${SLUG}`);
    const verdict = page.getByRole("region", { name: "Sofix's verdict" });
    await expect(verdict.locator(".vd-label")).toHaveText("Good buy", { timeout: 30_000 });
    await expect(verdict).toContainText("14.8 a euro");
    await expect(verdict.locator(".vd-eur b")).toHaveText("€2.99");
    await expect(verdict.locator(".vd-stroke")).toBeVisible();
    await verdict.locator(".vd-open").click();
    const lists = page.getByRole("dialog");
    await expect(lists.getByRole("button", { name: /^Good buy/ })).toHaveAttribute("aria-pressed", "true");
    await expect(lists.locator(".vd-tile")).toHaveCount(1);
    await lists.getByRole("button", { name: /^Sell/ }).click();
    await expect(lists.locator(".vd-tile")).toContainText("Víctor Chust");
    await page.keyboard.press("Escape");
    await expect(lists).toBeHidden();
  });

  test("says so for a player nobody knows, and links from the search", async ({ page }) => {
    const missing = await page.goto("/players/nobody-at-all");
    expect(missing?.status()).toBe(404);
    await page.goto("/players");
    const link = page.locator(".s5-who-link").first();
    if (await link.count()) {
      await link.click();
      await expect(page).toHaveURL(/\/players\/[a-z0-9-]+\?w=/);
    }
  });

  test("fits a phone without a sideways scroll", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/players/${SLUG}`);
    await expect(page.getByTestId("player-page")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect(await smallText(page, 10)).toEqual([]);
  });

  test("the saved sections meet the desktop text floor and have no automatic accessibility violations", async ({ page }) => {
    await page.goto(`/players/${SLUG}`);
    expect(await smallText(page, 11)).toEqual([]);
    expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
  });
});

test("the top bar's search finds a player by name, accents ignored, and opens his page", async ({ page, request }) => {
  await resetBackend(request);
  const served = (await (await request.get(`${MOCK}/api/sorare`)).json()).data as Sorare;
  const one = served.market!.find(row => row.slug === "raphael-dias-belloli")!;
  await page.goto("/");
  await page.getByRole("button", { name: "Search players" }).click();
  const box = page.getByRole("combobox", { name: "Player name" });
  await expect(box).toBeFocused();
  await box.fill(one.name.split(" ")[0]!.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase());
  await expect(page.getByRole("option", { name: new RegExp(one.name) })).toBeVisible();
  await page.getByRole("option", { name: new RegExp(one.name) }).click();
  await expect(page).toHaveURL(new RegExp(`/players/${one.slug}$`));
});

test("his page says how often Futbol Fantasy called his start right, and what it said each game", async ({ page, request }) => {
  await resetBackend(request);
  await page.goto(`/players/${SLUG}`);
  const calls = page.getByRole("term").filter({ hasText: "FF start calls right" }).locator("..");
  await expect(calls).toHaveAttribute("title", /FF is right when it gave him 50% or more and he started/);
  await expect(calls.getByRole("definition")).toHaveText(/^\d+\/\d+$/);
  await expect(page.getByTestId("game-readout").locator("dl > div").filter({ hasText: "FF's start" })).toContainText("95%");
});
