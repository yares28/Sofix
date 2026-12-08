import { describe, expect, it } from "vitest";
import { causeRows, weekShares, type Misses } from "./misses";

const version: Misses["versions"][string] = {
  cases: 100,
  missed: 40,
  causes: { flow: [10, 150, 6], decisive: [24, 600, 0], none: [6, 70, 3], role: [0, 0, 0] },
  weeks: [
    { week: 12, lock: "2026-11-20T15:00:00Z", cases: 50, causes: { decisive: 12, flow: 4 } },
    { week: 11, lock: "2026-11-13T15:00:00Z", cases: 30, causes: { decisive: 6, none: 6 } },
    { week: 13, lock: "2026-11-27T15:00:00Z", cases: 20, causes: {} },
  ],
};

describe("causeRows", () => {
  it("ranks the causes by misses, each a share of all misses, and leaves out a cause with none", () => {
    expect(causeRows(version).map((r) => [r.cause, r.share])).toEqual([["decisive", 0.6], ["flow", 0.25], ["none", 0.15]]);
    expect(causeRows(undefined)).toEqual([]);
    expect(causeRows({ ...version, missed: 0 })).toEqual([]);
  });
});

describe("weekShares", () => {
  it("gives each gameweek, oldest first, the share of its own misses the cause explains; a week with no miss has none", () => {
    expect(weekShares(version.weeks, "decisive").map((w) => [w.week.week, w.share])).toEqual([[11, 0.5], [12, 0.75], [13, null]]);
  });
});
