"use client";

import { createContext, useContext, type ReactNode } from "react";

/** The cap gems of the week (Stats' Gems view), for a mark on their cards in capped lineups. */
const Gems = createContext<ReadonlySet<string>>(new Set());

export function GemsProvider({ slugs, children }: { slugs: string[]; children: ReactNode }) {
  return <Gems.Provider value={new Set(slugs)}>{children}</Gems.Provider>;
}

/** A small gem on his card when he is one: he costs his bench average against the cap and scores like a starter when he starts. */
export function GemMark({ player }: { player: string }) {
  return useContext(Gems).has(player) ? (
    <span className="sk-mark" title="Gem: scores like a starter when he starts, costs his bench average against the cap">
      <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
        <path d="M4 2h8l3 4-7 8-7-8z" fill="currentColor" />
      </svg>
      <span className="visually-hidden">Gem</span>
    </span>
  ) : null;
}
