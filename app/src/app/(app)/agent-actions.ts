"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { tenantDb } from "@/lib/db";
import { approveActionCard, dismissActionCard } from "@/lib/agents/action-cards";
import { runProactiveOwnerBrief } from "@/lib/agents/owner-brief";
import { rotateStoreMcpKey } from "@/lib/agents/mcp-auth";

export async function approveAgentCardAction(cardId: string): Promise<{ ok: boolean; message: string }> {
  const session = await auth();
  if (!session) return { ok: false, message: "Not signed in." };

  const res = await approveActionCard({
    organizationId: session.user.organizationId,
    cardId,
    actorId: session.user.id,
  });

  revalidatePath("/dashboard");
  revalidatePath("/inbox");
  revalidatePath("/orders");
  revalidatePath("/catalogue");
  return res;
}

export async function dismissAgentCardAction(cardId: string): Promise<void> {
  const session = await auth();
  if (!session) return;

  await dismissActionCard({
    organizationId: session.user.organizationId,
    cardId,
    actorId: session.user.id,
  });

  revalidatePath("/dashboard");
  revalidatePath("/inbox");
}

/** Clear low-stock alerts in one go. Only LOW_STOCK_ALERT cards are touched, whatever ids are sent. */
export async function acknowledgeLowStockCardsAction(cardIds: string[]): Promise<void> {
  const session = await auth();
  if (!session || !Array.isArray(cardIds) || cardIds.length === 0) return;
  const organizationId = session.user.organizationId;

  const cards = await tenantDb(organizationId).agentActionCard.findMany({
    where: { organizationId, id: { in: cardIds.slice(0, 200) }, type: "LOW_STOCK_ALERT", status: "PENDING" },
    select: { id: true },
  });
  for (const card of cards) {
    await approveActionCard({ organizationId, cardId: card.id, actorId: session.user.id });
  }

  revalidatePath("/dashboard");
}

export async function runDeskBriefAction(): Promise<{ briefText: string; cardsCreated: number }> {
  const session = await auth();
  if (!session) return { briefText: "Not signed in.", cardsCreated: 0 };

  const res = await runProactiveOwnerBrief(session.user.organizationId);
  revalidatePath("/dashboard");
  revalidatePath("/inbox");
  return { briefText: res.briefText, cardsCreated: res.cardsCreated };
}

export async function rotateMcpKeyAction(): Promise<{ key: string | null; error?: string }> {
  const session = await auth();
  if (!session || session.user.role !== "OWNER") {
    return { key: null, error: "Only owners can generate an MCP key." };
  }
  const key = await rotateStoreMcpKey(session.user.organizationId);
  revalidatePath("/operations/settings");
  return { key };
}
