"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { applyOp, connection, keyOf, type Watch, type WatchOp, type WatchState } from "../lib/priceWatch";
import type { QrCode } from "../lib/qr";
import { REFRESH_HEADER } from "../lib/refresh";

const URL_ = "/api/price-watch";
const post = async (op: WatchOp): Promise<void> => {
  const res = await fetch(URL_, { method: "POST", keepalive: true, headers: { "content-type": "application/json", [REFRESH_HEADER]: "1" }, body: JSON.stringify(op) });
  if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Not saved. Try again.");
};

/** The watched cards on screen: a change shows at once and is saved when the price has rested, one after another, the last one again when it failed. */
export function useWatches(initial: Watch[]) {
  const [watches, setWatches] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const waiting = useRef(new Map<string, WatchOp>());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const queue = useRef(Promise.resolve());

  const send = useCallback(() => {
    clearTimeout(timer.current);
    queue.current = queue.current.then(async () => {
      for (const [key, op] of [...waiting.current]) {
        try {
          await post(op);
          if (waiting.current.get(key) === op) waiting.current.delete(key);
          if (!waiting.current.size) setError(null);
        } catch (failed) {
          setError(failed instanceof Error && failed.message !== "Failed to fetch" ? failed.message : "Not saved. Try again.");
          return;
        }
      }
    });
  }, []);
  const change = useCallback((op: Exclude<WatchOp, { op: "connect" }>, wait = 0) => {
    setWatches((now) => applyOp({ watches: now, connect: null }, op, new Date())?.watches ?? now);
    waiting.current.set(keyOf(op), op);
    clearTimeout(timer.current);
    if (wait) timer.current = setTimeout(send, wait);
    else send();
  }, [send]);
  const set = useCallback(({ slug, season, side, limit, name, pic, crest }: Omit<Watch, "at">, wait = 0) => change({ op: "set", slug, season, side, limit, name, pic, crest }, wait), [change]);
  const remove = useCallback(({ slug, season, side }: Pick<Watch, "slug" | "season" | "side">) => change({ op: "remove", slug, season, side }), [change]);

  useEffect(() => {
    const leave = () => { if (waiting.current.size) send(); };
    window.addEventListener("pagehide", leave);
    return () => { window.removeEventListener("pagehide", leave); leave(); };
  }, [send]);

  return { watches, set, remove, error, retry: send };
}

const ASK_AFTER = [8, 20, 40, 70, 120, 180, 240, 290]; // seconds after Connect is pressed; the clock hears a Start within a minute

/** The bot's chat for the phone to open: the link, and its QR code. */
export type Scan = { url: string; qr: QrCode };

/**
 * Whether the messages can arrive, and the way to switch them on: a phone opens the chat itself, a computer shows a QR code for the
 * phone, as Telegram may not be on it. Asked after Connect and on coming back to the tab, never on a standing timer.
 */
export function useTelegram(state: Pick<WatchState, "bot" | "connected">) {
  const [link, setLink] = useState(connection(state));
  const [waiting, setWaiting] = useState(false);
  const [scan, setScan] = useState<Scan | null>(null);
  const [failed, setFailed] = useState(false);
  const { bot } = state;

  const connect = async () => {
    if (!bot) return;
    const code = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
    const url = `https://t.me/${bot}?start=${code}`, phone = matchMedia("(pointer: coarse)").matches;
    if (phone) window.open(url, "_blank", "noopener"); // inside the press, or the browser blocks it
    setFailed(false);
    setWaiting(true);
    try {
      await post({ op: "connect", code });
      if (!phone) setScan({ url, qr: (await import("../lib/qr")).qrCode(url) });
    } catch {
      setWaiting(false);
      setFailed(true);
    }
  };

  useEffect(() => {
    if (!waiting) return;
    const stop = () => { setWaiting(false); setScan(null); };
    const ask = async () => {
      if (document.hidden) return;
      const res = await fetch(URL_, { headers: { [REFRESH_HEADER]: "1" } }).catch(() => null);
      const data = res?.ok ? ((await res.json()) as { data: { connected: boolean } }).data : null;
      if (data?.connected) { setLink("on"); stop(); }
    };
    const timers = [...ASK_AFTER.map((s) => setTimeout(ask, s * 1000)), setTimeout(stop, 300_000)];
    document.addEventListener("visibilitychange", ask);
    return () => { timers.forEach(clearTimeout); document.removeEventListener("visibilitychange", ask); };
  }, [waiting]);

  return { link, waiting, scan, failed, connect };
}
