import { ConversationStatus, ConversationChannel, MessageDeliveryStatus, Prisma } from "@prisma/client";
import { withChoicesLine, type MessageCard } from "@/lib/message-cards";
import { prisma } from "@/lib/prisma";
import { tenantDb, transaction } from "@/lib/db";
import { findOrCreateCustomerByPhoneTx } from "@/lib/customers";
import { sendWhatsAppTextMessage, sendWhatsAppMediaMessage, WhatsAppSendError } from "@/lib/whatsapp";
import { sendTelegramTextMessage, sendTelegramPhoto, telegramMarkup, TelegramSendError } from "@/lib/telegram";
import { runAIAssist, isAIConfigured, type BagLine } from "@/lib/ai/engine";
import { describeSendFailure, flagConversationForStaff } from "@/lib/reply-failures";
import { promisesFollowUp } from "@/lib/ai/follow-up";
import { notify } from "@/lib/notifications";
import { formatMoney } from "@/lib/format";

export type InboundChannelMessage = {
  externalId: string;
  from: string;
  contactName?: string;
  timestamp: Date;
  body: string;
  channel?: ConversationChannel;
  media?: { mediaId?: string; fileId?: string; mimeType: string };
  /** What the customer swiped to reply to, so "I'll take this" has something to point at. */
  replyTo?: string;
};

/**
 * Stores one inbound message from WhatsApp or Telegram: finds or creates the customer and an
 * open conversation for them, then inserts the message. Idempotent on
 * Message.externalId — a webhook redelivery is detected via the unique-constraint violation and
 * treated as a no-op rather than creating a duplicate message.
 *
 * `attachment`, if given, is already-downloaded image or voice bytes.
 */
export async function ingestInboundMessage(
  organizationId: string,
  message: InboundChannelMessage,
  attachment?: { data: Buffer; mimeType: string }
) {
  const channel = message.channel || ConversationChannel.WHATSAPP;

  return transaction(organizationId, async (tx) => {
    // Matched on the normalized phone/identifier so duplicates are prevented
    const customer = await findOrCreateCustomerByPhoneTx(tx, organizationId, message.from, message.contactName);

    let conversation = await tx.conversation.findFirst({
      where: {
        organizationId,
        customerId: customer.id,
        channel,
        status: { not: ConversationStatus.RESOLVED },
      },
      orderBy: { lastMessageAt: "desc" },
    });
    if (!conversation) {
      conversation = await tx.conversation.create({
        data: {
          organizationId,
          customerId: customer.id,
          channel,
          status: ConversationStatus.NEW,
          lastMessageAt: message.timestamp,
        },
      });
    }

    try {
      const created = await tx.message.create({
        data: {
          conversationId: conversation.id,
          direction: "INBOUND",
          sender: "CUSTOMER",
          body: message.replyTo ? `[Replying to: ${message.replyTo}]\n${message.body}` : message.body,
          externalId: message.externalId,
          createdAt: message.timestamp,
        },
      });

      if (attachment) {
        await tx.messageAttachment.create({
          data: {
            messageId: created.id,
            mimeType: attachment.mimeType,
            data: new Uint8Array(attachment.data),
            sizeBytes: attachment.data.byteLength,
          },
        });
      }

      await tx.conversation.update({
        where: { id: conversation.id },
        data: {
          lastMessageAt: message.timestamp,
          // A chat still waiting on staff stays that way, however often the customer writes.
          status:
            conversation.status === ConversationStatus.AI_HANDLING || conversation.status === ConversationStatus.AWAITING_STAFF
              ? conversation.status
              : ConversationStatus.NEW,
        },
      });

      return created;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        return null;
      }
      throw err;
    }
  });
}

/**
 * Which cards are kept on the saved message. The store chat keeps them all (it draws them). On
 * Telegram the photos already went out as photos, so only the buttons are kept: staff see what the
 * customer could tap, and the AI remembers it.
 */
function cardsToSave(channel: ConversationChannel | undefined, cards: MessageCard[] | undefined) {
  const kept =
    channel === ConversationChannel.WEB ? cards : channel === ConversationChannel.TELEGRAM ? cards?.filter((c) => c.kind !== "products") : undefined;
  return kept && kept.length > 0 ? { cards: kept as Prisma.InputJsonValue } : undefined;
}

/**
 * Sends a staff reply over WhatsApp or Telegram and only records it as a Message once
 * the send actually succeeds — never claim a message went out that didn't.
 */
export async function sendStaffReply(params: {
  conversationId: string;
  organizationId: string;
  to: string;
  body: string;
  /** Cards: drawn under the text on the store chat, buttons on Telegram. */
  cards?: MessageCard[];
}) {
  const organization = await prisma.organization.findUnique({ where: { id: params.organizationId } });
  const db = tenantDb(params.organizationId);
  const conv = await db.conversation.findUnique({
    where: { id: params.conversationId },
    select: { channel: true },
  });

  const body =
    conv?.channel === ConversationChannel.WEB || conv?.channel === ConversationChannel.TELEGRAM ? params.body : withChoicesLine(params.body, params.cards);
  let messageId: string;
  if (conv?.channel === ConversationChannel.WEB) {
    messageId = `web_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  } else if (conv?.channel === ConversationChannel.TELEGRAM) {
    const res = await sendTelegramTextMessage(params.to, params.body, organization?.telegramBotToken, telegramMarkup(params.cards));
    messageId = res.messageId;
  } else {
    const res = await sendWhatsAppTextMessage(params.to, body, organization?.whatsappPhoneNumberId);
    messageId = res.messageId;
  }

  return transaction(params.organizationId, async (tx) => {
    const message = await tx.message.create({
      data: {
        conversationId: params.conversationId,
        direction: "OUTBOUND",
        sender: "STAFF",
        body,
        externalId: messageId,
        ...(cardsToSave(conv?.channel, params.cards) ?? {}),
      },
    });
    await tx.conversation.update({
      where: { id: params.conversationId },
      data: { lastMessageAt: new Date() },
    });
    // A person has answered, so the chat no longer waits on staff.
    await tx.conversation.updateMany({
      where: { id: params.conversationId, status: ConversationStatus.AWAITING_STAFF },
      data: { status: ConversationStatus.AI_HANDLING },
    });
    await tx.replyDraft.deleteMany({ where: { conversationId: params.conversationId } });
    return message;
  });
}

export async function markConversationResolved(params: { conversationId: string; organizationId: string }) {
  const db = tenantDb(params.organizationId);
  const conversation = await db.conversation.findFirst({
    where: { id: params.conversationId, organizationId: params.organizationId },
  });
  if (!conversation) throw new Error("Conversation not found.");

  return db.conversation.update({
    where: { id: conversation.id },
    data: { status: ConversationStatus.RESOLVED },
  });
}

/**
 * The automatic reply to an incoming message: asks the AI and sends the answer straight back on
 * Telegram or WhatsApp. Does nothing when the owner has switched auto-reply off. A person asking
 * for help with a chat gets a draft to check instead (src/lib/reply-drafts.ts).
 */
/** How long an automatic reply waits for the rest of a burst of customer messages. */
const BURST_WAIT_MS = process.env.NODE_ENV === "test" ? 0 : 1500;

export async function dispatchAIAssistReply(params: {
  organizationId: string;
  conversationId: string;
  /** The message that started this reply; a newer one takes over answering. */
  triggeringMessageId?: string;
  /** Store chat: the customer's bag on the store page. */
  bag?: BagLine[];
}): Promise<{ replyText: string; sent: boolean; failureReason?: string; draftOrderReference?: string } | null> {
  if (!isAIConfigured()) return null;
  const setting = await prisma.organization.findUnique({ where: { id: params.organizationId }, select: { aiAutoReply: true } });
  if (!setting?.aiAutoReply) return null;

  const db = tenantDb(params.organizationId);
  const conversation = await db.conversation.findFirst({
    where: { id: params.conversationId, organizationId: params.organizationId },
    include: { customer: true },
  });
  if (!conversation || conversation.aiPaused) return null;

  const member = await prisma.membership.findFirst({
    where: { organizationId: params.organizationId },
    orderBy: { role: "asc" },
  });
  if (!member) return null;

  const latestInboundId = async () =>
    (
      await db.message.findFirst({
        where: { conversationId: params.conversationId, direction: "INBOUND" },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      })
    )?.id ?? params.conversationId;

  // Customers often send a burst (a photo, then "how much?"). Every message starts its own
  // dispatch, and each one would answer the whole chat, so the customer got the same reply twice.
  // Wait briefly, then only the dispatch for the newest message answers.
  await new Promise((resolve) => setTimeout(resolve, BURST_WAIT_MS));
  const answering = await latestInboundId();
  if (params.triggeringMessageId && answering !== params.triggeringMessageId) return null;

  let result;
  try {
    result = await runAIAssist({
      organizationId: params.organizationId,
      conversationId: params.conversationId,
      customerId: conversation.customerId,
      createdById: member.userId,
      bag: params.bag,
    });
  } catch (err) {
    console.error("[AI Dispatch] The AI could not write a reply:", err);
    await flagConversationForStaff({
      organizationId: params.organizationId,
      conversationId: params.conversationId,
      title: (customer) => `The AI couldn't answer ${customer}`,
      body: "No reply was sent.",
      dedupeKey: `ai-failed:${await latestInboundId()}`,
    });
    return null;
  }

  // Another message arrived while the AI was writing: its own dispatch will answer everything,
  // so this reply would repeat it. Still send when this run logged an order, so the customer
  // hears about it.
  if (!result.draftOrder && (await latestInboundId()) !== answering) return null;

  const delivery = await deliverAIReply({
    organizationId: params.organizationId,
    conversationId: params.conversationId,
    replyText: result.replyText,
    photos: result.matchedProductImages,
    cards: result.cards,
    sendNotification: true,
  });

  // The customer has been told payment is next, so someone needs to confirm the order now.
  if (result.draftOrder) {
    await notifyNewOrder({
      organizationId: params.organizationId,
      order: result.draftOrder,
      customer: conversation.customer.name ?? conversation.customer.phone,
    });
  }

  // "Let me check and get back to you" isn't the end of it: someone has to follow it up.
  if (result.needsStaff && delivery.sent) {
    await flagConversationForStaff({
      organizationId: params.organizationId,
      conversationId: params.conversationId,
      title: (customer) => `The AI needs help answering ${customer}`,
      body: "They were told someone will reply.",
      dedupeKey: `ai-needs-staff:${await latestInboundId()}`,
    });
  }

  return {
    replyText: result.replyText,
    sent: delivery.sent,
    failureReason: delivery.failureReason,
    draftOrderReference: result.draftOrder?.reference,
  };
}

/** Tells everyone in the business about an order the AI has just logged. Once per order, and never fails the reply. */
async function notifyNewOrder(params: { organizationId: string; order: { id: string; reference: string; totalCents: number }; customer: string }) {
  try {
    const members = await prisma.membership.findMany({ where: { organizationId: params.organizationId }, select: { userId: true } });
    await transaction(params.organizationId, (tx) =>
      notify(tx, {
        organizationId: params.organizationId,
        userIds: members.map((m) => m.userId),
        kind: "ORDER_NEW",
        title: `New order ${params.order.reference} from ${params.customer}`,
        body: `${formatMoney(params.order.totalCents)}, waiting for you to confirm.`,
        href: `/orders/${params.order.id}`,
        dedupeKey: `order-new:${params.order.id}`,
      })
    );
  } catch (err) {
    console.error("[AI Dispatch] Could not send the new-order notice:", err);
  }
}

/** True while a chat is waiting on staff because an AI reply promised a follow-up nobody has given. */
async function followUpOwed(tx: Prisma.TransactionClient, conversationId: string) {
  const conversation = await tx.conversation.findUnique({ where: { id: conversationId }, select: { status: true } });
  if (conversation?.status !== ConversationStatus.AWAITING_STAFF) return false;
  const sent = await tx.message.findMany({
    where: { conversationId, direction: "OUTBOUND", OR: [{ deliveryStatus: null }, { deliveryStatus: { not: MessageDeliveryStatus.FAILED } }] },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { sender: true, body: true },
  });
  const staffAnswered = sent.findIndex((m) => m.sender === "STAFF");
  return sent.slice(0, staffAnswered === -1 ? sent.length : staffAnswered).some((m) => promisesFollowUp(m.body, { hasDraft: true }));
}

/**
 * Sends an AI reply and ALWAYS records it: as a normal message when it went out, or as a
 * "Not delivered" message (with the reason) when it didn't, so it is never lost and staff can
 * follow up. An undelivered reply puts the conversation back in front of staff.
 */
export async function deliverAIReply(params: {
  organizationId: string;
  conversationId: string;
  replyText: string;
  photos?: { base64: string; mimeType: string; caption: string }[];
  /** Store chat only: shown under the text. Other chats get the photos and text as before. */
  cards?: MessageCard[];
  /** STAFF when a person rewrote the AI's draft before sending it. */
  sender?: "AI" | "STAFF";
  /** False when a staff member pressed the button and is already looking at the result. */
  sendNotification: boolean;
  /** A person read this reply and pressed Send, which settles whatever the chat was waiting for. */
  sentByPerson?: boolean;
}): Promise<{ sent: boolean; failureReason?: string }> {
  const conversation = await tenantDb(params.organizationId).conversation.findFirst({
    where: { id: params.conversationId, organizationId: params.organizationId },
    include: { customer: true },
  });
  if (!conversation) return { sent: false, failureReason: "Conversation not found." };
  const organization = await prisma.organization.findUnique({ where: { id: params.organizationId } });
  const isWeb = conversation.channel === ConversationChannel.WEB;
  const telegram = conversation.channel === ConversationChannel.TELEGRAM;
  const to = conversation.customer.phone;
  const cards = isWeb && params.cards && params.cards.length > 0 ? params.cards : undefined;
  const saveCards = cardsToSave(conversation.channel, params.cards);
  // What the customer actually reads: WhatsApp gets quick answers as a line of text.
  const replyText = !isWeb && !telegram ? withChoicesLine(params.replyText, params.cards) : params.replyText;
  // On the store chat a product card shows the photo, so it isn't attached twice.
  const photosAsCards = Boolean(cards?.some((c) => c.kind === "products"));

  // Each matched product's photo goes out as its own message (with its own name/price/stock
  // caption), oldest-shown-first, then the reply text follows. A photo that fails never stops the
  // text, which is the part the customer needs. For Web chat, photos are stored on the saved
  // message as attachments so the browser UI renders them inline.
  const photosSent: string[] = [];
  const webPhotoAttachments: { data: Uint8Array<ArrayBuffer>; mimeType: string; sizeBytes: number }[] = [];
  for (const photo of params.photos ?? []) {
    try {
      const data = Buffer.from(photo.base64, "base64");
      if (isWeb && photosAsCards) {
        // shown on the product card
      } else if (isWeb) {
        webPhotoAttachments.push({ data: new Uint8Array(data), mimeType: photo.mimeType, sizeBytes: data.byteLength });
      } else if (telegram) {
        await sendTelegramPhoto(to, { data, mimeType: photo.mimeType }, photo.caption, organization?.telegramBotToken);
      } else {
        await sendWhatsAppMediaMessage(to, { data, mimeType: photo.mimeType }, photo.caption, organization?.whatsappPhoneNumberId);
      }
      photosSent.push(photo.caption.split("\n")[0]);
    } catch (err) {
      console.warn("[AI Dispatch] Failed to send a product photo:", err);
    }
  }

  let messageId: string | undefined;
  let failureReason: string | undefined;
  try {
    if (isWeb) {
      messageId = `web_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    } else {
      const res = telegram
        ? await sendTelegramTextMessage(to, replyText, organization?.telegramBotToken, telegramMarkup(params.cards))
        : await sendWhatsAppTextMessage(to, replyText, organization?.whatsappPhoneNumberId);
      messageId = res.messageId;
    }
  } catch (err) {
    console.warn("[AI Dispatch] Failed to send outbound AI reply:", err);
    failureReason = describeSendFailure(err, isWeb ? "WEB" : telegram ? "TELEGRAM" : "WHATSAPP");
  }

  const saved = await transaction(params.organizationId, async (tx) => {
    const message = await tx.message.create({
      data: {
        conversationId: params.conversationId,
        direction: "OUTBOUND",
        sender: params.sender ?? "AI",
        // Photos that went out are noted in the saved message, so staff — and the AI's own memory of
        // the chat — know exactly what the customer was shown.
        body: photosSent.length > 0 ? `[Photo sent: ${photosSent.join("; ")}]\n${replyText}` : replyText,
        externalId: messageId,
        ...(webPhotoAttachments.length > 0 ? { attachments: { create: webPhotoAttachments } } : {}),
        ...(saveCards ?? {}),
        ...(failureReason
          ? { deliveryStatus: MessageDeliveryStatus.FAILED, deliveryStatusAt: new Date(), deliveryError: failureReason }
          : {}),
      },
    });
    await tx.conversation.update({
      where: { id: params.conversationId },
      data: { lastMessageAt: new Date() },
    });
    // A later automatic reply doesn't settle a follow-up the customer was promised: a person does.
    if (params.sentByPerson || !(await followUpOwed(tx, params.conversationId))) {
      await tx.conversation.update({ where: { id: params.conversationId }, data: { status: ConversationStatus.AI_HANDLING } });
    }
    // Whatever was waiting to be checked has been overtaken by this reply.
    await tx.replyDraft.deleteMany({ where: { conversationId: params.conversationId } });
    return message;
  });

  if (failureReason) {
    await flagConversationForStaff({
      organizationId: params.organizationId,
      conversationId: params.conversationId,
      title: (customer) => `A reply to ${customer} wasn't delivered`,
      body: `${failureReason} The reply is saved in the chat.`,
      dedupeKey: `reply-failed:${saved.id}`,
      sendNotification: params.sendNotification,
    });
  }
  return { sent: !failureReason, failureReason };
}

export { WhatsAppSendError, TelegramSendError };
