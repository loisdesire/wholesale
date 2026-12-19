import { describe, expect, it } from "vitest";
import { optionSummary } from "@/lib/product-options";

describe("optionSummary", () => {
  it("counts only what varies", () => {
    expect(
      optionSummary([
        { size: "38", colour: "Nude" },
        { size: "39", colour: "Black" },
        { size: "40", colour: "Black" },
      ]),
    ).toBe("3 sizes, 2 colours");
    expect(optionSummary([{ size: "S", colour: "Blue" }, { size: "M", colour: "Blue" }])).toBe("2 sizes");
  });

  it("says nothing when there is no real choice", () => {
    expect(optionSummary([{ size: "41", colour: "White" }])).toBeNull();
    expect(optionSummary([null, {}])).toBeNull();
  });

  it("writes colour the same way whichever spelling the shop used", () => {
    expect(optionSummary([{ Color: "Red" }, { Color: "Blue" }])).toBe("2 colours");
  });
});
