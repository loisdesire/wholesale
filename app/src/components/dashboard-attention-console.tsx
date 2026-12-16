"use client";

import { useState } from "react";
import Link from "next/link";
import type { ConversationStatus, OrderStatus, ReturnStatus } from "@prisma/client";
import { CheckCheck } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { formatMoney, formatRelativeTime } from "@/lib/format";

export type AttentionConversation = {
  id: string;
  status: ConversationStatus;
  channel: "WHATSAPP" | "TELEGRAM" | "WEB";
  lastMessageAt: Date | string;
  customer: { name: string | null; phone: string };
};

export type AttentionOrder = {
  id: string;
  reference: string;
  status: OrderStatus;
  totalCents: number;
  currency: string;
  customer: { name: string | null; phone: string };
};

export type AttentionReturn = {
  id: string;
  reference: string;
  status: ReturnStatus;
  orderId: string;
  refundCents: number;
  customer: { name: string | null; phone: string };
  order: { reference: string; currency: string };
};

const CHANNEL_LABEL = { WHATSAPP: "WhatsApp", TELEGRAM: "Telegram", WEB: "Web chat" } as const;

type TabKey = "all" | "chats" | "orders" | "returns";

export function DashboardAttentionConsole({
  conversations,
  orders,
  returns,
}: {
  conversations: AttentionConversation[];
  orders: AttentionOrder[];
  returns: AttentionReturn[];
}) {
  const [tab, setTab] = useState<TabKey>("all");
  const total = conversations.length + orders.length + returns.length;

  if (total === 0) {
    return (
      <section className="card flex items-center gap-3.5 p-5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-status-success-bg text-status-success-fg">
          <CheckCheck size={18} />
        </span>
        <div>
          <p className="font-display text-base font-semibold text-ink">All caught up</p>
          <p className="text-xs text-text-muted">No chats, orders, or returns waiting on your team.</p>
        </div>
      </section>
    );
  }

  const chatRows = conversations.map((c) => ({
    key: `c-${c.id}`,
    kind: "chats" as const,
    href: `/inbox/${c.id}`,
    name: c.customer.name ?? c.customer.phone,
    badge: CHANNEL_LABEL[c.channel],
    subtitle: "Waiting on a staff reply",
    pill: "Reply due",
    pillTone: "bg-accent-soft text-accent",
    meta: formatRelativeTime(typeof c.lastMessageAt === "string" ? new Date(c.lastMessageAt) : c.lastMessageAt),
  }));

  const orderRows = orders.map((o) => ({
    key: `o-${o.id}`,
    kind: "orders" as const,
    href: `/orders/${o.id}`,
    name: o.customer.name ?? o.customer.phone,
    badge: o.reference,
    subtitle: o.status === "DRAFT" ? "Draft order ready to confirm" : "Confirmed — awaiting payment",
    pill: o.status === "DRAFT" ? "Confirm" : "Verify pay",
    pillTone: o.status === "DRAFT" ? "bg-accent-soft text-accent" : "bg-status-progress-bg text-status-progress-fg",
    meta: formatMoney(o.totalCents, o.currency),
  }));

  const returnRows = returns.map((r) => ({
    key: `r-${r.id}`,
    kind: "returns" as const,
    href: `/orders/${r.orderId}`,
    name: r.customer.name ?? r.customer.phone,
    badge: r.reference,
    subtitle: r.status === "REQUESTED" ? "Return requested — needs review" : "Return open",
    pill: "Review",
    pillTone: "bg-status-attention-bg text-status-attention-fg",
    meta: formatMoney(r.refundCents, r.order.currency),
  }));

  const allRows = [...chatRows, ...orderRows, ...returnRows];
  const visibleRows = (
    tab === "chats" ? chatRows : tab === "orders" ? orderRows : tab === "returns" ? returnRows : allRows
  ).slice(0, 3);

  const tabs: { key: TabKey; label: string; count: number }[] = [
    { key: "all", label: "All", count: total },
    { key: "chats", label: "Chats", count: conversations.length },
    { key: "orders", label: "Orders", count: orders.length },
    ...(returns.length > 0 ? [{ key: "returns" as const, label: "Returns", count: returns.length }] : []),
  ];

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <h2 className="section-title">Needs Attention</h2>
        <div className="flex flex-wrap items-center gap-1.5">
          {tabs.map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "bg-accent text-white"
                    : "border border-line bg-paper text-text-muted hover:text-ink"
                }`}
              >
                {t.label} {t.count}
              </button>
            );
          })}
          {total > 3 && (
            <Link
              href="/operations#attention"
              className="rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-accent transition-colors hover:border-accent/40 hover:bg-accent-soft"
            >
              View all
            </Link>
          )}
        </div>
      </div>

      {visibleRows.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-text-muted">Nothing waiting in this tab.</p>
      ) : (
        <div className="divide-y divide-line">
          {visibleRows.map((row) => (
            <Link
              key={row.key}
              href={row.href}
              className="flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-paper/60"
            >
              <div className="flex min-w-0 items-center gap-3.5">
                <Avatar name={row.name} />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium text-ink">{row.name}</span>
                    <span className="shrink-0 rounded-md bg-paper px-2 py-0.5 text-[11px] font-medium text-text-muted">
                      {row.badge}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-text-muted">{row.subtitle}</p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-3">
                <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${row.pillTone}`}>
                  {row.pill}
                </span>
                <span className="hidden min-w-[3.5rem] text-right font-tabular text-xs text-text-muted sm:inline">
                  {row.meta}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
