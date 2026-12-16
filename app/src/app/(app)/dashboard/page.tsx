import Link from "next/link";
import {
  BarChart3,
  Inbox,
  MessageCircle,
  PackagePlus,
  Plus,
  RotateCcw,
  Settings,
  ShieldAlert,
  Sparkles,
  Sun,
  Truck,
  Wallet,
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
    salesSeries,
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
    getOwnerAIBriefing(organizationId),
    db.product.count({ where: { organizationId } }),
    getChannelStatus(organizationId),
    listPendingActionCards(organizationId, { limit: 6 }),
    getDashboardSalesSeries(organizationId, db),
  ]);

  const isBrandNew = recentOrders.length === 0 && messageCount === 0;
  const countByStatus = Object.fromEntries(pipelineCounts.map((row) => [row.status, row._count._all]));
  const currency = recentOrders[0]?.currency ?? CURRENCY;

  const today = new Date().toLocaleDateString("en", { weekday: "long", day: "numeric", month: "long" });
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const { metrics, criticalAlerts, stockoutRisks } = ownerBriefing;
  const unpaidCount = countByStatus.CONFIRMED ?? 0;
  const toShipCount = (countByStatus.PAID ?? 0) + (countByStatus.PARTIALLY_FULFILLED ?? 0);
  const firstName = (session!.user.name ?? "").split(" ")[0] || "there";
  const chatPath = webChatUrl(organization?.slug ?? organizationId);

  const briefRows = [
    {
      label: `${attentionConversations.length} ${attentionConversations.length === 1 ? "chat needs" : "chats need"} a reply`,
      href: "/inbox",
      icon: MessageCircle,
      active: attentionConversations.length > 0,
    },
    {
      label: `${unpaidCount} unpaid ${unpaidCount === 1 ? "order" : "orders"} (${formatMoney(metrics.totalReceivablesCents, currency)})`,
      href: "/orders?status=CONFIRMED",
      icon: Wallet,
      active: unpaidCount > 0,
    },
    {
      label: `${toShipCount} ${toShipCount === 1 ? "order" : "orders"} ready to ship`,
      href: "/orders?status=PAID",
      icon: Truck,
      active: toShipCount > 0,
    },
    {
      label: `${attentionReturns.length} ${attentionReturns.length === 1 ? "return" : "returns"} awaiting review`,
      href: "/returns",
      icon: RotateCcw,
      active: attentionReturns.length > 0,
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-3 text-[clamp(25px,2.35vw,36px)] font-semibold leading-tight tracking-[-0.052em] text-ink">
            <Sun size={28} className="shrink-0 fill-[#ffd560] text-[#f6a619]" />
            <span>
              {greeting}, {firstName}
            </span>
          </h1>
          <p className="mt-1 text-[14px] text-text-muted">
            {today} · {organization?.name ?? "Your store"}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <CopyChatLinkButton chatPath={chatPath} />
          <Link href="/orders/new" className="btn btn-primary">
            <Plus size={16} strokeWidth={2.2} />
            New order
          </Link>
        </div>
      </header>

      {/* Row 1: Dispatch 1.68:1 Sales Chart + Soft-Blue Daily Brief */}
      <section aria-label="Sales and daily brief" className="grid grid-cols-1 gap-[22px] md:grid-cols-[1.68fr_1fr]">
        <DashboardSalesChart periods={salesSeries} currency={currency} />

        <aside className="dispatch-brief relative flex flex-col justify-between overflow-hidden p-6">
          {/* Exact 36-path Dispatch wave graphic */}
          <svg
            aria-hidden="true"
            viewBox="0 0 350 135"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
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

          <div className="relative">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-[18px] font-semibold tracking-[-0.036em] text-ink">
                <Sparkles size={18} className="text-accent" />
                Daily Brief
              </h2>
              {pendingAgentCards.length > 0 && (
                <span className="rounded-full bg-surface px-2.5 py-0.5 font-tabular text-[11px] font-semibold text-accent shadow-2xs">
                  {pendingAgentCards.length} AI {pendingAgentCards.length === 1 ? "item" : "items"}
                </span>
              )}
            </div>
            <p className="mt-1 text-[13px] text-text-muted">
              Today&apos;s cash collected:{" "}
              <span className="font-tabular font-semibold text-ink">
                {formatMoney(metrics.todayCashCents, currency)}
              </span>
            </p>

            <ul className="mt-4 flex flex-col gap-2">
              {briefRows.map(({ label, href, icon: Icon, active }) => (
                <li key={href}>
                  <Link
                    href={href}
                    className="flex items-center gap-2.5 rounded-[9px] bg-surface/80 px-3 py-2 text-[13px] font-medium text-ink transition-colors hover:bg-surface"
                  >
                    <Icon size={15} className={active ? "text-accent" : "text-text-muted"} />
                    <span className="flex-1 truncate">{label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="relative mt-4 flex items-center justify-between border-t border-[#d8e0ff] pt-3 text-[12px] text-text-muted">
            <span>Last 7 days collected</span>
            <span className="font-tabular font-semibold text-ink">
              {formatMoney(metrics.weekCashCents, currency)}
            </span>
          </div>
        </aside>
      </section>

      <AgentActionCards cards={pendingAgentCards} showBriefTrigger />

      {isBrandNew && (
        <GettingStarted
          productCount={productCount}
          isOwner={session!.user.role === "OWNER"}
          channelConnected={channels.whatsapp || channels.telegram}
        />
      )}

      {criticalAlerts.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-[17px] border border-status-attention-fg/20 bg-status-attention-bg px-4 py-3 text-sm text-status-attention-fg">
          <ShieldAlert size={16} className="mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">
            <span className="font-semibold">{criticalAlerts[0].title}.</span>{" "}
            <span className="opacity-90">{criticalAlerts[0].detail}</span>
          </div>
        </div>
      )}

      {/* Row 2: Needs Attention (capped at 3) + Quick Actions (2x2) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          {attentionConversations.length === 0 && attentionOrders.length === 0 && attentionReturns.length === 0 ? (
            <section className="card p-6 text-center">
              <p className="text-sm font-medium text-ink">All caught up</p>
              <p className="mt-1 text-xs text-text-muted">No chats, orders, or returns are waiting on you right now.</p>
            </section>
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
            <h2 className="mb-3.5 text-[18px] font-semibold tracking-[-0.036em] text-ink">Quick Actions</h2>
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
                  className="flex flex-col justify-between gap-3 rounded-[9px] border border-line bg-paper/60 p-3.5 text-sm font-medium text-ink transition-colors hover:border-line-strong hover:bg-paper"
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
            <h2 className="text-[18px] font-semibold tracking-[-0.036em] text-ink">Recent Orders</h2>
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
            <h2 className="text-[18px] font-semibold tracking-[-0.036em] text-ink">Stock Watch</h2>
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
                    {risk.variant && <p className="truncate text-xs text-text-muted">{risk.variant}</p>}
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
