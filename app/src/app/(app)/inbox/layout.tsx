import { auth } from "@/lib/auth";
import { tenantDb } from "@/lib/db";
import { InboxSidebar, type InboxSidebarItem } from "./inbox-sidebar";

export default async function InboxLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  const organizationId = session!.user.organizationId;
  const db = tenantDb(organizationId);

  const [conversations, openCount, totalCount] = await Promise.all([
    db.conversation.findMany({
      where: { organizationId },
      include: {
        customer: { select: { name: true, phone: true } },
        messages: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { sender: true, body: true, deliveryStatus: true },
        },
        orders: {
          orderBy: { createdAt: "desc" },
          take: 3,
          select: { reference: true },
        },
      },
      orderBy: { lastMessageAt: "desc" },
      take: 60,
    }),
    db.conversation.count({ where: { organizationId, status: { not: "RESOLVED" } } }),
    db.conversation.count({ where: { organizationId } }),
  ]);

  if (totalCount === 0) {
    return <>{children}</>;
  }

  const sidebarItems: InboxSidebarItem[] = conversations.map((c) => ({
    id: c.id,
    customerName: c.customer.name ?? "Unnamed",
    customerPhone: c.customer.phone,
    channel: c.channel,
    status: c.status,
    aiPaused: c.aiPaused,
    lastMessageAt: c.lastMessageAt.toISOString(),
    lastMessageSender: c.messages[0]?.sender ?? null,
    lastMessageBody: c.messages[0]?.body ?? null,
    lastMessageFailed: c.messages[0]?.deliveryStatus === "FAILED",
    orderRefs: c.orders.map((o) => o.reference),
  }));

  return (
    <div className="flex h-[calc(100dvh-7.5rem)] min-h-[540px] overflow-hidden rounded-2xl border border-line bg-surface shadow-card md:h-[calc(100dvh-4.5rem)]">
      <InboxSidebar conversations={sidebarItems} openCount={openCount} />
      {children}
    </div>
  );
}
