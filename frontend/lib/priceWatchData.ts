import { z } from "zod";
import { cache } from "./cache";
import { block } from "./insightsData";
import { LIST_KEY, readableList, readableState, STATE_KEY, type PlayerSales, type WatchList, type WatchState } from "./priceWatch";

export const loadWatchList = async (): Promise<WatchList> => readableList(await block(LIST_KEY, z.unknown()));
export const loadWatchState = async (): Promise<WatchState> => readableState(await block(STATE_KEY, z.unknown()));

// ---------- one player's prices, straight from Sorare's public API (no key), when his price panel opens
const SORARE = "https://api.sorare.com/graphql";
const DAYS = 30;
const PAGES = 20; // 50 sales each, the most Sorare gives a page; the busiest LaLiga players sell about 700 a month (13 Dec 2026)
const OFFER = `{ liveSingleSaleOffer { receiverSide { amounts { eurCents gbpCents usdCents wei } } } livePrimaryOffer { price { eurCents gbpCents usdCents wei } } }`;
const NOW = `query PriceNow($slug: String!) {
  anyPlayer(slug: $slug) { ... on Player {
    ins: lowestPriceAnyCard(rarity: limited, inSeason: true) ${OFFER}
    cla: lowestPriceAnyCard(rarity: limited, inSeason: false) ${OFFER} } }
  config { exchangeRate { ethRates { eurCents gbpCents usdCents } } } }`;
const SALES = `query PriceSales($slug: String!, $since: ISO8601DateTime!, $after: String) {
  anyPlayer(slug: $slug) { ... on Player { tokenPrices(rarity: limited, first: 50, after: $after, since: $since) {
    pageInfo { hasNextPage endCursor } nodes { date amounts { eurCents } card { inSeasonEligible } } } } } }`;

const Amounts = z.object({ eurCents: z.number().nullish(), gbpCents: z.number().nullish(), usdCents: z.number().nullish(), wei: z.union([z.string(), z.number()]).nullish() }).nullish();
const Rates = z.object({ eurCents: z.number(), gbpCents: z.number(), usdCents: z.number() });
const Offer = z.object({ liveSingleSaleOffer: z.object({ receiverSide: z.object({ amounts: Amounts }).nullish() }).nullish(), livePrimaryOffer: z.object({ price: Amounts }).nullish() }).nullish();
const NowSchema = z.object({ anyPlayer: z.object({ ins: Offer, cla: Offer }), config: z.object({ exchangeRate: z.object({ ethRates: Rates }) }) });
const SalesPage = z.object({ anyPlayer: z.object({ tokenPrices: z.object({
  pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullish() }),
  nodes: z.array(z.object({ date: z.string(), amounts: Amounts, card: z.object({ inSeasonEligible: z.boolean().nullish() }).nullish() })),
}) }) });

async function ask<T>(schema: z.ZodType<T>, query: string, variables: Record<string, string | null>): Promise<T> {
  const response = await fetch(SORARE, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query, variables }), cache: "no-store", signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Sorare answered ${response.status}`);
  return schema.parse(((await response.json()) as { data?: unknown }).data);
}

/** The cheaper of an offer's two kinds in euro cents, its currency taken through Sorare's rates of one ETH (as clock/src/prices.js). */
function asking(offer: z.infer<typeof Offer>, eth: z.infer<typeof Rates>): number | null {
  const cents = [offer?.liveSingleSaleOffer?.receiverSide?.amounts, offer?.livePrimaryOffer?.price].flatMap((a) => {
    const value = a?.eurCents || (a?.gbpCents ? (a.gbpCents * eth.eurCents) / eth.gbpCents : 0) || (a?.usdCents ? (a.usdCents * eth.eurCents) / eth.usdCents : 0) || (a?.wei ? (Number(a.wei) / 1e18) * eth.eurCents : 0);
    return value ? [Math.round(value)] : [];
  });
  return cents.length ? Math.min(...cents) : null;
}

/** His cheapest cards now and every sale of 30 days. Throws when Sorare does not answer; a failure is never cached. */
export const loadPlayerSales = cache(async (slug: string): Promise<PlayerSales> => {
  const since = new Date(Date.now() - DAYS * 86_400_000).toISOString();
  const sales = async () => {
    const out: Record<"in" | "cla", [number, number][]> = { in: [], cla: [] };
    let after: string | null = null;
    for (let page = 0; page < PAGES; page++) {
      const part: z.infer<typeof SalesPage> = await ask(SalesPage, SALES, { slug, since, after }); // each page needs the one before it
      const { nodes, pageInfo } = part.anyPlayer.tokenPrices;
      for (const n of nodes) if (n.amounts?.eurCents) out[n.card?.inSeasonEligible ? "in" : "cla"].push([Math.round(Date.parse(n.date) / 60_000), n.amounts.eurCents]);
      if (!pageInfo.hasNextPage || !pageInfo.endCursor) break;
      after = pageInfo.endCursor;
    }
    return out;
  };
  const [now, sold] = await Promise.all([ask(NowSchema, NOW, { slug }), sales()]);
  const eth = now.config.exchangeRate.ethRates;
  return { in: { now: asking(now.anyPlayer.ins, eth), sales: sold.in }, cla: { now: asking(now.anyPlayer.cla, eth), sales: sold.cla } };
}, ["price-sales-v1"], { revalidate: 300 });
