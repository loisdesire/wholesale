import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mockCreate = vi.fn();

vi.mock("openai", () => {
  return {
    default: vi.fn().mockImplementation(function MockOpenAI(this: { chat: { completions: { create: typeof mockCreate } } }) {
      this.chat = { completions: { create: mockCreate } };
    }),
  };
});

function toolCallMessage(calls: { id: string; name: string; input: unknown }[]) {
  return {
    choices: [
      {
        message: {
          role: "assistant",
          content: null,
          tool_calls: calls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.input) } })),
        },
      },
    ],
  };
}

function textMessage(text: string) {
  return { choices: [{ message: { role: "assistant", content: text, tool_calls: undefined } }] };
}

import { phoneKeyOf } from "@/lib/phone";
import { prisma } from "@/lib/prisma";
import { StockMovementReason } from "@prisma/client";
import { recordStockMovement } from "@/lib/stock";
import { runAIAssist } from "@/lib/ai/engine";


// Nobody buys blind, but photos go only when asked: an order for something the customer hasn't
// seen tells the AI to offer pictures; nothing is sent unasked.
describe("photo before buying", () => {
  let organizationId: string;
  let userId: string;
  let customerId: string;
  let productId: string;

  async function conversationWith(messages: { direction: "INBOUND" | "OUTBOUND"; body: string }[]) {
    const c = await prisma.conversation.create({ data: { organizationId, customerId, channel: "WHATSAPP", status: "NEW" } });
    for (const m of messages) {
      await prisma.message.create({ data: { conversationId: c.id, direction: m.direction, sender: m.direction === "INBOUND" ? "CUSTOMER" : "AI", body: m.body } });
    }
    return c.id;
  }

  beforeAll(async () => {
    const org = await prisma.organization.create({ data: { name: "Photo Before Buy Org" } });
    organizationId = org.id;
    const user = await prisma.user.create({
      data: { memberships: { create: { organizationId, role: "STAFF" } }, email: "photo-before-buy@example.com", passwordHash: "x", name: "Staff" },
    });
    userId = user.id;
    const customer = await prisma.customer.create({
      data: { organizationId, phone: "+19990002222", phoneKey: phoneKeyOf("+19990002222")!, name: "Buyer" },
    });
    customerId = customer.id;
    const product = await prisma.product.create({ data: { organizationId, sku: "PBB-TOP", name: "Crop Top", priceCents: 1100000 } });
    productId = product.id;
    await prisma.productImage.create({ data: { productId, mimeType: "image/jpeg", data: Buffer.from([1, 2, 3]), sizeBytes: 3 } });
    await recordStockMovement({ organizationId, productId, quantityDelta: 20, reason: StockMovementReason.INITIAL_STOCK });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  beforeEach(() => {
    mockCreate.mockReset();
    process.env.OPENAI_API_KEY = "test-key";
  });

  function logsTwo() {
    mockCreate
      .mockResolvedValueOnce(toolCallMessage([{ id: "t1", name: "create_draft_order", input: { items: [{ productId, quantity: 2 }] } }]))
      .mockResolvedValueOnce(textMessage("Logged. Payment details come next."));
  }

  const toolResults = () => JSON.stringify(mockCreate.mock.calls.at(-1)![0].messages.filter((m: { role: string }) => m.role === "tool"));

  it("tells the AI to offer pictures of an item they never saw, without sending any", async () => {
    const conversationId = await conversationWith([{ direction: "INBOUND", body: "I want 2 crop tops" }]);
    logsTwo();
    const result = await runAIAssist({ organizationId, conversationId, customerId, createdById: userId });
    expect(result.draftOrder).toBeDefined();
    expect(result.matchedProductImages ?? []).toHaveLength(0);
    expect(toolResults()).toContain("haven't seen a photo of Crop Top");
  });

  it("doesn't resend a photo they already have", async () => {
    const conversationId = await conversationWith([
      { direction: "INBOUND", body: "show me the crop top" },
      { direction: "OUTBOUND", body: "[Photo sent: Crop Top]\nHere it is. How many?" },
      { direction: "INBOUND", body: "2 please" },
    ]);
    logsTwo();
    const result = await runAIAssist({ organizationId, conversationId, customerId, createdById: userId });
    expect(result.draftOrder).toBeDefined();
    expect(result.matchedProductImages ?? []).toHaveLength(0);
    expect(toolResults()).not.toContain("haven't seen a photo");
  });
});
