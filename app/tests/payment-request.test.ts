import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ConversationChannel, StockMovementReason } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { phoneKeyOf } from "@/lib/phone";
import { recordStockMovement } from "@/lib/stock";
import { confirmOrder, createDraftOrder } from "@/lib/orders";
import { wrongStockClaims } from "@/lib/ai/stock-claim";

const sendStaffReply = vi.fn();
vi.mock("@/lib/inbox", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/inbox")>()),
  sendStaffReply: (...args: unknown[]) => sendStaffReply(...args),
}));
const { sendPaymentRequest } = await import("@/lib/order-notify");

describe("payment details after confirming", () => {
  let organizationId: string;
  let actorId: string;
  let n = 0;
  const paystackKey = process.env.PAYSTACK_SECRET_KEY;

  beforeAll(async () => {
    delete process.env.PAYSTACK_SECRET_KEY;
    organizationId = (await prisma.organization.create({ data: { name: "Pay Request Org" } })).id;
    actorId = (
      await prisma.user.create({
        data: { memberships: { create: { organizationId, role: "OWNER" } }, email: "pay-req-owner@example.com", passwordHash: "x", name: "Owner" },
      })
    ).id;
  });

  beforeEach(() => {
    sendStaffReply.mockReset();
    sendStaffReply.mockResolvedValue({ id: "m1" });
  });

  afterAll(async () => {
    if (paystackKey !== undefined) process.env.PAYSTACK_SECRET_KEY = paystackKey;
    await prisma.$disconnect();
  });

  async function confirmedOrder() {
    n += 1;
    const phone = `+1666${String(1000000 + n)}`;
    const customer = await prisma.customer.create({ data: { organizationId, phone, phoneKey: phoneKeyOf(phone)!, name: "Ada Obi" } });
    const conversation = await prisma.conversation.create({ data: { organizationId, customerId: customer.id, channel: ConversationChannel.WHATSAPP } });
    const product = await prisma.product.create({ data: { organizationId, sku: `PAY-${n}`, name: `Pay Product ${n}`, priceCents: 200000 } });
    await recordStockMovement({ organizationId, productId: product.id, quantityDelta: 20, reason: StockMovementReason.INITIAL_STOCK });
    const draft = await createDraftOrder({ organizationId, customerId: customer.id, conversationId: conversation.id, createdById: actorId, items: [{ productId: product.id, quantity: 3 }] });
    await confirmOrder({ organizationId, orderId: draft.id, actorId, allowDuplicate: true });
    return { organizationId, orderId: draft.id, actorId };
  }

  it("sends the bank details with the total", async () => {
    await prisma.organization.update({ where: { id: organizationId }, data: { paymentInstructions: "Test Bank 0000000000" } });
    const result = await sendPaymentRequest(await confirmedOrder());
    expect(result.sent).toBe(true);
    const body = sendStaffReply.mock.calls[0][0].body as string;
    expect(body).toContain("is confirmed");
    expect(body).toContain("6,000");
    expect(body).toContain("Test Bank 0000000000");
  });

  it("sends nothing and tells staff when there is no way to pay set up", async () => {
    await prisma.organization.update({ where: { id: organizationId }, data: { paymentInstructions: null } });
    const ids = await confirmedOrder();
    const result = await sendPaymentRequest(ids);
    expect(result.sent).toBe(false);
    expect(sendStaffReply).not.toHaveBeenCalled();
    expect(await prisma.notification.count({ where: { organizationId, dedupeKey: `payment-request:${ids.orderId}` } })).toBe(1);
  });

  it("tells staff when the message can't be delivered", async () => {
    await prisma.organization.update({ where: { id: organizationId }, data: { paymentInstructions: "Test Bank 0000000000" } });
    sendStaffReply.mockRejectedValue(new Error("channel down"));
    const ids = await confirmedOrder();
    expect((await sendPaymentRequest(ids)).sent).toBe(false);
    const notice = await prisma.notification.findFirstOrThrow({ where: { organizationId, dedupeKey: `payment-request:${ids.orderId}` } });
    // Plain words for staff, never the raw error.
    expect(notice.body).toContain("couldn't send this message");
    expect(notice.body).not.toContain("channel down");
  });
});

describe("wrong stock figures", () => {
  it("catches the customer's quantity echoed as stock, but not a refusal", () => {
    const real = new Set([15]);
    expect(wrongStockClaims("The bag is ₦15,500 each, and 5 are in stock.", real)).toHaveLength(1);
    expect(wrongStockClaims("We have 15 in stock.", real)).toEqual([]);
    expect(wrongStockClaims("I don't have 500 in stock.", real)).toEqual([]);
  });
});
