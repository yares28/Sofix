import { describe, expect, it } from "vitest";
import { climbPlace, climbSignature, reusable, showable } from "./climbClient";
import type { ClimbArgs } from "./climbClient";

const outlook = (id: string, kickoff: string) => ({ card: { slug: `c-${id}` }, game: { id, kickoff, status: "planned" } }) as unknown as ClimbArgs[0][number];
const args = (kickoff = "2026-11-20T19:30:00Z", lives = 3): ClimbArgs => [[outlook("g1", kickoff)], [{ number: 1, target: 300, lives: 3, big: false }], { step: 1, lives, notBefore: null, held: [] }, 0.5, Date.parse("2026-11-09T12:00:00Z")];

describe("a saved climb", () => {
  const saved = { sig: climbSignature(args()), now: Date.parse("2026-11-09T12:00:00Z") };

  it("is reused on a refresh when nothing it was worked out from has changed", () => {
    expect(reusable(saved, climbSignature(args()), args()[0], Date.parse("2026-11-09T18:00:00Z"))).toBe(true);
  });

  it("is worked out again when a read changed an input", () => {
    expect(reusable(saved, climbSignature(args(undefined, 2)), args()[0], Date.parse("2026-11-09T18:00:00Z"))).toBe(false);
  });

  it("is worked out again once one of its games has kicked off", () => {
    expect(reusable(saved, climbSignature(args()), args()[0], Date.parse("2026-11-20T19:31:00Z"))).toBe(false);
  });

  it("is never reused when nothing was saved", () => {
    expect(reusable(null, climbSignature(args()), args()[0], Date.parse("2026-11-09T18:00:00Z"))).toBe(false);
  });
});

describe("opening Arcade with a saved climb whose start % have changed since", () => {
  // 7 Dec 2026: every visit waited ~40 s for a new plan; the last one shows at once, marked updating, while the new one is worked out.
  const saved = { place: climbPlace(args()), now: Date.parse("2026-11-09T12:00:00Z") };
  const changed = (): ClimbArgs => { const a = args(); return [[{ ...a[0][0], start: 0.9 } as ClimbArgs[0][number]], a[1], a[2], a[3], a[4]]; };

  it("shows it at once when only the reads changed", () => {
    expect(showable(saved, climbPlace(changed()), changed()[0], Date.parse("2026-11-09T18:00:00Z"))).toBe(true);
  });

  it("never shows it for another step or another number of lives", () => {
    expect(showable(saved, climbPlace(args(undefined, 2)), args()[0], Date.parse("2026-11-09T18:00:00Z"))).toBe(false);
  });

  it("never shows it once one of its games has kicked off", () => {
    expect(showable(saved, climbPlace(args()), args()[0], Date.parse("2026-11-20T19:31:00Z"))).toBe(false);
  });

  it("never shows a plan saved before places were kept", () => {
    expect(showable({ now: saved.now }, climbPlace(args()), args()[0], Date.parse("2026-11-09T18:00:00Z"))).toBe(false);
  });
});
