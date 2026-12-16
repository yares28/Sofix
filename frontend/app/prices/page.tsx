import type { Metadata } from "next";
import PricesSwitch from "../../components/cards/PricesSwitch";
import PricesView from "../../components/cards/PricesView";
import WatchingView from "../../components/cards/WatchingView";
import SiteNav from "../../components/SiteNav";
import { loadGrid } from "../../lib/api";
import { block } from "../../lib/insightsData";
import { loadSorare } from "../../lib/playData";
import { PAID_KEY, PaidBlock, withPaid } from "../../lib/prices";
import { loadWatchList, loadWatchState } from "../../lib/priceWatchData";
import { loadSystem } from "../../lib/system";
import { weekContext } from "../../lib/weeks";

export const metadata: Metadata = { title: "Prices · Sofix" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * Prices: what each card of the gallery cost (market credits off, from your payments: lib/prices.ts `withPaid`) and what it is worth
 * now, its cheapest copy listed (backend/app/sorare/sync.py `card_prices`);
 * `?show=watching` is its other side, the cards waited on until one is on sale below or above a price (plans/price-alerts.md).
 */
export default async function Prices({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const single = (key: string) => {
    const value = params[key];
    return typeof value === "string" ? value : undefined;
  };
  const watching = single("show") === "watching";
  const [data, { grid, meta }, system, list, state, paid] = await Promise.all([
    loadSorare(), loadGrid(), loadSystem(), watching ? loadWatchList() : null, watching ? loadWatchState() : null,
    watching ? null : block(PAID_KEY, PaidBlock),
  ]);
  const week = weekContext(grid, data, new Date(), { w: single("w"), gw: single("gw") });
  const collection = withPaid(data?.collection ?? [], paid, data?.user);
  const ready = collection.some((card) => typeof card.value === "number");

  return (
    <>
      <SiteNav meta={meta} system={system} week={week} />
      <main className="s5-main">
        {list && state ? (
          <WatchingView initial={list.watches} state={{ ...state, code: null }} now={new Date().getTime()} card={single("card")} />
        ) : ready ? (
          <PricesView collection={collection} />
        ) : (
          <section className="s5-empty" role="status">
            <PricesSwitch show="mine" />
            <h1>Prices</h1>
            <p>What your cards cost and are worth appears after the next refresh reads it from Sorare.</p>
          </section>
        )}
      </main>
    </>
  );
}
