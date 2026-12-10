import { describe, expect, it } from "vitest";
import { curve, likeliest, minutes, offGroups } from "./gamePreview";

describe("game preview", () => {
  it("starts level, adds up to 90 minutes and gives Elche v Sevilla (xG 1.49-1.31) its likeliest scores", () => {
    const c = curve(1.49, 1.31);
    expect(c[0]).toEqual([0, 1, 0]);
    const [ahead, level, behind] = minutes(c);
    expect(ahead + level + behind).toBeCloseTo(90, 6);
    expect([Math.round(ahead), Math.round(level), Math.round(behind)]).toEqual([27, 41, 22]);
    expect(likeliest(1.49, 1.31).map((s) => s.score)).toEqual(["1–1", "1–0", "2–1", "0–1", "1–2", "2–0"]);
  });

  it("puts players who go off within two minutes of each other on one marker", () => {
    const p = (slug: string, off: number) => ({ slug, name: slug, off, of: 6, starts: 10 });
    expect(offGroups([p("nino", 69), p("sangare", 68), p("stassin", 75)]).map((g) => g.map((x) => x.slug))).toEqual([["sangare", "nino"], ["stassin"]]);
  });
});
