import { expect, test } from "@playwright/test";
import { offline, resetBackend, smallText } from "./helpers";

// Stats' scouting views read /api/scouting (e2e/mock-api.mjs): 14 gems, one comeback back two starts and one still out.

test.beforeEach(async ({ page, request }) => {
  await resetBackend(request);
  await offline(page);
});

test("Gems: a lead gem with his gap, the rest paged by twelve, a position menu and an order menu", async ({ page }) => {
  await page.goto("/stats");
  await page.getByRole("navigation", { name: "Stats views" }).getByRole("link", { name: "Gems" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Starters at a bench price");
  await expect(page.locator(".sk-proof")).toContainText("by 9.1 to 9.5 points");

  // biggest gap first: Pedri leads, his meter goes from his L10 to his level as a starter
  await page.getByRole("combobox", { name: "Order" }).selectOption("gap");
  const lead = page.locator(".sk-lead");
  await expect(lead).toContainText("Pedri");
  await expect(lead.locator(".sk-big")).toContainText("+12.0");
  await expect(lead.getByRole("img", { name: "L10 40, 52 as a starter" })).toBeVisible();
  await expect(lead.getByRole("img", { name: "Last ten: 2 starts, 8 off the bench" })).toBeVisible();

  const tiles = page.locator(".sk-grid .sk-tile");
  await expect(tiles).toHaveCount(12);
  await page.getByRole("navigation", { name: "Pages" }).getByRole("button", { name: "Next" }).click();
  await expect(tiles).toHaveCount(1);
  await expect(page.getByRole("navigation", { name: "Pages" })).toContainText("13–13 of 13");

  await page.getByRole("combobox", { name: "Who is shown" }).selectOption("DEF");
  await expect(page.getByRole("status")).toHaveText("No defender is a gem today.");
  expect(await smallText(page, 11)).toEqual([]);
});

test("Comebacks: a returner's share of his old level and card price, a regular still out, and a line on his page", async ({ page }) => {
  await page.goto("/stats?view=comebacks");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Buy them on the way back");
  const back = page.locator(".sk-back .sk-tile");
  await expect(back).toHaveCount(1);
  await expect(back.locator(".sk-share")).toContainText("115%");
  await expect(back.locator(".sk-price")).toContainText("€7.50");
  await expect(back.locator(".sk-price")).toContainText("-25% since the break");
  await expect(back.getByRole("img", { name: /Starts back: 55, 60; 50 a start before/ })).toBeVisible();
  await expect(page.locator(".sk-out .sk-tile")).toHaveCount(1);
  await expect(page.locator(".sk-out")).toContainText("Out 6 games since 18 Oct");
  expect(await smallText(page, 11)).toEqual([]);

  await back.locator(".sk-name a").click();
  await expect(page.getByRole("link", { name: "Back 2 starts, 115% of his old level" })).toBeVisible();
});

test("Play marks a cap gem's card in a capped lineup", async ({ page }) => {
  await page.goto("/play");
  await page.locator(".pl-lu").first().click();
  const sheet = page.getByRole("dialog", { name: "LALIGA EA SPORTS lineup" });
  await expect(sheet.locator(".pl-pc .sk-mark")).toHaveCount(1);
  await expect(sheet.locator(".pl-pc").filter({ hasText: "Pedri" }).locator(".sk-mark")).toHaveText("Gem");
});
