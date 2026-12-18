import { afterEach, describe, expect, it, vi } from "vitest";
import { sendTelegramTextMessage, telegramCanLink, telegramMarkup } from "@/lib/telegram";
import { withChoicesLine, type MessageCard } from "@/lib/message-cards";

const choices = (...options: string[]): MessageCard => ({ kind: "choices", options });

describe("telegramMarkup", () => {
  it("puts short quick answers side by side on a one-time keyboard", () => {
    expect(telegramMarkup([choices("S", "M", "L")])).toEqual({
      keyboard: [[{ text: "S" }, { text: "M" }, { text: "L" }]],
      one_time_keyboard: true,
      resize_keyboard: true,
    });
  });

  it("gives longer answers a row each", () => {
    const m = telegramMarkup([choices("Plum gown", "Silver sequin dress")]);
    expect(m).toMatchObject({ keyboard: [[{ text: "Plum gown" }], [{ text: "Silver sequin dress" }]] });
  });

  it("turns a real payment link and tracking page into buttons", () => {
    const m = telegramMarkup([
      { kind: "payment", reference: "ORD-1", amountText: "₦5,000", payUrl: "https://checkout.paystack.com/abc" },
      { kind: "order", reference: "ORD-1", status: "Confirmed", lines: [], totalText: "₦5,000", trackUrl: "https://app.example.com/track/x/y" },
    ]);
    expect(m).toEqual({
      inline_keyboard: [[{ text: "Pay now", url: "https://checkout.paystack.com/abc" }], [{ text: "Track ORD-1", url: "https://app.example.com/track/x/y" }]],
    });
  });

  it("never makes a button Telegram would refuse", () => {
    expect(telegramCanLink("http://localhost:3000/track/a")).toBe(false);
    expect(telegramCanLink("http://example.com")).toBe(false);
    expect(telegramMarkup([{ kind: "payment", reference: "ORD-1", amountText: "₦1", payUrl: "http://localhost:3000/pay" }])).toEqual({ remove_keyboard: true });
  });

  it("clears an old keyboard when there is nothing to tap", () => {
    expect(telegramMarkup(undefined)).toEqual({ remove_keyboard: true });
  });
});

describe("sendTelegramTextMessage", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends the buttons with the message", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, result: { message_id: 7 } })));
    vi.stubGlobal("fetch", fetchMock);
    await sendTelegramTextMessage("tg_123", "Which size?", "test-token", telegramMarkup([choices("S", "M")]));
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(body).toMatchObject({ chat_id: "123", text: "Which size?", reply_markup: { keyboard: [[{ text: "S" }, { text: "M" }]] } });
  });
});

describe("withChoicesLine", () => {
  it("adds the answers when the reply doesn't name them", () => {
    expect(withChoicesLine("Which size?", [choices("S", "M", "L")])).toBe("Which size?\nS, M or L");
    expect(withChoicesLine("Which colour?", [choices("Black", "Red")])).toBe("Which colour?\nBlack or Red");
  });
  it("leaves a reply that already names them", () => {
    expect(withChoicesLine("Black or red?", [choices("Black", "Red")])).toBe("Black or red?");
    expect(withChoicesLine("Hi", undefined)).toBe("Hi");
  });
  it("doesn't count a letter inside a word as naming a size", () => {
    expect(withChoicesLine("Which size would you like?", [choices("S", "M")])).toBe("Which size would you like?\nS or M");
  });
});

import { asksForPhotoColour } from "@/lib/ai/engine";

describe("asksForPhotoColour", () => {
  it("spots a colour taken from a photo", () => {
    for (const t of ["3 of the ankara two piece medium in this colour", "size M, the colour in this photo", "same color as this", "I want that shade"]) {
      expect(asksForPhotoColour(t)).toBe(true);
    }
  });
  it("ignores colour questions without a photo reference", () => {
    for (const t of ["what colours do you have?", "I want 5 of this", "black one please"]) {
      expect(asksForPhotoColour(t)).toBe(false);
    }
  });
});
