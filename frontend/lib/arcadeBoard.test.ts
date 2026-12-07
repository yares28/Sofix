import { describe, expect, it } from "vitest";
import type { Arcade, ArcadeAppearance, ArcadeLineup } from "./arcade";
import { climbStart, stepInfos } from "./arcadeBoard";

// Where the climb starts while a lineup of yours still plays on the step (score timelines step O, 7 Dec 2026).
const NOW = Date.parse("2026-12-07T20:30:00Z");
const appearance = (i: number, score: number | null, kickoff: string): ArcadeAppearance => ({
  slug: `c${i}`, player: `p${i}`, name: `P${i}`, captain: i === 0, score, locked: true, kickoff, bonus: 1, game: "Game:g", minute: null, period: "FULL_TIME", field: "ON_FIELD",
});
const lineup = (cards: ArcadeAppearance[]): ArcadeLineup => ({ id: "L", state: "pending", score: null, cancelled: false, live: true, updatable: false, forfeitable: false, draft: false, cards });
const arcade = (entered: ArcadeLineup[], remaining: number): Arcade => ({
  owner: "me", set: { slug: "set", name: "Winter", start: null, end: "2026-12-20T00:00:00Z", leagues: [] }, gems: 0, essence: 0,
  board: { id: "b", config: "c", title: null, end: null, current: 2, restartable: null, steps: [1, 2, 3].map((number) => ({
    id: `s${number}`, number, level: number - 1, title: null, target: 200 + number * 50, originalTarget: null, state: number === 1 ? "CLAIMED" : number === 2 ? "PLAYABLE" : "LOCKED",
    rewards: ["10 gems"], lineups: { max: 4, remaining: number === 2 ? remaining : 4, locked: 0, pending: 0 }, captain: 0.5, collection: null, packs: [], entered: number === 2 ? entered : [],
  })) },
  games: [], cards: [], otherSetCards: 0, cardsCut: false, missions: [],
});

describe("a lineup still playing on the step", () => {
  it("starts the climb on the step with its live chance, not as if it clears", () => {
    // Every game over at 60 a card: 300 against step 2's 300, so it clears for sure.
    const a = arcade([lineup([0, 1, 2, 3, 4].map((i) => appearance(i, 60, "2026-12-07T18:30:00Z")))], 0);
    const { start, after } = climbStart(a, stepInfos(a), 2, [], NOW);
    expect(start).toMatchObject({ step: 2, lives: 0, notBefore: null, pending: { clear: 1, settles: Date.parse("2026-12-07T20:30:00Z") } });
    expect(after).toBeNull();
  });

  it("keeps the old start when a card still to play has no forecast to price it", () => {
    const a = arcade([lineup([0, 1, 2, 3, 4].map((i) => appearance(i, i < 4 ? 60 : null, i < 4 ? "2026-12-07T18:30:00Z" : "2026-12-08T20:00:00Z")))], 0);
    const { start } = climbStart(a, stepInfos(a), 2, [], NOW);
    expect(start.pending).toBeUndefined();
    expect(start).toMatchObject({ step: 3, notBefore: Date.parse("2026-12-08T22:00:00Z") });
  });
});
