import { tenantDb } from "@/lib/db";
import { recordManualPayment } from "@/lib/payments";
import { sendStaffReply } from "@/lib/inbox";
import { formatMoney } from "@/lib/format";
import { embedImage, isVisualSearchConfigured } from "@/lib/ai/voyage";

export type ActionCardRecord = {
  id: string;
  type: "VERIFY_RECEIPT" | "PAYMENT_REMINDER" | "CONFIRM_DRAFT_ORDER" | "CATALOGUE_INGEST" | "LOW_STOCK_ALERT";
  status: "PENDING" | "APPROVED" | "DISMISSED" | "EXPIRED";
  title: string;
  summary: string;
  payload: Record<string, unknown>;
  conversationId: string | null;
  orderId: string | null;
  customerId: string | null;
  createdAt: Date;
};

export async function listPendingActionCards(
  organizationId: string,
  options?: { conversationId?: string; limit?: number },
): Promise<ActionCardRecord[]> {
  const db = tenantDb(organizationId);
  const rows = await db.agentActionCard.findMany({
    where: {
      organizationId,
      status: "PENDING",
      ...(options?.conversationId ? { conversationId: options.conversationId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: options?.limit ?? 20,
  });

  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    status: r.status,
    title: r.title,
    summary: r.summary,
    payload: (r.payload ?? {}) as Record<string, unknown>,
    conversationId: r.conversationId,
    orderId: r.orderId,
    customerId: r.customerId,
    createdAt: r.createdAt,
  }));
}

export async function dismissActionCard(params: {
  organizationId: string;
  cardId: string;
  actorId: string;
}): Promise<void> {
  const db = tenantDb(params.organizationId);
  await db.agentActionCard.updateMany({
    where: { id: params.cardId, organizationId: params.organizationId, status: "PENDING" },
    data: { status: "DISMISSED", resolvedById: params.actorId, resolvedAt: new Date() },
  });
}

export async function approveActionCard(params: {
  organizationId: string;
  cardId: string;
  actorId: string;
}): Promise<{ ok: boolean; message: string }> {
  const db = tenantDb(params.organizationId);
  const card = await db.agentActionCard.findFirst({
    where: { id: params.cardId, organizationId: params.organizationId },
  });
  if (!card) return { ok: false, message: "Action card not found." };
  if (card.status !== "PENDING") return { ok: false, message: `Already ${card.status.toLowerCase()}.` };

  const payload = (card.payload ?? {}) as Record<string, unknown>;

  if (card.type === "VERIFY_RECEIPT") {
    const orderId = (payload.orderId as string | null) ?? card.orderId;
    const amountCents = typeof payload.amountCents === "number" ? payload.amountCents : null;
    if (!orderId || !amountCents || amountCents <= 0) {
      return { ok: false, message: "Missing matched order or valid amount on this receipt card." };
    }

    await recordManualPayment({
      organizationId: params.organizationId,
      orderId,
      amountCents,
      actorId: params.actorId,
    });

    if (card.conversationId) {
      const conv = await db.conversation.findFirst({
        where: { id: card.conversationId, organizationId: params.organizationId },
        include: { customer: { select: { phone: true } } },
      });
      if (conv) {
        const orderRef = (payload.orderReference as string | undefined) ?? "your order";
        try {
          await sendStaffReply({
            conversationId: conv.id,
            organizationId: params.organizationId,
            to: conv.customer.phone,
            body: `Payment of ${formatMoney(amountCents)} confirmed for ${orderRef}. Thank you! We will prepare your dispatch now.`,
          });
        } catch {
          // Payment is already recorded; channel delivery failure shouldn't roll back approval.
        }
      }
    }

    await db.agentActionCard.update({
      where: { id: card.id },
      data: { status: "APPROVED", resolvedById: params.actorId, resolvedAt: new Date() },
    });
    return { ok: true, message: `Recorded ${formatMoney(amountCents)} payment and notified customer.` };
  }

  if (card.type === "PAYMENT_REMINDER") {
    const convId = card.conversationId;
    const draftBody = typeof payload.draftMessage === "string" ? payload.draftMessage : null;
    if (convId && draftBody) {
      const conv = await db.conversation.findFirst({
        where: { id: convId, organizationId: params.organizationId },
        include: { customer: { select: { phone: true } } },
      });
      if (conv) {
        await sendStaffReply({
          conversationId: conv.id,
          organizationId: params.organizationId,
          to: conv.customer.phone,
          body: draftBody,
        });
      }
    }
    await db.agentActionCard.update({
      where: { id: card.id },
      data: { status: "APPROVED", resolvedById: params.actorId, resolvedAt: new Date() },
    });
    return { ok: true, message: "Payment reminder sent." };
  }

  if (card.type === "CONFIRM_DRAFT_ORDER") {
    const orderId = (payload.orderId as string | null) ?? card.orderId;
    if (!orderId) return { ok: false, message: "No order linked." };
    await db.order.updateMany({
      where: { id: orderId, organizationId: params.organizationId, status: "DRAFT" },
      data: { status: "CONFIRMED" },
    });
    await db.agentActionCard.update({
      where: { id: card.id },
      data: { status: "APPROVED", resolvedById: params.actorId, resolvedAt: new Date() },
    });
    return { ok: true, message: "Draft order confirmed." };
  }

  if (card.type === "CATALOGUE_INGEST") {
    const items = Array.isArray(payload.items) ? (payload.items as Array<Record<string, unknown>>) : [];
    let createdCount = 0;
    for (const item of items) {
      const sku = String(item.sku ?? "").trim();
      const name = String(item.name ?? "").trim();
      const priceCents = Number(item.priceCents ?? 0);
      const stock = Math.max(0, Math.floor(Number(item.stock ?? 0)));
      const moq = Math.max(1, Math.floor(Number(item.minimumOrderQty ?? item.moq ?? 1)));
      const description = typeof item.description === "string" ? item.description : null;
      const imageBase64 = typeof item.imageBase64 === "string" ? item.imageBase64 : null;
      const mimeType = typeof item.mimeType === "string" ? item.mimeType : "image/jpeg";
      if (!sku || !name || priceCents <= 0) continue;

      const product = await db.product.create({
        data: {
          organizationId: params.organizationId,
          sku,
          name,
          priceCents,
          moq,
          ...(description ? { variantAttributes: { description } } : {}),
        },
        select: { id: true },
      });

      if (stock > 0) {
        await db.stockMovement.create({
          data: {
            organizationId: params.organizationId,
            productId: product.id,
            physicalDelta: stock,
            reason: "INITIAL_STOCK",
            note: "Added by Photo & Voice Catalogue Agent",
            createdById: params.actorId,
          },
        });
      }

      if (imageBase64) {
        const bytes = Buffer.from(imageBase64, "base64");
        let embedding: number[] = [];
        if (isVisualSearchConfigured()) {
          embedding = await embedImage(mimeType, imageBase64, "document", `${name} ${description ?? ""}`.trim()).catch(
            () => [],
          );
        }
        await db.productImage.create({
          data: {
            productId: product.id,
            mimeType,
            data: bytes,
            sizeBytes: bytes.length,
            position: 0,
            embedding,
          },
        });
      }
      createdCount += 1;
    }

    await db.agentActionCard.update({
      where: { id: card.id },
      data: { status: "APPROVED", resolvedById: params.actorId, resolvedAt: new Date() },
    });
    return { ok: true, message: `Published ${createdCount} product(s) to catalogue.` };
  }

  // LOW_STOCK_ALERT or fallback acknowledgement
  await db.agentActionCard.update({
    where: { id: card.id },
    data: { status: "APPROVED", resolvedById: params.actorId, resolvedAt: new Date() },
  });
  return { ok: true, message: "Action acknowledged." };
}
