import { describe, expect, it } from "vitest";
import { change, dots, listed, verdictFor, type Verdicts } from "./verdict";

const block: Verdicts = {
  at: "2026-12-10T00:00:00Z", cuts: [3.4, 2.3, 1.4], medians: { FWD: 6.25 },
  players: {
    valera: ["Good buy", 2.37, 14.8, 44.3, 49.6, 0.893, 2.99],
    yamal: ["Sell", 0.05, 0.31, 60, 70, 0.9, 190],
    mbappe: ["Sell", 0.04, 0.25, 62, 68, 0.95, 250],
    gem: ["Gem", 3.6, 22, 40, 45, 0.9, 1.8],
    bench: [null, 0.4, 2.5, 10, 50, 0.2, 4],
  },
  cards: {
    valera: ["Germán Valera", "Elche", null, null, "FWD"], yamal: ["Lamine Yamal", "Barcelona", null, null, "FWD"],
    mbappe: ["Kylian Mbappé", "Real Madrid", null, null, "FWD"], gem: ["A Gem", "Getafe", null, null, "FWD"],
  },
};

describe("verdict", () => {
  it("reads his row, lists the labelled best first (the dearest first among sells) and draws his position's regulars without him", () => {
    expect(verdictFor(block, "valera")).toMatchObject({ label: "Good buy", ppe: 14.8, p: 0.893 });
    expect(verdictFor(block, "bench")?.label).toBeNull();
    expect(verdictFor(block, "nobody")).toBeNull();
    expect(listed(block).map((r) => r.slug)).toEqual(["gem", "valera", "mbappe", "yamal"]);
    expect(dots(block, "FWD", "valera")).toEqual([{ ppe: 0.31, label: "Sell" }, { ppe: 0.25, label: "Sell" }, { ppe: 22, label: "Very good buy" }]);
  });

  it("measures the price against the last sale at least 30 days older, none without one", () => {
    expect(change([["2026-11-01", 4], ["2026-11-09", 3.2], ["2026-12-09", 2.99]])).toBe(-7);
    expect(change([["2026-11-20", 3], ["2026-12-09", 2.99]])).toBeNull();
    expect(change([])).toBeNull();
  });
});
