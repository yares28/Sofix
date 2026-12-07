"use client";

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { readArcadeLineups, type Arcade, type ArcadeLineup } from "../../lib/arcade";
import { baseScore, bigReward, chanceOf, cutLosses, liveLineup, madridDate, planDay, simulate, v3Number, whenLabel, type LiveCard, type Outlook } from "../../lib/arcadePlan";
import { logBatch, sendArcadeLog } from "../../lib/arcadeLog";
import { climbStep, pct, pts } from "./ArcadePlanner";
import NeedPill from "../NeedPill";
import { scoreColour } from "../../lib/cards";
import { needBadge, pointsNeeded } from "../../lib/pointsNeeded";


/** The page's refresh button asks for your lineups' scores with this event (ArcadeView). */
export const SCORES_EVENT = "sofix-arcade-scores";
/** The ring's colour by chance, as the ladder's odds: green from 50%, yellow from 20%, orange under. */
const chanceColour = (p: number) => (p >= 0.5 ? "#46c05a" : p >= 0.2 ? "#e6b91e" : "#ef8a3c");
const LIVE_EVERY_MS = 2 * 60_000; // only while a game of yours is live and the page is in front: Sorare, through your tab, never Neon

/**
 * Step 6: your entered lineups while they play. Dead when the cards still able to score cannot reach the target even at their best;
 * "cut losses" (cancel on Sorare, which costs the life a miss would) only when the cards still to play add more to the next planned
 * lineup than this one has left. Shown here only; nothing is entered or cancelled from Sofix.
 */
export default function ArcadeLive({ arcade, outlooks, captainBonus, fresh, onRead }: { arcade: Arcade; outlooks: Map<string, Outlook[]>; captainBonus: number; fresh: boolean; onRead?: (read: { at: number; steps: Map<string, ArcadeLineup[]> }) => void }) {
  const [entered, setEntered] = useState(() => new Map((arcade.board?.steps ?? []).map((s) => [s.id, s.entered])));
  const [now, setNow] = useState(() => Date.now());
  const [state, setState] = useState<"idle" | "reading" | "failed">("idle");
  useEffect(() => {
    setEntered(new Map((arcade.board?.steps ?? []).map((s) => [s.id, s.entered])));
    setNow(Date.now());
  }, [arcade]);
  const refresh = useCallback(async () => {
    setState("reading");
    const read = await readArcadeLineups();
    if (read) { setEntered(read); onRead?.({ at: Date.now(), steps: read }); }
    setNow(Date.now());
    setState(read ? "idle" : "failed");
  }, [onRead]);

  const steps = useMemo(() => arcade.board?.steps ?? [], [arcade]);
  const open = useMemo(() => steps.flatMap((step) => (entered.get(step.id) ?? [])
    .filter((l) => !l.cancelled && !l.draft && (l.live || l.cards.some((c) => !c.kickoff || Date.parse(c.kickoff) + 115 * 60_000 > now)))
    .map((lineup) => ({ step, lineup }))), [steps, entered, now]);
  const anyLive = open.some(({ lineup }) => lineup.live);
  useEffect(() => {
    if (!anyLive) return;
    const timer = setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, LIVE_EVERY_MS);
    return () => clearInterval(timer);
  }, [anyLive, refresh]);

  const find = useCallback((lineup: ArcadeLineup) => (slug: string | null) => {
    const card = lineup.cards.find((c) => c.slug === slug);
    return card?.game ? outlooks.get(card.game)?.find((o) => o.card.slug === slug) ?? null : null;
  }, [outlooks]);
  // Every lineup you entered and what became of it, kept so Sofix can check its chances (plans/arcade-trust.md step 8). Only a board
  // read just now in your Chrome is sent (never a copy), and only when it changed; a lineup is priced as the plan prices one.
  useEffect(() => {
    if (!fresh || !arcade.board) return;
    const price = (lineup: ArcadeLineup, step: (typeof steps)[number]) => {
      const picks = lineup.cards.map((c) => { const o = find(lineup)(c.slug); return o ? { outlook: o, captain: c.captain } : null; });
      if (picks.length !== 5 || picks.some((p) => !p)) return null;
      return chanceOf(simulate(picks as { outlook: Outlook; captain: boolean }[], step.captain ?? captainBonus), step.target);
    };
    // The set's commons go with it (sent only when they changed): the Audit's hindsight is worked out from them (step 10).
    const cards = { start: arcade.set.start, end: arcade.set.end, list: arcade.cards.map(({ slug, player, name, team, teamSlug, teamPicture, picture, positions, bonus }) => ({ slug, player, name, team, teamSlug, teamPicture, picture, positions, bonus })) };
    void sendArcadeLog({ ...logBatch(arcade.set.slug, arcade.board.id, steps, entered, price, Date.now()), cards });
  }, [fresh, arcade, steps, entered, find, captainBonus]);
  const pictures = useMemo(() => new Map(arcade.cards.flatMap((c) => (c.picture ? [[c.slug, c.picture] as const] : []))), [arcade.cards]);
  const busy = useMemo(() => new Set(open.flatMap(({ lineup }) => lineup.cards.flatMap((c) => (c.slug ? [c.slug] : [])))), [open]);
  const infos = useMemo(() => steps.map((s) => ({ number: s.number, target: s.target, lives: s.lineups?.remaining ?? 4, big: bigReward(s.rewards) })), [steps]);

  // The page's one refresh button reads your lineups' scores too (canvas, 7 Dec 2026).
  useEffect(() => {
    const again = () => void refresh();
    window.addEventListener(SCORES_EVENT, again);
    return () => window.removeEventListener(SCORES_EVENT, again);
  }, [refresh]);

  const failed = state === "failed" ? <p className="arc-note is-warn" role="status">{open.length ? "Sorare did not answer; the scores below are from the last read." : "Sorare did not answer; scores could not be refreshed."}</p> : null;
  if (!open.length) return failed;
  return (
    <section className="arc-live" aria-labelledby="arc-live-title" aria-busy={state === "reading"}>
      <h2 id="arc-live-title" className="visually-hidden">Your lineups on Sorare</h2>
      {failed}
      <ul className="arc-races">
        {open.map(({ step, lineup }, index) => {
          const verdict = liveLineup(lineup.cards, step.target, find(lineup), now);
          const toPlay = verdict.cards.filter((c) => c.state === "to play" && c.outlook);
          // What its cards still to play would add to the next planned lineup of their day if this one were cancelled.
          const day = toPlay.length ? madridDate(toPlay.map((c) => c.outlook!.game.kickoff).sort()[0]!) : null;
          let gain = 0;
          if (day && lineup.forfeitable) {
            const pool = [...outlooks.values()].flat().filter((o) => madridDate(o.game.kickoff) === day && Date.parse(o.game.kickoff) > now);
            const freed = new Set(toPlay.map((c) => c.slug));
            const current = arcade.board?.current == null ? step.number : climbStep(arcade);
            const without = planDay(pool, infos, current, captainBonus, busy)[0]?.chance ?? 0;
            const withCards = planDay(pool, infos, current, captainBonus, new Set([...busy].filter((s) => !freed.has(s))))[0]?.chance ?? 0;
            gain = Math.max(0, withCards - without);
          }
          const cut = cutLosses(verdict, gain, lineup.forfeitable);
          // Each card's pill, as on Home's Sorare tab: what he still needs, or "60 ▲6" while he plays (score timelines step A).
          const needs = pointsNeeded(step.target, verdict.cards.map((c) => ({
            multiplier: c.bonus, state: c.state === "played" ? "finished" as const : c.state, raw: c.state === "to play" ? null : c.points / (c.bonus || 1),
            add: c.add, left: c.left,
          })));
          const xsOf = (c: LiveCard) => (c.outlook ? v3Number(c.outlook) ?? baseScore(c.outlook) : null);
          const xs = verdict.cards.map(xsOf);
          // The lineup's xScore: each card's xS with its bonus, before kick-off; a card with none leaves it unknown, never a guess.
          const xScore = xs.every((x) => x !== null) ? xs.reduce((sum, x, i) => sum + x! * verdict.cards[i]!.bonus, 0) : null;
          const xds = verdict.cards.map((c) => c.outlook?.xd ?? null);
          const xd = xds.every((x) => x !== null) ? xds.reduce((sum, x) => sum + x!, 0) : null;
          const minute = Math.max(-1, ...lineup.cards.flatMap((c) => (typeof c.minute === "number" ? [c.minute] : [])));
          const ring = verdict.dead ? 0 : verdict.chance;
          return (
            <li key={lineup.id} className={`arc-race${verdict.dead ? " is-dead" : ""}`} style={{ "--i": index } as CSSProperties}>
              <div className="arc-race-main">
                <p className="arc-race-head">
                  <b>On Sorare</b><span>Step {step.number} · {step.target}</span>
                  {lineup.live ? <span className="arc-live-chip"><i aria-hidden="true" />Live{minute >= 0 ? ` ${minute}'` : ""}</span> : null}
                </p>
                <ol className="arc-race-cards">
                  {verdict.cards.map((c, i) => {
                    const picture = c.outlook?.card.picture ?? pictures.get(c.slug ?? "") ?? null;
                    const raw = c.state === "to play" ? null : c.points / (c.bonus || 1);
                    const hex = scoreColour(raw), small = scoreColour(xs[i] ?? null);
                    const captain = lineup.cards.find((a) => a.slug === c.slug)?.captain;
                    return (
                      <li key={c.slug ?? i} data-state={c.state} className={c.state === "played" && c.points === 0 ? "is-zero" : undefined}>
                        <span className="arc-race-art">
                          {picture
                            // eslint-disable-next-line @next/next/no-img-element -- Sorare's card art, as on the other pages
                            ? <img src={picture} alt={c.name} width={96} height={154} loading="lazy" />
                            : <span className="arc-card-blank" role="img" aria-label={c.name}>{c.name}</span>}
                          <NeedPill badge={needBadge(needs, i, step.target, !!captain)} />
                        </span>
                        {captain ? <b className="arc-race-cap" title="Captain">C</b> : null}
                        <span className="arc-race-hexes">
                          <span className="arc-hex" style={{ background: hex.fill, color: hex.ink }} aria-label={raw === null ? `${c.name} plays ${c.outlook ? whenLabel(Date.parse(c.outlook.game.kickoff), now) : "later"}` : `${c.name}: ${pts(raw)} ${c.state === "live" ? "so far" : "scored"}`}>{raw === null ? "–" : Math.round(raw)}</span>
                          <span className="arc-hex is-small" style={{ background: small.fill, color: small.ink }} aria-label={xs[i] == null ? "xS unavailable" : `xS ${Math.round(xs[i]!)}`}>{xs[i] == null ? "—" : Math.round(xs[i]!)}</span>
                        </span>
                        <small className="arc-race-when">{c.state === "to play" ? (c.outlook ? whenLabel(Date.parse(c.outlook.game.kickoff), now) : "to play") : c.state === "live" ? (c.left !== null ? `${Math.round(c.left)}' left` : "live") : c.points === 0 ? "did not score" : "played"}</small>
                      </li>
                    );
                  })}
                </ol>
                {cut ? <p className="arc-advice"><b>Cut losses: cancel it on Sorare</b> (costs a life, as a miss would). Its cards still to play raise the next lineup&apos;s chance by {pct(gain)}, more than the {pct(verdict.chance)} this one has left.</p> : null}
                {verdict.dead && !lineup.forfeitable ? <p className="arc-sub">Sorare no longer lets it be cancelled.</p> : null}
              </div>
              <dl className="arc-race-stats">
                <div className="is-x"><dt>xScore</dt><dd>{xScore === null ? "—" : pts(xScore)}</dd></div>
                <div className="is-now"><dt>So far</dt><dd>{pts(verdict.now)}</dd>{Number.isFinite(verdict.ceiling) ? <small>at most {pts(verdict.ceiling)}</small> : null}</div>
                <div><dt>xD</dt><dd>{xd === null ? "—" : xd.toFixed(1)}</dd></div>
              </dl>
              <figure className="arc-race-ring">
                <span role="img" aria-label={verdict.dead ? `Dead: even at their best its cards cannot reach ${step.target}` : `${pct(verdict.chance)} chance to reach ${step.target}`} style={{ "--p": ring, "--ring": verdict.dead ? "#c0433f" : chanceColour(ring) } as CSSProperties}>
                  <b>{verdict.dead ? "Dead" : pct(verdict.chance)}</b>
                </span>
                <figcaption>to reach {step.target}</figcaption>
              </figure>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
