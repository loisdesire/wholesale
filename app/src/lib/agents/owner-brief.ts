import { tenantDb } from "@/lib/db";
import { formatMoney } from "@/lib/format";

export type OwnerBriefResult = {
  unpaidOrdersCount: number;
  unpaidTotalCents: number;
  staleDraftsCount: number;
  lowStockCount: number;
  waitingChatsCount: number;
  cardsCreated: number;
  briefText: string;
};

/**
 * Proactive background scan for an organization:
 * 1. Finds unpaid CONFIRMED orders > 24h old and stages PAYMENT_REMINDER Action Cards.
 * 2. Finds stale DRAFT orders > 24h old and stages CONFIRM_DRAFT_ORDER Action Cards.
 * 3. Finds low-stock active products and stages LOW_STOCK_ALERT Action Cards.
 * 4. Counts chats waiting on staff and returns a concise owner brief.
 * Uses daily dedupeKeys so running multiple times a day never spams duplicate cards.
 */
export async function runProactiveOwnerBrief(organizationId: string): Promise<OwnerBriefResult> {
  const db = tenantDb(organizationId);
  const now = new Date();
  const cutoff24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const todayKey = now.toISOString().slice(0, 10);

  const [confirmedOrders, staleDrafts, products, waitingChatsCount] = await Promise.all([
    db.order.findMany({
      where: {
        organizationId,
        status: "CONFIRMED",
        createdAt: { lt: cutoff24h },
      },
      include: {
        customer: { select: { id: true, name: true, phone: true } },
        payments: { select: { amountCents: true } },
      },
      orderBy: { createdAt: "asc" },
      take: 15,
    }),
    db.order.findMany({
      where: {
        organizationId,
        status: "DRAFT",
        createdAt: { lt: cutoff24h },
      },
      include: {
        customer: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "asc" },
      take: 10,
    }),
    db.product.findMany({
      where: { organizationId, active: true },
      include: {
        stockMovements: {
          select: { physicalDelta: true, reservedDelta: true, damagedDelta: true },
        },
      },
      take: 100,
    }),
    db.conversation.count({
      where: { organizationId, status: { in: ["NEW", "AWAITING_STAFF"] } },
    }),
  ]);

  let cardsCreated = 0;
  let unpaidTotalCents = 0;
  let unpaidOrdersCount = 0;

  for (const order of confirmedOrders) {
    const paid = order.payments.reduce((sum, p) => sum + p.amountCents, 0);
    const balance = order.totalCents - paid;
    if (balance <= 0) continue;
    unpaidOrdersCount += 1;
    unpaidTotalCents += balance;

    const dedupeKey = `payrem:${order.id}:${todayKey}`;
    const exists = await db.agentActionCard.findFirst({
      where: { organizationId, dedupeKey },
      select: { id: true },
    });
    if (!exists) {
      const buyer = order.customer.name ?? order.customer.phone;
      const draftMessage = `Hi ${buyer}, checking in on ${order.reference} (${formatMoney(balance)} remaining). Let us know once your transfer is sent so we can dispatch!`;
      await db.agentActionCard.create({
        data: {
          organizationId,
          type: "PAYMENT_REMINDER",
          status: "PENDING",
          title: `Send payment reminder: ${order.reference} (${formatMoney(balance)})`,
          summary: `${buyer}, confirmed over 24h ago`,
          conversationId: order.conversationId,
          orderId: order.id,
          customerId: order.customer.id,
          dedupeKey,
          payload: {
            orderId: order.id,
            orderReference: order.reference,
            balanceCents: balance,
            draftMessage,
          },
        },
      });
      cardsCreated += 1;
    }
  }

  for (const draft of staleDrafts) {
    const dedupeKey = `draftrem:${draft.id}:${todayKey}`;
    const exists = await db.agentActionCard.findFirst({
      where: { organizationId, dedupeKey },
      select: { id: true },
    });
    if (!exists) {
      const buyer = draft.customer.name ?? "Customer";
      await db.agentActionCard.create({
        data: {
          organizationId,
          type: "CONFIRM_DRAFT_ORDER",
          status: "PENDING",
          title: `Confirm stale draft: ${draft.reference} (${formatMoney(draft.totalCents)})`,
          summary: `${buyer}, draft for over 24h`,
          conversationId: draft.conversationId,
          orderId: draft.id,
          customerId: draft.customer.id,
          dedupeKey,
          payload: {
            orderId: draft.id,
            orderReference: draft.reference,
            totalCents: draft.totalCents,
          },
        },
      });
      cardsCreated += 1;
    }
  }

  let lowStockCount = 0;
  for (const p of products) {
    const available = p.stockMovements.reduce(
      (sum, m) => sum + m.physicalDelta - m.reservedDelta - m.damagedDelta,
      0,
    );
    const threshold = Math.max(5, p.moq * 2);
    if (available <= threshold) {
      lowStockCount += 1;
      if (lowStockCount <= 5) {
        const dedupeKey = `lowstock:${p.id}:${todayKey}`;
        // One open alert per product: without the PENDING check a new card was added every day.
        const exists = await db.agentActionCard.findFirst({
          where: {
            organizationId,
            OR: [
              { dedupeKey },
              { type: "LOW_STOCK_ALERT", status: "PENDING", payload: { path: ["productId"], equals: p.id } },
            ],
          },
          select: { id: true },
        });
        if (!exists) {
          await db.agentActionCard.create({
            data: {
              organizationId,
              type: "LOW_STOCK_ALERT",
              status: "PENDING",
              title: `Low stock alert: ${p.name} (${available} left)`,
              summary: `SKU ${p.sku}, MOQ ${p.moq}`,
              dedupeKey,
              payload: {
                productId: p.id,
                sku: p.sku,
                available,
                moq: p.moq,
              },
            },
          });
          cardsCreated += 1;
        }
      }
    }
  }

  const parts: string[] = [];
  if (unpaidOrdersCount > 0) {
    parts.push(`${unpaidOrdersCount} unpaid order(s) totaling ${formatMoney(unpaidTotalCents)}`);
  }
  if (staleDrafts.length > 0) {
    parts.push(`${staleDrafts.length} stale draft(s)`);
  }
  if (lowStockCount > 0) {
    parts.push(`${lowStockCount} low-stock SKU(s)`);
  }
  if (waitingChatsCount > 0) {
    parts.push(`${waitingChatsCount} chat(s) waiting on staff`);
  }

  const briefText =
    parts.length > 0
      ? `Today's desk check: ${parts.join(", ")}.`
      : "All caught up: no overdue unpaid orders, stale drafts, or low-stock alerts.";

  return {
    unpaidOrdersCount,
    unpaidTotalCents,
    staleDraftsCount: staleDrafts.length,
    lowStockCount,
    waitingChatsCount,
    cardsCreated,
    briefText,
  };
}
