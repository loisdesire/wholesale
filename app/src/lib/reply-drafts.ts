import { Prisma } from "@prisma/client";
import { parseCards } from "@/lib/message-cards";
import { tenantDb, transaction } from "@/lib/db";
import { runAIAssist } from "@/lib/ai/engine";
import { deliverAIReply } from "@/lib/inbox";
import { flagConversationForStaff } from "@/lib/reply-failures";

/**
 * "Draft, then send": when a person asks the AI for help with a chat, it only writes a draft. The
 * customer receives nothing until someone has read it and pressed Send.
 */

export type DraftPhoto = { mimeType: string; base64: string; caption: string };

export class ReplyDraftError extends Error {}

export function draftPhotos(photos: Prisma.JsonValue | null | undefined): DraftPhoto[] {
  return Array.isArray(photos) ? (photos as unknown as DraftPhoto[]) : [];
}

async function latestInboundId(organizationId: string, conversationId: string): Promise<string | null> {
  const message = await tenantDb(organizationId).message.findFirst({
    where: { conversationId, direction: "INBOUND", conversation: { organizationId } },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  return message?.id ?? null;
}

async function requireConversation(organizationId: string, conversationId: string) {
  const conversation = await tenantDb(organizationId).conversation.findFirst({
    where: { id: conversationId, organizationId },
  });
  if (!conversation) throw new ReplyDraftError("Conversation not found.");
  return conversation;
}

/** Asks the AI for a reply and keeps it as the chat's draft, replacing any earlier one. */
export async function createReplyDraft(params: { organizationId: string; conversationId: string; userId: string }) {
  const { organizationId, conversationId } = params;
  const conversation = await requireConversation(organizationId, conversationId);
  // Noted before the AI runs, so a message arriving while it writes counts as newer.
  const answersMessageId = await latestInboundId(organizationId, conversationId);
  const result = await runAIAssist({ organizationId, conversationId, customerId: conversation.customerId, createdById: params.userId });
  const photos: DraftPhoto[] = (result.matchedProductImages ?? []).map(({ mimeType, base64, caption }) => ({ mimeType, base64, caption }));

  return transaction(organizationId, async (tx) => {
    await tx.replyDraft.deleteMany({ where: { conversationId } });
    return tx.replyDraft.create({
      data: {
        organizationId,
        conversationId,
        body: result.replyText,
        photos: photos.length > 0 ? photos : Prisma.JsonNull,
        cards: result.cards ? (result.cards as Prisma.InputJsonValue) : Prisma.JsonNull,
        needsStaff: Boolean(result.needsStaff),
        orderId: result.draftOrder?.id,
        orderReference: result.draftOrder?.reference,
        answersMessageId,
      },
    });
  });
}

/** Sends the draft as the person left it. It can only be sent once, however often Send is pressed. */
export async function sendReplyDraft(params: {
  organizationId: string;
  conversationId: string;
  draftId: string;
  body: string;
  includePhotos: boolean;
  /** The newest customer message that was on screen when Send was pressed. */
  seenMessageId: string | null;
}) {
  const { organizationId, conversationId } = params;
  await requireConversation(organizationId, conversationId);
  const body = params.body.replace(/\r\n?/g, "\n").trim();
  if (!body) throw new ReplyDraftError("Write a message before sending.");
  if (body.length > 4096) throw new ReplyDraftError("That message is too long. Keep it under 4,096 characters.");
  if ((await latestInboundId(organizationId, conversationId)) !== params.seenMessageId) {
    throw new ReplyDraftError("The customer has just sent another message. Read it, then press Send again.");
  }

  const db = tenantDb(organizationId);
  const where = { id: params.draftId, conversationId, organizationId };
  const draft = await db.replyDraft.findFirst({ where });
  // Deleting is the claim: of two people pressing Send, only one gets a row back.
  if (!draft || (await db.replyDraft.deleteMany({ where })).count === 0) {
    throw new ReplyDraftError("This draft has already been sent or replaced.");
  }

  const unchanged = body === draft.body.trim();
  const delivery = await deliverAIReply({
    organizationId,
    conversationId,
    replyText: body,
    photos: params.includePhotos ? draftPhotos(draft.photos) : [],
    // Product cards go with the photos; the order card and quick answers always go.
    cards: parseCards(draft.cards).filter((c) => params.includePhotos || c.kind !== "products"),
    sender: unchanged ? "AI" : "STAFF",
    sendNotification: false, // the person who pressed Send sees the outcome right there
    sentByPerson: true,
  });

  // Sending a promise to follow up, as it was, still leaves the customer waiting.
  if (draft.needsStaff && unchanged && delivery.sent) {
    await flagConversationForStaff({
      organizationId,
      conversationId,
      title: (customer) => `${customer} is still waiting for an answer`,
      body: "They were told someone will reply.",
      dedupeKey: `ai-needs-staff:${draft.answersMessageId ?? conversationId}`,
      sendNotification: false,
    });
  }
  return delivery;
}

export async function discardReplyDraft(params: { organizationId: string; conversationId: string; draftId: string }) {
  await tenantDb(params.organizationId).replyDraft.deleteMany({
    where: { id: params.draftId, conversationId: params.conversationId, organizationId: params.organizationId },
  });
}
