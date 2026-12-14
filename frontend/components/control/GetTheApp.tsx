"use client";

import { useCallback, useEffect, useState } from "react";
import { platformOf, type Platform } from "../../lib/install";
import type { QrCode } from "../../lib/qr";
import { QrMark } from "../QrMark";

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type InstallWindow = Window & { __sofixInstall?: PromptEvent | null; __sofixInstalled?: boolean };

/** Chrome's own install prompt, caught early by the root layout (lib/install.ts INSTALL_CAPTURE_SCRIPT). */
function useInstallPrompt() {
  const [state, setState] = useState({ canInstall: false, installed: false });

  useEffect(() => {
    const w = window as InstallWindow;
    const sync = () => setState({ canInstall: Boolean(w.__sofixInstall), installed: Boolean(w.__sofixInstalled) });
    sync();
    window.addEventListener("sofix-install", sync);
    return () => window.removeEventListener("sofix-install", sync);
  }, []);

  const install = useCallback(async () => {
    const w = window as InstallWindow;
    const event = w.__sofixInstall;
    if (!event) return;
    w.__sofixInstall = null; // a prompt can only be shown once
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === "accepted") w.__sofixInstalled = true;
    window.dispatchEvent(new Event("sofix-install"));
  }, []);

  return { ...state, install };
}

const HOW: Record<Platform, string> = {
  desktop: "In Chrome or Edge: the Install icon at the end of the address bar.",
  ios: "In Safari: Share, then Add to Home Screen.",
  android: "In Chrome: menu ⋮, then Add to Home screen.",
};

/**
 * Install once per device: Chrome's prompt where it exists, the right words elsewhere, and a QR code on the PC
 * for the phone. Hidden inside the installed app itself (CSS `display-mode: standalone`, so no flash).
 */
export default function GetTheApp({ host, qr }: { host: string; qr: QrCode }) {
  const [platform, setPlatform] = useState<Platform>("desktop");
  const { canInstall, installed, install } = useInstallPrompt();

  useEffect(() => setPlatform(platformOf(navigator.userAgent, navigator.maxTouchPoints)), []);

  return (
    <section className="cc-card cc-getapp" aria-labelledby="cc-getapp-title">
      <div>
        <p className="cc-eyebrow">Install once per device</p>
        <h3 id="cc-getapp-title">
          Your icon.
          <br />
          Its own window.
        </h3>
        {installed ? (
          <p className="cc-lede">Installed. Open Sofix from your apps.</p>
        ) : canInstall ? (
          <button type="button" className="cc-btn primary" onClick={install}>
            Install Sofix
          </button>
        ) : (
          <p className="cc-lede">{HOW[platform]}</p>
        )}
        <div className="cc-url">
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <rect x="2.5" y="6" width="9" height="6.5" rx="1.5" fill="currentColor" />
            <path d="M4.5 6V4.5a2.5 2.5 0 0 1 5 0V6" fill="none" stroke="currentColor" strokeWidth="1.6" />
          </svg>
          {host}
        </div>
        {platform === "desktop" && (
          <div className="cc-qrrow">
            <div className="cc-qr">
              <QrMark qr={qr} label={`QR code for ${host}`} />
            </div>
            <span>
              On your phone: scan it,
              <br />
              then Add to Home Screen.
            </span>
          </div>
        )}
      </div>
      <div className="cc-devices" aria-hidden="true">
        <div className="laptop">
          <div className="screen">
            <div className="app">
              <div className="bar2">
                <i />
                <span>Sofix</span>
              </div>
              <div className="content">
                <div />
                <div />
                <div />
                <div />
                <div />
                <div />
              </div>
            </div>
          </div>
          <div className="base" />
        </div>
        <div className="phone">
          <div className="scr">
            <span className="notch" />
            <div className="icons">
              {Array.from({ length: 12 }, (_, i) => (
                <i key={i} className={i === 6 ? "me" : undefined} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
