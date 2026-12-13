import { ConversationStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { tenantDb, transaction } from "@/lib/db";
import { notify, ownerUserIds } from "@/lib/notifications";

/**
 * What to do when a customer is left without an answer: the reply couldn't be sent, WhatsApp
 * later reported it undelivered, or the AI couldn't write one. Nothing may fail silently.
 */

/** A send error in words a shop owner can act on. The raw error goes to the server log only. */
export function describeSendFailure(err: unknown, channel: "WHATSAPP" | "TELEGRAM" | "WEB"): string {
  const name = channel === "TELEGRAM" ? "Telegram" : channel === "WEB" ? "Web chat" : "WhatsApp";
  const raw = err instanceof Error ? err.message : String(err);
  if (/isn't configured|not configured/i.test(raw)) return `${name} isn't connected yet.`;
  if (/131047|24 hours|re-?engagement/i.test(raw)) {
    return "It's more than 24 hours since the customer last wrote, so WhatsApp won't accept this message.";
  }
  if (/\((401|403)\)|OAuthException|Unauthorized/i.test(raw)) {
    return `${name} refused the connection. The access token may be wrong or expired.`;
  }
  if (/\(429\)|rate limit/i.test(raw)) return `${name} is receiving too many messages. Try again in a few minutes.`;
  return `${name} couldn't send this message. Try again, or contact the customer another way.`;
}

/**
 * Puts a conversation back in front of staff and (unless a staff member is already looking at it)
 * notifies the owners and whoever it's assigned to. A failure here is logged, never thrown: the
 * message it is about has already been saved.
 */
export async function flagConversationForStaff(params: {
  organizationId: string;
  conversationId: string;
  title: (customer: string) => string;
  body: string;
  /** Same key for the same event, so a retried job doesn't notify twice. */
  dedupeKey: string;
  sendNotification?: boolean;
}) {
  try {
    const conversation = await tenantDb(params.organizationId).conversation.findFirst({
      where: { id: params.conversationId, organizationId: params.organizationId },
      include: { customer: true },
    });
    if (!conversation) return;
    const owners = params.sendNotification === false ? [] : await ownerUserIds(params.organizationId);
    const assignee = conversation.assignedToId
      ? await prisma.membership.findFirst({ where: { organizationId: params.organizationId, userId: conversation.assignedToId } })
      : null;

    await transaction(params.organizationId, async (tx) => {
      await tx.conversation.update({ where: { id: conversation.id }, data: { status: ConversationStatus.AWAITING_STAFF } });
      if (params.sendNotification === false) return;
      await notify(tx, {
        organizationId: params.organizationId,
        userIds: assignee ? [...owners, assignee.userId] : owners,
        kind: "REPLY_NOT_DELIVERED",
        title: params.title(conversation.customer.name ?? conversation.customer.phone),
        body: params.body,
        href: `/inbox/${conversation.id}`,
        dedupeKey: params.dedupeKey,
      });
    });
  } catch (err) {
    console.error("could not flag a conversation for staff:", err instanceof Error ? err.message : err);
  }
}
