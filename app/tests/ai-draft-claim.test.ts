import { describe, expect, it } from "vitest";
import { claimsADraft } from "@/lib/ai/draft-claim";

describe("spotting a claimed draft", () => {
  it.each([
    "I’ll draft 4 for you now. A staff member will confirm.",
    "I've drafted your order.",
    "I drafted 6 sets for you.",
    "Your order has been drafted.",
    "• 4 × Ankara set\nIt is drafted and waiting for staff.",
    "I'm drafting it now.",
  ])("catches %s", (reply) => expect(claimsADraft(reply)).toBe(true));

  it.each([
    "Would you like me to draft the order?",
    "If you say yes, I'll draft it now.",
    "Nothing has been drafted yet.",
    "I haven't drafted anything.",
    "I can draft an order for the 12 available.",
    "Once you pick a size, I will draft it now.",
  ])("ignores %s", (reply) => expect(claimsADraft(reply)).toBe(false));
});
