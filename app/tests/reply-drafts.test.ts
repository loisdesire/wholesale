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
import { tenantDb } from "@/lib/db";
import { phoneKeyOf } from "@/lib/phone";
import { ingestInboundMessage, sendStaffReply } from "@/lib/inbox";
import { createReplyDraft, discardReplyDraft, sendReplyDraft } from "@/lib/reply-drafts";

const says = (content: string) => ({ choices: [{ message: { role: "assistant", content, tool_calls: undefined } }] });

describe("AI replies are drafts until a person sends them", () => {
  let organizationId: string;
  let userId: string;
  let n = 0;

  beforeAll(async () => {
    organizationId = (await prisma.organization.create({ data: { name: "Drafts Org", aiAutoReply: false } })).id;
    userId = (
      await prisma.user.create({
        data: { memberships: { create: { organizationId, role: "STAFF" } }, email: "drafts@example.com", passwordHash: "x", name: "Staff" },
      })
    ).id;
  });

  beforeEach(() => {
    mockCreate.mockReset();
    mockCreate.mockResolvedValue(says("Yes, we have them."));
    sendText.mockReset();
    sendText.mockImplementation(async () => ({ messageId: `wamid.draft-${++n}` }));
    process.env.OPENAI_API_KEY = "test-key";
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function incoming(body = "Do you have sets?") {
    n += 1;
    const phone = `+1555020${String(n).padStart(4, "0")}`;
    await prisma.customer.create({ data: { organizationId, phone, phoneKey: phoneKeyOf(phone)!, name: `Drafter ${n}` } });
    const message = await ingestInboundMessage(organizationId, { externalId: `in-draft-${n}`, from: phone, timestamp: new Date(), body });
    return { conversationId: message!.conversationId, messageId: message!.id, phone };
  }
  const outbound = (conversationId: string) => prisma.message.findMany({ where: { conversationId, direction: "OUTBOUND" } });
  const draftOf = (conversationId: string) => prisma.replyDraft.findUnique({ where: { conversationId } });
  const send = (c: { conversationId: string; messageId: string }, draftId: string, body: string) =>
    sendReplyDraft({ organizationId, conversationId: c.conversationId, draftId, body, includePhotos: true, seenMessageId: c.messageId });

  it("asking for a draft sends nothing", async () => {
    const c = await incoming();
    const draft = await createReplyDraft({ organizationId, conversationId: c.conversationId, userId });
    expect(draft.body).toBe("Yes, we have them.");
    expect(sendText).not.toHaveBeenCalled();
    expect(await outbound(c.conversationId)).toHaveLength(0);
  });

  it("sends an unchanged draft once, as the AI's, however often Send is pressed", async () => {
    const c = await incoming();
    const draft = await createReplyDraft({ organizationId, conversationId: c.conversationId, userId });
    const results = await Promise.allSettled([send(c, draft.id, draft.body), send(c, draft.id, draft.body)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(sendText).toHaveBeenCalledTimes(1);
    expect(await outbound(c.conversationId)).toMatchObject([{ sender: "AI", body: "Yes, we have them." }]);
    expect(await draftOf(c.conversationId)).toBeNull();
  });

  it("sends what the person rewrote, as staff", async () => {
    const c = await incoming();
    const draft = await createReplyDraft({ organizationId, conversationId: c.conversationId, userId });
    await send(c, draft.id, "We have them.\r\nWhich size?  ");
    expect(sendText.mock.calls[0][1]).toBe("We have them.\nWhich size?");
    expect(await outbound(c.conversationId)).toMatchObject([{ sender: "STAFF", body: "We have them.\nWhich size?" }]);
  });

  it("holds back a send when the customer has written again, and keeps the draft", async () => {
    const c = await incoming();
    const draft = await createReplyDraft({ organizationId, conversationId: c.conversationId, userId });
    await ingestInboundMessage(organizationId, { externalId: `in-draft-again-${n}`, from: c.phone, timestamp: new Date(), body: "Actually, red" });
    await expect(send(c, draft.id, draft.body)).rejects.toThrow("sent another message");
    expect(sendText).not.toHaveBeenCalled();
    expect(await draftOf(c.conversationId)).not.toBeNull();
  });

  it("refuses an empty message", async () => {
    const c = await incoming();
    const draft = await createReplyDraft({ organizationId, conversationId: c.conversationId, userId });
    await expect(send(c, draft.id, "   ")).rejects.toThrow("Write a message");
    expect(await draftOf(c.conversationId)).not.toBeNull();
  });

  it("keeps one draft per chat, and a discarded or overtaken draft can't be sent", async () => {
    const c = await incoming();
    const first = await createReplyDraft({ organizationId, conversationId: c.conversationId, userId });
    const second = await createReplyDraft({ organizationId, conversationId: c.conversationId, userId });
    await expect(send(c, first.id, first.body)).rejects.toThrow("already been sent or replaced");
    await discardReplyDraft({ organizationId, conversationId: c.conversationId, draftId: second.id });
    await expect(send(c, second.id, second.body)).rejects.toThrow("already been sent or replaced");

    await createReplyDraft({ organizationId, conversationId: c.conversationId, userId });
    await sendStaffReply({ organizationId, conversationId: c.conversationId, to: c.phone, body: "I'll take this one" });
    expect(await draftOf(c.conversationId)).toBeNull();
  });

  it("another business can't see, send or discard the draft", async () => {
    const c = await incoming();
    const draft = await createReplyDraft({ organizationId, conversationId: c.conversationId, userId });
    const other = (await prisma.organization.create({ data: { name: "Nosy Org" } })).id;
    expect(await tenantDb(other).replyDraft.findUnique({ where: { id: draft.id } })).toBeNull();
    await expect(
      sendReplyDraft({ organizationId: other, conversationId: c.conversationId, draftId: draft.id, body: "x", includePhotos: false, seenMessageId: c.messageId })
    ).rejects.toThrow("Conversation not found");
    await discardReplyDraft({ organizationId: other, conversationId: c.conversationId, draftId: draft.id });
    expect(await draftOf(c.conversationId)).not.toBeNull();
  });
});
