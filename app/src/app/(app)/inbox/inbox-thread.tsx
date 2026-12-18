import { tenantDb } from "@/lib/db";
import { describeCards, parseCards } from "@/lib/message-cards";
import { channelLabel } from "@/lib/channels";
import { isWhatsAppConfigured } from "@/lib/whatsapp";
import { isTelegramConfigured } from "@/lib/telegram";
import { isAIConfigured } from "@/lib/ai/engine";
import { listOrganizationMembers } from "@/lib/membership";
import { draftPhotos } from "@/lib/reply-drafts";
import { listPendingActionCards } from "@/lib/agents/action-cards";
import { AgentActionCards } from "@/components/agent-action-cards";
import {
  InboxThreadClient,
  type ThreadMessageView,
  type ThreadOrderView,
} from "./inbox-thread-client";
import type { ShareableProduct } from "./composer";

function formatDayLabel(date: Date): string {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfMsg = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((startOfToday.getTime() - startOfMsg.getTime()) / 86_400_000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function formatTimeOnly(date: Date): string {
  return new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" }).format(date);
}

export async function InboxThread({
  conversationId,
  organizationId,
  currentUserId,
  isOwner,
  hideOnMobile = false,
}: {
  conversationId: string;
  organizationId: string;
  currentUserId: string;
  isOwner: boolean;
  hideOnMobile?: boolean;
}) {
  const db = tenantDb(organizationId);
  const conversation = await db.conversation.findFirst({
    where: { id: conversationId, organizationId },
    include: {
      customer: {
        include: {
          addresses: {
            orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
            take: 1,
            select: { text: true },
          },
          orders: {
            orderBy: { createdAt: "desc" },
            take: 20,
            select: {
              id: true,
              reference: true,
              status: true,
              totalCents: true,
              payments: { select: { amountCents: true } },
            },
          },
        },
      },
      messages: {
        orderBy: { createdAt: "asc" },
        include: { attachments: { select: { id: true, mimeType: true } } },
      },
      orders: {
        orderBy: { createdAt: "desc" },
        include: {
          items: {
            select: { quantity: true, product: { select: { name: true } } },
            orderBy: { id: "asc" },
          },
        },
      },
      replyDraft: true,
    },
  });

  if (!conversation) {
    return (
      <div className={`${hideOnMobile ? "hidden lg:flex" : "flex"} flex-1 items-center justify-center p-8`}>
        <p className="empty">Conversation not found.</p>
      </div>
    );
  }

  const [pendingCards, members, activeProducts] = await Promise.all([
    listPendingActionCards(organizationId, {
      conversationId: conversation.id,
      limit: 5,
    }),
    listOrganizationMembers(organizationId),
    db.product.findMany({
      where: { organizationId, active: true },
      orderBy: { name: "asc" },
      take: 80,
      select: { id: true, sku: true, name: true, priceCents: true },
    }),
  ]);

  const isWeb = conversation.channel === "WEB";
  const isTelegram = conversation.channel === "TELEGRAM";
  const channelName = channelLabel(conversation.channel);
  const channelReady = isWeb ? true : isTelegram ? isTelegramConfigured() : isWhatsAppConfigured();
  const aiReady = isAIConfigured();
  const customerName = conversation.customer.name ?? "Unnamed";
  const latestInboundId =
    conversation.messages.findLast((m) => m.direction === "INBOUND")?.id ?? null;

  const saved = conversation.replyDraft;
  const draft = saved
    ? {
        id: saved.id,
        body: saved.body,
        photos: draftPhotos(saved.photos),
        needsStaff: saved.needsStaff,
        orderId: saved.orderId,
        orderReference: saved.orderReference,
        outOfDate: saved.answersMessageId !== latestInboundId,
      }
    : null;

  const dayKeyOf = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const messageViews: ThreadMessageView[] = conversation.messages.map((m, i, all) => {
    const showDayDivider = i === 0 || dayKeyOf(m.createdAt) !== dayKeyOf(all[i - 1].createdAt);
    const cards = parseCards(m.cards);
    const cardNote = describeCards(cards);
    return {
      id: m.id,
      direction: m.direction,
      sender: m.sender,
      // The card note already says which products were shown.
      body: cards.some((c) => c.kind === "products") ? m.body.replace(/^\[Photo sent:[^\]]*\]\n?/, "") : m.body,
      deliveryStatus: m.deliveryStatus,
      deliveryError: m.deliveryError,
      dayLabel: formatDayLabel(m.createdAt),
      showDayDivider,
      timeStr: formatTimeOnly(m.createdAt),
      attachments: m.attachments,
      cardNote,
    };
  });

  const orderViews: ThreadOrderView[] = conversation.orders.map((o) => ({
    id: o.id,
    reference: o.reference,
    status: o.status,
    totalCents: o.totalCents,
    units: o.items.reduce((sum, item) => sum + item.quantity, 0),
    firstProductName: o.items[0]?.product?.name ?? null,
  }));

  const outstandingCents = conversation.customer.orders.reduce((sum, o) => {
    if (o.status === "DRAFT" || o.status === "CANCELLED") return sum;
    const paid = o.payments.reduce((p, pay) => p + pay.amountCents, 0);
    return sum + Math.max(0, o.totalCents - paid);
  }, 0);

  const products: ShareableProduct[] = activeProducts.map((p) => ({
    id: p.id,
    sku: p.sku,
    name: p.name,
    priceCents: p.priceCents,
  }));

  return (
    <InboxThreadClient
      conversationId={conversation.id}
      status={conversation.status}
      aiPaused={conversation.aiPaused}
      assignedToId={conversation.assignedToId}
      channelName={channelName}
      channelReady={channelReady}
      aiReady={aiReady}
      latestInboundId={latestInboundId}
      draft={draft}
      customer={{
        id: conversation.customerId,
        name: customerName,
        phone: conversation.customer.phone,
        city: conversation.customer.addresses[0]?.text ?? null,
        notes: conversation.customer.notes,
        ordersCount: conversation.customer.orders.length,
      }}
      members={members}
      currentUserId={currentUserId}
      isOwner={isOwner}
      messages={messageViews}
      orders={orderViews}
      allCustomerOrders={conversation.customer.orders.map((o) => ({
        id: o.id,
        reference: o.reference,
        totalCents: o.totalCents,
      }))}
      outstandingCents={outstandingCents}
      products={products}
      hideOnMobile={hideOnMobile}
      actionCards={<AgentActionCards cards={pendingCards} compact />}
    />
  );
}
