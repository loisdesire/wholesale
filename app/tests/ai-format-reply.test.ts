import { describe, expect, it } from "vitest";
import { formatAIReply } from "@/lib/ai/format-reply";

describe("formatAIReply", () => {
  it("turns dashes, asterisks and numbers into real bullets", () => {
    const out = formatAIReply("Here you go:\n- Star Jean: ₦2,000\n* Flared Jean: ₦12,000\n1. Mini: ₦25,000");
    expect(out).toBe("Here you go:\n\n• Star Jean: ₦2,000\n• Flared Jean: ₦12,000\n• Mini: ₦25,000");
  });

  it("puts a blank line before the closing question", () => {
    const out = formatAIReply("We have two:\n• A: ₦1,000\n• B: ₦2,000\nWhich one?");
    expect(out).toBe("We have two:\n\n• A: ₦1,000\n• B: ₦2,000\n\nWhich one?");
  });

  it("removes markdown the chat apps would show as raw symbols", () => {
    expect(formatAIReply("## Prices\n**Star Jean** is ₦2,000")).toBe("Prices\nStar Jean is ₦2,000");
  });

  it("writes a lone bullet as an ordinary sentence", () => {
    expect(formatAIReply("• It is ₦3,500 each.")).toBe("It is ₦3,500 each.");
    expect(formatAIReply("We have one:\n- Star Jean: ₦2,000\nWant it?")).toBe("We have one:\n\nStar Jean: ₦2,000\n\nWant it?");
  });

  it("leaves a single plain sentence alone", () => {
    expect(formatAIReply("  It is ₦3,500 each.  ")).toBe("It is ₦3,500 each.");
  });

  it("collapses extra blank lines and handles Windows line endings", () => {
    expect(formatAIReply("One\r\n\r\n\r\n\r\nTwo")).toBe("One\n\nTwo");
  });

  it("does not treat a price range or a hyphenated word as a bullet", () => {
    expect(formatAIReply("Well-known brand, 10-20 pieces")).toBe("Well-known brand, 10-20 pieces");
  });
});
