"use client";

import { useNavigationRouter } from "./navigation/NavigationProvider";

import Link from "./navigation/NavigationLink";
import { useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { findPlayers, searchPlayerHref, type SearchPlayer } from "../lib/playerSearch";
import SorareImage from "./play/SorareImage";

// Read once per page load, when the search first opens; never refetched (Neon egress, AGENTS.md "Neon projects").
let index: Promise<SearchPlayer[]> | null = null;
const loadIndex = () => (index ??= fetch("/api/players").then((r) => (r.ok ? r.json() : [])).catch(() => { index = null; return []; }));

/** A name typed, its player picked: the field and the list under it (`pop` floats the list). `href` is the page a player opens. */
export function PlayerPicker({ href, onDone, focused = false, id, pop = false }: { href: (slug: string) => string; onDone?: () => void; focused?: boolean; id?: string; pop?: boolean }) {
  const [query, setQuery] = useState("");
  const [players, setPlayers] = useState<SearchPlayer[] | null>(null);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const router = useNavigationRouter();
  const list = useId();
  useEffect(() => { if (focused) input.current?.focus(); }, [focused]);

  const found = players ? findPlayers(players, query) : [];
  const done = () => { setQuery(""); onDone?.(); };
  const go = (p: SearchPlayer | undefined) => {
    if (!p) return;
    done();
    router.push(href(p.slug));
  };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, found.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); go(found[active]); }
    else if (e.key === "Escape") done();
  };
  const results = !query.trim() ? null : found.length ? (
    <ul id={list} role="listbox" aria-label="Players">
      {found.map((p, i) => (
        <li key={p.slug} id={`${list}-${i}`} role="option" aria-selected={i === active} onPointerEnter={() => setActive(i)}>
          <Link href={href(p.slug)} tabIndex={-1} onClick={done}>
            <span className="art"><SorareImage src={p.pic} width={24} height={39} /></span>
            <span><b>{p.name}</b>{p.club ? <small>{p.club}</small> : null}</span>
          </Link>
        </li>
      ))}
    </ul>
  ) : (
    <p role="status">{players ? "No player found" : "Loading players…"}</p>
  );

  return (
    <>
      <input
        ref={input}
        id={id}
        type="search"
        name="player-search"
        autoComplete="off"
        placeholder="Player name"
        aria-label={id ? undefined : "Player name"}
        role="combobox"
        aria-expanded={found.length > 0}
        aria-controls={list}
        aria-activedescendant={found[active] ? `${list}-${active}` : undefined}
        value={query}
        onFocus={() => loadIndex().then(setPlayers)}
        onChange={(e) => { setQuery(e.target.value); setActive(0); }}
        onKeyDown={key}
      />
      {pop && results ? <div className="nav-search-pop">{results}</div> : results}
    </>
  );
}

/** Closes what is open when the press is outside of it. */
export function useAway<T extends HTMLElement>(open: boolean, close: () => void) {
  const box = useRef<T>(null);
  const closing = useRef(close);
  useEffect(() => { closing.current = close; });
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) closing.current(); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  return box;
}

/** The top bar's search: a name opens his player page. */
export default function PlayerSearch() {
  const [open, setOpen] = useState(false);
  const search = useSearchParams();
  const box = useAway<HTMLDivElement>(open, () => setOpen(false));

  return (
    <div className="nav-search" ref={box}>
      <button type="button" className="theme-switch" aria-label="Search players" aria-expanded={open} title="Search players" onClick={() => setOpen((o) => !o)}>
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
      </button>
      {open ? <div className="nav-search-pop"><PlayerPicker focused href={(slug) => searchPlayerHref(slug, search)} onDone={() => setOpen(false)} /></div> : null}
    </div>
  );
}
