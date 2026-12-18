"use client";

import { customerLabel } from "@/lib/contact-label";
import { useState } from "react";
import Link from "next/link";
import type { ConversationStatus, OrderStatus, ReturnStatus } from "@prisma/client";
import { ArrowRight, ArrowUpRight, CornerUpLeft, MessageCircle, ShoppingBag } from "lucide-react";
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

  const chatRows = conversations.map((c) => ({
    key: `c-${c.id}`,
    kind: "chats" as const,
    href: `/inbox/${c.id}`,
    name: customerLabel(c.customer),
    typeLabel: "Chat",
    statusClass: "Waiting",
    statusLabel: "Waiting for a reply",
    time: formatRelativeTime(typeof c.lastMessageAt === "string" ? new Date(c.lastMessageAt) : c.lastMessageAt),
    actionLabel: "Reply",
  }));

  const orderRows = orders.map((o) => {
    const isDraft = o.status === "DRAFT";
    const isUnpaid = o.status === "CONFIRMED";
    return {
      key: `o-${o.id}`,
      kind: "orders" as const,
      href: `/orders/${o.id}`,
      name: customerLabel(o.customer),
      typeLabel: "Order",
      statusClass: isDraft ? "Neutral" : isUnpaid ? "Payment" : "Waiting",
      statusLabel: isDraft ? "Draft order" : isUnpaid ? "Payment pending" : "Ready to ship",
      time: formatMoney(o.totalCents, o.currency),
      actionLabel: isDraft ? "Confirm order" : isUnpaid ? "Send reminder" : "Ship order",
    };
  });

  const returnRows = returns.map((r) => ({
    key: `r-${r.id}`,
    kind: "returns" as const,
    href: `/orders/${r.orderId}`,
    name: customerLabel(r.customer),
    typeLabel: "Return",
    statusClass: "Return",
    statusLabel: r.status === "REQUESTED" ? "Return requested" : "Return approved",
    time: formatMoney(r.refundCents, r.order.currency),
    actionLabel: "Review return",
  }));

  const allRows = [...chatRows, ...orderRows, ...returnRows];
  const visibleRows =
    tab === "chats" ? chatRows : tab === "orders" ? orderRows : tab === "returns" ? returnRows : allRows;

  const tabs: { key: TabKey; label: string; count: number }[] = [
    { key: "all", label: "All", count: total },
    { key: "chats", label: "Chats", count: conversations.length },
    { key: "orders", label: "Orders", count: orders.length },
    { key: "returns", label: "Returns", count: returns.length },
  ];

  return (
    <section className="card queue">
      <div className="between">
        <h2>
          Needs attention <em>{total}</em>
        </h2>
        <Link href="/operations#attention" className="link">
          View all <ArrowRight size={15} />
        </Link>
      </div>

      <div className="segments queueChips" role="group" aria-label="Filter what needs attention">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            aria-pressed={tab === t.key}
            onClick={() => setTab(t.key)}
          >
            {t.label} <span>{t.count}</span>
          </button>
        ))}
      </div>

      <div className="row labels">
        <span>Customer</span>
        <span>Type</span>
        <span>Status</span>
        <span>Received</span>
        <span>Action</span>
      </div>

      {visibleRows.length === 0 ? (
        <p className="empty">Nothing pending here.</p>
      ) : (
        visibleRows.map((t) => (
          <Link className="row" key={t.key} href={t.href}>
            <span className="person">
              <Avatar name={t.name} />
              <strong>{t.name}</strong>
            </span>
            <span className="type">
              {t.kind === "chats" ? (
                <MessageCircle />
              ) : t.kind === "orders" ? (
                <ShoppingBag />
              ) : (
                <CornerUpLeft />
              )}
              {t.typeLabel}
            </span>
            <span className={"status " + t.statusClass}>
              {t.statusLabel}
            </span>
            <span className="time">{t.time}</span>
            <span className="action">
              {t.actionLabel}
              <ArrowUpRight size={14} />
            </span>
          </Link>
        ))
      )}
    </section>
  );
}
