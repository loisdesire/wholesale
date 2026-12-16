"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { tenantDb } from "@/lib/db";
import { sendStaffReply, markConversationResolved, WhatsAppSendError, TelegramSendError } from "@/lib/inbox";
import { isAIConfigured } from "@/lib/ai/engine";
import { createReplyDraft, sendReplyDraft, discardReplyDraft, ReplyDraftError } from "@/lib/reply-drafts";

export type FormState = { error: string | null };

export type SendDraftState = { error: string | null; sent?: boolean; failureReason?: string };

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

export async function toggleAIPauseAction(conversationId: string, aiPaused: boolean): Promise<void> {
  const session = await requireSession();
  const db = tenantDb(session.user.organizationId);
  const existing = await db.conversation.findFirst({
    where: { id: conversationId, organizationId: session.user.organizationId },
    select: { id: true, status: true },
  });
  if (!existing) throw new Error("Conversation not found.");

  await db.conversation.update({
    where: { id: existing.id },
    data: {
      aiPaused,
      ...(existing.status !== "RESOLVED"
        ? { status: aiPaused ? "AWAITING_STAFF" : "AI_HANDLING" }
        : {}),
    },
  });

  revalidatePath(`/inbox/${conversationId}`);
  revalidatePath("/inbox");
}

function refreshChat(conversationId: string) {
  revalidatePath(`/inbox/${conversationId}`);
  revalidatePath("/inbox");
}

/**
 * Asks the AI to write a reply for a person to check: it searches the catalogue and may draft an
 * order (never confirms it). Nothing is sent to the customer.
 */
export async function draftReplyAction(conversationId: string): Promise<FormState> {
  const session = await requireSession();
  if (!isAIConfigured()) return { error: "AI assist isn't configured (missing OPENAI_API_KEY)." };

  try {
    await createReplyDraft({ organizationId: session.user.organizationId, conversationId, userId: session.user.id });
  } catch (err) {
    if (err instanceof ReplyDraftError) return { error: err.message };
    console.error("AI draft failed:", err);
    return { error: "The AI couldn't write a reply just now. Try again, or type one below." };
  }

  refreshChat(conversationId);
  revalidatePath("/orders");
  revalidatePath("/catalogue");
  return { error: null };
}

export async function sendDraftAction(conversationId: string, _prevState: SendDraftState, formData: FormData): Promise<SendDraftState> {
  const session = await requireSession();
  try {
    const delivery = await sendReplyDraft({
      organizationId: session.user.organizationId,
      conversationId,
      draftId: String(formData.get("draftId") ?? ""),
      body: String(formData.get("body") ?? ""),
      includePhotos: formData.get("includePhotos") === "on",
      seenMessageId: String(formData.get("seenMessageId") ?? "") || null,
    });
    refreshChat(conversationId);
    return { error: null, sent: delivery.sent, failureReason: delivery.failureReason };
  } catch (err) {
    if (!(err instanceof ReplyDraftError)) throw err;
    refreshChat(conversationId); // show whatever changed underneath them
    return { error: err.message };
  }
}

export async function discardDraftAction(conversationId: string, draftId: string): Promise<void> {
  const session = await requireSession();
  await discardReplyDraft({ organizationId: session.user.organizationId, conversationId, draftId });
  refreshChat(conversationId);
}
