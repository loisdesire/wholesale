import { describe, expect, it } from "vitest";
import { claimsADraft } from "@/lib/ai/draft-claim";
import { promisesFollowUp } from "@/lib/ai/follow-up";

describe("spotting a claimed draft", () => {
  it.each([
    "I’ll draft 4 for you now. A staff member will confirm.",
    "I've drafted your order.",
    "I drafted 6 sets for you.",
    "Your order has been drafted.",
    "• 4 × Ankara set\nIt is drafted and waiting for staff.",
    "I'm drafting it now.",
    "I have logged your order. Next up is payment.",
    "Your order is logged under ORD-1008.",
  ])("catches %s", (reply) => expect(claimsADraft(reply)).toBe(true));

  it.each([
    "Would you like me to draft the order?",
    "If you say yes, I'll draft it now.",
    "Nothing has been drafted yet.",
    "I haven't drafted anything.",
    "I can draft an order for the 12 available.",
    "Once you pick a size, I will draft it now.",
    "Once you pay, I will log it.",
    "Nothing has been logged yet.",
  ])("ignores %s", (reply) => expect(claimsADraft(reply)).toBe(false));
});

describe("the new order wording", () => {
  it("does not flag the chat for staff or sound like a hold-up", () => {
    const reply = "I've logged your order: 12 × Star jean, ₦24,000, ref ORD-1008.\n\nNext up is payment — we'll share the details.";
    expect(claimsADraft(reply)).toBe(true);
    expect(promisesFollowUp(reply, { hasDraft: true })).toBe(false);
  });
});
