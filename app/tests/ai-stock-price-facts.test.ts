import { describe, expect, it } from "vitest";
import { catalogueEntryForModel, quoteForQuantity } from "@/lib/ai/order-context";

// 12 in stock, with a bulk price that starts above what is in stock.
const kaftan = {
  productId: "p",
  name: "Adire Kaftan",
  sku: "KAF",
  variant: "Blue / L",
  priceCents: 2_200_000,
  moq: 2,
  unit: "piece",
  stock: 12,
  priceTiers: [
    { minQuantity: 10, priceCents: 2_000_000 },
    { minQuantity: 24, priceCents: 1_750_000 },
  ],
};

describe("stock and price facts handed to the AI", () => {
  it("spells out which price applies to which quantity, and which rows stock can't reach", () => {
    const view = catalogueEntryForModel(kaftan);
    expect(view.totalInStock).toBe("12 pieces in stock");
    expect(view.priceByQuantity).toEqual([
      "2 to 9 pieces: ₦22,000 each",
      "10 to 23 pieces: ₦20,000 each",
      "24 pieces or more: ₦17,500 each (more than is in stock now)",
    ]);
    expect(view).not.toHaveProperty("stock");
  });

  it("prices a shortfall at the quantity that can actually be supplied", () => {
    const quote = quoteForQuantity(kaftan, 500);
    expect(quote).toContain("only 12 pieces available");
    expect(quote).toContain("₦20,000 each");
    expect(quote).not.toContain("₦17,500");
  });

  it("never states the asked quantity as the stock", () => {
    const quote = quoteForQuantity({ ...kaftan, stock: 60 }, 10);
    expect(quote).toBe("Customer asked about 10 pieces. Enough stock. For that quantity the price is ₦20,000 each.");
  });

  it("covers below-minimum, out of stock and stock under the minimum", () => {
    expect(quoteForQuantity(kaftan, 1)).toContain("minimum order is 2 pieces, at ₦22,000 each");
    expect(quoteForQuantity({ ...kaftan, stock: 0 }, 5)).toContain("Out of stock");
    expect(quoteForQuantity({ ...kaftan, stock: 1 }, 5)).toContain("below the minimum order of 2");
  });

  it("uses a price agreed with this customer instead of the list", () => {
    const view = catalogueEntryForModel(kaftan, { quantity: 12, agreedPriceCents: 1_900_000 });
    expect(view.priceByQuantity).toEqual(["Any quantity: ₦19,000 each (price agreed with this customer)"]);
    expect(view.forQuantityAsked).toContain("₦19,000 each");
    expect(JSON.stringify(view)).not.toContain("₦22,000");
  });
});
