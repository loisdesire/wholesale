import { CURRENCY } from "@/lib/locale";
import Link from "next/link";
import { BarChart3, Inbox, PackagePlus, Plus, Settings, ShieldAlert } from "lucide-react";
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

const URGENCY_STYLE: Record<string, string> = {
  CRITICAL: "bg-status-attention-bg text-status-attention-fg",
  WARNING: "bg-status-progress-bg text-status-progress-fg",
  WATCH: "bg-status-neutral-bg text-status-neutral-fg",
};

export const metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const session = await auth();
  const organizationId = session!.user.organizationId;
  const db = tenantDb(organizationId);

  const [
    attentionConversations,
    attentionOrders,
    attentionReturns,
    pipelineCounts,
    recentOrders,
    messageCount,
    organization,
    ownerBriefing,
    productCount,
    channels,
    pendingAgentCards,
  ] = await Promise.all([
    db.conversation.findMany({
      where: { organizationId, status: { in: ["AWAITING_STAFF", "NEW"] } },
      include: { customer: true },
      orderBy: { lastMessageAt: "asc" },
      take: 6,
    }),
    db.order.findMany({
      where: { organizationId, status: { in: ["DRAFT", "CONFIRMED"] } },
      include: { customer: true },
      orderBy: { createdAt: "asc" },
      take: 6,
    }),
    db.orderReturn.findMany({
      where: {
        organizationId,
        OR: [{ status: { in: ["REQUESTED", "APPROVED"] } }, { refundStatus: "PENDING" }],
      },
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
    db.order.findMany({
      where: { organizationId },
      include: { customer: true },
      orderBy: { createdAt: "desc" },
      take: 4,
    }),
    db.message.count({
      where: { conversation: { organizationId } },
    }),
    db.organization.findUnique({
      where: { id: organizationId },
      select: { name: true, slug: true },
    }),
    getOwnerAIBriefing(organizationId),
    db.product.count({ where: { organizationId } }),
    getChannelStatus(organizationId),
    listPendingActionCards(organizationId, { limit: 6 }),
  ]);

  const isBrandNew = recentOrders.length === 0 && messageCount === 0;

  const countByStatus = Object.fromEntries(pipelineCounts.map((row) => [row.status, row._count._all]));
  const valueByStatus = Object.fromEntries(pipelineCounts.map((row) => [row.status, row._sum.totalCents ?? 0]));
  const currency = recentOrders[0]?.currency ?? CURRENCY;

  const today = new Date().toLocaleDateString("en", { weekday: "long", day: "numeric", month: "long" });
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const { metrics, criticalAlerts, stockoutRisks } = ownerBriefing;
  const needsActionCount = attentionConversations.length + attentionOrders.length + attentionReturns.length;
  const toShipCount = countByStatus["PAID"] ?? 0;
  const toShipValue = valueByStatus["PAID"] ?? 0;
  const unpaidCount = countByStatus["CONFIRMED"] ?? 0;
  const chatPath = webChatUrl(organization?.slug ?? organizationId);

  return (
    <div className="flex flex-col gap-6">
      <header className="page-head">
        <div>
          <h1 className="page-title">
            {greeting}, {session!.user.name?.split(" ")[0]}
          </h1>
          <p className="mt-0.5 text-sm text-text-muted">
            {organization?.name ?? "Wholesale"} · {today}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CopyChatLinkButton chatPath={chatPath} />
          <Link href="/orders/new" className="btn btn-primary">
            <Plus size={16} strokeWidth={2.4} />
            New order
          </Link>
        </div>
      </header>

      {/* Row 1: 4-Card KPI Strip */}
      <section aria-label="Key metrics" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Link href="/reports" className="card p-5 transition-colors hover:bg-paper/60">
          <p className="text-xs font-medium text-text-muted">Paid today</p>
          <p className="mt-1.5 font-display text-2xl font-bold tracking-tight text-ink font-tabular">
            {formatMoney(metrics.todayCashCents, currency)}
          </p>
          <p className="mt-1 text-xs text-text-muted font-tabular">
            Last 7 days: {formatMoney(metrics.weekCashCents, currency)}
          </p>
        </Link>

        <Link href="/operations" className="card p-5 transition-colors hover:bg-paper/60">
          <p className="text-xs font-medium text-text-muted">Waiting on you</p>
          <p className={`mt-1.5 font-display text-2xl font-bold tracking-tight font-tabular ${needsActionCount > 0 ? "text-accent" : "text-ink"}`}>
            {needsActionCount}
          </p>
          <p className="mt-1 text-xs text-text-muted">
            {attentionConversations.length} chats · {attentionOrders.length} orders
          </p>
        </Link>

        <Link href="/orders?status=PAID" className="card p-5 transition-colors hover:bg-paper/60">
          <p className="text-xs font-medium text-text-muted">Ready to ship</p>
          <p className="mt-1.5 font-display text-2xl font-bold tracking-tight text-ink font-tabular">
            {toShipCount}
          </p>
          <p className="mt-1 text-xs text-text-muted font-tabular">
            {formatMoney(toShipValue, currency)} paid
          </p>
        </Link>

        <Link href="/orders?status=CONFIRMED" className="card p-5 transition-colors hover:bg-paper/60">
          <p className="text-xs font-medium text-text-muted">Unpaid orders</p>
          <p className={`mt-1.5 font-display text-2xl font-bold tracking-tight font-tabular ${metrics.totalReceivablesCents > 0 ? "text-status-progress-fg" : "text-ink"}`}>
            {formatMoney(metrics.totalReceivablesCents, currency)}
          </p>
          <p className="mt-1 text-xs text-text-muted">
            {unpaidCount} confirmed, awaiting payment
          </p>
        </Link>
      </section>

      <AgentActionCards cards={pendingAgentCards} showBriefTrigger />

      {criticalAlerts.length > 0 && (
        <div className="flex flex-col gap-2 rounded-xl border border-line bg-status-attention-bg px-4 py-3 sm:flex-row sm:items-center sm:gap-3">
          <ShieldAlert size={16} className="hidden shrink-0 text-status-attention-fg sm:block" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-status-attention-fg">{criticalAlerts[0].title}</p>
            <p className="text-xs text-status-attention-fg">{criticalAlerts[0].detail}</p>
          </div>
          <Link href={criticalAlerts[0].actionHref} className="shrink-0 text-sm font-semibold text-status-attention-fg hover:underline">
            {criticalAlerts[0].actionLabel}
          </Link>
        </div>
      )}

      {/* Row 2: Needs Attention + Quick Actions side by side */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          {isBrandNew ? (
            <GettingStarted
              productCount={productCount}
              isOwner={session!.user.role === "OWNER"}
              channelConnected={channels.whatsapp || channels.telegram}
            />
          ) : (
            <DashboardAttentionConsole
              conversations={attentionConversations}
              orders={attentionOrders}
              returns={attentionReturns}
            />
          )}
        </div>

        <section className="card flex flex-col justify-between p-5 lg:col-span-4">
          <div>
            <h2 className="section-title mb-3.5">Quick Actions</h2>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { label: "Add product", href: "/catalogue/new", icon: PackagePlus },
                { label: "Open inbox", href: "/inbox", icon: Inbox },
                { label: "Sales reports", href: "/reports", icon: BarChart3 },
                { label: "Settings", href: "/operations/settings", icon: Settings },
              ].map(({ label, href, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-line bg-paper/60 p-3.5 text-sm font-medium text-ink transition-colors hover:border-line-strong hover:bg-paper"
                >
                  <Icon size={17} className="text-accent" />
                  <span>{label}</span>
                </Link>
              ))}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3.5 text-xs text-text-muted">
            <span className="flex items-center gap-1.5">
              <span className="inline-block size-2 rounded-full bg-emerald-600" />
              Web chat live
            </span>
            <span className="flex items-center gap-1.5">
              <span className={`inline-block size-2 rounded-full ${channels.telegram ? "bg-emerald-600" : "bg-line-strong"}`} />
              Telegram {channels.telegram ? "on" : "off"}
            </span>
          </div>
        </section>
      </div>

      {/* Row 3: Recent Orders + Stock Watch side by side */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="card overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
            <h2 className="section-title">Recent Orders</h2>
            <Link href="/orders" className="link text-xs font-medium">
              View all
            </Link>
          </div>
          {recentOrders.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-text-muted">No orders yet.</p>
          ) : (
            <div className="divide-y divide-line">
              {recentOrders.map((o) => (
                <Link
                  key={o.id}
                  href={`/orders/${o.id}`}
                  className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-paper/60"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink">{o.customer.name ?? o.customer.phone}</p>
                    <p className="font-mono text-xs text-text-muted">{o.reference}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-4">
                    <OrderStatusBadge status={o.status} />
                    <span className="min-w-[5.5rem] text-right font-tabular text-sm font-semibold text-ink">
                      {formatMoney(o.totalCents, o.currency)}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="card overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
            <h2 className="section-title">Stock Watch</h2>
            <Link href="/catalogue" className="link text-xs font-medium">
              View all
            </Link>
          </div>
          {stockoutRisks.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-text-muted">All active SKUs have healthy stock.</p>
          ) : (
            <div className="divide-y divide-line">
              {stockoutRisks.slice(0, 4).map((risk) => (
                <Link
                  key={risk.productId}
                  href={`/catalogue/${risk.productId}`}
                  className="flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-paper/60"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink">{risk.name}</p>
                    {risk.variant && (
                      <p className="truncate text-xs text-text-muted">{risk.variant}</p>
                    )}
                  </div>
                  <span
                    className={`shrink-0 rounded-md px-2 py-0.5 font-tabular text-xs font-semibold ${
                      URGENCY_STYLE[risk.urgency] ?? URGENCY_STYLE.WATCH
                    }`}
                  >
                    {risk.available} left
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
