import { describe, expect, it } from "vitest";
import { sortOptionValues } from "@/lib/product-options";
import { contactLabel, customerLabel } from "@/lib/contact-label";

describe("sortOptionValues", () => {
  it("puts sizes in the order a buyer expects", () => {
    expect(sortOptionValues(["XL", "L", "S", "M"])).toEqual(["S", "M", "L", "XL"]);
  });
  it("sorts numeric sizes low to high and keeps other values as entered", () => {
    expect(sortOptionValues(["42", "38", "40"])).toEqual(["38", "40", "42"]);
    expect(sortOptionValues(["Red", "Black", "Blue"])).toEqual(["Red", "Black", "Blue"]);
  });
});

describe("contact labels", () => {
  it("never shows an internal web or Telegram id", () => {
    expect(contactLabel("web_695b523691028d7f0e26bfb6")).toBe("Web chat visitor");
    expect(contactLabel("tg_12345")).toBe("Telegram user");
    expect(contactLabel("+2348031234567")).toBe("+2348031234567");
    expect(customerLabel({ name: null, phone: "web_abc" })).toBe("Web chat visitor");
  });
});
