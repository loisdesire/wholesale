import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mockCreate = vi.fn();
vi.mock("openai", () => ({
  default: vi.fn().mockImplementation(function MockOpenAI(this: { chat: { completions: { create: typeof mockCreate } } }) {
    this.chat = { completions: { create: mockCreate } };
  }),
}));

const sendText = vi.fn();
vi.mock("@/lib/whatsapp", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/whatsapp")>()),
  sendWhatsAppTextMessage: (...args: unknown[]) => sendText(...args),
}));

import { prisma } from "@/lib/prisma";
import { phoneKeyOf } from "@/lib/phone";
import { dispatchAIAssistReply, ingestInboundMessage } from "@/lib/inbox";
import { createReplyDraft, sendReplyDraft } from "@/lib/reply-drafts";
import { recordStockMovement } from "@/lib/stock";
import { applyMessageStatus } from "@/lib/message-status";
import { getAttentionItems } from "@/lib/operations";
import { describeSendFailure } from "@/lib/reply-failures";
import { WhatsAppSendError } from "@/lib/whatsapp";

const says = (content: string) => ({ choices: [{ message: { role: "assistant", content, tool_calls: undefined } }] });

describe("an AI reply is never lost", () => {
  let organizationId: string;
  let ownerId: string;
  let n = 0;

  beforeAll(async () => {
    organizationId = (await prisma.organization.create({ data: { name: "Lost Replies Org" } })).id;
    ownerId = (
      await prisma.user.create({
        data: { memberships: { create: { organizationId, role: "OWNER" } }, email: "lost-replies@example.com", passwordHash: "x", name: "Owner" },
      })
    ).id;
  });

  beforeEach(() => {
    mockCreate.mockReset();
    sendText.mockReset();
    process.env.OPENAI_API_KEY = "test-key";
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  /** A fresh customer who has just written in. */
  async function incoming() {
    n += 1;
    const phone = `+1555010${String(n).padStart(4, "0")}`;
    await prisma.customer.create({ data: { organizationId, phone, phoneKey: phoneKeyOf(phone)!, name: `Buyer ${n}` } });
    const message = await ingestInboundMessage(organizationId, { externalId: `in-lost-${n}`, from: phone, timestamp: new Date(), body: "Do you have sets?" });
    return message!.conversationId;
  }

  const outbound = (conversationId: string) => prisma.message.findMany({ where: { conversationId, direction: "OUTBOUND" } });
  const statusOf = async (id: string) => (await prisma.conversation.findUniqueOrThrow({ where: { id } })).status;
  const notices = (conversationId: string) => prisma.notification.findMany({ where: { userId: ownerId, href: `/inbox/${conversationId}` } });

  it("a reply that can't be sent is saved as not delivered, flagged and notified", async () => {
    const conversationId = await incoming();
    mockCreate.mockResolvedValue(says("Yes, we have them."));
    sendText.mockRejectedValue(new WhatsAppSendError("WhatsApp send failed (401): OAuthException"));

    const result = await dispatchAIAssistReply({ organizationId, conversationId });
    expect(result).toMatchObject({ sent: false, replyText: "Yes, we have them." });

    const [saved] = await outbound(conversationId);
    expect(saved).toMatchObject({ body: "Yes, we have them.", deliveryStatus: "FAILED", externalId: null });
    expect(saved.deliveryError).toContain("access token may be wrong or expired");
    expect(await statusOf(conversationId)).toBe("AWAITING_STAFF");
    expect((await notices(conversationId))[0].title).toContain("wasn't delivered");

    const queue = await getAttentionItems(organizationId);
    const item = queue.items.find((i) => i.id === conversationId);
    expect(item).toMatchObject({ severity: "critical" });
    expect(item!.reasons).toContain("A reply didn't reach the customer");
  });

  it("tells staff once when the AI logs a new order", async () => {
    const product = await prisma.product.create({ data: { organizationId, sku: "NEW-ORDER-1", name: "Plain Scarf", priceCents: 100000 } });
    await recordStockMovement({ organizationId, productId: product.id, quantityDelta: 10, reason: "INITIAL_STOCK" });
    const conversationId = await incoming();
    const phone = (await prisma.conversation.findUniqueOrThrow({ where: { id: conversationId }, include: { customer: true } })).customer.phone;
    await ingestInboundMessage(organizationId, { externalId: `in-order-${conversationId}`, from: phone, timestamp: new Date(), body: "I need 2 plain scarf" });
    sendText.mockImplementation(async () => ({ messageId: `wamid.order-${(n += 1)}` }));
    mockCreate
      .mockResolvedValueOnce({ choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id: "o1", type: "function", function: { name: "create_draft_order", arguments: JSON.stringify({ items: [{ productId: product.id, quantity: 2 }] }) } }] } }] })
      .mockResolvedValueOnce(says("I've logged your order."));
    const result = await dispatchAIAssistReply({ organizationId, conversationId });

    const order = await prisma.order.findFirstOrThrow({ where: { conversationId } });
    expect(result?.draftOrderReference).toBe(order.reference);
    const sent = await prisma.notification.findMany({ where: { userId: ownerId, dedupeKey: `order-new:${order.id}` } });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ href: `/orders/${order.id}` });
    expect(sent[0].title).toContain(order.reference);
  });

  it("the AI is not shown a reply the customer never received", async () => {
    const conversationId = await incoming();
    mockCreate.mockResolvedValue(says("SECRET-UNDELIVERED"));
    sendText.mockRejectedValueOnce(new WhatsAppSendError("boom"));
    await dispatchAIAssistReply({ organizationId, conversationId });

    mockCreate.mockReset();
    mockCreate.mockResolvedValue(says("Second go"));
    sendText.mockResolvedValue({ messageId: `wamid.ok-${n}` });
    await dispatchAIAssistReply({ organizationId, conversationId });
    expect(JSON.stringify(mockCreate.mock.calls[0][0].messages)).not.toContain("SECRET-UNDELIVERED");
    expect(await statusOf(conversationId)).toBe("AI_HANDLING");
    const queue = await getAttentionItems(organizationId);
    expect(queue.items.find((i) => i.id === conversationId)).toBeUndefined();
  });

  it("a draft a staff member sends that can't go out is saved and flagged, without a notification", async () => {
    const conversationId = await incoming();
    mockCreate.mockResolvedValue(says("Here you go"));
    sendText.mockRejectedValue(new WhatsAppSendError("WhatsApp isn't configured (missing WHATSAPP_ACCESS_TOKEN)."));
    const draft = await createReplyDraft({ organizationId, conversationId, userId: ownerId });
    const seen = (await prisma.message.findFirstOrThrow({ where: { conversationId, direction: "INBOUND" } })).id;
    const result = await sendReplyDraft({ organizationId, conversationId, draftId: draft.id, body: draft.body, includePhotos: true, seenMessageId: seen });
    expect(result.failureReason).toBe("WhatsApp isn't connected yet.");
    expect(await outbound(conversationId)).toHaveLength(1);
    expect(await notices(conversationId)).toHaveLength(0);
  });

  it("when the AI itself fails, the conversation is put back in front of staff", async () => {
    const conversationId = await incoming();
    await prisma.conversation.update({ where: { id: conversationId }, data: { status: "AI_HANDLING" } });
    mockCreate.mockRejectedValue(new Error("OpenAI is down"));
    expect(await dispatchAIAssistReply({ organizationId, conversationId })).toBeNull();
    expect(await statusOf(conversationId)).toBe("AWAITING_STAFF");
    expect((await notices(conversationId))[0].title).toContain("couldn't answer");
  });

  it("a delivery failure reported later by WhatsApp is flagged too", async () => {
    const conversationId = await incoming();
    mockCreate.mockResolvedValue(says("On its way"));
    sendText.mockResolvedValue({ messageId: "wamid.later-fail" });
    await dispatchAIAssistReply({ organizationId, conversationId });
    expect(await statusOf(conversationId)).toBe("AI_HANDLING");

    await applyMessageStatus(organizationId, { externalId: "wamid.later-fail", status: "failed", timestamp: new Date(), errorReason: "Undeliverable", phoneNumberId: "x" });
    expect(await statusOf(conversationId)).toBe("AWAITING_STAFF");
    expect(await notices(conversationId)).toHaveLength(1);
  });

  it("a promised follow-up keeps the chat waiting on staff until a person answers", async () => {
    const conversationId = await incoming();
    const phone = (await prisma.conversation.findUniqueOrThrow({ where: { id: conversationId }, include: { customer: true } })).customer.phone;
    sendText.mockImplementation(async () => ({ messageId: `wamid.promise-${(n += 1)}` }));
    mockCreate.mockResolvedValue(says("I'll check with the team and they will get back to you."));
    await dispatchAIAssistReply({ organizationId, conversationId });
    expect(await statusOf(conversationId)).toBe("AWAITING_STAFF");
    expect((await notices(conversationId))[0].body).toContain("someone will get back to them");

    await ingestInboundMessage(organizationId, { externalId: `in-promise-${conversationId}`, from: phone, timestamp: new Date(), body: "And the price?" });
    expect(await statusOf(conversationId)).toBe("AWAITING_STAFF");
    mockCreate.mockResolvedValue(says("The sets are in stock."));
    await dispatchAIAssistReply({ organizationId, conversationId });
    expect(await statusOf(conversationId)).toBe("AWAITING_STAFF");

    const draft = await createReplyDraft({ organizationId, conversationId, userId: ownerId });
    const seen = (await prisma.message.findFirstOrThrow({ where: { conversationId, direction: "INBOUND" }, orderBy: { createdAt: "desc" } })).id;
    await sendReplyDraft({ organizationId, conversationId, draftId: draft.id, body: "Delivery to you is fine.", includePhotos: false, seenMessageId: seen });
    expect(await statusOf(conversationId)).toBe("AI_HANDLING");
  });

  it("explains failures in plain words", () => {
    expect(describeSendFailure(new Error("WhatsApp send failed (400): code 131047"), "WHATSAPP")).toContain("more than 24 hours");
    expect(describeSendFailure(new Error("Telegram send failed (429): rate limit"), "TELEGRAM")).toContain("too many messages");
    expect(describeSendFailure(new Error("ECONNRESET"), "TELEGRAM")).toContain("Telegram couldn't send");
  });
});
