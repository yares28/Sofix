import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { baseOf, championPool, HOMES, leaguePool, NO_FILTERS, matches, shapeOf, split, versusOf, type Pool, type PoolWire } from "../lib/squadTeam";
import { eur, shortName } from "../lib/squads";
import { offline, resetBackend, smallText } from "./helpers";

// Squads' My team: a team of the owner's own cards. The pool is the route's own answer on the Squads fixture (Celta, Alavés and Elche have
// players), so every price and count expected here is worked out by the same rules the page draws.
type Sent = { id: string; name: string; league: string; cards: { slug: string }[]; gone: boolean };
let sent: Sent[] = [];

test.beforeEach(async ({ page, request }) => {
  await resetBackend(request);
  await offline(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  sent = [];
  // the mock app has no database: this stands in for it, keeping what the page saves
  await page.route("**/api/squad-teams", async (route) => {
    const { teams } = route.request().postDataJSON() as { teams: Sent[] };
    sent = [...teams, ...sent.filter((t) => !teams.some((x) => x.id === t.id))];
    await route.fulfill({ json: { success: true, data: { teams: sent } } });
  });
});

test("a league's prices are never an old answer shown while a new one is fetched", async ({ page }) => {
  expect((await page.request.get("/api/squads-pool/LALIGA")).headers()["cache-control"]).not.toContain("stale-while-revalidate");
});

const wireOf = async (page: Page, query = "") => (await (await page.request.get(`/api/squads-pool/LALIGA${query}`)).json()) as PoolWire;
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
/** A lineup's worth of players with the most starts, one club's two keepers never both. */
const firstTeam = (pool: Pool) => {
  const team: Pool["players"] = [];
  for (const p of [...pool.players].sort((a, z) => z.starts - a.starts)) if (split([...team, p], pool.shape).main.length > team.length) team.push(p);
  return team;
};
async function pick(page: Page, name: string) {
  const dialog = page.getByRole("dialog", { name: /^(Add|Someone)/ });
  await dialog.getByRole("searchbox").fill(name);
  await dialog.getByRole("button", { name: `Choose ${name}`, exact: true }).click();
}

test("a team is built card by card: each position's place, its price, its gaps, a substitute, and it is saved", async ({ page }) => {
  const pool = leaguePool(await wireOf(page)), team = firstTeam(pool);
  expect(team).toHaveLength(5);
  await page.goto("/squads");
  await page.getByRole("group", { name: "Team" }).getByRole("button", { name: "My team" }).click();
  await expect(page.getByRole("heading", { name: "No LaLiga team yet" })).toBeVisible();
  await page.getByRole("button", { name: "New team" }).first().click();
  const choose = page.getByRole("dialog", { name: "New team" });
  await expect(choose.getByRole("button", { name: /Champion.*Seven cards/ })).toBeVisible();
  await choose.getByRole("button", { name: /LaLiga/ }).click();

  const cards = region(page, "The team"), price = page.locator(".sq-price");
  await page.getByRole("textbox", { name: "Team name" }).fill("My LaLiga five");
  const keeper = team.find((p) => p.pos === "GK")!;
  await cards.getByRole("button", { name: "Add a goalkeeper" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a goalkeeper" });
  await expect(dialog.getByRole("group", { name: "Position" })).toHaveCount(0); // the place says the position
  await pick(page, keeper.name);
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(price).toHaveText(eur(baseOf([keeper], pool, true).w.toBuy));
  await expect(page.getByText(/^Still needs a defender/)).toBeVisible();

  // the rest at once, from any empty place's dialog once the position is free
  for (const p of team.filter((x) => x !== keeper)) {
    const word = { GK: "goalkeeper", DEF: "defender", MID: "midfielder", FWD: "forward" }[p.pos];
    await cards.getByRole("button", { name: `Add a ${word}` }).first().click();
    await pick(page, p.name);
    await page.getByRole("dialog").getByRole("button", { name: "Add", exact: true }).click();
  }
  const base = baseOf([keeper, ...team.filter((x) => x !== keeper)], pool, true);
  await expect(price).toHaveText(eur(base.w.toBuy));
  const hero = region(page, "Price");
  await expect(hero).toContainText(`${base.w.five} of ${base.w.rounds}`);
  await expect(hero.getByText("What one more card buys")).toBeVisible();
  await expect(region(page, "My teams").getByRole("listitem")).toHaveCount(1);

  // a gameweek without a full five is a way in: whoever played it
  const gap = base.w.gaps.at(-1)!;
  await region(page, "Who played").getByRole("button", { name: `No five in gameweek ${gap + 1}: find who played` }).click();
  const find = page.getByRole("dialog", { name: "Add a player" });
  const hits = matches(pool, pool.players.filter((p) => !team.includes(p)), { ...NO_FILTERS, weeks: [gap] }, true).hits;
  await expect(find.getByText(new RegExp(`^${hits.length} players?$`))).toBeVisible();
  await find.getByRole("listitem").first().getByRole("button", { name: /^Choose/ }).click();
  await find.getByRole("button", { name: "Add", exact: true }).click();
  await expect(cards.getByRole("heading", { name: "Substitutes · 1" })).toBeVisible();

  await expect.poll(() => sent[0]?.cards.length).toBe(6);
  expect(sent[0]).toMatchObject({ name: "My LaLiga five", league: "LALIGA", gone: false });
  // another visit on this device finds it again
  await page.goto("/squads?team=mine");
  await expect(page.getByRole("textbox", { name: "Team name" })).toHaveValue("My LaLiga five");
  await expect(price).toBeVisible();
});

test("every filter narrows the players, and clearing them brings everyone back", async ({ page }) => {
  const pool = leaguePool(await wireOf(page));
  await page.goto("/squads?team=mine");
  await page.getByRole("button", { name: "New team" }).last().click();
  await region(page, "The team").getByRole("button", { name: "Add a defender" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a defender" });
  const from = pool.players.filter((p) => p.pos === "DEF");
  const says = (f: Partial<typeof NO_FILTERS>) => expect(dialog.locator(".tb-rail-top b")).toHaveText(new RegExp(`^${matches(pool, from, { ...NO_FILTERS, ...f }, true).hits.length} defenders?$`));
  await says({});
  const celta = pool.clubs.findIndex((c) => c.name === "Celta de Vigo");
  await dialog.getByRole("button", { name: "Celta de Vigo" }).click();
  await says({ clubs: [celta] });
  await dialog.getByRole("group", { name: "Share of games started" }).getByRole("button", { name: "50%" }).click();
  await says({ clubs: [celta], starts: 0.5 });
  await dialog.getByRole("group", { name: "Average a start" }).getByRole("button", { name: "45+" }).click();
  await says({ clubs: [celta], starts: 0.5, avg: 45 });
  await dialog.getByRole("button", { name: "Clear 3 filters" }).click();
  await says({});
  for (const [label, flag] of [["My cards", "own"], ["On sale now", "listed"], ["No injury or ban", "fit"], ["Started his last 3", "last3"], ["Under 23", "u23"], ["No European games", "noeu"]] as const) {
    await dialog.getByRole("switch", { name: label }).click();
    await says({ flags: [flag] });
    await dialog.getByRole("switch", { name: label }).click();
  }
  await dialog.getByRole("slider", { name: "Highest price" }).fill("4");
  await says({ hi: 4 });
  await dialog.getByRole("combobox", { name: "Sort" }).selectOption("cheap");
  const euros = (await dialog.locator(".tb-grid .sq-buy s").allInnerTexts()).map((t) => Number(t.replace(/[^\d.]/g, "")));
  const free = await dialog.locator(".tb-grid .sq-buy s[data-owned]").count();
  expect(euros.slice(free)).toEqual([...euros.slice(free)].sort((a, z) => a - z));
  await dialog.getByRole("searchbox").fill("nobody is called this");
  await expect(dialog.getByText("Nobody fits all of these")).toBeVisible();
  await dialog.getByRole("button", { name: "Clear the filters" }).click();
  await says({});
  expect((await new AxeBuilder({ page }).include(".tb-ad").analyze()).violations).toEqual([]);
});

test("a published team is copied, a card of it swapped, benched, removed and brought back", async ({ page }) => {
  await page.goto("/squads?club=Celta%20de%20Vigo");
  const price = await page.locator(".sq-price").innerText();
  await page.getByRole("link", { name: "Copy to My team" }).click();
  await expect(page.getByRole("textbox", { name: "Team name" })).toHaveValue("Celta de Vigo");
  await expect(page.locator(".sq-price")).toHaveText(price); // the same cards at the same prices
  await expect(page).not.toHaveURL(/copy=/);

  const pool = leaguePool(await wireOf(page)), cards = region(page, "The team");
  await expect.poll(() => sent[0]?.cards.length).toBeGreaterThan(4);
  const team = sent[0]!.cards.map((c) => pool.by.get(c.slug)!), s = split(team, pool.shape);
  const main = s.main.find((p) => p.pos === "DEF")!;
  await cards.getByRole("button", { name: main.name, exact: true }).click();
  const sheet = page.getByRole("dialog", { name: main.name });
  await sheet.getByRole("button", { name: "Replace him" }).click();
  const swap = page.getByRole("dialog", { name: `Someone for ${shortName(main.name)}` });
  const other = pool.players.find((p) => p.pos === "DEF" && !team.includes(p) && p.starts > 3)!;
  await pick(page, other.name);
  await swap.getByRole("button", { name: "Swap", exact: true }).click();
  await expect(cards.getByRole("button", { name: other.name, exact: true })).toBeVisible();
  await cards.getByRole("button", { name: `Bring ${shortName(main.name)} back` }).click();
  await expect(cards.getByRole("button", { name: main.name, exact: true })).toBeVisible();

  await cards.getByRole("button", { name: main.name, exact: true }).click();
  await sheet.getByRole("button", { name: "Remove" }).click();
  await expect(page.locator(".sq-price-side b")).toHaveText(`${team.length - 1} cards`);

  // two teams: duplicate, find by name and price, delete, bring back
  const saved = region(page, "My teams");
  await page.getByRole("button", { name: "Duplicate Celta de Vigo" }).first().click();
  await expect(saved.getByRole("listitem")).toHaveCount(2);
  await saved.getByRole("textbox").fill("0");
  await expect(saved.getByText("No team matches these filters.")).toBeVisible();
  await saved.getByRole("textbox").fill("");
  await saved.getByRole("combobox", { name: "Club" }).selectOption("Celta de Vigo");
  await expect(saved.getByRole("listitem")).toHaveCount(2);
  await saved.getByRole("button", { name: "Delete Celta de Vigo copy" }).click();
  await expect(saved.getByRole("listitem")).toHaveCount(1);
  await page.getByRole("button", { name: "Bring Celta de Vigo copy back" }).click();
  await expect(saved.getByRole("listitem")).toHaveCount(2);
});

test("each card has its own way out and its own classic choice, and the price follows", async ({ page }) => {
  const wire = await wireOf(page), five = firstTeam(leaguePool(wire));
  // the fixture's players get a classic card for sale each, so that any of them can be the one
  const dear = { ...wire, players: wire.players.map((p) => ({ ...p, owned: false, ownedClassic: false, classic: Math.round(p.eur * 50) / 100 })) };
  await page.route("**/api/squads-pool/LALIGA?*", (route) => route.fulfill({ json: dear }));
  const pool = leaguePool(dear), team = five.map((p) => pool.by.get(p.slug)!), price = page.locator(".sq-price"), cards = region(page, "The team");
  const costs = (pick?: string | null, its = team) => expect(price).toHaveText(eur(baseOf(its, pool, true, pick).w.toBuy));
  await page.goto(`/squads?team=mine&name=Five&copy=${team.map((p) => p.slug).join(",")}`);
  await costs();
  const auto = baseOf(team, pool, true).w.classic!, other = team.find((p) => p !== auto)!;
  await cards.getByRole("button", { name: `In-season: play ${shortName(other.name)}'s classic card` }).click();
  await costs(other.slug);
  await expect(cards.getByRole("button", { name: /^Classic: / })).toHaveCount(1); // one classic card in a lineup
  await expect.poll(() => (sent[0] as Sent & { classic?: string | null } | undefined)?.classic).toBe(other.slug);
  await cards.getByRole("button", { name: /^Classic: / }).click();
  await costs(null);
  await expect(cards.getByRole("button", { name: /^Classic: / })).toHaveCount(0);
  await cards.getByRole("button", { name: "Cheapest classic" }).click();
  await costs();

  await cards.getByRole("button", { name: `Remove ${other.name}`, exact: true }).click();
  await costs(undefined, team.filter((p) => p !== other));
  const back = cards.getByRole("button", { name: `Bring ${shortName(other.name)} back` });
  await expect(back).toBeFocused();
  await back.press("Enter");
  await costs();
});

test("Who played opens on the whole season, names the gameweeks and who each club met, home at the left", async ({ page }) => {
  const pool = leaguePool(await wireOf(page)), team = firstTeam(pool);
  await page.goto(`/squads?team=mine&name=Five&copy=${team.map((p) => p.slug).join(",")}`);
  const strip = region(page, "Who played, by gameweek");
  await expect(page.getByRole("combobox", { name: "Gameweeks shown" })).toHaveValue("season");
  await expect(strip.getByRole("columnheader", { name: /^gameweek \d+,/ })).toHaveCount(pool.rounds.length);
  await expect(strip.getByText("GW1", { exact: true })).toBeVisible();
  const p = team.find((x) => x.played.includes("S"))!, i = p.played.indexOf("S"), v = versusOf(pool, p.slug, i)!;
  const met = strip.getByRole("img", { name: new RegExp(`^${v.home ? "home to" : "away at"} ${v.opponent}: `) }).first();
  await expect(met).toBeAttached();
  for (const side of await strip.locator("td .tb-vs").evaluateAll((all) => all.map((n) => [n.getAttribute("title")!.startsWith("home"), n.firstChild!.nodeType === Node.TEXT_NODE]))) expect(side[0]).toBe(side[1]);

  // a saved team wears its clubs' crests
  const names = [...new Set(team.map((x) => pool.clubs[x.club]!.name))];
  for (const name of names) await expect(region(page, "My teams").getByRole("listitem").getByRole("img", { name })).toBeVisible();
  // a right click on someone while adding opens his summary, and leaves him unpicked
  await region(page, "The team").getByRole("button", { name: "Add a defender" }).click();
  const tile = page.getByRole("dialog", { name: "Add a defender" }).getByRole("button", { name: /^Choose / }).first(), name = (await tile.getAttribute("aria-label"))!.slice(7);
  await tile.click({ button: "right" });
  await expect(page.getByRole("dialog", { name })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tile).toHaveAttribute("aria-pressed", "false");
});

test("a Champion team takes seven cards from the top leagues and plays Champion alone", async ({ page }) => {
  const wire = await wireOf(page);
  // the fixture has LaLiga alone: the same players stand in for the other leagues, under their own names
  const clone = (home: (typeof HOMES)[number]): PoolWire => (home === "LALIGA" ? wire : {
    ...wire, code: home, clubs: wire.clubs.map((c) => ({ ...c, name: `${c.name} ${home}` })), players: wire.players.map((p) => ({ ...p, slug: `${p.slug}-${home.toLowerCase()}`, name: `${p.name} ${home}` })),
  });
  const lines = [{ score: 330, cash: 0, essence: 500, card: false }, { score: 420, cash: 5, essence: 0, card: false }, { score: 520, cash: 0, essence: 0, card: true }];
  const wires = HOMES.filter((h) => h !== "SA").map((h) => ({ ...clone(h), champion: lines }));
  await page.route("**/api/squads-pool/**", async (route) => {
    const w = wires.find((x) => route.request().url().includes(`/${x.code}`));
    await (w ? route.fulfill({ json: w }) : route.fulfill({ status: 404, json: { error: "Not written yet." } }));
  });
  const pool = championPool(wires), team = firstTeam(pool);
  expect(team).toHaveLength(shapeOf("CH").size);
  // "Copy to My team" builds the same team a person would pick one by one
  await page.goto(`/squads?team=mine&league=CH&name=Weekend&copy=${team.map((p) => p.slug).join(",")}`);
  await expect(page.getByRole("textbox", { name: "Team name" })).toHaveValue("Weekend");
  await expect(page.getByRole("group", { name: "Season" })).toHaveCount(0);
  await expect(page.getByText("Serie A joins after the next nightly read.")).toBeVisible();
  const base = baseOf(team, pool, true);
  await expect(page.locator(".sq-price")).toHaveText(eur(base.w.toBuy));
  await expect(region(page, "Price")).toContainText("with a full seven");
  const replay = region(page, "Champion, played all season");
  await expect(replay.getByText("paid in Champion")).toBeVisible();
  await replay.locator(".sq-plot button").first().click();
  const round = page.getByRole("dialog", { name: /^(Gameweek|Weekend) / });
  await expect(round.getByRole("list", { name: "The lineup" }).getByRole("listitem")).toHaveCount(7);
  await page.keyboard.press("Escape");
  // a league, then its clubs
  await region(page, "The team").getByRole("button", { name: "Add any position" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a player" });
  await expect(dialog.getByRole("heading", { name: "Clubs" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Premier League" }).click();
  await expect(dialog.getByRole("button", { name: "Celta de Vigo PL" })).toBeVisible();
  await expect(dialog.getByRole("switch", { name: "In-season card (+5%)" })).toBeVisible();
});

test("a league that fails to load says so and loads on a second try; a save that fails keeps the team on the device", async ({ page }) => {
  let down = true;
  await page.route("**/api/squads-pool/**", (route) => (down ? route.fulfill({ status: 500, json: {} }) : route.fallback()));
  await page.route("**/api/squad-teams", (route) => route.fulfill({ status: 503, json: { success: false } }));
  await page.goto("/squads?team=mine");
  await expect(page.getByRole("heading", { name: "LaLiga's players did not load" })).toBeVisible();
  down = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "No LaLiga team yet" })).toBeVisible();
  await page.getByRole("button", { name: "New team" }).last().click();
  await expect(page.getByText("Saved on this device only")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Team name" })).toHaveValue("New team");
});

for (const width of [1440, 390]) {
  test(`My team and its search fit ${width} px, with readable text and no accessibility faults`, async ({ page }) => {
    const pool = leaguePool(await wireOf(page)), team = firstTeam(pool);
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/squads?team=mine&name=Five&copy=${team.map((p) => p.slug).join(",")}`);
    await expect(region(page, "My teams").getByRole("listitem")).toHaveCount(1);
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await wide()).toBeLessThanOrEqual(0);
    expect(await smallText(page, width < 720 ? 10 : 11)).toEqual([]);
    expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
    await region(page, "The team").getByRole("button", { name: "Add any position" }).click();
    await expect(page.getByRole("dialog", { name: "Add a player" })).toBeVisible();
    expect(await page.locator(".tb-ad").evaluate((n) => [...n.querySelectorAll("*")].filter((x) => x.getBoundingClientRect().right > innerWidth + 1).length)).toBe(0);
    expect(await smallText(page, width < 720 ? 10 : 11)).toEqual([]);
  });
}
