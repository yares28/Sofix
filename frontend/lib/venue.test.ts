import { describe, expect, it } from "vitest";
import { fixture, versus } from "./venue";

describe("venue wording", () => {
  it("puts v before a home opponent and after an away one", () => {
    expect(versus(true, "Getafe")).toBe("v Getafe");
    expect(versus(false, "Getafe")).toBe("Getafe v");
    expect(versus(null, "Getafe")).toBe("Getafe");
  });
  it("names the home side first", () => {
    expect(fixture("Real Madrid", "Getafe", true)).toBe("Real Madrid v Getafe");
    expect(fixture("Real Madrid", "Getafe", false)).toBe("Getafe v Real Madrid");
  });
});
