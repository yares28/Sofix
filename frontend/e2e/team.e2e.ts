import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { resetBackend, smallText } from "./helpers";

// Getafe's Team page from its real block (e2e/fixtures/team-dynamics-GET.json): LaLiga, the Conference League, or both.
test.beforeEach(async ({ request }) => resetBackend(request));

test("a LaLiga club's page switches between LaLiga, Europe and both, and every control answers", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/team/GET");
  await expect(page.getByRole("heading", { level: 1, name: "Getafe" })).toBeVisible({ timeout: 30_000 });
  const heading = (name: string) => page.getByRole("heading", { name: new RegExp(`^${name}`) });
  const mode = page.getByRole("group", { name: "Competition" });

  // Both is where a club in Europe starts: every section shows.
  await expect(mode.getByRole("button", { name: /^Both/ })).toHaveAttribute("aria-pressed", "true");
  for (const name of ["LaLiga season", "League phase", "Run-in", "Against expectations", "Who plays", "Card picks", "Set pieces", "Usual eleven"]) {
    await expect(heading(name)).toBeVisible();
  }
  const starter = page.locator(".tp-cells .tp-big").first();
  await expect(starter).toHaveText("42.8");

  await mode.getByRole("button", { name: /^Europe/ }).click();
  await expect(heading("LaLiga season")).toHaveCount(0);
  await expect(heading("Run-in")).toHaveCount(0); // the table run-in is LaLiga's
  await expect(heading("Against expectations")).toHaveCount(0);
  await expect(starter).toHaveText("40.7");

  await mode.getByRole("button", { name: /^LaLiga/ }).click();
  await expect(heading("League phase")).toHaveCount(0);
  await expect(heading("Run-in")).toBeVisible();

  // Run-in: Getafe and the clubs two places above and below it.
  const runIn = page.locator(".tp-runin li");
  await expect(runIn).toHaveCount(5);
  await expect(page.locator(".tp-runin li.tp-me")).toHaveCount(1);

  // Changes are paged eight games at a time.
  const rows = page.locator(".tp-tl-row");
  await expect(rows).toHaveCount(8);
  const latest = await rows.first().locator(".tp-tl-date").textContent();
  await page.getByRole("button", { name: "Earlier" }).click();
  await expect(rows.first().locator(".tp-tl-date")).not.toHaveText(latest!);

  // A player on the pitch opens his exits.
  const pitch = page.locator(".tp-xi-p");
  await expect(pitch).toHaveCount(11);
  await pitch.first().click();
  await expect(pitch.first()).toHaveAttribute("aria-pressed", "true");
  // The depth chart: who starts in his place when he is out.
  await expect(page.locator(".tp-depth").getByText("When he is out")).toBeVisible();

  // With and without: the second tab lists other players.
  const first = page.locator(".tp-ww-rows li").first();
  const before = await first.textContent();
  await page.getByRole("button", { name: /Better without/ }).click();
  await expect(first).not.toHaveText(before!);

  // After a goal: every line has a row, and "They concede" swaps in the other figures and keeps the counts of replies.
  const after = page.locator(".tp-ag");
  await expect(heading("After a goal")).toBeVisible();
  await expect(after.getByRole("list", { name: "By line" }).locator("li")).toHaveCount(4);
  await expect(after.getByRole("img", { name: /points a 90 around the goal/ })).toBeVisible();
  const scoring = await after.locator(".tp-ag-main").textContent();
  await after.getByRole("button", { name: /^They concede/ }).click();
  await expect(after.locator(".tp-ag-main")).not.toHaveText(scoring!);
  await expect(after.getByText("of 12 conceded").first()).toBeVisible();

  await mode.getByRole("button", { name: /^Both/ }).click(); // every section on screen for the checks below
  expect(await smallText(page, 11)).toEqual([]);
  const scan = await new AxeBuilder({ page }).include(".tp").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(scan.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 4).map((n) => n.target.join(" ")).join("; ")}`)).toEqual([]);
});

test("Who a club's goals come from: the three most often part of a goal, then every goal by who scored, set up or was on", async ({ page }) => {
  await page.goto("/team/GET");
  const web = page.getByRole("region", { name: "Who Getafe's goals come from" });
  await expect(web).toBeVisible({ timeout: 30_000 });
  await expect(web.locator(".tg-podium li")).toHaveCount(3);
  await expect(web.locator(".tg-podium li").first()).toContainText("Martín Satriano");
  await expect(web.locator(".tg-podium li").first()).toContainText("5 of 7");
  const rows = web.getByRole("row");
  expect(await rows.count()).toBeGreaterThan(2);
  expect(await rows.count()).toBeLessThanOrEqual(13);
  await expect(web.locator(".tg-col .tg-g").first()).toHaveText("G");
  // Its newest goals are in view: the board starts scrolled to its right end.
  const scrolled = await web.locator(".tg-web").evaluate((el) => el.scrollWidth - el.clientWidth - el.scrollLeft);
  expect(scrolled).toBeLessThanOrEqual(1);
});

test("a club whose block is not published yet says so and still shows its table figures", async ({ page }) => {
  await page.goto("/team/ELC");
  await expect(page.getByRole("heading", { level: 1, name: "Elche" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "LaLiga season" })).toBeVisible();
  await expect(page.getByText("Waiting for the score timelines")).toBeVisible();
});

test("on a phone the Team page fits the screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/team/GET");
  await expect(page.getByRole("heading", { level: 1, name: "Getafe" })).toBeVisible({ timeout: 30_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(await smallText(page, 10)).toEqual([]);
});
