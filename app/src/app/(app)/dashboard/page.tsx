import { customerLabel } from "@/lib/contact-label";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Check,
  ChevronRight,
  Inbox,
  MessageCircle,
  PackagePlus,
  Plus,
  Settings,
  ShieldAlert,
  Sun,
  Truck,
  Wallet,
  ClipboardList,
} from "lucide-react";
import { CURRENCY } from "@/lib/locale";
import { auth } from "@/lib/auth";
import { tenantDb } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { OrderStatusBadge } from "@/components/status-badge";
import { getOwnerAIBriefing } from "@/lib/owner-ai";
import { DashboardAttentionConsole } from "@/components/dashboard-attention-console";
import { GettingStarted } from "@/components/getting-started";
import { CopyChatLinkButton } from "@/components/copy-chat-link-button";
import { getChannelStatus } from "@/lib/channels";
import { webChatUrl } from "@/lib/web-chat";
import { listPendingActionCards } from "@/lib/agents/action-cards";
import { AgentActionCards } from "@/components/agent-action-cards";
import { getDashboardSalesSeries } from "@/lib/dashboard-sales";
import { DashboardSalesChart } from "@/components/dashboard-sales-chart";

const URGENCY_CLASS: Record<string, string> = {
  CRITICAL: "Payment",
  WARNING: "Waiting",
  WATCH: "Neutral",
};

export const metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const session = await auth();
  const organizationId = session!.user.organizationId;
  const db = tenantDb(organizationId);

  // Batch queries into small groups so we never exhaust Supabase pooler session limits.
  const [
    attentionConversations,
    attentionOrders,
    attentionReturns,
    pipelineCounts,
  ] = await Promise.all([
    db.conversation.findMany({
      where: { organizationId, status: { in: ["AWAITING_STAFF", "NEW"] } },
      include: { customer: true },
      orderBy: { lastMessageAt: "asc" },
      take: 6,
    }),
    db.order.findMany({
      where: { organizationId, status: { in: ["DRAFT", "CONFIRMED", "PAID", "PARTIALLY_FULFILLED"] } },
      include: { customer: true },
      orderBy: { createdAt: "asc" },
      take: 6,
    }),
    db.orderReturn.findMany({
      where: { organizationId, status: { in: ["REQUESTED", "APPROVED"] } },
      include: { customer: true, order: true },
      orderBy: { createdAt: "asc" },
      take: 6,
    }),
    db.order.groupBy({
      by: ["status"],
      where: { organizationId },
      _count: { _all: true },
      _sum: { totalCents: true },
    }),
  ]);

  const [
    recentOrders,
    messageCount,
    organization,
    productCount,
  ] = await Promise.all([
    db.order.findMany({
      where: { organizationId },
      include: { customer: true },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    db.message.count({ where: { conversation: { organizationId } } }),
    db.organization.findUnique({
      where: { id: organizationId },
      select: { name: true, slug: true },
    }),
    db.product.count({ where: { organizationId } }),
  ]);

  const [
    ownerBriefing,
    channels,
    pendingAgentCards,
    salesSeries,
  ] = await Promise.all([
    getOwnerAIBriefing(organizationId),
    getChannelStatus(organizationId),
    listPendingActionCards(organizationId, { limit: 40 }),
    getDashboardSalesSeries(organizationId, db),
  ]);

  const isBrandNew = recentOrders.length === 0 && messageCount === 0;
  const countByStatus = Object.fromEntries(pipelineCounts.map((row) => [row.status, row._count._all]));
  const currency = recentOrders[0]?.currency ?? CURRENCY;

  const today = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const { metrics, criticalAlerts, stockoutRisks } = ownerBriefing;
  const unpaidCount = countByStatus.CONFIRMED ?? 0;
  const toShipCount = (countByStatus.PAID ?? 0) + (countByStatus.PARTIALLY_FULFILLED ?? 0);
  const firstName = (session!.user.name ?? "").split(" ")[0] || "there";
  const chatPath = webChatUrl(organization?.slug ?? organizationId);

  const briefSections = [
    {
      key: "Chats",
      icon: MessageCircle,
      count: attentionConversations.length,
      label:
        attentionConversations.length > 0
          ? `${attentionConversations.length} ${attentionConversations.length === 1 ? "chat needs a reply" : "chats need replies"}`
          : "All chats answered",
      href: "/inbox",
      bubbleClass: "bubble",
    },
    {
      key: "Payment pending",
      icon: Wallet,
      count: unpaidCount,
      label:
        unpaidCount > 0
          ? `${unpaidCount} ${unpaidCount === 1 ? "unpaid order" : "unpaid orders"}`
          : "No outstanding payments",
      href: "/orders?status=CONFIRMED",
      bubbleClass: "bubble b1",
    },
    {
      key: "Ready to ship",
      icon: Truck,
      count: toShipCount,
      label:
        toShipCount > 0
          ? `${toShipCount} ${toShipCount === 1 ? "order ready to ship" : "orders ready to ship"}`
          : "All orders shipped",
      href: "/orders?status=PAID",
      bubbleClass: "bubble b2",
    },
  ];

  return (
    <>
      <div className="heading between">
        <div>
          <h1>
            {greeting}, {firstName} <Sun className="sun" />
          </h1>
          <p>
            {today}, {organization?.name ?? "Your store"}
          </p>
        </div>
        <div className="tools">
          <CopyChatLinkButton chatPath={chatPath} />
          <Link href="/orders/new" className="btn primary">
            <Plus size={18} />
            New order
          </Link>
        </div>
      </div>

      <div className="overview">
        <DashboardSalesChart periods={salesSeries} currency={currency} />

        <section className="card brief">
          <svg className="wave" viewBox="0 0 350 135" preserveAspectRatio="none" aria-hidden="true">
            {Array.from({ length: 36 }, (_, i) => (
              <path
                key={i}
                d={`M 95 ${-35 + i} C 220 ${-32 + i * 2}, 205 ${160 - i * 3}, 370 ${28 - i * 1.9}`}
                fill="none"
                stroke="#566cff"
                strokeWidth=".8"
                opacity={0.22 + i * 0.013}
              />
            ))}
          </svg>
          <h2>
            <ClipboardList size={21} />
            AI daily brief
          </h2>
          <p>
            Here’s what to focus on today. Today’s cash:{" "}
            <b>{formatMoney(metrics.todayCashCents, currency)}</b>
          </p>
          <div className="suggestions">
            {briefSections.map((item) => {
              const Icon = item.icon;
              return (
                <Link key={item.key} href={item.href}>
                  <span className={item.bubbleClass}>
                    <Icon size={18} />
                  </span>
                  <strong>{item.label}</strong>
                  {item.count > 0 ? <ChevronRight size={16} /> : <Check size={16} />}
                </Link>
              );
            })}
          </div>
          <Link href="/operations" className="briefLink">
            View full brief <ArrowRight size={16} />
          </Link>
        </section>
      </div>

      <AgentActionCards cards={pendingAgentCards} showBriefTrigger />

      {isBrandNew && (
        <GettingStarted
          productCount={productCount}
          isOwner={session!.user.role === "OWNER"}
          channelConnected={channels.whatsapp || channels.telegram}
        />
      )}

      {criticalAlerts.length > 0 && (
        <div
          className="card padded flex items-start gap-2.5 text-[13px] text-[#ab6206]"
          style={{ background: "#fff3df", borderColor: "#f3d8a8", marginBottom: 23 }}
        >
          <ShieldAlert size={16} className="mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">
            <strong>{criticalAlerts[0].title}.</strong>{" "}
            <span>{criticalAlerts[0].detail}</span>
          </div>
        </div>
      )}

      <DashboardAttentionConsole
        conversations={attentionConversations}
        orders={attentionOrders}
        returns={attentionReturns}
      />

      {/* Production secondary panels: Quick Actions, Recent Orders, Stock Watch */}
      <div className="mt-[23px] grid grid-cols-1 gap-[22px] lg:grid-cols-12">
        <section className="card padded flex flex-col justify-between lg:col-span-4">
          <div>
            <h2>Quick actions</h2>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {[
                { label: "Add product", href: "/catalogue/new", icon: PackagePlus },
                { label: "Open inbox", href: "/inbox", icon: Inbox },
                { label: "Sales reports", href: "/reports", icon: BarChart3 },
                { label: "Settings", href: "/operations/settings", icon: Settings },
              ].map(({ label, href, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  className="flex flex-col justify-between gap-3 rounded-[11px] border border-[#e5e7ee] bg-[#f8f9fb] p-3.5 text-[13px] font-medium text-[#141927] transition-colors hover:bg-white"
                >
                  <Icon size={17} style={{ color: "var(--blue)" }} />
                  <span>{label}</span>
                </Link>
              ))}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#e5e7ee] pt-3.5 text-[13px] text-[#697184]">
            <span className="flex items-center gap-1.5">
              <span className="inline-block size-2 rounded-full bg-[#068151]" />
              Web chat live
            </span>
            <span className="flex items-center gap-1.5">
              <span
                className={`inline-block size-2 rounded-full ${channels.telegram ? "bg-[#068151]" : "bg-[#cdd2dc]"}`}
              />
              Telegram {channels.telegram ? "on" : "off"}
            </span>
          </div>
        </section>

        <section className="card padded lg:col-span-4">
          <div className="between">
            <h2>Recent orders</h2>
            <Link href="/orders" className="link">
              View all <ArrowRight size={15} />
            </Link>
          </div>
          {recentOrders.length === 0 ? (
            <p className="empty">No orders yet.</p>
          ) : (
            <div className="mt-2">
              {recentOrders.map((o) => (
                <Link key={o.id} href={`/orders/${o.id}`} className="simple">
                  <div className="min-w-0 flex-1">
                    <strong className="block truncate text-[14px] text-[#141927]">
                      {customerLabel(o.customer)}
                    </strong>
                    <small className="font-mono">{o.reference}</small>
                  </div>
                  <OrderStatusBadge status={o.status} />
                  <span className="font-tabular text-[13px] font-[580] text-[#141927]">
                    {formatMoney(o.totalCents, o.currency)}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="card padded lg:col-span-4">
          <div className="between">
            <h2>Stock watch</h2>
            <Link href="/catalogue" className="link">
              View all <ArrowRight size={15} />
            </Link>
          </div>
          {stockoutRisks.length === 0 ? (
            <p className="empty">All active SKUs have healthy stock.</p>
          ) : (
            <div className="mt-2">
              {stockoutRisks.slice(0, 4).map((risk) => (
                <Link key={risk.productId} href={`/catalogue/${risk.productId}`} className="simple">
                  <div className="min-w-0 flex-1">
                    <strong className="block truncate text-[14px] text-[#141927]">{risk.name}</strong>
                    {risk.variant && <small className="truncate">{risk.variant}</small>}
                  </div>
                  <span className={`status ${URGENCY_CLASS[risk.urgency] ?? "Neutral"}`}>
                    {risk.available} left
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
