import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import league from "../lib/data/audit_league.json";
import { MOCK, offline, resetBackend, smallText, sorare } from "./helpers";

// The Audit page draws the numbers the job published (e2e/fixtures/audit-response.json: the page of 2 Oct 2026 as backend/app/sorare/audit.py
// builds it from the committed replay of the past and the start record: Sofix's chance written down for GW19's games, none played yet). Nothing
// here recomputes a figure: the tests check that what the payload says reaches the page, and that retained statistics and source evidence reach the page without inventing missing values.

test.beforeEach(async ({ page, request }) => {
  await resetBackend(request);
  await offline(page);
});

test("Sofix v1 shows the starter and substitute replays apart from live results", async ({ page }) => {
  await page.goto("/audit");
  const model = page.getByRole("region", { name: "Sofix v1 · LaLiga xScore" });
  await expect(model.getByRole("heading", { name: "Starters", exact: true })).toBeVisible();
  await expect(model.getByRole("heading", { name: "Played substitutes" })).toBeVisible();
  await expect(model.getByText("1,506 / 937")).toBeVisible();
  await expect(model.getByText("Awaiting results")).toHaveCount(2);
  await model.getByRole("button", { name: "Premier League" }).click();
  const pl = page.getByRole("region", { name: "Sofix v1 · Premier League xScore" });
  await expect(pl.getByRole("button", { name: "Premier League" })).toHaveAttribute("aria-pressed", "true");
  await expect(pl.getByText(/^2025\/26 replay · /)).toHaveCount(2);
  await expect(pl.getByText("Awaiting results")).toHaveCount(2);
});

test("player comparisons cover every saved GW, an all-time summary and URL-restored history; analysis comes first", async ({ page, request, context }) => {
  const model = (await (await request.get(`${MOCK}/api/sorare`)).json()).data;
  const live = model.timeline.find((w: { id: string }) => w.id === model.nextId);
  const card = model.collection[0];
  const row = { player: card.player, name: card.name, pic: card.pic, pos: card.pos, game: "international",
    kickoff: live.start, home: "Spain", away: "Denmark", competition: "International", xscore: 50, by: "sofix",
    sorare: 60, actual: 0, difference: -50, firstScore: 0, played: true, started: true, state: "rechecked",
    checkedAt: live.start, recheckedAt: live.start, firstDue: live.start, recheckDue: live.end, reason: "" };
  const summary = { checked: 1, total: 1, rechecked: 1, starts: 1, xCases: 1, xMiss: 50, sorareCases: 1, sorareMiss: 60 };
  await request.post(`${MOCK}/__test/my-weeks`, { data: {
    chanceRecord: { writtenAt: new Date(Date.parse(live.lock) - 3600000).toISOString(), gameweek: { slug: live.slug, lock: live.lock },
      players: { [card.player]: { games: [{ id: "international", sources: { futbolfantasy: 0, sofix: 0.7 }, ffMatch: { id: 123 } }] } } },
    playerScores: { weeks: [
    { slug: live.slug, number: live.number, rows: [row], summary },
    { slug: "older-record", number: 12, rows: [{ ...row, actual: 70, difference: 20, by: "form" }], summary },
  ] } } });
  await page.goto(`/audit?gw=${live.id}`);
  const section = page.getByRole("region", { name: "Your players, xScore against actual" });
  await expect(section.locator("#player-score-view-help")).toContainText("the GW selected above");
  for (const name of ["Within 7 points, by position", "How far the score lands from the xScore", "Landing within 7 points of the score",
    "When Sofix says 30%, does it happen 30% of the time?", "Match forecasts, checked"]) {
    const above = await page.getByRole("region", { name, exact: true }).evaluate((element) =>
      !!(element.compareDocumentPosition(document.querySelector(".au-player-scores")!) & Node.DOCUMENT_POSITION_FOLLOWING));
    expect(above).toBe(true);
  }
  await expect(section.getByRole("article")).toHaveCount(1);
  await expect(section.locator(".au-score-starts")).toContainText("Sofix start70%");
  await expect(section.locator(".au-score-starts").getByRole("link", { name: "0%" })).toHaveAttribute("href", "https://www.futbolfantasy.com/partidos/123");
  await expect(section.getByRole("article").locator(".au-score-art")).toHaveCSS("width", "96px");
  await section.getByRole("link", { name: "All GWs", exact: true }).click();
  await expect(section.locator("#player-score-view-help")).toContainText("Every saved player game, grouped by GW");
  await expect(section.getByRole("article")).toHaveCount(2);
  await expect(section).toContainText("GW12");
  await expect(section.getByRole("article").last().locator(".au-score-starts")).not.toContainText("70%");
  await section.getByRole("link", { name: "Summary", exact: true }).click();
  await expect(section.locator("#player-score-view-help")).toContainText("One row per player across all saved GWs");
  await expect(section.getByRole("article")).toHaveCount(1);
  await expect(section.getByRole("article")).toContainText("-15.0");
  await expect(section).toContainText("2 recorded GWs");
  await expect(section.getByRole("article")).toContainText("SF, L5");
  const url = page.url();
  await page.close();
  const reopened = await context.newPage();
  await offline(reopened);
  await reopened.goto(url);
  const restored = reopened.getByRole("region", { name: "Your players, xScore against actual" });
  await expect(restored.locator("#player-score-view-help")).toContainText("average scores, total diff and average miss from checked starts");
  await expect(restored.getByRole("link", { name: "Summary", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(restored.getByRole("article")).toContainText("-15.0");
  await restored.getByRole("link", { name: "Gameweek", exact: true }).click();
  await expect(restored.getByRole("combobox", { name: "Player gameweek" })).toHaveCount(0);
  await reopened.goto(`/audit?gw=${live.id}&scoreGw=older-record#player-scores`);
  await expect(restored.locator(".au-label")).toContainText(`GW${live.number}`);
  await expect(restored.getByRole("article").getByText("0.0", { exact: true })).toBeVisible();
  await reopened.reload();
  await expect(restored.getByRole("article")).toHaveCount(1);

});

test("your players show saved forecasts, zero, corrections and pending games before 100 starts; selected GW survives navigation and closed tabs", async ({ page, request, context }) => {
  const response = await (await request.get(`${MOCK}/api/sorare`)).json();
  const model = response.data;
  const live = model.timeline.find((w: { id: string }) => w.id === model.nextId);
  const card = model.collection[0];
  const base = { player: card.player, name: card.name, pic: card.pic, pos: card.pos, game: "game", kickoff: live.start,
    home: "Spain", away: "Denmark", competition: "International", xscore: 55, by: "sofix", sorare: 60, actual: 0,
    difference: -55, firstScore: 0, played: true, started: 1, state: "provisional", sources: { futbolfantasy: 0, sofix: 0.7, sorare: 0.8 }, checkedAt: live.start,

    recheckedAt: null, firstDue: live.start, recheckDue: live.end, reason: "" };
  await request.post(`${MOCK}/__test/my-weeks`, { data: { playerScores: { weeks: [{ slug: live.slug, number: live.number,
    rows: [base, { ...base, game: "corrected", name: "Corrected player", actual: 53, difference: -2, firstScore: 50, state: "rechecked", recheckedAt: live.start },
      { ...base, game: "sub", name: "Substitute", started: 0, actual: 10, difference: -45 },
      { ...base, game: "dnp", name: "DNP player", played: false, started: null, actual: null, difference: null, sources: {} },
      { ...base, game: "missing", name: "Pending player", actual: null, difference: null, sorare: null, state: "pending", checkedAt: null, reason: "Player scores not available yet" }],
    summary: { checked: 4, total: 5, rechecked: 1, starts: 2, xCases: 2, xMiss: 28.5, sorareCases: 2, sorareMiss: 33.5 } }] } } });
  await page.goto(`/audit?gw=${live.id}`);
  let section = page.getByRole("region", { name: "Your players, xScore against actual" });
  await expect(section).toContainText(`GW${live.number}`);
  await expect(section).toContainText("4 of 5 player games checked");
  await expect(section).toContainText("28.5");
  const zero = section.getByRole("article").filter({ hasText: card.name });
  await expect(zero.getByText("0.0", { exact: true })).toBeVisible();
  await expect(zero).toContainText("Provisional");
  await expect(zero.locator(".au-score-starts")).toContainText("FF start0%");
  await expect(zero.locator(".au-score-starts")).toContainText("Sofix start70%");
  await expect(zero.locator(".au-score-starts")).toContainText("Sorare start80%");
  await expect(zero.locator(".au-score-starts")).toContainText("Started");
  await expect(section.getByRole("article").first()).toContainText("Corrected player");
  await expect(section.getByRole("article").nth(1)).toContainText("Substitute");
  await expect(section.getByRole("article").nth(2)).toContainText(card.name);
  await expect(section.getByRole("article").filter({ hasText: "Substitute" }).locator(".au-score-starts")).toContainText("Did not start");
  await expect(section.getByRole("article").filter({ hasText: "DNP player" }).locator(".au-score-starts")).toContainText("FF start—");
  await expect(section.getByRole("article").filter({ hasText: "DNP player" }).locator(".au-score-starts")).toContainText("Did not start");
  await expect(section.getByRole("article").filter({ hasText: "Pending player" }).locator(".au-score-starts")).toContainText("Pending");
  await expect(section.getByRole("article").filter({ hasText: "Corrected player" })).toContainText("50.0 → 53.0");
  await expect(section.getByRole("article").filter({ hasText: "Pending player" })).toContainText("Pending");
  await expect(section).not.toContainText("Too few");
  expect((await new AxeBuilder({ page }).include(".au-player-scores").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(await smallText(page, width === 390 ? 10 : 11)).toEqual([]);
  }
  const url = page.url();
  await page.close();
  const reopened = await context.newPage();
  await offline(reopened);
  await reopened.goto(url);
  section = reopened.getByRole("region", { name: "Your players, xScore against actual" });
  await expect(section).toContainText("50.0 → 53.0");
  // The shared date selector carries the same week across Audit views.
  await reopened.goto(`/audit/versus?gw=${live.id}`);
  await expect(reopened.getByRole("region", { name: "Your players, xScore against actual" })).toContainText("Corrected player");
  const other = model.timeline.find((w: { slug: string }) => w.slug !== live.slug);
  await reopened.goto(`/audit?gw=${other.id}`);
  await expect(reopened.getByRole("region", { name: "Your players, xScore against actual" })).not.toContainText("Corrected player");
});

test("Audit opens the latest locked GW and honours an explicitly selected future GW", async ({ page, request }) => {
  const model = (await (await request.get(`${MOCK}/api/sorare`)).json()).data;
  const locked = model.timeline.filter((w: { lock: string }) => new Date(w.lock).getTime() <= Date.now())
    .sort((a: { lock: string }, b: { lock: string }) => b.lock.localeCompare(a.lock))[0];
  expect(locked).toBeTruthy();
  await page.goto("/audit");
  const section = page.getByRole("region", { name: "Your players, xScore against actual" });
  await expect(section).toContainText(`GW${locked.number}`);
  const future = model.timeline.find((w: { id: string }) => w.id === model.nextId);
  await page.goto(`/audit?gw=${future.id}`);
  await expect(section).toContainText(`GW${future.number}`);
});

test("empty match comparisons remain missing rather than zero", async ({ page }) => {
  await page.goto("/audit");
  const section = page.getByRole("region", { name: "Match forecasts, checked" });
  await expect(section).toContainText("No paired results yet");
  await section.getByText("How this is checked", { exact: true }).click();
  await expect(section).toContainText("No odds saved yet");

});

test("the page leads with Sofix's and Sorare's success rate within 7 points, starters and substitutes apart, and draws both by position", async ({ page, request }) => {
  await resetBackend(request, "audit-enough");
  await page.goto("/audit?w=2026-10-09");
  await expect(page.getByRole("heading", { level: 1, name: "Sofix against Sorare" })).toBeVisible();
  const duo = page.locator(".ax-duo > div");
  await expect(duo.nth(0)).toContainText("Sofix · starters");
  await expect(duo.nth(0).locator(".ax-duo-n")).toHaveText("31%"); // within 7 points of the score
  await expect(duo.nth(0)).toContainText("Right more often");
  await expect(duo.nth(0).locator(".ax-duo-m")).toHaveText("Sofix · substitutes42%");
  await expect(duo.nth(1).locator(".ax-duo-n")).toHaveText("29%");
  await expect(duo.nth(1).locator(".ax-duo-m")).toHaveText("Sorare · substitutes20%");
  await expect(duo.nth(1)).not.toContainText("Right more often");
  await expect(page.locator(".ax-facts")).toContainText("412 starts");
  await expect(page.locator(".ax-facts")).toContainText("96 came on");
  const rows = page.getByRole("region", { name: "Within 7 points, by position" }).getByRole("listitem");
  await expect(rows).toHaveCount(5);
  await expect(rows.nth(0)).toContainText("All412 starts");
  await expect(rows.nth(0)).toContainText("Sofix 31%");
  await expect(rows.nth(1)).toContainText("Sorare 29%"); // 40 goalkeepers' starts: shown, no floor
  const detail = page.getByRole("region", { name: "The same games, three ways" });
  await expect(detail.getByRole("row", { name: /Substitutes/ })).toContainText("96 games");
  await expect(detail.getByRole("list", { name: "Week by week" })).toContainText("60 starts · within 7: Sofix 31%, Sorare 29%");
  await expect(page.locator(".ax-hero, .au-vs").getByText(/too few to tell|better of two|coin flip/i)).toHaveCount(0);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(await smallText(page, width === 390 ? 10 : 11)).toEqual([]);
    expect((await new AxeBuilder({ page }).include(".ax-hero").include(".au-vs").include(".au-result").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
  }
});

test("every xS version is compared within 7, 10 and 15 points, and picking one fills the section with its own numbers", async ({ page, request }) => {
  await resetBackend(request, "audit-enough");
  await page.goto("/audit?w=2026-10-09");
  const table = page.getByRole("table", { name: /Each xS version within/ });
  const row = (v: string) => table.getByRole("row", { name: new RegExp(`Sofix ${v}`) });
  await expect(row("v2").getByRole("cell").nth(0)).toContainText("39%380 starts"); // live, starters
  await expect(row("v1").getByRole("cell").nth(0)).toContainText("Awaiting results"); // nothing of v1 settled yet
  await expect(row("v1")).toContainText("In use");
  await page.getByRole("group", { name: "Hit window" }).getByRole("button", { name: "±10" }).click();
  await expect(row("v2").getByRole("cell").nth(0)).toContainText("50%");
  await expect(row("v2").getByRole("cell").nth(1)).toContainText("49%of 6,754"); // the research's side-by-side replay: 3,343 of 6,754
  await expect(row("v0").getByRole("cell").nth(1)).toContainText("Being measured"); // v0 is replayed at ±7 only
  await expect(row("v3").getByRole("cell").nth(1)).toContainText("50%of 6,754"); // 3,386 of 6,754
  await row("v2").getByRole("button").click();
  await expect(page.getByRole("heading", { level: 1, name: "Sofix v2 against Sorare" })).toBeVisible();
  await expect(page.locator(".ax-duo > div").nth(0).locator(".ax-duo-n")).toHaveText("39%");
  await page.getByRole("combobox", { name: "Version" }).selectOption("v0");
  await expect(page.getByRole("heading", { level: 1, name: "Sofix v0 against Sorare" })).toBeVisible();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(await smallText(page, width === 390 ? 10 : 11)).toEqual([]);
  }
});

test("why xS missed follows the version picked: its causes ranked, each week's share and the latest misses drawn as cards", async ({ page, request }) => {
  await resetBackend(request, "audit-enough");
  await page.goto("/audit?w=2026-10-09");
  await page.getByRole("combobox", { name: "Version" }).selectOption("v2");
  const why = page.getByRole("region", { name: "Why Sofix v2 missed" });
  await expect(why).toContainText("60 of 200 games off by more than 10");
  const causes = why.getByRole("list", { name: "Causes, most misses first" }).getByRole("button");
  await expect(causes).toHaveText(["A goal, assist or clean sheet50%", "The scoreline ran away33%", "Played another role17%"]);
  await expect(causes.nth(0)).toHaveAttribute("aria-pressed", "true");
  await expect(why.locator(".wm-figures")).toContainText("30misses675points off0%xS too high");
  await expect(why.locator(".wm-weeks li")).toHaveCount(2);
  await expect(why.locator(".wm-weeks li").nth(0)).toHaveAttribute("title", "GW 11: 67% of 30 misses");
  await causes.nth(2).click();
  await expect(causes.nth(2)).toHaveAttribute("aria-pressed", "true");
  const latest = why.getByRole("list", { name: "Latest misses: Played another role" });
  await expect(latest.getByRole("link", { name: "Santi Comesaña", exact: true })).toHaveAttribute("href", "/players/santi-comesana");
  await expect(latest).toContainText("Right mid, not Central mid"); // the role he played, then his usual one
  await expect(latest).toContainText("xS 5633");
  await page.getByRole("combobox", { name: "Version" }).selectOption("v1");
  await expect(page.getByRole("region", { name: "Why Sofix v1 missed" })).toContainText("No game of Sofix v1 has been checked against its kept timeline yet.");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(await smallText(page, width === 390 ? 10 : 11)).toEqual([]);
  }
});

test("saved weeks survive without Chrome on Audit · Rewards and Cards, beside the plan frozen at lock", async ({ page, request }) => {
  const card = sorare.collection![0]!;
  const start = `${new Date().getUTCFullYear()}-08-01T14:00:00Z`;
  const saved = { slug: "saved-week", number: 17, start, end: start, savedAt: start,
    lineups: [{ id: "mine", name: "Mine", competition: "LaLiga", board: "board", draft: false, confirmable: false,
      cards: [{ slug: card.slug, player: card.player, name: card.name, rarity: card.rarity, picture: card.pic, score: 70, captain: true }],
      result: { score: 300, rank: 10, essence: 250, cash: 2.5, card: false, xp: 100 } }] };
  await request.post(`${MOCK}/__test/my-weeks`, { data: { weeks: [saved], frozenPlans: [{ slug: saved.slug, number: 17, end: start, builtAt: start,
    plans: [{ rank: 1, lineups: [{ competition: "LaLiga", board: "board", expected: 290, score: 301.5, cameIn: [], bonusLost: false },
      { competition: "Older rules", board: "missing", expected: 200, score: null, reason: "incomplete-plan", cameIn: [], bonusLost: false },
      { competition: "Waiting", board: "waiting", expected: 210, score: null, cameIn: [], bonusLost: false }] }] }] } });
  // Your season lives on Audit · Rewards (owner, 2 Nov 2026), not on the Recap.
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Your season" })).toHaveCount(0);
  await page.goto("/audit/rewards");
  const season = page.getByRole("region", { name: "Your season" });
  await expect(season).toContainText("250 Limited essence");
  await expect(season.getByRole("link", { name: /Compare with the plan/ })).toHaveCount(0);
  await expect(season).toContainText("1 GW played");
  await season.getByText("Week by week", { exact: true }).click();
  await season.getByText("GW17", { exact: true }).click();
  await expect(season.getByRole("list", { name: "Essence-winning lineup" })).toContainText(card.name);
  await expect(season).toContainText("$2.50");
  await page.goto(`/cards#p-${card.player}`);
  const gallery = page.locator(".s5-pc").filter({ has: page.getByRole("link", { name: `${card.name}: open his page`, exact: true }) }).first();
  await gallery.locator(".s5-info-btn").click();
  await expect(page.getByRole("tooltip")).toContainText("250 essence");
  await expect(page.getByRole("tooltip")).toContainText("$2.50");
  await page.goto("/audit/rewards");
  await expect(page.getByRole("region", { name: "You", exact: true })).toContainText("250 essence");
  const frozen = page.getByRole("region", { name: "Your lineups against the plan at lock" });
  await expect(frozen).toContainText("301.5");
  await expect(frozen).toContainText("300.0");
  await expect(frozen).toContainText("1 entered lineup saved across 1 GW");
  await expect(frozen.getByRole("row").filter({ hasText: "Older rules" })).toContainText("Rules not saved");
  await expect(frozen.getByRole("row").filter({ hasText: "Older rules" })).toContainText("No entry");
  await expect(frozen.getByRole("row").filter({ hasText: "Waiting" })).toContainText("Pending results");
  for (const path of ["/", "/cards", "/audit/rewards"]) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(await smallText(page, 10)).toEqual([]);
  }
});

test("before any game is checked the success rates are a dash, never a made-up number", async ({ page }) => {
  await page.goto("/audit");
  await expect(page.getByRole("heading", { level: 1, name: "Sofix against Sorare" })).toBeVisible();
  await expect(page.locator(".ax-duo-n")).toHaveText(["–", "–"]);
  await expect(page.locator(".ax-duo-s").first()).toHaveText("Nothing checked yet");
});

test("the league figures draw every chart from the committed replay: how close, goalkeepers' chances, who starts, Sorare's number", async ({ page }) => {
  await page.goto("/audit");

  const close = page.getByRole("region", { name: "How far the score lands from the xScore" });
  await expect(close.locator(".lg-hs i")).toHaveCount(28);
  await expect(close.locator(".lg-hs i.mid")).toHaveCount(4);
  await expect(close).toContainText(league.miss.n.toLocaleString("en-GB"));
  await expect(page.getByRole("region", { name: /When Sofix says 30%/ }).locator(".lg-plot .pt")).not.toHaveCount(0);
  const vs = page.getByRole("list", { name: "Share of starts within 7 points" }).getByRole("listitem");
  await expect(vs).toHaveText([/^Sorare's projection/, /^Early Sofix/, /^Previous Sofix/]);

  // The historical replay remains available separately from the live three-source header.
  await page.goto("/audit/starts");
  await page.getByText("Historical Sofix replay", { exact: true }).click();
  await expect(page.getByRole("region", { name: /chance that a player starts, against who started/ }).locator(".lg-plot .pt")).not.toHaveCount(0);
});

test("each source says where it stands: nothing yet, nothing yet, or waiting for results, never a made-up figure", async ({ page }) => {
  await page.goto("/audit/starts");

  for (const source of ["Futbol Fantasy", "Sorare", "Sofix"]) {
    const summary = page.getByRole("article", { name: source, exact: true });
    await expect(summary).toContainText("Waiting for results");
    await expect(summary.locator(".ws-accuracy")).toContainText("–");
  }
  await expect(page.getByRole("progressbar")).toHaveCount(0);
});

test("the record lists each gameweek written down before its lock", async ({ page }) => {
  await page.goto("/audit/record");
  await expect(page.getByText("Checked as each game's result arrives.", { exact: true })).toBeVisible();

  const list = page.getByRole("list", { name: "Games written down before each lock" });
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(list).toContainText("Fri 2 Oct");
  await expect(list).toContainText("Tue 6 Oct");
});

test("predicted elevens wait honestly for stored readings", async ({ page }) => {
  await page.goto("/audit/starts");
  const elevens = page.getByRole("region", { name: "Predicted elevens", exact: true });
  await expect(elevens).toContainText("0 of 0 started");
  await expect(elevens.getByRole("table")).toHaveCount(0);
  expect(await smallText(page, 11)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("the top bar has the page, and marks it when it is open", async ({ page }) => {
  await page.goto("/audit");

  const link = page.locator(".nav-links").getByRole("link", { name: "Audit" });
  await expect(link).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".nav-links").getByRole("link", { name: "Season" })).not.toHaveAttribute("aria-current", "page");
});

test("Who starts shows first-case figures for all three sources and offers all chart styles", async ({ page, request }) => {
  await resetBackend(request, "audit-enough");
  await page.goto("/audit/starts");
  const ff = page.getByRole("article", { name: "Futbol Fantasy", exact: true });
  await expect(ff.locator(".ws-accuracy")).toContainText("54%");
  await expect(ff).toContainText("13 games checked");
  await expect(ff).toContainText("0.34");
  const sofix = page.getByRole("article", { name: "Sofix", exact: true });
  await expect(sofix.locator(".ws-accuracy")).toContainText("50%");
  await expect(sofix).toContainText("2 games checked");
  await expect(sofix).toContainText("50% started");
  const styles = page.getByRole("tablist", { name: "Chart style" });
  await expect(styles.getByRole("tab")).toHaveCount(3);
  await expect(page.getByRole("list", { name: "Connected probability dots" }).getByRole("listitem")).toHaveCount(12);
  await page.getByRole("navigation", { name: "Probability ranges" }).getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("list", { name: "Connected probability dots" }).getByRole("listitem")).toHaveCount(1);
  await styles.getByRole("tab", { name: "B · Calibration" }).click();
  await expect(page.getByLabel("Chance range", { exact: false })).toBeVisible();
  await expect(page.getByRole("group", { name: "Predicted chance against actual starts" }).getByRole("button")).toHaveCount(13);
  await page.getByRole("tablist", { name: "Prediction source" }).getByRole("tab", { name: "Sofix", exact: true }).click();
  await expect(page.locator(".ws-evidence")).toHaveText("90% predicted · 50% started · 2 games");
  await styles.getByRole("tab", { name: "C · Paired bars" }).click();
  await expect(page.getByRole("list", { name: "Paired probability bars" })).toContainText("50% started");
  await page.getByLabel("Competition", { exact: true }).selectOption("uefa-europa-league");
  await expect(sofix.locator(".ws-accuracy")).toContainText("0%");
  await expect(sofix).toContainText("1 game checked");
  await expect(page.getByRole("list", { name: "Paired probability bars" })).toContainText("0% started");
  await expect(page.locator(".ws-board")).not.toContainText("Not yet");
  await expect(page.locator(".ws-board")).not.toContainText("Too few");
});

test("before the first refresh that writes it, the page says so instead of drawing empty figures", async ({ page, request }) => {
  await resetBackend(request, "no-audit");
  await page.goto("/audit");
  await expect(page.getByRole("status")).toContainText("The audit appears after the next refresh.");
  await expect(page.locator(".lg-card")).toHaveCount(0);
});

test("no text is smaller than 11 px, nothing scrolls sideways, and the page has no accessibility violations", async ({ page }) => {
  await page.goto("/audit");
  await expect(page.locator(".lg-card").first()).toBeVisible();
  await expect.poll(() => page.locator(".au-player-scores").evaluate(el => getComputedStyle(el).opacity)).toBe("1");

  expect(await smallText(page, 11)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(scan.violations).toEqual([]);
});

test("the switch under the top bar moves between xScore, Who starts and Lineups", async ({ page }) => {
  await page.goto("/audit");
  const lens = page.locator(".lens");
  await expect(lens.getByRole("link", { name: "xScore" })).toHaveAttribute("aria-current", "page");
  await lens.getByRole("link", { name: "Who starts" }).click();
  await expect(page).toHaveURL(/\/audit\/starts/);
  await expect(page.getByRole("heading", { level: 1, name: "Who starts" })).toBeVisible();
  await lens.getByRole("link", { name: "Lineups" }).click();
  await expect(page).toHaveURL(/\/audit\/lineups/);
  await expect(page.getByRole("heading", { level: 1, name: "Lineups" })).toBeVisible();

  // An old link to the record page lands on the section at the foot of Who starts.
  await page.goto("/audit/record");
  await expect(page).toHaveURL(/\/audit\/starts#written/);
  await expect(page.getByRole("heading", { level: 2, name: "Written down so far" })).toBeInViewport();
});

test("Lineups judges the saved plans by score and by prize: Sofix and Sorare within 15 points, then what you, Sofix and Sorare won, plan by plan", async ({ page, request }) => {
  const start = `${new Date().getUTCFullYear()}-08-01T14:00:00Z`;
  const line = (id: string, result: Record<string, unknown>) => ({ id, name: id, competition: "LaLiga", board: id, draft: false, confirmable: false, cards: [],
    result: { score: 300, rank: 10, essence: 0, cash: 0, card: false, ...result } });
  await request.post(`${MOCK}/__test/my-weeks`, { data: { weeks: [{ slug: "gw-20", number: 18, start, end: start, savedAt: start,
    lineups: [line("a", { essence: 250 }), line("b", { xp: 500 }), line("c", { xp: 500 }), line("d", {})] }] } });
  await page.goto("/audit/lineups");
  const duo = page.locator(".ax-duo > div");
  await expect(duo.nth(0)).toContainText("Sofix · best plan");
  await expect(duo.nth(0).locator(".ax-duo-n")).toHaveText("40%"); // the fixture: 4 of the best plan's 10 lineups within 15
  await expect(duo.nth(0)).toContainText("4 of 10 lineups within 15");
  await expect(duo.nth(0)).toContainText("Right more often");
  await expect(duo.nth(1).locator(".ax-duo-n")).toHaveText("20%");
  await expect(page.getByRole("region", { name: "Within 15 points, every plan" }).getByRole("listitem")).toHaveCount(2);

  // XP alone is not a win: your one essence lineup of four is 25%, and the two XP lineups are named apart.
  const won = page.getByRole("region", { name: "What the lineups won" }).getByRole("listitem");
  await expect(won.nth(0)).toContainText("25%");
  await expect(won.nth(0)).toContainText("Essence 1 · XP only 2 · Nothing 1");
  await expect(won.nth(1)).toContainText("40%"); // Sofix's best plan: 1 cash and 3 essence of 10
  await expect(won.nth(1)).toContainText("Cash 1 · Essence 3 · XP only 4 · Nothing 2");
  await expect(won.nth(2)).toContainText("10%");

  const plans = page.getByRole("region", { name: "Every plan, both ways" });
  await expect(plans.locator("tbody tr")).toHaveCount(2);
  await expect(plans.locator("tbody tr").nth(1)).toContainText("30%"); // plan 2 has its own rate
  await expect(plans.getByRole("list", { name: "Week by week" })).toContainText("GW18");
  expect(await smallText(page, 11)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(scan.violations).toEqual([]);
});

test("Lineups keeps every plan comparison accessible without widening the phone page", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/audit/lineups");
  await expect(page.getByRole("heading", { name: "Lineups", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const comparison = page.getByRole("region", { name: "Plan comparison", exact: true });
  await expect(comparison).toHaveAttribute("tabindex", "0");
  await expect(comparison.getByRole("table")).toBeVisible();
  expect(await smallText(page, 10)).toEqual([]);
});

test("Rewards adds up what the plans expected over the season against what they won, and says too few to tell under the floor", async ({ page }) => {
  await page.goto("/audit/rewards");
  await expect(page.getByRole("heading", { level: 1, name: "Rewards" })).toBeVisible();

  const plans = page.getByRole("region", { name: "Sofix's plans" });
  await expect(plans).toContainText("Too few to tell yet"); // 5 lineups, under the floor of 100: no share is drawn
  await expect(plans).toContainText("5 of 100");
  await expect(plans.locator("dd").nth(0)).toHaveText("183"); // expected: chance x reward, added up
  await expect(plans.locator("dd").nth(1)).toHaveText("250"); // what the plans really won

  const weeks = page.getByRole("region", { name: "Week by week" }).locator("tbody tr");
  await expect(weeks).toHaveCount(2);
  await expect(weeks.first()).toHaveText(/GW18\s*120\s*250/); // newest first

  // What you won is read from Sorare through the extension, which this browser does not have: it says so instead of a zero
  await expect(page.getByRole("region", { name: "You", exact: true }).getByRole("status")).toContainText("can't reach the extension");
});

test("Missions uses the same settled selections as history, even before its ceiling audit is checked", async ({ page, request, context }) => {
  const one = (key: string, title: string, kind: string, reward: string, youHit: boolean) => ({ key, title, description: reward, mode: "DECISIVE", rule: { kind, label: title, atLeast: 1 }, stats: [], picks: 3,
    sofix: [`${key}-sofix`], yours: [{ player: `${key}-you`, game: "Game:1", rarity: "limited", status: youHit ? "SUCCESS" : "FAILURE" }], source: { eligibilityComplete: false } });
  const tasks = [one("goal", "Goal - All Matches", "goal", "Win 50 All-Star Essence per correct choice.", true), one("decisive", "Decisive Picker", "decisive", "Earn 200 XP for each player you select.", false)];
  const entry = (missions: ReturnType<typeof one>[]) => ({ loaded: true, coverage: "missing", missions, cands: missions.flatMap(m => [
    { s: `${m.key}-you`, n: `Your ${m.key} pick`, pic: "", pos: "MID", g: "Game:1", k: "2026-10-18T12:00:00Z", c: { [m.key]: .8 }, r: { did: { [m.key]: false } } },
    { s: `${m.key}-sofix`, n: `Sofix ${m.key} pick`, pic: "", pos: "MID", g: "Game:1", k: "2026-10-18T12:00:00Z", c: { [m.key]: .8 }, r: { did: { [m.key]: m.key === "decisive" } } },
    { s: `${m.key}-unpicked`, n: "Unpicked game still pending", pic: "", pos: "MID", g: "Game:2", k: "2026-10-18T12:00:00Z", c: { [m.key]: .5 } },
  ]) });
  const rare = one("assist", "Assist - All Matches", "assist", "Win 1 Nationality Clue per correct choice.", true);
  await request.post(`${MOCK}/__test/my-weeks`, { data: { missionLog: [{ days: { "2026-10-18": { limited: entry(tasks), rare: entry([rare]) } } }] } });
  await page.goto("/audit/missions");
  await expect(page.getByRole("heading", { level: 1, name: "Missions" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "You won 1 more mission", exact: true })).toBeVisible();
  await expect(page.getByRole("figure", { name: "Missions won over time on shared missions" })).toBeVisible();
  const race=page.getByRole("figure",{name:"Missions won over time on shared missions"});
  expect((await race.locator(".mo-race-plot").boundingBox())!.height).toBeGreaterThanOrEqual(300);
  await page.getByRole("combobox",{name:"Compare mission reward type",exact:true}).selectOption("xp");
  await expect(race.locator(".mo-line-key")).toContainText("You 0");
  await expect(race.locator(".mo-line-key")).toContainText("Sofix 1");
  await expect(page).toHaveURL(/mw=xp/);
  await expect(page.getByRole("figure", { name: "Missions hit by action" })).toBeVisible();
  await expect(page.locator(".mo-storage-track")).toHaveCount(2);
  await expect(page.locator(".mo-storage .mo-storage-key, .mo-storage .mo-reward-totals")).toHaveCount(0);
  await page.getByRole("button",{name:"You: essence hits",exact:true}).hover();
  const tip=page.getByRole("tooltip");
  await expect(tip).toContainText("All-Star Essence");await expect(tip).toContainText("50");
  await expect(tip).toContainText("Limited");await expect(tip).not.toContainText("Rare");
  await page.keyboard.press("Escape");await expect(tip).toHaveCount(0);
  await page.getByRole("button",{name:"Sofix: xp hits",exact:true}).focus();
  await expect(tip).toContainText("XP");await expect(tip).toContainText("200");
  await page.keyboard.press("Escape");await expect(tip).toHaveCount(0);
  await expect(page.locator(".ma-overview table")).toHaveCount(0);
  const filterRequests: string[] = [];
  page.on("request", request => { if (request.url().includes("_rsc=")) filterRequests.push(request.url()); });
  await page.getByRole("combobox", { name: "Cards", exact: true }).selectOption("rare");
  await page.getByRole("button", { name: /^Assists: you hit/ }).click();
  await expect(page.locator(".mo-evidence")).toContainText("Your assist pick");
  await page.setViewportSize({width:390,height:844});
  await page.getByRole("button",{name:"You: clue hits",exact:true}).click();
  await expect(tip).toContainText("Nationality Clues");await expect(tip).toContainText("Rare");
  await expect(tip).not.toContainText("Limited");
  const tipBox=await tip.boundingBox();expect(tipBox!.x).toBeGreaterThanOrEqual(0);expect(tipBox!.x+tipBox!.width).toBeLessThanOrEqual(await page.evaluate(()=>document.documentElement.clientWidth));
  await page.getByRole("heading",{name:"Missions",exact:true}).click();await expect(tip).toHaveCount(0);
  expect(filterRequests).toEqual([]);
  const url = page.url();
  await page.close();
  const reopened = await context.newPage();
  await offline(reopened);
  await reopened.goto(url);
  await expect(reopened.getByRole("combobox", { name: "Cards", exact: true })).toHaveValue("rare");
  await expect(reopened.getByRole("combobox",{name:"Compare mission reward type",exact:true})).toHaveValue("xp");
  await expect(reopened.getByRole("button", { name: /^Assists: you hit/ })).toHaveAttribute("aria-pressed", "true");
  await expect(reopened.getByRole("region", { name: "Rare history", exact: true })).toBeVisible();
  for (const width of [1440, 390]) {
    await reopened.setViewportSize({ width, height: 900 });
    expect(await reopened.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    expect(await smallText(reopened, width === 390 ? 10 : 11)).toEqual([]);
  }
  expect((await new AxeBuilder({ page: reopened }).include(".ma-overview").analyze()).violations).toEqual([]);
});

test("Strategies keeps a chart-first overview and saved card evidence, preserving the selected GW", async ({ page, context }) => {
  await page.goto("/audit/strategies");
  await expect(page.getByRole("heading", { level: 1, name: "Strategies" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Best strategies", exact: true })).toBeVisible();
  await expect(page.getByText(/No strategy comparison yet/)).toBeVisible();
  await expect(page.getByRole("img", { name: /^You: 280 average points from/ })).toBeVisible();
  await expect(page.getByRole("img", { name: /^Sorare plan 1: 200 average points from/ })).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Week by week", exact: true })).toHaveCount(0);
  await page.getByRole("combobox", { name: "Gameweek results" }).selectOption("gw-20");
  await expect(page).toHaveURL(/resultsGw=gw-20/);
  const url = page.url();
  await page.close();
  const reopened = await context.newPage(); await offline(reopened); await reopened.goto(url);
  await expect(reopened.getByRole("combobox", { name: "Gameweek results" })).toHaveValue("gw-20");
  await reopened.goto("/audit/strategies?resultsGw=unknown");
  await expect(reopened.getByRole("combobox", { name: "Gameweek results" })).toHaveValue("all");
  await reopened.locator(".st-lineups > summary").click();
  await expect(reopened.getByRole("region", { name: "LaLiga", exact: true }).locator(".au-cmp-row.you")).toContainText("rank 412");
  for (const width of [1440, 390]) {
    await reopened.setViewportSize({ width, height: 900 });
    expect(await reopened.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(await smallText(reopened, width === 390 ? 10 : 11)).toEqual([]);
  }
  expect((await new AxeBuilder({ page: reopened }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
});

test("Strategies preserves both filters when the next choice is made before the first render arrives", async ({ page }) => {
  await page.goto("/audit/strategies");
  await page.route("**/audit/strategies?**", async route => {
    await new Promise(resolve => setTimeout(resolve, 500));
    await route.continue();
  });
  await page.getByRole("combobox", { name: "Gameweek results" }).selectOption("gw-20");
  await page.getByRole("combobox", { name: "Rank by" }).selectOption("rewards");
  await expect(page).toHaveURL(/resultsGw=gw-20.*rankBy=rewards/);
  await expect(page.getByRole("combobox", { name: "Gameweek results" })).toHaveValue("gw-20");
  await expect(page.getByRole("combobox", { name: "Rank by" })).toHaveValue("rewards");
});

test("Lineups week rows open to the comparison of your lineups, Sofix's and the strategies'", async ({ page }) => {
  await page.goto("/audit/lineups");
  const week = page.getByRole("list", { name: "Week by week" }).getByRole("listitem").first();
  await week.locator("summary").click();
  await expect(page.getByRole("region", { name: "LaLiga" })).toContainText("Fits: Keeper with his defender");
});
