import { describe, expect, it } from "vitest";
import type { MarketPlayer, PlayingPlayer } from "./play";
import { identityOf } from "./playerPage";

const photo = "https://assets.sorare.com/playerpicture/a1/picture/trimmed-1.png";
const card = "https://assets.sorare.com/card/c1/picture/tinified-1.png";

describe("identityOf", () => {
  it("draws his Sorare card when the plan only has his photo and the market has his card (Olmo, 9 Dec 2026)", () => {
    const planned = { name: "Dani Olmo", pos: "MID", club: "Barcelona", crest: null, pic: photo } as unknown as PlayingPlayer;
    const market = { name: "Dani Olmo", pos: "MID", club: "Barcelona", crest: null, pic: card } as unknown as MarketPlayer;
    expect(identityOf("daniel-olmo-carvajal", planned, market).pic).toBe(card);
    expect(identityOf("daniel-olmo-carvajal", planned, null).pic).toBe(photo);
  });
});
