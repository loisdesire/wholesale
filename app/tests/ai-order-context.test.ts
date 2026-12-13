import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mockCreate = vi.fn();

vi.mock("openai", () => ({
  default: vi.fn().mockImplementation(function MockOpenAI(this: { chat: { completions: { create: typeof mockCreate } } }) {
    this.chat = { completions: { create: mockCreate } };
  }),
}));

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
const textMessage = (text: string) => ({ choices: [{ message: { role: "assistant", content: text, tool_calls: undefined } }] });

import { StockMovementReason } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { phoneKeyOf } from "@/lib/phone";
import { recordStockMovement } from "@/lib/stock";
import { confirmOrder, createDraftOrder, markOrderPaid, shipOrderItems } from "@/lib/orders";
import { runAIAssist } from "@/lib/ai/engine";
import { catalogueEntryForModel, formatMoneyExact, mergeItems, sameItems, sameProducts } from "@/lib/ai/order-context";

type ToolMessage = { role: string; tool_call_id?: string; content?: unknown };

/** The `content` of the tool message the model was handed back for the given call id, across every request made. */
function toolResult(callId: string): string {
  for (const [request] of mockCreate.mock.calls) {
    const found = (request.messages as ToolMessage[]).find((m) => m.role === "tool" && m.tool_call_id === callId);
    if (found) return String(found.content);
  }
  throw new Error(`no tool result for ${callId}`);
}

describe("AI order context: prices as text, no duplicate drafts, order lookups", () => {
  let organizationId: string;
  let userId: string;
  let headwrapId: string;
  let gownId: string;
  let n = 0;

  beforeAll(async () => {
    organizationId = (await prisma.organization.create({ data: { name: "Spice & Thread Traders" } })).id;
    userId = (
      await prisma.user.create({
        data: { memberships: { create: { organizationId, role: "STAFF" } }, email: "ai-ctx@example.com", passwordHash: "x", name: "Staff" },
      })
    ).id;
    // ₦3,500 is the kind of low price the model used to misquote as ₦35,000.
    const headwrap = await prisma.product.create({ data: { organizationId, sku: "CTX-HEAD", name: "Ankara Headwrap", priceCents: 350000, moq: 1 } });
    const gown = await prisma.product.create({ data: { organizationId, sku: "CTX-GOWN", name: "Lace Gown", priceCents: 4250000, moq: 1 } });
    headwrapId = headwrap.id;
    gownId = gown.id;
    for (const id of [headwrapId, gownId]) {
      await recordStockMovement({ organizationId, productId: id, quantityDelta: 100, reason: StockMovementReason.INITIAL_STOCK });
    }
  });

  beforeEach(() => {
    mockCreate.mockReset();
    process.env.OPENAI_API_KEY = "test-key";
  });

  afterAll(async () => {
    delete process.env.APP_URL;
    await prisma.$disconnect();
  });

  /** A customer with a chat that has one inbound message, ready for runAIAssist. */
  async function chat(name: string, body = "hello") {
    n += 1;
    const phone = `+1888${String(1000000 + n)}`;
    const customer = await prisma.customer.create({ data: { organizationId, phone, phoneKey: phoneKeyOf(phone)!, name } });
    const conversation = await prisma.conversation.create({ data: { organizationId, customerId: customer.id } });
    await prisma.message.create({ data: { conversationId: conversation.id, direction: "INBOUND", sender: "CUSTOMER", body } });
    return { customerId: customer.id, conversationId: conversation.id };
  }
  const run = (c: { customerId: string; conversationId: string }) =>
    runAIAssist({ organizationId, conversationId: c.conversationId, customerId: c.customerId, createdById: userId });

  describe("prices", () => {
    it("hands the model ready-made text prices and withholds the raw kobo figures", async () => {
      const c = await chat("Price Asker", "how much is the headwrap");
      mockCreate
        .mockResolvedValueOnce(toolCallMessage([{ id: "s1", name: "search_catalogue", input: { query: "ankara headwrap" } }]))
        .mockResolvedValueOnce(textMessage("It is ₦3,500 each."));
      await run(c);

      const entries = JSON.parse(toolResult("s1")) as Record<string, unknown>[];
      expect(entries[0]).toMatchObject({ sku: "CTX-HEAD" });
      expect(String((entries[0].priceByQuantity as string[])[0])).toContain("₦3,500 each");
      expect(entries[0]).not.toHaveProperty("priceCents");
      expect(JSON.stringify(entries)).not.toContain("350000");
    });

    it("answers for the quantity asked, at this customer's agreed price", async () => {
      const c = await chat("Agreed Buyer", "how much for 8 headwraps");
      await prisma.customerPrice.create({ data: { organizationId, customerId: c.customerId, productId: headwrapId, priceCents: 300000 } });
      mockCreate
        .mockResolvedValueOnce(toolCallMessage([{ id: "q1", name: "search_catalogue", input: { query: "ankara headwrap", quantity: 8 } }]))
        .mockResolvedValueOnce(textMessage("₦3,000 each."));
      await run(c);

      const [entry] = JSON.parse(toolResult("q1")) as { forQuantityAsked: string }[];
      expect(entry.forQuantityAsked).toContain("Customer asked about 8 pieces. Enough stock.");
      expect(entry.forQuantityAsked).toContain("₦3,000 each");
      expect(toolResult("q1")).not.toContain("₦3,500");
    });

    it("tells the model the price for what is available when it asks to draft too many", async () => {
      const c = await chat("Over Buyer", "500 headwraps");
      mockCreate
        .mockResolvedValueOnce(toolCallMessage([{ id: "d1", name: "create_draft_order", input: { items: [{ productId: headwrapId, quantity: 500 }] } }]))
        .mockResolvedValueOnce(textMessage("Only 100."));
      await run(c);
      expect(toolResult("d1")).toContain("Not drafted");
      expect(toolResult("d1")).toContain("only 100 pieces available. If they take 100, the price is ₦3,500 each.");
    });

    it("formats tiers as text too and keeps kobo when there are any", () => {
      const view = catalogueEntryForModel({
        productId: "p",
        name: "X",
        sku: "X",
        variant: null,
        priceCents: 125050,
        moq: 1,
        unit: "piece",
        stock: 1,
        priceTiers: [{ minQuantity: 10, priceCents: 100000 }],
      });
      expect(view.priceByQuantity).toEqual(["1 to 9 pieces: ₦1,250.50 each", "10 pieces or more: ₦1,000 each (more than is in stock now)"]);
      expect(formatMoneyExact(350000)).toBe("₦3,500");
      expect(formatMoneyExact(4250000)).toBe("₦42,500");
    });

    it("tells the model to quote prices as given and never do its own arithmetic", async () => {
      const c = await chat("Prompt Reader");
      mockCreate.mockResolvedValueOnce(textMessage("Hi"));
      await run(c);
      const system = String((mockCreate.mock.calls[0][0].messages as ToolMessage[])[0].content);
      expect(system).toMatch(/copy the price text exactly/i);
      expect(system).toMatch(/never do your own arithmetic/i);
    });
  });

  describe("a draft that was only claimed", () => {
    it("makes the model create the order it says it is drafting", async () => {
      const c = await chat("Claim Fixed", "4 headwraps please");
      mockCreate
        .mockResolvedValueOnce(textMessage("I'll draft 4 for you now."))
        .mockResolvedValueOnce(toolCallMessage([{ id: "d1", name: "create_draft_order", input: { items: [{ productId: headwrapId, quantity: 4 }] } }]))
        .mockResolvedValueOnce(textMessage("I've drafted 4 headwraps."));
      const result = await run(c);
      expect(result.draftOrder).toBeDefined();
      expect(result.needsStaff).toBeUndefined();
    });

    it("never sends the claim if the model still doesn't create it", async () => {
      const c = await chat("Claim Stuck", "4 headwraps please");
      mockCreate.mockResolvedValue(textMessage("I've drafted your order."));
      const result = await run(c);
      expect(result.draftOrder).toBeUndefined();
      expect(result.needsStaff).toBe(true);
      expect(result.replyText).not.toContain("drafted");
      expect(mockCreate).toHaveBeenCalledTimes(2);
    });
  });

  describe("business name and delivery questions", () => {
    it("introduces the AI as the actual business, not a hardcoded one", async () => {
      const c = await chat("Name Checker");
      mockCreate.mockResolvedValueOnce(textMessage("Hi"));
      await run(c);
      const system = String((mockCreate.mock.calls[0][0].messages as ToolMessage[])[0].content);
      expect(system).toContain("Spice & Thread Traders");
      expect(system).not.toContain("Adaeze");
    });

    it("forbids guessing about delivery, returns and payment details", async () => {
      const c = await chat("Delivery Asker");
      mockCreate.mockResolvedValueOnce(textMessage("Hi"));
      await run(c);
      const system = String((mockCreate.mock.calls[0][0].messages as ToolMessage[])[0].content);
      expect(system).toMatch(/no information about delivery/i);
      expect(system).toMatch(/do not say yes or no/i);
    });
  });

  describe("duplicate drafts", () => {
    // What a customer who placed these orders would have written (the draft guard checks it).
    const ORDER_TEXT = "I need 4 lace gowns, then 6 lace gowns, 2 gowns, 3 gowns, 500 gowns and 5 headwraps";
    const draftCall = (id: string, productId: string, quantity: number) => toolCallMessage([{ id, name: "create_draft_order", input: { items: [{ productId, quantity }] } }]);

    it("creates one draft, and a repeat of the same request reuses it", async () => {
      const c = await chat("Repeat Buyer", ORDER_TEXT);
      mockCreate.mockResolvedValueOnce(draftCall("d1", gownId, 4)).mockResolvedValueOnce(textMessage("Drafted."));
      const first = await run(c);
      expect(first.draftOrder?.reference).toBeDefined();

      // The customer says "yes please go ahead" and the model tries to draft again.
      mockCreate.mockResolvedValueOnce(draftCall("d2", gownId, 4)).mockResolvedValueOnce(textMessage("It is drafted."));
      const second = await run(c);

      expect(second.draftOrder?.id).toBe(first.draftOrder?.id);
      expect(await prisma.order.count({ where: { conversationId: c.conversationId } })).toBe(1);
      expect(JSON.parse(toolResult("d2"))).toMatchObject({ reference: first.draftOrder?.reference, note: expect.stringMatching(/already exists/i) });
    });

    it("updates the open draft when only the quantity changes, instead of adding a second order", async () => {
      const c = await chat("Changes Mind", ORDER_TEXT);
      mockCreate.mockResolvedValueOnce(draftCall("e1", gownId, 4)).mockResolvedValueOnce(textMessage("Drafted."));
      const first = await run(c);

      mockCreate.mockResolvedValueOnce(draftCall("e2", gownId, 6)).mockResolvedValueOnce(textMessage("Updated."));
      const second = await run(c);

      expect(second.draftOrder?.id).toBe(first.draftOrder?.id);
      const orders = await prisma.order.findMany({ where: { conversationId: c.conversationId }, include: { items: true } });
      expect(orders).toHaveLength(1);
      expect(orders[0].items[0].quantity).toBe(6);
      expect(orders[0].totalCents).toBe(6 * 4250000);
      expect(JSON.parse(toolResult("e2")).note).toMatch(/updated/i);
    });

    it("adds to the open order without doubling what is already on it, however the model asks", async () => {
      const calls = [
        { items: [{ productId: headwrapId, quantity: 5 }], addTo: true },
        { items: [{ productId: gownId, quantity: 4 }, { productId: headwrapId, quantity: 5 }] },
        { items: [{ productId: headwrapId, quantity: 5 }], replaces: true },
      ];
      for (const [i, call] of calls.entries()) {
        const c = await chat(`Adds More ${i}`, "I need 4 lace gowns");
        mockCreate.mockReset();
        mockCreate.mockResolvedValueOnce(draftCall("a1", gownId, 4)).mockResolvedValueOnce(textMessage("Logged."));
        const first = await run(c);
        await prisma.message.create({ data: { conversationId: c.conversationId, direction: "INBOUND", sender: "CUSTOMER", body: "add 5 headwraps too" } });
        const reference = first.draftOrder!.reference;
        const input = { items: call.items, ...(call.addTo ? { addToReference: reference } : {}), ...(call.replaces ? { replacesReference: reference } : {}) };
        mockCreate.mockResolvedValueOnce(toolCallMessage([{ id: "a2", name: "create_draft_order", input }])).mockResolvedValueOnce(textMessage("Added."));
        await run(c);

        const orders = await prisma.order.findMany({ where: { conversationId: c.conversationId }, include: { items: true } });
        expect(orders).toHaveLength(1);
        expect(Object.fromEntries(orders[0].items.map((x) => [x.productId, x.quantity]))).toEqual({ [gownId]: 4, [headwrapId]: 5 });
        expect(orders[0].totalCents).toBe(4 * 4250000 + 5 * 350000);
      }
    });

    it("changes one line of a two-item order and keeps the rest and the reference", async () => {
      const c = await chat("Changes A Line", "I need 4 lace gowns and 5 headwraps");
      const both = { items: [{ productId: gownId, quantity: 4 }, { productId: headwrapId, quantity: 5 }] };
      mockCreate.mockResolvedValueOnce(toolCallMessage([{ id: "c1", name: "create_draft_order", input: both }])).mockResolvedValueOnce(textMessage("Logged."));
      const first = await run(c);
      await prisma.message.create({ data: { conversationId: c.conversationId, direction: "INBOUND", sender: "CUSTOMER", body: "change the headwraps to 8" } });
      // The model sometimes sends a change as an addition: it must still not add.
      const input = { items: [{ productId: headwrapId, quantity: 8 }], addToReference: first.draftOrder!.reference };
      mockCreate.mockResolvedValueOnce(toolCallMessage([{ id: "c2", name: "create_draft_order", input }])).mockResolvedValueOnce(textMessage("Changed."));
      const second = await run(c);

      expect(second.draftOrder?.reference).toBe(first.draftOrder?.reference);
      const orders = await prisma.order.findMany({ where: { conversationId: c.conversationId }, include: { items: true } });
      expect(orders).toHaveLength(1);
      expect(orders[0].totalCents).toBe(4 * 4250000 + 8 * 350000);
    });

    it("takes one off, adds, and removes a line when the customer only says how many to change", async () => {
      const c = await chat("Takes Off", "I need 13 headwraps and 4 lace gowns");
      const both = { items: [{ productId: headwrapId, quantity: 13 }, { productId: gownId, quantity: 4 }] };
      mockCreate.mockResolvedValueOnce(toolCallMessage([{ id: "r0", name: "create_draft_order", input: both }])).mockResolvedValueOnce(textMessage("Logged."));
      const reference = (await run(c)).draftOrder!.reference;
      const quantities = async () => {
        const [order] = await prisma.order.findMany({ where: { conversationId: c.conversationId }, include: { items: true } });
        return Object.fromEntries(order.items.map((x) => [x.productId, x.quantity]));
      };
      const say = async (body: string, id: string, productId: string, newQuantity: number) => {
        await prisma.message.create({ data: { conversationId: c.conversationId, direction: "INBOUND", sender: "CUSTOMER", body } });
        mockCreate.mockReset();
        mockCreate.mockResolvedValueOnce(toolCallMessage([{ id, name: "change_order", input: { reference, productId, newQuantity } }])).mockResolvedValueOnce(textMessage("Done."));
        await run(c);
      };

      await say("remove one of the headwraps", "r1", headwrapId, 12);
      expect(await quantities()).toEqual({ [headwrapId]: 12, [gownId]: 4 });
      // A number they never gave is still refused.
      await say("ehen", "r2", headwrapId, 40);
      expect(toolResult("r2")).toContain("Not changed");
      // "add 5" sent as if 5 were the total is refused too.
      await say("add 5 more headwraps", "r3", headwrapId, 5);
      expect(toolResult("r3")).toContain("new TOTAL");
      await say("add 5 more headwraps", "r4", headwrapId, 17);
      expect(await quantities()).toEqual({ [headwrapId]: 17, [gownId]: 4 });
      await say("comot the gowns", "r5", gownId, 0);
      expect(await quantities()).toEqual({ [headwrapId]: 17 });
    });

    it("makes the model correct an invented price before anything is sent", async () => {
      const c = await chat("Price Echo", "how much is the headwrap");
      mockCreate
        .mockResolvedValueOnce(toolCallMessage([{ id: "p1", name: "search_catalogue", input: { query: "ankara headwrap" } }]))
        .mockResolvedValueOnce(textMessage("It is ₦35,000."))
        .mockResolvedValueOnce(textMessage("It is ₦3,500."));
      expect((await run(c)).replyText).toBe("It is ₦3,500.");
    });

    it("makes the model correct a made-up stock figure before anything is sent", async () => {
      const c = await chat("Stock Echo", "I need 5 headwraps");
      mockCreate
        .mockResolvedValueOnce(toolCallMessage([{ id: "k1", name: "search_catalogue", input: { query: "ankara headwrap" } }]))
        .mockResolvedValueOnce(textMessage("5 are in stock."))
        .mockResolvedValueOnce(textMessage("100 are in stock."));
      expect((await run(c)).replyText).toBe("100 are in stock.");
    });

    it("refuses a draft when the customer never said how many", async () => {
      const c = await chat("No Quantity", "I want the lace gown");
      mockCreate.mockResolvedValueOnce(draftCall("q1", gownId, 3)).mockResolvedValueOnce(textMessage("How many would you like?"));
      const result = await run(c);
      expect(result.draftOrder).toBeUndefined();
      expect(await prisma.order.count({ where: { conversationId: c.conversationId } })).toBe(0);
      expect(toolResult("q1")).toMatch(/not drafted.*how many/i);
    });

    it("refuses to draft more than is in stock, whatever the model asks for", async () => {
      const c = await chat("Greedy Buyer", ORDER_TEXT);
      mockCreate.mockResolvedValueOnce(draftCall("h1", gownId, 500)).mockResolvedValueOnce(textMessage("Only 100 are available."));
      const result = await run(c);
      expect(result.draftOrder).toBeUndefined();
      expect(await prisma.order.count({ where: { conversationId: c.conversationId } })).toBe(0);
      expect(toolResult("h1")).toMatch(/Lace Gown.*asked about 500 pieces.*only 100 pieces available/i);
    });

    it("still creates a separate draft for different products", async () => {
      const c = await chat("Second Item", ORDER_TEXT);
      mockCreate.mockResolvedValueOnce(draftCall("f1", gownId, 2)).mockResolvedValueOnce(textMessage("Drafted."));
      await run(c);
      mockCreate.mockResolvedValueOnce(draftCall("f2", headwrapId, 5)).mockResolvedValueOnce(textMessage("Drafted too."));
      await run(c);
      expect(await prisma.order.count({ where: { conversationId: c.conversationId } })).toBe(2);
    });

    it("shows the model the open drafts at the start of the next turn", async () => {
      const c = await chat("Context Check", ORDER_TEXT);
      mockCreate.mockResolvedValueOnce(draftCall("g1", gownId, 3)).mockResolvedValueOnce(textMessage("Drafted."));
      const first = await run(c);

      mockCreate.mockResolvedValueOnce(textMessage("It is drafted."));
      await run(c);
      const lastRequest = mockCreate.mock.calls[mockCreate.mock.calls.length - 1][0];
      const transcript = JSON.stringify((lastRequest.messages as ToolMessage[])[1].content);
      expect(transcript).toContain("Open draft orders already created in this chat");
      expect(transcript).toContain(first.draftOrder!.reference);
      expect(transcript).toContain("3 × Lace Gown");
    });

    it("compares item sets regardless of order or how lines are split", () => {
      const a = mergeItems([{ productId: "p1", quantity: 2 }, { productId: "p1", quantity: 3 }, { productId: "p2", quantity: 1 }]);
      const b = mergeItems([{ productId: "p2", quantity: 1 }, { productId: "p1", quantity: 5 }]);
      expect(sameItems(a, b)).toBe(true);
      expect(sameItems(a, mergeItems([{ productId: "p1", quantity: 4 }, { productId: "p2", quantity: 1 }]))).toBe(false);
      expect(sameProducts(a, mergeItems([{ productId: "p2", quantity: 9 }, { productId: "p1", quantity: 9 }]))).toBe(true);
      expect(sameProducts(a, mergeItems([{ productId: "p1", quantity: 5 }]))).toBe(false);
    });
  });

  describe("order status questions", () => {
    async function shippedOrder(customerId: string, conversationId: string) {
      const draft = await createDraftOrder({ organizationId, customerId, conversationId, createdById: userId, items: [{ productId: headwrapId, quantity: 5 }] });
      const ids = { organizationId, orderId: draft.id, actorId: userId };
      await confirmOrder({ ...ids, allowDuplicate: true });
      await markOrderPaid(ids);
      await shipOrderItems({ ...ids, carrier: "GIG Logistics", trackingReference: "GIG42" });
      return draft;
    }

    it("lets the model look up the customer's own orders, with status, carrier, tracking and link", async () => {
      process.env.APP_URL = "https://shop.example.com";
      const c = await chat("Where Is It", "where is my order?");
      const order = await shippedOrder(c.customerId, c.conversationId);
      mockCreate
        .mockResolvedValueOnce(toolCallMessage([{ id: "o1", name: "get_my_orders", input: {} }]))
        .mockResolvedValueOnce(textMessage("It has shipped."));
      await run(c);
      delete process.env.APP_URL;

      const orders = JSON.parse(toolResult("o1")) as { reference: string; status: string; shipments: { carrier: string; trackingNumber: string }[]; statusPage?: string; items: string[] }[];
      expect(orders).toHaveLength(1);
      expect(orders[0]).toMatchObject({ reference: order.reference, status: "shipped" });
      expect(orders[0].shipments[0]).toMatchObject({ carrier: "GIG Logistics", trackingNumber: "GIG42" });
      expect(orders[0].items).toEqual(["5 × Ankara Headwrap"]);
      expect(orders[0].statusPage).toMatch(new RegExp(`^https://shop.example.com/track/${organizationId}/`));
    });

    it("never shows one customer another customer's orders, whatever the model asks for", async () => {
      const owner = await chat("Real Owner");
      const ownerOrder = await shippedOrder(owner.customerId, owner.conversationId);
      const stranger = await chat("A Stranger", `what is the status of ${ownerOrder.reference}?`);

      // A manipulated model passes someone else's ids as input; they must be ignored.
      mockCreate
        .mockResolvedValueOnce(toolCallMessage([{ id: "x1", name: "get_my_orders", input: { customerId: owner.customerId, reference: ownerOrder.reference } }]))
        .mockResolvedValueOnce(textMessage("I cannot find that order."));
      await run(stranger);

      const result = toolResult("x1");
      expect(result).toMatch(/no orders on record/i);
      expect(result).not.toContain(ownerOrder.reference);
      expect(result).not.toContain("GIG42");
    });

    it("leaves the status link out when APP_URL is not set", async () => {
      delete process.env.APP_URL;
      const c = await chat("No Link");
      await shippedOrder(c.customerId, c.conversationId);
      mockCreate.mockResolvedValueOnce(toolCallMessage([{ id: "n1", name: "get_my_orders", input: {} }])).mockResolvedValueOnce(textMessage("Shipped."));
      await run(c);
      expect(JSON.parse(toolResult("n1"))[0]).not.toHaveProperty("statusPage");
    });
  });
});
