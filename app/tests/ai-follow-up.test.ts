import { describe, expect, it } from "vitest";
import { claimsPayment, promisesFollowUp } from "@/lib/ai/follow-up";

describe("promisesFollowUp", () => {
  it.each([
    "I'll check with the team and they will get back to you.",
    "I will need to check delivery fees with our team.",
    "A staff member will verify your payment.",
    "A staff member will need to verify the payment.",
    "I will have to check that.",
    "Our team will get back to you shortly.",
    "Someone will contact you about the return.",
    "Let me check on this and get back to you shortly.",
    "I'll let you know once it is restocked.",
    "A staff member will confirm your payment.",
  ])("flags %s", (reply) => {
    expect(promisesFollowUp(reply, { hasDraft: false })).toBe(true);
  });

  it.each([
    "The brown handbag is ₦15,500, with 15 in stock.",
    "Would you like me to check another colour?",
    "If you send the order reference, I'll check it.",
    "I can only offer the listed prices.",
  ])("leaves %s alone", (reply) => {
    expect(promisesFollowUp(reply, { hasDraft: false })).toBe(false);
  });

  it("treats 'a staff member will confirm' as normal only when there is a draft to confirm", () => {
    const reply = "I've drafted 5 headwraps. A staff member will confirm before it's final.";
    expect(promisesFollowUp(reply, { hasDraft: true })).toBe(false);
    expect(promisesFollowUp("A staff member will confirm.", { hasDraft: false })).toBe(true);
  });
});

describe("claimsPayment", () => {
  it("spots a customer saying they paid", () => {
    for (const t of ["I just transferred 50k, confirm it", "i don pay", "I have paid", "payment done", "I sent the money"]) {
      expect(claimsPayment(t)).toBe(true);
    }
  });
  it("ignores questions about paying", () => {
    for (const t of ["how do i pay", "can i pay on delivery", "where do I send payment?"]) {
      expect(claimsPayment(t)).toBe(false);
    }
  });
});
