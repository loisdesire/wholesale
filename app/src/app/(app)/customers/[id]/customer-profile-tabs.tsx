"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ChevronRight,
  History,
  MessageCircle,
  Printer,
  RotateCcw,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { Avatar } from "@/components/avatar";
import { removePriceAction } from "../actions";
import { AgreedPriceForm, NotesTabForm } from "./customer-forms";

const TABS = ["Activity", "Orders", "Notes", "Agreed prices", "Statement"] as const;
type Tab = (typeof TABS)[number];

export type ProfileOrderEvent = {
  id: string;
  reference: string;
  statusLabel: string;
  timeLabel: string;
  amountLabel: string;
  timestamp: number;
};

export type ProfileReturnEvent = {
  id: string;
  orderId: string;
  reference: string;
  orderReference: string;
  statusLabel: string;
  refundLabel: string;
  timeLabel: string;
  amountLabel: string;
  timestamp: number;
};

export type ProfileChatEvent = {
  id: string;
  channelLabel: string;
  statusLabel: string;
  timeLabel: string;
  timestamp: number;
};

export type ProfileAuditEvent = {
  id: string;
  label: string;
  actorLabel: string;
  timeLabel: string;
  timestamp: number;
};

export type ProfileAgreedPrice = {
  id: string;
  productId: string;
  productName: string;
  productSku: string;
  imageId: string | null;
  listPriceLabel: string;
  agreedPriceLabel: string;
};

export function CustomerProfileTabs({
  customerId,
  customerName,
  customerEmail,
  customerNotes,
  shopName,
  dueLabel,
  refundLabel,
  refundedLabel,
  isOwner,
  orders,
  returns,
  chats,
  auditEvents,
  agreedPrices,
  products,
}: {
  customerId: string;
  customerName: string | null;
  customerEmail: string | null;
  customerNotes: string | null;
  shopName: string;
  dueLabel: string;
  refundLabel: string;
  refundedLabel: string;
  isOwner: boolean;
  orders: ProfileOrderEvent[];
  returns: ProfileReturnEvent[];
  chats: ProfileChatEvent[];
  auditEvents: ProfileAuditEvent[];
  agreedPrices: ProfileAgreedPrice[];
  products: { id: string; label: string; priceNaira: number }[];
}) {
  const [tab, setTab] = useState<Tab>("Activity");

  const allActivity = [
    ...orders.map((o) => ({ kind: "order" as const, timestamp: o.timestamp, o })),
    ...returns.map((r) => ({ kind: "return" as const, timestamp: r.timestamp, r })),
    ...chats.map((c) => ({ kind: "chat" as const, timestamp: c.timestamp, c })),
    ...auditEvents.map((a) => ({ kind: "audit" as const, timestamp: a.timestamp, a })),
  ].sort((a, b) => b.timestamp - a.timestamp);

  const statementEvents = [
    ...orders.map((o) => ({ kind: "order" as const, timestamp: o.timestamp, o })),
    ...returns.map((r) => ({ kind: "return" as const, timestamp: r.timestamp, r })),
  ].sort((a, b) => b.timestamp - a.timestamp);

  return (
    <section className={"card crmBody " + (tab === "Statement" ? "statement" : "")}>
      <div className="segments">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "Notes" && (
        <NotesTabForm
          customerId={customerId}
          name={customerName}
          email={customerEmail}
          initialNotes={customerNotes}
        />
      )}

      {tab === "Agreed prices" && (
        <>
          <p>
            Set a customer-specific unit price for new order lines. Existing orders keep
            their prices.
          </p>
          {isOwner ? (
            <AgreedPriceForm customerId={customerId} products={products} />
          ) : (
            <p className="empty">Only an owner can set agreed prices.</p>
          )}
          {agreedPrices.map((p) => (
            <div key={p.id} className="simple">
              {p.imageId ? (
                <img
                  src={`/api/product-images/${p.imageId}`}
                  alt={p.productName}
                  className="simpleThumb"
                />
              ) : (
                <Avatar name={p.productName} shape="tile" />
              )}
              <span>
                <strong>{p.productName}</strong>
                <small>
                  {p.productSku} · List {p.listPriceLabel}
                </small>
              </span>
              <b>{p.agreedPriceLabel}</b>
              {isOwner && (
                <form action={removePriceAction.bind(null, customerId, p.productId)}>
                  <button type="submit" aria-label="Remove price" title="Remove price">
                    <Trash2 size={16} />
                  </button>
                </form>
              )}
            </div>
          ))}
          {agreedPrices.length === 0 && (
            <p className="empty">No agreed prices set for this customer yet.</p>
          )}
        </>
      )}

      {tab === "Activity" && (
        <>
          {allActivity.map((item) => {
            if (item.kind === "order") {
              const o = item.o;
              return (
                <Link key={`o-${o.id}`} href={`/orders/${o.id}`} className="crmEvent">
                  <span className="bubble">
                    <ShoppingBag />
                  </span>
                  <span>
                    <b>{o.reference}</b>
                    <small>Order</small>
                    <small>
                      {o.statusLabel} · {o.timeLabel}
                    </small>
                  </span>
                  <b>{o.amountLabel}</b>
                  <ChevronRight size={16} />
                </Link>
              );
            }
            if (item.kind === "return") {
              const r = item.r;
              return (
                <Link key={`r-${r.id}`} href={`/orders/${r.orderId}`} className="crmEvent">
                  <span className="bubble">
                    <RotateCcw />
                  </span>
                  <span>
                    <b>
                      {r.reference} ({r.orderReference})
                    </b>
                    <small>{r.refundLabel}</small>
                    <small>
                      {r.statusLabel} · {r.timeLabel}
                    </small>
                  </span>
                  <b>{r.amountLabel}</b>
                  <ChevronRight size={16} />
                </Link>
              );
            }
            if (item.kind === "chat") {
              const c = item.c;
              return (
                <Link key={`c-${c.id}`} href={`/inbox/${c.id}`} className="crmEvent">
                  <span className="bubble">
                    <MessageCircle />
                  </span>
                  <span>
                    <b>{c.channelLabel}</b>
                    <small>Conversation</small>
                    <small>
                      {c.statusLabel} · {c.timeLabel}
                    </small>
                  </span>
                  <ChevronRight size={16} />
                </Link>
              );
            }
            const a = item.a;
            return (
              <div key={`a-${a.id}`} className="crmEvent">
                <span className="bubble">
                  <History />
                </span>
                <span>
                  <b>{a.label}</b>
                  <small>
                    {a.actorLabel} · {a.timeLabel}
                  </small>
                </span>
              </div>
            );
          })}
          {allActivity.length === 0 && (
            <p className="empty">No activity here yet.</p>
          )}
        </>
      )}

      {tab === "Orders" && (
        <>
          {statementEvents.map((item) => {
            if (item.kind === "order") {
              const o = item.o;
              return (
                <Link key={`o-${o.id}`} href={`/orders/${o.id}`} className="crmEvent">
                  <span className="bubble">
                    <ShoppingBag />
                  </span>
                  <span>
                    <b>{o.reference}</b>
                    <small>Order</small>
                    <small>
                      {o.statusLabel} · {o.timeLabel}
                    </small>
                  </span>
                  <b>{o.amountLabel}</b>
                  <ChevronRight size={16} />
                </Link>
              );
            }
            const r = item.r;
            return (
              <Link key={`r-${r.id}`} href={`/orders/${r.orderId}`} className="crmEvent">
                <span className="bubble">
                  <RotateCcw />
                </span>
                <span>
                  <b>
                    {r.reference} ({r.orderReference})
                  </b>
                  <small>{r.refundLabel}</small>
                  <small>
                    {r.statusLabel} · {r.timeLabel}
                  </small>
                </span>
                <b>{r.amountLabel}</b>
                <ChevronRight size={16} />
              </Link>
            );
          })}
          {statementEvents.length === 0 && (
            <p className="empty">No orders yet.</p>
          )}
        </>
      )}

      {tab === "Statement" && (
        <>
          <div className="statementHead">
            <h2>
              {shopName} · {customerName ?? "Customer"}
            </h2>
            <p>
              Account statement · Owes us {dueLabel} · We owe {refundLabel} · Refunded{" "}
              {refundedLabel}
            </p>
            <button type="button" className="btn" onClick={() => window.print()}>
              <Printer />
              Print statement
            </button>
          </div>
          {statementEvents.map((item) => {
            if (item.kind === "order") {
              const o = item.o;
              return (
                <Link key={`o-${o.id}`} href={`/orders/${o.id}`} className="crmEvent">
                  <span className="bubble">
                    <ShoppingBag />
                  </span>
                  <span>
                    <b>{o.reference}</b>
                    <small>Order</small>
                    <small>
                      {o.statusLabel} · {o.timeLabel}
                    </small>
                  </span>
                  <b>{o.amountLabel}</b>
                  <ChevronRight size={16} />
                </Link>
              );
            }
            const r = item.r;
            return (
              <Link key={`r-${r.id}`} href={`/orders/${r.orderId}`} className="crmEvent">
                <span className="bubble">
                  <RotateCcw />
                </span>
                <span>
                  <b>
                    {r.reference} ({r.orderReference})
                  </b>
                  <small>{r.refundLabel}</small>
                  <small>
                    {r.statusLabel} · {r.timeLabel}
                  </small>
                </span>
                <b>{r.amountLabel}</b>
                <ChevronRight size={16} />
              </Link>
            );
          })}
          {statementEvents.length === 0 && (
            <p className="empty">No orders or returns on this statement yet.</p>
          )}
        </>
      )}
    </section>
  );
}
