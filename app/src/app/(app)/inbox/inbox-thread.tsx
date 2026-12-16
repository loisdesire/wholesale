import Link from "next/link";
import { ArrowLeft, CheckCircle2, PauseCircle, PlayCircle, Plus, ReceiptText } from "lucide-react";
import { tenantDb } from "@/lib/db";
import { channelLabel } from "@/lib/channels";
import { formatMoney } from "@/lib/format";
import { isWhatsAppConfigured } from "@/lib/whatsapp";
import { isTelegramConfigured } from "@/lib/telegram";
import { isAIConfigured } from "@/lib/ai/engine";
import { listOrganizationMembers } from "@/lib/membership";
import { draftPhotos } from "@/lib/reply-drafts";
import { AssigneeControl } from "@/components/assignee-control";
import { OrderStatusBadge } from "@/components/status-badge";
import { ZoomableImage } from "@/components/zoomable-image";
import { ChatText } from "@/components/chat-text";
import { markResolvedAction, toggleAIPauseAction } from "./actions";
import { InboxComposer } from "./composer";
import { listPendingActionCards } from "@/lib/agents/action-cards";
import { AgentActionCards } from "@/components/agent-action-cards";

const DELIVERY_LABEL: Record<string, string> = {
  SENT: "Sent",
  DELIVERED: "Delivered",
  READ: "Read",
  FAILED: "Not delivered",
};

function formatDayLabel(date: Date): string {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfMsg = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((startOfToday.getTime() - startOfMsg.getTime()) / 86_400_000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(date);
}

function formatTimeOnly(date: Date): string {
  return new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" }).format(date);
}

function threadStatusPill(status: string, aiPaused: boolean) {
  if (status === "RESOLVED") return { label: "Resolved", cls: "bg-status-done-bg text-status-done-fg" };
  if (aiPaused) return { label: "AI paused", cls: "bg-status-progress-bg text-status-progress-fg" };
  if (status === "AWAITING_STAFF" || status === "NEW") {
    return { label: "Awaiting staff", cls: "bg-status-attention-bg text-status-attention-fg" };
  }
  return { label: "AI handling", cls: "bg-accent-soft text-accent" };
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
      customer: true,
      assignedTo: true,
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
      <div className={`${hideOnMobile ? "hidden lg:flex" : "flex"} flex-1 items-center justify-center p-8 text-sm text-text-muted`}>
        Conversation not found.
      </div>
    );
  }

  const pendingCards = await listPendingActionCards(organizationId, {
    conversationId: conversation.id,
    limit: 5,
  });

  const isWeb = conversation.channel === "WEB";
  const isTelegram = conversation.channel === "TELEGRAM";
  const channelName = channelLabel(conversation.channel);
  const channelReady = isWeb ? true : isTelegram ? isTelegramConfigured() : isWhatsAppConfigured();
  const aiReady = isAIConfigured();
  const members = await listOrganizationMembers(organizationId);
  const customerName = conversation.customer.name ?? "Unnamed";
  const latestInboundId = conversation.messages.findLast((m) => m.direction === "INBOUND")?.id ?? null;
  const saved = conversation.replyDraft;
  const draft = saved && {
    id: saved.id,
    body: saved.body,
    photos: draftPhotos(saved.photos),
    needsStaff: saved.needsStaff,
    orderId: saved.orderId,
    orderReference: saved.orderReference,
    outOfDate: saved.answersMessageId !== latestInboundId,
  };

  const pill = threadStatusPill(conversation.status, conversation.aiPaused);
  const primaryOrder = conversation.orders[0] ?? null;
  const primaryOrderUnits = primaryOrder
    ? primaryOrder.items.reduce((sum, item) => sum + item.quantity, 0)
    : 0;
  const primaryOrderSummary = primaryOrder?.items[0]?.product?.name ?? null;

  let lastDayKey = "";

  return (
    <section className={`${hideOnMobile ? "hidden lg:flex" : "flex"} min-w-0 flex-1 flex-col bg-surface`}>
      {/* Top conversation bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            href="/inbox"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line text-text-muted hover:bg-paper hover:text-ink lg:hidden"
            aria-label="Back to inbox"
          >
            <ArrowLeft size={16} />
          </Link>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/customers/${conversation.customerId}`}
                className="truncate font-display text-base font-bold tracking-tight text-ink hover:underline sm:text-lg"
              >
                {customerName}
              </Link>
              <span className="text-xs text-text-muted">· {channelName}</span>
              <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${pill.cls}`}>
                {pill.label}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {members.length > 1 && (
            <AssigneeControl
              kind="conversation"
              id={conversation.id}
              currentAssigneeId={conversation.assignedToId}
              members={members}
              isOwner={isOwner}
              currentUserId={currentUserId}
            />
          )}
          {conversation.status !== "RESOLVED" && (
            <>
              <form action={toggleAIPauseAction.bind(null, conversation.id, !conversation.aiPaused)}>
                <button type="submit" className="btn btn-secondary btn-sm">
                  {conversation.aiPaused ? <PlayCircle size={14} /> : <PauseCircle size={14} />}
                  {conversation.aiPaused ? "Hand back to AI" : "Take over (Pause AI)"}
                </button>
              </form>
              <form action={markResolvedAction.bind(null, conversation.id)}>
                <button type="submit" className="btn btn-secondary btn-sm">
                  <CheckCircle2 size={14} />
                  Mark resolved
                </button>
              </form>
            </>
          )}
        </div>
      </header>

      {/* Slim linked order context bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-paper/40 px-4 py-2 sm:px-5">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
          {primaryOrder ? (
            <>
              <Link
                href={`/orders/${primaryOrder.id}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 font-medium text-ink transition-colors hover:border-line-strong"
              >
                <ReceiptText size={13} className="text-text-muted" />
                <span className="font-mono">{primaryOrder.reference}</span>
                <span className="text-text-muted">·</span>
                <OrderStatusBadge status={primaryOrder.status} />
                <span className="text-text-muted">·</span>
                <span className="font-tabular font-semibold">{formatMoney(primaryOrder.totalCents)}</span>
              </Link>
              {primaryOrderUnits > 0 && (
                <span className="truncate text-text-muted">
                  {primaryOrderUnits} {primaryOrderUnits === 1 ? "unit" : "units"}
                  {primaryOrderSummary ? ` · ${primaryOrderSummary}` : ""}
                </span>
              )}
              {conversation.orders.length > 1 && (
                <span className="text-text-muted">+{conversation.orders.length - 1} more</span>
              )}
            </>
          ) : (
            <span className="text-text-muted">No linked order yet</span>
          )}
        </div>

        <Link
          href={`/orders/new?customerId=${conversation.customerId}&conversationId=${conversation.id}`}
          className="inline-flex items-center gap-1 rounded-lg border border-accent/25 bg-surface px-2.5 py-1 text-xs font-semibold text-accent transition-colors hover:bg-accent-soft"
        >
          <Plus size={13} strokeWidth={2.4} />
          Create order
        </Link>
      </div>

      <AgentActionCards cards={pendingCards} compact />

      {/* Message stream */}
      <div className="flex-1 overflow-y-auto bg-paper/55 px-4 py-5 sm:px-6">
        {conversation.messages.length === 0 ? (
          <p className="py-12 text-center text-sm text-text-muted">No messages yet.</p>
        ) : (
          <div className="mx-auto flex max-w-3xl flex-col gap-3.5">
            {conversation.messages.map((m) => {
              const dayKey = `${m.createdAt.getFullYear()}-${m.createdAt.getMonth()}-${m.createdAt.getDate()}`;
              const showDayDivider = dayKey !== lastDayKey;
              lastDayKey = dayKey;

              const isInbound = m.direction === "INBOUND";
              const isAI = !isInbound && m.sender === "AI";
              const failed = !isInbound && m.deliveryStatus === "FAILED";
              const timeStr = formatTimeOnly(m.createdAt);

              return (
                <div key={m.id} className="flex flex-col gap-3">
                  {showDayDivider && (
                    <div className="my-1 flex justify-center">
                      <span className="rounded-full border border-line bg-surface px-3 py-0.5 text-[11px] font-medium text-text-muted shadow-2xs">
                        {formatDayLabel(m.createdAt)}, {timeStr}
                      </span>
                    </div>
                  )}

                  <div className={`flex flex-col ${isInbound ? "items-start" : "items-end"}`}>
                    <div className="mb-1 flex items-center gap-1.5 px-1 text-[11px] text-text-muted">
                      {isInbound ? (
                        <span className="font-medium text-text-muted">{customerName}</span>
                      ) : isAI ? (
                        <span className="rounded bg-accent-soft px-1.5 py-0.5 font-semibold text-accent">
                          AI Assistant
                        </span>
                      ) : (
                        <span className="rounded bg-ink px-1.5 py-0.5 font-semibold text-white">
                          You / Staff
                        </span>
                      )}
                      <span>·</span>
                      <span className="font-tabular">{timeStr}</span>
                      {!isInbound && m.deliveryStatus && (
                        <span
                          className={
                            failed
                              ? "font-semibold text-status-attention-fg"
                              : m.deliveryStatus === "READ"
                                ? "font-medium text-accent"
                                : ""
                          }
                        >
                          · {DELIVERY_LABEL[m.deliveryStatus]}
                        </span>
                      )}
                    </div>

                    <div
                      className={`max-w-[88%] px-4 py-3 text-sm leading-relaxed sm:max-w-[78%] ${
                        isInbound
                          ? "rounded-2xl rounded-tl-sm border border-line bg-surface text-ink shadow-2xs"
                          : failed
                            ? "rounded-2xl rounded-tr-sm bg-status-attention-fg text-white"
                            : isAI
                              ? "rounded-2xl rounded-tr-sm border border-accent/20 bg-accent-soft text-ink"
                              : "rounded-2xl rounded-tr-sm bg-ink text-white"
                      }`}
                    >
                      {m.attachments.length > 0 && (
                        <div className="mb-2 flex flex-col gap-2">
                          {m.attachments.map((a) => (
                            <ZoomableImage
                              key={a.id}
                              src={`/api/attachments/${a.id}`}
                              alt="Attachment sent by customer"
                              className="max-h-72 max-w-full rounded-xl border border-line/60 object-contain"
                            />
                          ))}
                        </div>
                      )}
                      {!(m.attachments.length > 0 && m.body === "[image]") && <ChatText text={m.body} />}
                      {failed && m.deliveryError && (
                        <p className="mt-1.5 text-xs text-white/85">{m.deliveryError}</p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Unified bottom composer */}
      <InboxComposer
        conversationId={conversation.id}
        customerName={customerName}
        channelName={channelName}
        channelReady={channelReady}
        aiReady={aiReady}
        latestInboundId={latestInboundId}
        draft={draft}
      />
    </section>
  );
}
