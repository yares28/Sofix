"use client";

import { useWeekSuffix } from "../../lib/navWeek";
import Link from "../navigation/NavigationLink";

/** The two sides of Prices: what your cards are worth, and the cards you wait for. */
export default function PricesSwitch({ show }: { show: "mine" | "watching" }) {
  const week = useWeekSuffix();
  return (
    <nav className="s5-seg wa-sw" aria-label="Prices shown">
      <Link href={`/prices${week}`} aria-current={show === "mine" ? "page" : undefined}>My cards</Link>
      <Link href={`/prices${week}${week ? "&" : "?"}show=watching`} aria-current={show === "watching" ? "page" : undefined}>Watching</Link>
    </nav>
  );
}
