"use client";

import { contactLabel } from "@/lib/contact-label";
import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCheck,
  ShoppingBag,
  ReceiptText,
  X,
  Play,
  Pause,
} from "lucide-react";
import { Avatar } from "@/components/avatar";
import { AssigneeControl } from "@/components/assignee-control";
import { OrderStatusBadge } from "@/components/status-badge";
import { ZoomableImage } from "@/components/zoomable-image";
import { ChatText } from "@/components/chat-text";
import { formatMoney } from "@/lib/format";
import { markResolvedAction, toggleAIPauseAction } from "./actions";
import { InboxComposer, type ShareableProduct } from "./composer";
import type { ReplyDraftView } from "./[id]/ai-assist-button";
import { BackLink } from "@/components/back-link";

export type ThreadMessageView = {
  id: string;
  direction: string;
  sender: string;
  body: string;
  deliveryStatus: string | null;
  deliveryError: string | null;
  dayLabel: string;
  showDayDivider: boolean;
  timeStr: string;
  attachments: { id: string; mimeType: string }[];
  /** What the store-chat cards under this message showed, in words. */
  cardNote: string;
};

export type ThreadOrderView = {
  id: string;
  reference: string;
  status: string;
  totalCents: number;
  units: number;
  firstProductName: string | null;
};

const DELIVERY_LABEL: Record<string, string> = {
  SENT: "Sent",
  DELIVERED: "Delivered",
  READ: "Read",
  FAILED: "Not delivered",
};

export function InboxThreadClient({
  conversationId,
  status,
  aiPaused,
  assignedToId,
  channelName,
  channelReady,
  aiReady,
  latestInboundId,
  draft,
  customer,
  members,
  currentUserId,
  isOwner,
  messages,
  orders,
  allCustomerOrders,
  outstandingCents,
  products,
  hideOnMobile = false,
  actionCards,
}: {
  conversationId: string;
  status: string;
  aiPaused: boolean;
  assignedToId: string | null;
  channelName: string;
  channelReady: boolean;
  aiReady: boolean;
  latestInboundId: string | null;
  draft: ReplyDraftView | null;
  customer: {
    id: string;
    name: string;
    phone: string;
    city: string | null;
    notes: string | null;
    ordersCount: number;
  };
  members: { id: string; name: string; role: string }[];
  currentUserId: string;
  isOwner: boolean;
  messages: ThreadMessageView[];
  orders: ThreadOrderView[];
  allCustomerOrders: { id: string; reference: string; totalCents: number }[];
  outstandingCents: number;
  products: ShareableProduct[];
  hideOnMobile?: boolean;
  actionCards: React.ReactNode;
}) {
  const [info, setInfo] = useState(false);
  const [infoFor, setInfoFor] = useState(conversationId);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Close the details sheet when switching chats (adjust state during render, not in an effect).
  if (infoFor !== conversationId) {
    setInfoFor(conversationId);
    setInfo(false);
  }

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [conversationId, messages.length]);

  const primaryOrder = orders[0] ?? null;

  return (
    <>
      <div
        className={`conversation ${hideOnMobile ? "hidden lg:flex" : ""}`}
        style={{ position: "relative" }}
      >
        <div className="between chatHead">
          <BackLink href="/inbox" className="mobileBack" aria-label="All conversations">
            <ArrowLeft />
          </BackLink>

          {/* Tapping the customer opens their details; the profile link lives in there. */}
          <button
            type="button"
            className="buyer buyerToggle"
            aria-label={`${customer.name}, show customer details`}
            aria-expanded={info}
            onClick={() => setInfo((v) => !v)}
          >
            <Avatar name={customer.name} />
            <span>
              <b>{customer.name}</b>
              <small>{channelName}</small>
            </span>
          </button>

          <div className="tools">
            {status !== "RESOLVED" ? (
              <form action={markResolvedAction.bind(null, conversationId)}>
                <button type="submit" className="action">
                  Resolve
                </button>
              </form>
            ) : (
              <span className="status">
                Resolved
              </span>
            )}
          </div>
        </div>

        {/* One row under the header: the linked order on the left, owner and AI switch on the right. */}
        <div className="chatMeta">
          <div className="chatMetaOrder">
            {primaryOrder ? (
              <>
                <Link href={`/orders/${primaryOrder.id}`} className="orderStripLink">
                  <ReceiptText size={13} />
                  <span>{primaryOrder.reference}</span>
                  <OrderStatusBadge status={primaryOrder.status} />
                  <span>{formatMoney(primaryOrder.totalCents)}</span>
                </Link>
                {orders.length > 1 && <span className="chatMetaMore">+{orders.length - 1}</span>}
              </>
            ) : (
              <Link
                href={`/orders/new?customerId=${customer.id}&conversationId=${conversationId}`}
                className="link"
              >
                <ShoppingBag size={14} />
                Create order
              </Link>
            )}
          </div>
          <div className="chatMetaTools">
            {members.length > 1 && (
              <AssigneeControl
                kind="conversation"
                id={conversationId}
                currentAssigneeId={assignedToId}
                members={members}
                isOwner={isOwner}
                currentUserId={currentUserId}
              />
            )}
            {status !== "RESOLVED" && (
              <form action={toggleAIPauseAction.bind(null, conversationId, !aiPaused)}>
                <button
                  type="submit"
                  className="aiToggle"
                  aria-label={aiPaused ? "Resume AI" : "Pause AI"}
                  title={aiPaused ? "Resume AI" : "Pause AI"}
                >
                  {aiPaused ? <Play /> : <Pause />}
                  <span className="aiToggleLabel">{aiPaused ? "Resume AI" : "Pause AI"}</span>
                </button>
              </form>
            )}
          </div>
        </div>

        {actionCards}

        <div className="messages" ref={scrollRef}>
          {messages.length === 0 ? (
            <p className="empty">No messages yet.</p>
          ) : (
            messages.map((m) => {
              const isInbound = m.direction === "INBOUND";
              const isAI = !isInbound && m.sender === "AI";
              const failed = !isInbound && m.deliveryStatus === "FAILED";

              return (
                <Fragment key={m.id}>
                  {m.showDayDivider && <small>{m.dayLabel}</small>}
                  <div className={isInbound ? "" : `mine ${failed ? "failedBubble" : ""}`}>
                    {m.attachments.map((a) => (
                      <ZoomableImage
                        key={a.id}
                        src={`/api/attachments/${a.id}`}
                        alt="Attachment sent by customer"
                        className="max-h-72 max-w-full rounded-xl object-contain"
                      />
                    ))}
                    {!(m.attachments.length > 0 && m.body === "[image]") && (
                      <ChatText text={m.body} />
                    )}
                    {m.cardNote && <small className="cardNote">{m.cardNote}</small>}
                    <div className="msgMeta">
                      <span>{isInbound ? customer.name : isAI ? "AI" : "You"}</span>
                      <span>{m.timeStr}</span>
                      {!isInbound && m.deliveryStatus && (
                        <span>{DELIVERY_LABEL[m.deliveryStatus] ?? m.deliveryStatus}</span>
                      )}
                      {!isInbound && !failed && <CheckCheck size={14} />}
                    </div>
                    {failed && m.deliveryError && (
                      <small style={{ color: "rgba(255,255,255,0.9)", marginTop: 4 }}>
                        {m.deliveryError}
                      </small>
                    )}
                  </div>
                </Fragment>
              );
            })
          )}
        </div>

        <InboxComposer
          conversationId={conversationId}
          customerId={customer.id}
          customerName={customer.name}
          channelName={channelName}
          channelReady={channelReady}
          aiReady={aiReady}
          latestInboundId={latestInboundId}
          draft={draft}
          products={products}
        />
      </div>

      {info && (
        <div className="contextPane">
          <button type="button" aria-label="Close details" onClick={() => setInfo(false)}>
            <X />
          </button>
          <span className="buyer">
            <Avatar name={customer.name} />
            <span>
              <b>{customer.name}</b>
              {customer.city && <small>{customer.city}</small>}
            </span>
          </span>
          <p>{contactLabel(customer.phone)}</p>
          <p>
            {customer.ordersCount} {customer.ordersCount === 1 ? "order" : "orders"}
          </p>
          <h3>{formatMoney(outstandingCents)} outstanding</h3>
          {customer.notes && <p>{customer.notes}</p>}
          <Link href={`/customers/${customer.id}`} className="link">
            View profile <ArrowUpRight />
          </Link>
          <h3>Orders</h3>
          {allCustomerOrders.map((o) => (
            <Link key={o.id} href={`/orders/${o.id}`} className="simple">
              {o.reference} <b>{formatMoney(o.totalCents)}</b>
            </Link>
          ))}
          {allCustomerOrders.length === 0 && <small>No orders yet</small>}
        </div>
      )}
    </>
  );
}
