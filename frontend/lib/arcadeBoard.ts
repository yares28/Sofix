import type { Arcade, ArcadeLineup } from "./arcade";
import { bigReward, cashOf, liveLineup, SETTLES_AFTER_MS, type Outlook, type StepInfo } from "./arcadePlan";

/** Where an Arcade climb starts, shared by the Arcade page and the extension's dock (plans/dock-v2.md). */

/** Each step's target, lives left (Sorare's count for a started step, else the full 4) and whether its reward is big. */
export function stepInfos(arcade: Arcade): StepInfo[] {
  return (arcade.board?.steps ?? []).map((s) => ({ number: s.number, target: s.target, lives: s.lineups?.remaining ?? s.lineups?.max ?? 4, big: bigReward(s.rewards), cash: cashOf(s.rewards) }));
}

/** A lineup on Sorare still waiting or playing: not cancelled, not a draft, a card not locked yet or a game live. */
const running = (l: ArcadeLineup) => !l.cancelled && !l.draft && (l.live || l.cards.some((c) => !c.locked));
/** When a lineup on Sorare settles: its last game's kick-off plus the time Sorare takes to count it. */
const settlesOf = (l: ArcadeLineup) => Math.max(0, ...l.cards.map((c) => (c.kickoff ? Date.parse(c.kickoff) : 0))) + SETTLES_AFTER_MS;

/**
 * The chance each lineup still running clears its step, worked out live (liveLineup: a card on the pitch adds only over the minutes
 * left); null for a lineup with a card still to score and no forecast for his game, which is never priced as a guess.
 */
export function runningChances(lineups: ArcadeLineup[], target: number, outlooks: Outlook[], now: number): (number | null)[] {
  return lineups.map((l) => {
    const outlookOf = (slug: string | null) => {
      const game = l.cards.find((c) => c.slug === slug)?.game;
      return outlooks.find((o) => o.card.slug === slug && o.game.id === game) ?? null;
    };
    const verdict = liveLineup(l.cards, target, outlookOf, now);
    return verdict.cards.some((c) => c.state !== "played" && !c.outlook) ? null : verdict.chance;
  });
}

/**
 * Where the climb starts. With lineups running on the current step and every one of them priced (`outlooks` given), there and now,
 * with their live chance (step O, 7 Dec 2026): the climb decides whether to insure them before they settle. Otherwise: with lives left,
 * there and now; with none left but lineups waiting, as if the first to settle clears it, the next step from then, its lives less the
 * waiting lineups that have not started by then (they move on with you, owner's answer 8). Cards in a running lineup are held until it settles.
 */
export function climbStart(arcade: Arcade, steps: StepInfo[], current: number, outlooks: Outlook[] | null = null, now = Date.now()) {
  const step = arcade.board?.steps.find((s) => s.number === current);
  const waiting = (step?.entered ?? []).filter(running);
  // Locked: Sorare will not let it leave its lineup any more (its card is locked, or the lineup cannot be edited: on 23 Nov 2026 both
  // step 4 lineups locked whole at their first kick-off); otherwise it can still be taken out, and Pick teams offers it.
  const held = (arcade.board?.steps ?? []).flatMap((s) => s.entered.filter(running).flatMap((l) => l.cards.flatMap((c) => (c.slug ? [{ card: c.slug, until: settlesOf(l), locked: c.locked || !l.updatable, step: s.number }] : []))));
  const lives = steps.find((s) => s.number === current)?.lives ?? 4;
  const chances = outlooks && step && waiting.length ? runningChances(waiting, step.target, outlooks, now) : null;
  if (chances && chances.every((p) => p !== null)) {
    // Rounded to a point: the plan is worked out again only when the live chance really moved, not at every read.
    const clear = Math.round((1 - chances.reduce((miss, p) => miss * (1 - p!), 1)) * 100) / 100;
    return { start: { step: current, lives, notBefore: null, held, pending: { clear, settles: Math.max(...waiting.map(settlesOf)) } }, waiting, after: null, chances: chances as number[] };
  }
  if (lives > 0 || !waiting.length || current >= (steps.at(-1)?.number ?? 1)) return { start: { step: current, lives, notBefore: null, held }, waiting, after: null, chances: null };
  const first = waiting.reduce((a, b) => (settlesOf(a) <= settlesOf(b) ? a : b));
  const at = settlesOf(first);
  const movingOn = waiting.filter((l) => l !== first && l.cards.every((c) => !c.kickoff || Date.parse(c.kickoff) > at)).length;
  return { start: { step: current + 1, lives: Math.max(0, 4 - movingOn), notBefore: at, held }, waiting, after: { at, movingOn }, chances: null };
}

/**
 * The step the climb is on, the one Sorare's compose page lets you play: Sorare's current step, moved past every step already cleared
 * (Sorare keeps naming a cleared step until its reward is claimed: on 1 Nov 2026 the page said step 2 · 300 while lineups went on
 * step 3 · 360). Every number on the page reads this one step.
 */
export function climbStep(arcade: Arcade): number {
  const steps = arcade.board?.steps ?? [];
  let current = arcade.board?.current ?? 1;
  while (["CLAIMABLE", "CLAIMED"].includes(steps.find((s) => s.number === current)?.state ?? "") && steps.some((s) => s.number === current + 1)) current += 1;
  return current;
}
