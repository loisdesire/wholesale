import { describe, expect, it } from "vitest";
import { takeChoices } from "@/lib/message-cards";
import { agreedToOffer } from "@/lib/ai/engine";
import { customerGaveQuantity } from "@/lib/ai/draft-guard";

describe("quick answers written on the same line", () => {
  it("are taken off the text and become choices", () => {
    expect(takeChoices("I've sent a few pics, bro. Which one you like? Choices: Ankara top | Headwrap | Sneakers")).toEqual({
      text: "I've sent a few pics, bro. Which one you like?",
      options: ["Ankara top", "Headwrap", "Sneakers"],
    });
  });
  it("still work on their own line", () => {
    expect(takeChoices("Which size?\nChoices: S | M | L").options).toEqual(["S", "M", "L"]);
  });
  it("leave ordinary text alone", () => {
    expect(takeChoices("We have more options: blue and red.").options).toEqual([]);
  });
});

describe("a tapped quick answer or a yes gives the quantities we offered", () => {
  const offer = {
    direction: "OUTBOUND",
    body: "Minimum is 6 crop tops and 5 headwraps. Which do you want?",
    cards: [{ kind: "choices", options: ["6 crop tops", "5 headwraps", "Both minimums"] }],
  };
  const chat = (answer: string) => [{ direction: "INBOUND", body: "I want croptop 2 and 1 headwrap" }, offer, { direction: "INBOUND", body: answer }];

  it("tapping 'Both minimums' counts as 6 and 5", () => {
    const extra = agreedToOffer(chat("Both minimums"));
    expect(customerGaveQuantity(extra, 6)).toBe(true);
    expect(customerGaveQuantity(extra, 5)).toBe(true);
  });
  it("tapping '5 headwraps' counts as 5 only", () => {
    const extra = agreedToOffer(chat("5 headwraps"));
    expect(customerGaveQuantity(extra, 5)).toBe(true);
    expect(customerGaveQuantity(extra, 6)).toBe(false);
  });
  it("'yes' agrees to what we proposed", () => {
    expect(customerGaveQuantity(agreedToOffer(chat("Yes")), 6)).toBe(true);
  });
  it("their own number adds nothing (it is checked as their own words)", () => {
    expect(agreedToOffer(chat("How much to send 3 to Abuja?"))).toBe("");
  });
});

describe("an annoyed yes in a burst still agrees", () => {
  it("'Mtcheew. Yes!!!' then another line logs what we proposed", () => {
    const chat = [
      { direction: "INBOUND", body: "I want croptop 2 and 1 headwrap" },
      { direction: "OUTBOUND", body: "Should I log 6 crop tops and 5 headwraps?" },
      { direction: "INBOUND", body: "Mtcheew. Yes!!!!!!!" },
      { direction: "INBOUND", body: "Should I kneel down for you????" },
    ];
    const extra = agreedToOffer(chat);
    expect(customerGaveQuantity(extra, 6)).toBe(true);
    expect(customerGaveQuantity(extra, 5)).toBe(true);
  });
  it("'Log it' after we only asked 'how many?' uses what we proposed before that", () => {
    const chat = [
      { direction: "OUTBOUND", body: "You want both minimums: 6 crop tops and 5 headwraps." },
      { direction: "INBOUND", body: "Log it ehnnn" },
    ];
    expect(customerGaveQuantity(agreedToOffer(chat), 6)).toBe(true);
  });
});

describe("a reply the model wrote twice", () => {
  it("shows once, with no 'Choices:' text left", async () => {
    const { collapseRepeat } = await import("@/lib/ai/engine");
    const block = "Your bag:\n\n• 1 Fashionova Blue\n• 1 Star jean\n\nCheck out or keep shopping?";
    const taken = takeChoices(`${block}\nChoices: Check out | Keep shopping\n\n${block}\n\nChoices: Check out | Keep shopping`);
    expect(taken.options).toEqual(["Check out", "Keep shopping"]);
    expect(collapseRepeat(taken.text)).toBe(block);
  });
});

describe("any way of saying yes", () => {
  const offer = { direction: "OUTBOUND", body: "Should I log 6 crop tops and 5 headwraps?" };
  it.each(["abeg just do am", "Oya na", "Mtcheew. Yes!!!!!!!", "😩 go on"])("'%s' agrees", (answer) => {
    expect(customerGaveQuantity(agreedToOffer([offer, { direction: "INBOUND", body: answer }]), 6)).toBe(true);
  });
  it.each(["No o, only 2", "make it 8", "wait first"])("'%s' doesn't", (answer) => {
    expect(agreedToOffer([offer, { direction: "INBOUND", body: answer }])).toBe("");
  });
});
