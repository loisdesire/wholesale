import "./inbox.css";
import { auth } from "@/lib/auth";
import { tenantDb } from "@/lib/db";
import { InboxMailShell } from "./inbox-mail-shell";
import { InboxSidebar, type InboxSidebarItem } from "./inbox-sidebar";
import { NewChatDrawer, type NewChatCustomerItem } from "./new-chat-drawer";

export default async function InboxLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  const organizationId = session!.user.organizationId;
  const db = tenantDb(organizationId);

  const [conversations, needReplyCount, totalCount, customers] = await Promise.all([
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
    db.conversation.count({
      where: { organizationId, status: { in: ["NEW", "AWAITING_STAFF"] } },
    }),
    db.conversation.count({ where: { organizationId } }),
    db.customer.findMany({
      where: { organizationId, mergedIntoId: null },
      orderBy: { name: "asc" },
      take: 60,
      select: {
        id: true,
        name: true,
        phone: true,
        conversations: {
          orderBy: { lastMessageAt: "desc" },
          take: 1,
          select: { id: true },
        },
      },
    }),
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
    assignedToId: c.assignedToId,
    lastMessageAt: c.lastMessageAt.toISOString(),
    lastMessageSender: c.messages[0]?.sender ?? null,
    lastMessageBody: c.messages[0]?.body ?? null,
    lastMessageFailed: c.messages[0]?.deliveryStatus === "FAILED",
    orderRefs: c.orders.map((o) => o.reference),
  }));

  const drawerCustomers: NewChatCustomerItem[] = customers.map((c) => ({
    id: c.id,
    name: c.name ?? "Unnamed",
    phone: c.phone,
    conversationId: c.conversations[0]?.id ?? null,
  }));

  return (
    <>
      <div className="heading between">
        <div>
          <h1>Inbox</h1>
          <p>{needReplyCount} {needReplyCount === 1 ? "conversation needs" : "conversations need"} a reply</p>
        </div>
        <div className="tools">
          <NewChatDrawer customers={drawerCustomers} />
        </div>
      </div>
      <InboxMailShell>
        <InboxSidebar
          conversations={sidebarItems}
          currentUserId={session!.user.id}
          newChat={<NewChatDrawer customers={drawerCustomers} compact />}
        />
        {children}
      </InboxMailShell>
    </>
  );
}
