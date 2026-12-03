"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { tenantDb } from "@/lib/db";
import { sendStaffReply, markConversationResolved, deliverAIReply, WhatsAppSendError, TelegramSendError } from "@/lib/inbox";
import { runAIAssist, isAIConfigured } from "@/lib/ai/engine";

export type FormState = { error: string | null };

export type AIAssistState = {
  error: string | null;
  replyText?: string;
  sent?: boolean;
  failureReason?: string;
  draftOrderReference?: string;
};

async function requireSession() {
  const session = await auth();
  if (!session) throw new Error("Not signed in.");
  return session;
}

const replySchema = z.object({
  body: z.string().trim().min(1, "Write a message before sending.").max(4096),
});

export async function sendReplyAction(
  conversationId: string,
  _prevState: FormState,
  formData: FormData
): Promise<FormState> {
  const session = await requireSession();

  const parsed = replySchema.safeParse({ body: formData.get("body") });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid message." };
  }

  const conversation = await tenantDb(session.user.organizationId).conversation.findFirst({
    where: { id: conversationId, organizationId: session.user.organizationId },
    include: { customer: true },
  });
  if (!conversation) return { error: "Conversation not found." };

  try {
    await sendStaffReply({
      conversationId,
      organizationId: session.user.organizationId,
      to: conversation.customer.phone,
      body: parsed.data.body,
    });
  } catch (err) {
    if (err instanceof WhatsAppSendError || err instanceof TelegramSendError) {
      return { error: err.message };
    }
    throw err;
  }

  revalidatePath(`/inbox/${conversationId}`);
  revalidatePath("/inbox");
  return { error: null };
}

export async function markResolvedAction(conversationId: string): Promise<void> {
  const session = await requireSession();
  await markConversationResolved({ conversationId, organizationId: session.user.organizationId });
  revalidatePath(`/inbox/${conversationId}`);
  revalidatePath("/inbox");
}

/**
 * Runs the AI product-matching assist for a conversation: searches the catalogue, optionally drafts
 * an order (never confirms it), and replies. The reply is always saved in the chat; if it couldn't
 * be sent it is marked "Not delivered", never claimed as sent (see deliverAIReply).
 */
export async function runAIAssistAction(conversationId: string): Promise<AIAssistState> {
  const session = await requireSession();

  if (!isAIConfigured()) {
    return { error: "AI assist isn't configured (missing OPENAI_API_KEY)." };
  }

  const conversation = await tenantDb(session.user.organizationId).conversation.findFirst({
    where: { id: conversationId, organizationId: session.user.organizationId },
    include: { customer: true },
  });
  if (!conversation) return { error: "Conversation not found." };

  let result;
  try {
    result = await runAIAssist({
      organizationId: session.user.organizationId,
      conversationId,
      customerId: conversation.customerId,
      createdById: session.user.id,
    });
  } catch (err) {
    return { error: err instanceof Error ? err.message : "AI assist failed." };
  }

  const delivery = await deliverAIReply({
    organizationId: session.user.organizationId,
    conversationId,
    replyText: result.replyText,
    sendNotification: false, // the person who pressed the button sees the outcome right here
  });

  revalidatePath(`/inbox/${conversationId}`);
  revalidatePath("/inbox");
  revalidatePath("/orders");
  revalidatePath("/catalogue");

  return {
    error: null,
    replyText: result.replyText,
    sent: delivery.sent,
    failureReason: delivery.failureReason,
    draftOrderReference: result.draftOrder?.reference,
  };
}
