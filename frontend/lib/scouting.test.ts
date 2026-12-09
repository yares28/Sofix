import { describe, expect, it } from "vitest";
import { scoutLine, type Scouting } from "./scouting";

const record = { gems: { edge: [6.7, 9.2] as [number, number], regular: [0.2, 0.4] as [number, number], starts: 967, seasons: "2024-2026" }, comebacks: { level: [97, 103] as [number, number], returns: 266, seasons: "2023-2026" } };
const scouting: Scouting = {
  at: "2026-12-09T00:00:00Z",
  gems: [{ slug: "gem", pos: "MID", level: 52.4, cost: 40.2, gap: 12.2, starts: 3, last: [] }],
  comebacks: [
    { slug: "back", pos: "DEF", level: 50, missed: 5, out: "2026-10-04", back: "2026-11-08", since: [55, 60, 50], share: 110 },
    { slug: "one", pos: "DEF", level: 50, missed: 4, out: "2026-10-04", back: "2026-11-08", since: [39], share: 78 },
    { slug: "bench", pos: "FWD", level: 58, missed: 6, out: "2026-10-18", back: "2026-11-30", since: [], share: null },
    { slug: "out", pos: "FWD", level: 58.4, missed: 6, out: "2026-10-18", back: null, since: [], share: null },
  ],
  record,
};

describe("the player page's scouting line", () => {
  it("says how a returner is doing, how long a regular has been out, or what makes a gem, and links to its view", () => {
    expect(scoutLine(scouting, "back")).toEqual({ text: "Back 3 starts, 110% of his old level", view: "comebacks" });
    expect(scoutLine(scouting, "one")?.text).toBe("Back 1 start, 78% of his old level");
    expect(scoutLine(scouting, "bench")?.text).toBe("Back after 6 games out, no start yet");
    expect(scoutLine(scouting, "out")?.text).toBe("Out 6 games, 58 a start before");
    expect(scoutLine(scouting, "gem")).toEqual({ text: "Gem: 52 as a starter, L10 40", view: "gems" });
    expect(scoutLine(scouting, "nobody")).toBeNull();
    expect(scoutLine(null, "gem")).toBeNull();
  });
});
