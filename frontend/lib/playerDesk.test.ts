import { describe, expect, it } from "vitest";
import { crestFor, ordinal, peers, rankGroups, withBoards } from "./playerDesk";
import type { FdrFixture } from "./arcadeFdr";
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
  it("ranks the share of his duels he wins, so few duels lost in few duels is no strength", () => {
    const duel = (won: number, lost: number) => ({ ...sheet("getafe", 10, 1, 1), season: { duel_won: [won, 0], duel_lost: [lost, 0] } }) as Sheet;
    const sheets: Sheets = { asOf: "2026-12-07", players: { me: duel(6, 3), shy: duel(1, 2), none: duel(0, 0) } };
    const found = rankGroups(sheets, "me", peers(sheets, "me", LEAGUES, false)).flatMap((g) => g.rows);
    expect(found.find((r) => r.name === "Duels won %")).toMatchObject({ value: "67%", rank: 1, of: 2 });
    expect(found.find((r) => r.name === "Fewest duels lost")).toMatchObject({ rank: 3 });
  });
  it("counts how often he did it, but not for a share or a few-is-better stat", () => {
    const all = rows(peers(SHEETS, "me", LEAGUES, false));
    expect(all.find((r) => r.name === "Tackles won")?.times).toBe(24); // 2.0 a start over 12
    expect(all.find((r) => r.name === "Fewest fouls")?.times).toBeNull();
  });
  it("tones the top 15% strong and the bottom 30% weak", () => {
    const all = rows(peers(SHEETS, "me", LEAGUES, false));
    expect(all.find((r) => r.name === "Tackles won")?.tone).toBe("low"); // 3rd of 4
    const laliga = rows(peers(SHEETS, "me", LEAGUES, true));
    expect(laliga.find((r) => r.name === "Tackles won")).toMatchObject({ rank: 2, of: 3, tone: "mid" });
    expect(laliga.find((r) => r.name === "Fewest fouls")).toMatchObject({ rank: 2, of: 3 });
  });
  it("leaves out a stat nobody of his position differs on: a forward is never 1st for tackles at 0 when no forward has any", () => {
    const names = rows(peers(SHEETS, "me", LEAGUES, false)).map((r) => r.name);
    expect(names).not.toContain("Clean sheets"); // every one of them 0%
    expect(names).not.toContain("Assists");
    expect(names).toContain("Tackles won");
  });
});

describe("ordinal", () => {
  it("says 1st, 2nd, 3rd, 11th, 12th, 13th, 21st, 112th", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 112].map((n) => `${n}${ordinal(n)}`)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "112th"]);
  });
});

describe("withBoards", () => {
  const side = (code: string, name: string, difficulty: number) => ({ code, name, difficulty, bucket: 3 as const, label: "Even", cleanSheet: null, xgFor: null, xgAgainst: null });
  const FIX: FdrFixture[] = [
    { league: "EL", kickoff: "2027-01-21T20:00:00Z", home: side("HBS", "H. Beer-Sheva", 60), away: side("CEL", "Celta", 30) },
    { league: "PD", kickoff: "2027-01-10T20:00:00Z", home: side("SEV", "Sevilla FC", 52), away: side("CEL", "Celta", 48) },
  ];
  const BOARD_CRESTS = new Map([["HBS", "hbs.png"], ["SEV", "sev.png"]]);
  const game = (kickoff: string, competition: string, venue: "H" | "A", opponent: string, crest: string | null) => ({ kickoff, competition, venue, opponent, xs: 50, crest });

  it("gives his side's FDR and the board's crest where the timelines job has none", () => {
    const [g] = withBoards([game("2027-01-21T20:00:00Z", "uefa-europa-league", "A", "H. Beer-Sheva", null)], FIX, BOARD_CRESTS);
    expect(g!.crest).toBe("hbs.png");
    expect(g!.fdr).toEqual({ band: 1, title: "Very favourite · difficulty 30 of 100 (lower is easier)" });
  });

  it("finds a game Sorare timed at midnight on its day, and keeps a crest already found", () => {
    const [g] = withBoards([game("2027-01-10T00:00:00Z", "laliga-es", "A", "Sevilla", "sorare-sev.png")], FIX, BOARD_CRESTS);
    expect(g!.crest).toBe("sorare-sev.png");
    expect(g!.fdr?.band).toBe(3);
  });

  it("leaves a game no board holds as it was", () => {
    const g = game("2027-01-10T00:00:00Z", "copa-del-rey", "H", "Sevilla", null);
    expect(withBoards([g], FIX, BOARD_CRESTS)).toEqual([g]);
  });
});
