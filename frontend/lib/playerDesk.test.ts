import { describe, expect, it } from "vitest";
import { crestFor, ordinal, peers, rankGroups } from "./playerDesk";
import type { Sheet, Sheets } from "./playerSheet";

const CRESTS = {
  "FC Barcelona": "barca.png",
  "RCD Espanyol de Barcelona": "espanyol.png",
  "Real Betis Balompié": "betis.png",
  "Real Madrid CF": "madrid.png",
  "Real Sociedad de Fútbol": "sociedad.png",
};

describe("crestFor", () => {
  it("takes the same name, accents ignored", () => {
    expect(crestFor("Real Betis Balompie", CRESTS)).toBe("betis.png");
  });
  it("takes the name holding every word with the fewest besides: Barcelona is FC Barcelona, not Espanyol", () => {
    expect(crestFor("Barcelona", CRESTS)).toBe("barca.png");
    expect(crestFor("Espanyol", CRESTS)).toBe("espanyol.png");
  });
  it("draws a shield (null) when two names tie or none fits, never a wrong crest", () => {
    expect(crestFor("Real", CRESTS)).toBeNull(); // Real Madrid CF and Real Betis Balompié: two words besides each
    expect(crestFor("Girona", CRESTS)).toBeNull();
    expect(crestFor("", CRESTS)).toBeNull();
  });
});

const sheet = (team: string, starts: number, tackles: number, fouls: number, pos: Sheet["pos"] = "DEF"): Sheet => ({
  pos,
  team,
  starts,
  season: { won_tackle: [tackles, 0], fouls: [fouls, 0] },
  seasonStarts: starts,
  l10: {},
  last: [],
  decAll: 0,
  cs: 0,
  pens: 0,
});
const SHEETS: Sheets = {
  asOf: "2026-12-07",
  players: {
    me: sheet("villarreal", 12, 2.0, 1.0),
    a: sheet("getafe", 10, 3.0, 2.0),
    b: sheet("betis", 9, 1.0, 0.5),
    c: sheet("hamburg", 15, 4.0, 3.0),
    few: sheet("getafe", 3, 9.0, 0.1), // under eight starts: not ranked among
    mid: sheet("getafe", 20, 9.0, 0.1, "MID"), // another position
  },
};
const LEAGUES = { villarreal: "LL", getafe: "LL", betis: "LL", hamburg: "BL1" };

describe("peers", () => {
  it("keeps his position with at least eight starts, LaLiga's clubs only when asked", () => {
    expect(peers(SHEETS, "me", LEAGUES, false).map(([k]) => k).sort()).toEqual(["a", "b", "c", "me"]);
    expect(peers(SHEETS, "me", LEAGUES, true).map(([k]) => k).sort()).toEqual(["a", "b", "me"]);
  });
});

describe("rankGroups", () => {
  const rows = (among: ReturnType<typeof peers>) => rankGroups(SHEETS, "me", among).flatMap((g) => g.rows);
  it("ranks him one plus those better, fewer being better for a 'fewest' stat", () => {
    const all = rows(peers(SHEETS, "me", LEAGUES, false));
    expect(all.find((r) => r.name === "Tackles won")).toMatchObject({ rank: 3, of: 4, value: "2.0" });
    expect(all.find((r) => r.name === "Fewest fouls")).toMatchObject({ rank: 2, of: 4, value: "1.0" });
  });
  it("tones the top 15% strong and the bottom 30% weak", () => {
    const all = rows(peers(SHEETS, "me", LEAGUES, false));
    expect(all.find((r) => r.name === "Tackles won")?.tone).toBe("low"); // 3rd of 4
    const laliga = rows(peers(SHEETS, "me", LEAGUES, true));
    expect(laliga.find((r) => r.name === "Tackles won")).toMatchObject({ rank: 2, of: 3, tone: "mid" });
    expect(laliga.find((r) => r.name === "Fewest fouls")).toMatchObject({ rank: 2, of: 3 });
  });
});

describe("ordinal", () => {
  it("says 1st, 2nd, 3rd, 11th, 12th, 13th, 21st, 112th", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 112].map((n) => `${n}${ordinal(n)}`)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "112th"]);
  });
});
