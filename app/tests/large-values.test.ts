import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { phoneKeyOf } from "@/lib/phone";
import { addOrderItem, createDraftOrder, OrderStateError, updateOrderItemQuantity } from "@/lib/orders";
import { setCustomerPrice, CustomerError } from "@/lib/customers";
import { parseProductsCsv } from "@/lib/csv";
import { MAX_PRICE_CENTS, MAX_QUANTITY } from "@/lib/limits";

describe("large money values and input limits", () => {
  let organizationId: string;
  let userId: string;
  let customerId: string;
  let setId: string;
  let generatorId: string;

  beforeAll(async () => {
    organizationId = (await prisma.organization.create({ data: { name: "Large Values Org" } })).id;
    userId = (
      await prisma.user.create({
        data: { memberships: { create: { organizationId, role: "OWNER" } }, email: "large-values@example.com", passwordHash: "x", name: "Owner" },
      })
    ).id;
    customerId = (
      await prisma.customer.create({ data: { organizationId, phone: "+15550007777", phoneKey: phoneKeyOf("+15550007777")!, name: "Big Buyer" } })
    ).id;
    setId = (await prisma.product.create({ data: { organizationId, sku: "BIG-SET", name: "Set", priceCents: 1_850_000 } })).id;
    generatorId = (await prisma.product.create({ data: { organizationId, sku: "BIG-GEN", name: "Generator", priceCents: 2_500_000_000 } })).id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const draft = (items: { productId: string; quantity: number }[]) =>
    createDraftOrder({ organizationId, customerId, createdById: userId, items });

  it("saves an order far above the old ₦21.4 million ceiling, to the kobo", async () => {
    const order = await draft([{ productId: setId, quantity: 2000 }]);
    expect(order.totalCents).toBe(3_700_000_000); // ₦37,000,000
    const saved = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(saved.totalCents).toBe(3_700_000_000);
  });

  it("stores a product priced above the old ceiling", async () => {
    const saved = await prisma.product.findUniqueOrThrow({ where: { id: generatorId } });
    expect(saved.priceCents).toBe(2_500_000_000);
  });

  it("refuses an impossible quantity with a plain message when drafting, adding or changing", async () => {
    await expect(draft([{ productId: setId, quantity: MAX_QUANTITY + 1 }])).rejects.toThrow("Quantities can't be more than");
    const order = await draft([{ productId: setId, quantity: 1 }]);
    await expect(addOrderItem({ organizationId, orderId: order.id, productId: generatorId, quantity: 3_000_000_000 })).rejects.toThrow(OrderStateError);
    const line = await prisma.orderItem.findFirstOrThrow({ where: { orderId: order.id } });
    await expect(
      updateOrderItemQuantity({ organizationId, orderId: order.id, orderItemId: line.id, quantity: 3_000_000_000, actorId: userId })
    ).rejects.toThrow("Quantities can't be more than");
  });

  it("refuses a total over ₦1 trillion and saves nothing", async () => {
    const before = await prisma.order.count({ where: { organizationId } });
    await expect(draft([{ productId: generatorId, quantity: 100_000 }])).rejects.toThrow("more than ₦1 trillion");
    expect(await prisma.order.count({ where: { organizationId } })).toBe(before);
  });

  it("refuses an agreed price over the limit", async () => {
    await expect(
      setCustomerPrice({ organizationId, customerId, productId: setId, priceCents: MAX_PRICE_CENTS + 100, actorId: userId, actorRole: "OWNER" })
    ).rejects.toThrow(CustomerError);
  });

  it("the database itself refuses a fraction of a kobo", async () => {
    await expect(prisma.product.create({ data: { organizationId, sku: "BIG-FRAC", name: "Fraction", priceCents: 100.5 } })).rejects.toThrow(
      /whole_kobo/
    );
  });

  it("CSV import reports oversized rows instead of crashing", async () => {
    const csv = "sku,name,price,opening_stock\nOK-1,Fine,25000000,5\nBAD-1,Too dear,999999999999,1\nBAD-2,Too many,10,3000000000\n";
    const { rows } = await parseProductsCsv(organizationId, csv);
    expect(rows.map((r) => r.action)).toEqual(["create", "error", "error"]);
    expect(rows[1].errors.join(" ")).toContain("Prices can't be more than");
    expect(rows[2].errors.join(" ")).toContain("Quantities can't be more than");
  });
});
