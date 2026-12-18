import { describe, expect, it } from "vitest";
import { asksToAdd, asksToRemove, customerGaveQuantity, customerMentions, draftGaps } from "@/lib/ai/draft-guard";
import { wrongFigures } from "@/lib/ai/figure-claim";
import { looksLikeTypoOf } from "@/lib/ai/catalogue-search";

const set = (colour: string, size: string) => ({ name: "Ankara Two-Piece Set", quantity: 0, attributes: { colour, size } });
const family = [set("Black", "M"), set("Red", "M"), set("Red", "L")];

describe("draft guard", () => {
  it("refuses a guessed variant and a missing quantity", () => {
    const gaps = draftGaps({ customerText: "I want 5 ankara two piece", hasPhoto: false, lines: [{ ...set("Black", "M"), quantity: 5 }], siblings: family });
    expect(gaps.join(" ")).toContain("colour");
    expect(gaps.join(" ")).toContain("size");
    expect(draftGaps({ customerText: "I want the gold lace gown", hasPhoto: false, lines: [{ name: "Lace Evening Gown", quantity: 1, attributes: { colour: "Gold", size: "L" } }], siblings: [] }).join(" ")).toContain("how many");
  });

  it("lets a complete request through, including 'medium' for M and attached counts", () => {
    expect(draftGaps({ customerText: "5 black ankara two piece, size medium", hasPhoto: false, lines: [{ ...set("Black", "M"), quantity: 5 }], siblings: family })).toEqual([]);
    expect(draftGaps({ customerText: "i need hedwrap 15pcs", hasPhoto: false, lines: [{ name: "Ankara Headwrap", quantity: 15, attributes: { colour: "Assorted", size: "One size" } }], siblings: [] })).toEqual([]);
  });

  it("only asks about what actually differs between variants", () => {
    const gaps = draftGaps({ customerText: "3 red ankara two piece", hasPhoto: false, lines: [{ ...set("Red", "M"), quantity: 3 }], siblings: family });
    expect(gaps).toEqual(["which size of Ankara Two-Piece Set the customer wants"]);
  });

  it("leaves colour to the model when the customer sent a photo", () => {
    expect(draftGaps({ customerText: "3 of the ankara two piece medium in this colour", hasPhoto: true, lines: [{ ...set("Black", "M"), quantity: 3 }], siblings: family })).toEqual([]);
  });

  it("recognises how customers give quantities", () => {
    expect(customerGaveQuantity("oga u get gold slippers 39? i wan 12", 12)).toBe(true);
    expect(customerGaveQuantity("two dozen please", 24)).toBe(true);
    expect(customerGaveQuantity("ok send the 4", 4)).toBe(true);
    expect(customerGaveQuantity("gold slippers 39", 12)).toBe(false);
    expect(customerMentions("size xl navy", "XL")).toBe(true);
    expect(customerMentions("size xl navy", "L")).toBe(false);
  });
});

describe("typo-tolerant search", () => {
  it("matches near-misses of real words but not unrelated ones", () => {
    expect(looksLikeTypoOf("ankara headwrap", "hedwrap")).toBe(true);
    expect(looksLikeTypoOf("senator wear", "snator")).toBe(true);
    expect(looksLikeTypoOf("ankara headwrap", "handbag")).toBe(false);
    expect(looksLikeTypoOf("suede heels", "heel")).toBe(false);
  });
});

describe("draft guard with shorthand", () => {
  it("understands how customers abbreviate and misspell", () => {
    expect(customerMentions("pls 2 pair blk suede heel sz38", "38")).toBe(true);
    expect(customerMentions("pls 2 pair blk suede heel sz38", "Black")).toBe(true);
    expect(customerMentions("5 brwn lether handbag", "Brown")).toBe(true);
    expect(customerMentions("ankarra too peice blak medum qty 6", "Black")).toBe(true);
    expect(customerMentions("ankarra too peice blak medum qty 6", "M")).toBe(true);
    expect(customerMentions("5 brwn lether handbag", "Black")).toBe(false);
    expect(customerMentions("pls 2 pair blk suede heel sz38", "39")).toBe(false);
  });
});

describe("onlyAskingPrice", () => {
  it("treats what-if and price questions as questions, not orders", async () => {
    const { onlyAskingPrice } = await import("@/lib/ai/draft-guard");
    expect(onlyAskingPrice("and if i take 12?")).toBe(true);
    expect(onlyAskingPrice("how much for 30")).toBe(true);
    expect(onlyAskingPrice("ok give me the 12")).toBe(false);
    expect(onlyAskingPrice("I want 5, how much is that")).toBe(false);
    expect(onlyAskingPrice("Red, medium. I need 3 please")).toBe(false);
  });

  it("reads slips like 'midum' as medium", async () => {
    const { customerMentions } = await import("@/lib/ai/draft-guard");
    expect(customerMentions("3 blak ankra 2 pece midum", "M")).toBe(true);
  });
});

describe("quantities that were never given", () => {
  it("does not read 'the one' or a stray 'again' as a quantity", () => {
    expect(customerGaveQuantity("I replied to the one I wanted. Did I ask again? Nova blue", 1)).toBe(false);
    expect(customerGaveQuantity("which one is that", 1)).toBe(false);
    expect(customerGaveQuantity("[Replying to: Star jean (34 / blue)]\nI'll go for this", 34)).toBe(false);
  });

  it("still reads a real 'one' and whole quantity phrases", () => {
    expect(customerGaveQuantity("give me one of the black", 1)).toBe(true);
    expect(customerGaveQuantity("one", 1)).toBe(true);
    expect(customerGaveQuantity("same again please", 7)).toBe(true);
    expect(customerGaveQuantity("how much is the gown . one", 1)).toBe(true);
  });
});

describe("adding to an order, and figures in a reply", () => {
  it("tells adding apart from swapping", () => {
    expect(asksToAdd("add 5 headwraps too")).toBe(true);
    expect(asksToAdd("I want 3 bags too")).toBe(true);
    expect(asksToAdd("that is too much, make it 5")).toBe(false);
    expect(asksToAdd("add the gown instead")).toBe(false);
    expect(asksToRemove("remove the bags")).toBe(true);
    expect(asksToRemove("make the slippers 40")).toBe(false);
  });

  it("flags only prices and order numbers it was never given", () => {
    const given = ["1 piece or more: ₦18,500 each", "Do 13k each and I take 5", "ORD-1011"];
    expect(wrongFigures("₦18,500 each, not ₦13k. That is ORD-1011.", given)).toEqual([]);
    expect(wrongFigures("That is ₦92,500 under ORD-2000.", given)).toEqual(["₦92,500", "ORD-2000"]);
  });
});

describe("a photo nothing matched can't name the item", () => {
  const gown = { id: "p1", name: "Plum Off-Shoulder Gown", quantity: 5, attributes: null };
  it("asks which item when they only said 'this'", () => {
    expect(draftGaps({ customerText: "I want 5 of this", hasPhoto: true, latestPhoto: true, photoMatches: new Set(), lines: [gown], siblings: [] })[0]).toContain("which item");
  });
  it("lets it through when they named it, or the photo matched it", () => {
    expect(draftGaps({ customerText: "5 of this gown", hasPhoto: true, latestPhoto: true, photoMatches: new Set(), lines: [gown], siblings: [] })).toEqual([]);
    expect(draftGaps({ customerText: "I want 5 of this", hasPhoto: true, latestPhoto: true, photoMatches: new Set(["p1"]), lines: [gown], siblings: [] })).toEqual([]);
  });
  it("doesn't apply to a later message without a photo", () => {
    expect(draftGaps({ customerText: "I want 5", hasPhoto: true, latestPhoto: false, lines: [gown], siblings: [] })).toEqual([]);
  });
});
