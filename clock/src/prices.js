// Price alerts (plans/price-alerts.md). Every 5 minutes: the cheapest Limited card on sale now of each player the owner watches
// (blocks/price_watch.json, written by the app), from Sorare's public API, and a Telegram message when it goes below or above his price.
// What it saw is blocks/price_watch_state.json, which only this file writes. Vercel and Neon are never asked.
// TELEGRAM_TOKEN is a Worker secret: it is part of Telegram's addresses, so no address or fetch error is ever logged.

const EVERY = 5;
const DAY = 24 * 3_600_000;
const PENDING = 3_600_000; // how long a "Connect Telegram" code waits for its Start
const BATCH = 10; // 12 players fit the 500 a question may cost without a key (read 13 Dec 2026)
const SALES_PAGES = 14; // 50 sales each, the most Sorare gives a page
const SORARE = "https://api.sorare.com/graphql";
export const LIST = "blocks/price_watch.json";
export const STATE = "blocks/price_watch_state.json";

const OFFER = `{ slug pictureUrl
  liveSingleSaleOffer { receiverSide { amounts { eurCents gbpCents usdCents wei } } }
  livePrimaryOffer { price { eurCents gbpCents usdCents wei } } }`;
const PRICES = `query PriceWatch($slugs: [String!]!) {
  players(slugs: $slugs) { slug
    ins: lowestPriceAnyCard(rarity: limited, inSeason: true) ${OFFER}
    cla: lowestPriceAnyCard(rarity: limited, inSeason: false) ${OFFER} }
  config { exchangeRate { ethRates { eurCents gbpCents usdCents } } } }`;
const SALES = `query PriceWatchSales($slug: String!, $since: ISO8601DateTime!, $after: String) {
  anyPlayer(slug: $slug) { ... on Player { tokenPrices(rarity: limited, first: 50, after: $after, since: $since) {
    pageInfo { hasNextPage endCursor } nodes { amounts { eurCents } card { inSeasonEligible } } } } } }`;

/** A price in euro cents: a listing names only its seller's currency, and the others go through Sorare's rates of one ETH. */
export function cents(amounts, eth) {
  if (amounts?.eurCents) return amounts.eurCents;
  if (!eth?.eurCents) return null;
  for (const field of ["gbpCents", "usdCents"]) if (amounts?.[field] && eth[field]) return Math.round((amounts[field] * eth.eurCents) / eth[field]);
  return amounts?.wei ? Math.round((Number(amounts.wei) / 1e18) * eth.eurCents) : null;
}

async function sorare(query, variables, fetch) {
  const response = await fetch(SORARE, {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": "Sofix-clock/1.0 (personal; price alerts)" },
    body: JSON.stringify({ query, variables }),
  });
  if (!response.ok) throw new Error(`Sorare answered ${response.status}`);
  const data = (await response.json()).data;
  if (!data) throw new Error("Sorare gave no data");
  return data;
}

/** Each player's cheapest card of both kinds: {now: cents or null when none is on sale, card, pic}; a kind it could not read is left out. */
async function listings(slugs, fetch) {
  const data = await sorare(PRICES, { slugs }, fetch);
  const eth = data.config?.exchangeRate?.ethRates;
  const out = {};
  for (const player of data.players ?? []) {
    for (const [season, card] of [["in", player.ins], ["cla", player.cla]]) {
      const asks = [card?.liveSingleSaleOffer?.receiverSide?.amounts, card?.livePrimaryOffer?.price].map((a) => cents(a, eth)).filter(Boolean);
      if (!card) out[`${player.slug}.${season}`] = { now: null, card: null, pic: null };
      else if (asks.length) out[`${player.slug}.${season}`] = { now: Math.min(...asks), card: card.slug, pic: card.pictureUrl ?? null };
    }
  }
  return out;
}

const median = (values) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b), mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
};

/** What he usually sells at: the median sale of the last 30 days, in-season and classic. */
async function usualOf(slug, now, fetch) {
  const sales = { in: [], cla: [] };
  let after = null;
  for (let page = 0; page < SALES_PAGES; page++) {
    const part = (await sorare(SALES, { slug, since: new Date(now - 30 * DAY).toISOString(), after }, fetch)).anyPlayer?.tokenPrices;
    if (!part) throw new Error("Sorare gave no sales");
    for (const sale of part.nodes) if (sale.amounts?.eurCents) sales[sale.card?.inSeasonEligible ? "in" : "cla"].push(sale.amounts.eurCents);
    if (!part.pageInfo.hasNextPage) break;
    after = part.pageInfo.endCursor;
  }
  return { at: now.toISOString(), in: median(sales.in), cla: median(sales.cla) };
}

/** One Telegram call. Throws with its status and words, never with the address (it holds the token). */
async function telegram(env, method, body, fetch) {
  let response;
  try {
    response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/${method}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Telegram could not be reached");
  }
  const answer = await response.json().catch(() => null);
  if (response.ok && answer?.ok) return answer.result;
  throw Object.assign(new Error(`Telegram answered ${response.status}: ${answer?.description ?? "no reason"}`), { status: response.status, gone: response.status === 403 || /chat not found/i.test(answer?.description ?? "") });
}

const above = (watch) => watch.side === "above"; // a watch saved before there was a choice is below
const keyOf = (watch) => `${watch.slug}.${watch.season}${above(watch) ? ".above" : ""}`; // as frontend/lib/priceWatch.ts
const euro = (value) => `€${(value / 100).toFixed(2)}`;
const plain = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function tell(env, chat, watch, seen, usual, fetch) {
  const caption = [
    `<b>${plain(watch.name)} ${euro(seen.now)}</b>`,
    `${above(watch) ? "Above" : "Below"} your ${euro(watch.limit)}, ${watch.season === "in" ? "in-season" : "classic"}`,
    ...(usual ? [`Usually sells at ${euro(usual)}`] : []),
  ].join("\n");
  const rest = {
    chat_id: chat, parse_mode: "HTML",
    reply_markup: { inline_keyboard: [[
      { text: "Open on Sorare", url: `https://sorare.com/football/cards/${seen.card}` },
      { text: "Open in Sofix", url: `${env.APP_URL}/prices?show=watching&card=${keyOf(watch)}` },
    ]] },
  };
  if (seen.pic) {
    try {
      return await telegram(env, "sendPhoto", { ...rest, photo: seen.pic, caption }, fetch);
    } catch (error) {
      if (error.status !== 400 || error.gone) throw error; // 400: Telegram would not take the picture
    }
  }
  return telegram(env, "sendMessage", { ...rest, text: caption }, fetch);
}

/** One look at every watched price, and the messages it calls for. */
async function check(env, list, state, now, fetch, log) {
  const watches = list.watches ?? [];
  const at = now.toISOString();
  const slugs = [...new Set(watches.map((w) => w.slug))];
  state.seen = Object.fromEntries(watches.flatMap((w) => { const key = keyOf(w), kept = state.seen?.[key]; return kept ? [[key, kept]] : []; }));
  state.usual = Object.fromEntries(slugs.flatMap((slug) => (state.usual?.[slug] ? [[slug, state.usual[slug]]] : [])));

  const found = {};
  for (let i = 0; i < slugs.length; i += BATCH) {
    try {
      Object.assign(found, await listings(slugs.slice(i, i + BATCH), fetch));
      state.checkedAt = at;
    } catch (error) {
      log.push(`prices: ${error.message}`);
    }
  }
  const hits = [];
  for (const watch of watches) {
    const key = keyOf(watch), up = above(watch), read = found[`${watch.slug}.${watch.season}`];
    if (!read) continue; // not read: the last price stays, with the time it was seen
    let told = state.seen[key]?.told ?? null;
    if (read.now === null) told = up ? told : null; // gone: the next one below is a new card to buy, the next one above is old news
    else if (up ? read.now <= watch.limit : read.now >= watch.limit) told = null; // back on the other side: the next time is news
    else if (told === null || (up ? read.now > told : read.now < told)) hits.push(watch);
    state.seen[key] = { at, ...read, told };
  }

  // What each usually sells at is read once a day, one player a check, those about to be told of first.
  const old = (slug) => !(now - Date.parse(state.usual[slug]?.at) < DAY);
  const due = [...new Set([...(env.TELEGRAM_TOKEN && state.telegram ? hits.map((w) => w.slug) : []), ...slugs])].filter(old);
  for (const slug of due.slice(0, 1)) {
    try {
      state.usual[slug] = await usualOf(slug, now, fetch);
    } catch (error) {
      log.push(`sales: ${error.message}`);
    }
  }

  for (const watch of hits) {
    if (!env.TELEGRAM_TOKEN || !state.telegram) break; // `told` stays empty, so it is said once Telegram is connected
    const seen = state.seen[keyOf(watch)];
    try {
      await tell(env, state.telegram.chat, watch, seen, state.usual[watch.slug]?.[watch.season], fetch);
      seen.told = seen.now;
      log.push("prices: one message sent");
    } catch (error) {
      if (error.gone) state.telegram = null; // the owner blocked or deleted the chat: the app offers Connect again
      log.push(`message: ${error.message}`);
    }
  }
}

/** Waits for the owner's Start, which carries a code the app put in the link. A Start without one is told how to connect, never connected. */
async function connect(env, asked, codes, state, now, fetch, log) {
  const updates = await telegram(env, "getUpdates", { offset: state.offset ?? 0, timeout: 40, allowed_updates: ["message"] }, fetch);
  if (updates.length) state.offset = Math.max(...updates.map((u) => u.update_id)) + 1;
  const starts = updates.map((u) => u.message).filter((m) => m?.chat?.type === "private" && /^\/start\b/.test(m.text ?? ""));
  const codeOf = (message) => message.text.slice("/start ".length);
  const mine = starts.find((m) => codes.includes(codeOf(m)));
  if (!mine) {
    const other = starts.findLast((m) => m.date * 1000 >= Date.parse(asked.at));
    if (!other) return;
    log.push(`connect: a Start ${codeOf(other) ? "with a code that is not ours" : "without a code"}`);
    await telegram(env, "sendMessage", { chat_id: other.chat.id, text: "Not connected yet. In Sofix press Connect Telegram, scan the code it shows, then press Start here." }, fetch);
    return;
  }
  state.telegram = { chat: mine.chat.id, code: codeOf(mine), at: now.toISOString() };
  log.push("Telegram connected");
  await telegram(env, "sendMessage", { chat_id: state.telegram.chat, text: "Connected. Your price alerts come here." }, fetch);
}

/** Every minute: the check on minutes divisible by 5, and a wait for Start while the app has asked to connect. Returns log lines. */
export async function priceWatch(env, now, fetch = globalThis.fetch) {
  if (!env.PAGES) return [];
  const read = async (key) => (await (await env.PAGES.get(key))?.json())?.payload ?? null;
  const save = () => env.PAGES.put(STATE, JSON.stringify({ updatedAt: now.toISOString(), payload: state }), { httpMetadata: { contentType: "application/json" } });
  const list = await read(LIST);
  if (!list && !env.TELEGRAM_TOKEN) return [];
  const looks = now.getUTCMinutes() % EVERY === 0;
  const asked = list?.connect && now - Date.parse(list.connect.at) < PENDING ? list.connect : null;
  const codes = asked ? [asked.code, ...(asked.earlier ?? [])] : []; // pressed again after he scanned: that code still counts
  if (!looks && !(asked && env.TELEGRAM_TOKEN)) return [];
  const state = (await read(STATE)) ?? {};
  const log = [];
  if (looks) {
    try {
      state.bot = env.TELEGRAM_TOKEN ? (await telegram(env, "getMe", {}, fetch)).username : null;
    } catch (error) {
      if (error.status === 401 || error.status === 404) state.bot = null; // not a token Telegram knows
      log.push(`bot: ${error.message}`);
    }
    await check(env, list ?? {}, state, now, fetch, log);
    await save();
  }
  if (asked && env.TELEGRAM_TOKEN && !codes.includes(state.telegram?.code)) {
    try {
      await connect(env, asked, codes, state, now, fetch, log);
    } catch (error) {
      log.push(`connect: ${error.message}`);
    }
    await save();
  }
  return log;
}
