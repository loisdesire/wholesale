"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { AlertTriangle, Check, X, ClipboardCheck, RefreshCw } from "lucide-react";
import type { ActionCardRecord } from "@/lib/agents/action-cards";
import {
  acknowledgeLowStockCardsAction,
  approveAgentCardAction,
  dismissAgentCardAction,
  runDeskBriefAction,
} from "@/app/(app)/agent-actions";

const TYPE_BADGE: Record<ActionCardRecord["type"], { label: string; cls: string }> = {
  VERIFY_RECEIPT: { label: "Receipt check", cls: "Waiting" },
  PAYMENT_REMINDER: { label: "Payment nudge", cls: "Payment" },
  CONFIRM_DRAFT_ORDER: { label: "Draft order", cls: "Waiting" },
  CATALOGUE_INGEST: { label: "Catalogue batch", cls: "" },
  LOW_STOCK_ALERT: { label: "Low stock", cls: "Payment" },
};

const APPROVE_LABEL: Record<ActionCardRecord["type"], string> = {
  VERIFY_RECEIPT: "Approve & mark paid",
  PAYMENT_REMINDER: "Send reminder",
  CONFIRM_DRAFT_ORDER: "Confirm order",
  CATALOGUE_INGEST: "Publish",
  LOW_STOCK_ALERT: "Got it",
};

/** Proposals shown before "Show more"; a big business can have dozens pending. */
const VISIBLE_PROPOSALS = 3;
const VISIBLE_LOW_STOCK = 5;

// Low-stock titles read "Low stock alert: <name> (<n> left)"; the list shows name and count apart.
function lowStockParts(card: ActionCardRecord) {
  const m = /^Low stock alert:\s*(.*?)\s*\((-?\d+) left\)\s*$/.exec(card.title);
  const available = typeof card.payload.available === "number" ? card.payload.available : m ? Number(m[2]) : null;
  return { name: m ? m[1] : card.title, available };
}

export function AgentActionCards({
  cards,
  showBriefTrigger = false,
  compact = false,
}: {
  cards: ActionCardRecord[];
  showBriefTrigger?: boolean;
  compact?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  if (cards.length === 0 && !showBriefTrigger) return null;

  const lowStock = cards.filter((c) => c.type === "LOW_STOCK_ALERT");
  const proposals = cards.filter((c) => c.type !== "LOW_STOCK_ALERT");
  const visibleProposals = showAll ? proposals : proposals.slice(0, VISIBLE_PROPOSALS);
  const hiddenProposals = proposals.length - visibleProposals.length;

  const onApprove = (id: string) => {
    setBusyId(id);
    setFeedback(null);
    startTransition(async () => {
      const res = await approveAgentCardAction(id);
      setFeedback(res.message);
      setBusyId(null);
    });
  };

  const onDismiss = (id: string) => {
    setBusyId(id);
    setFeedback(null);
    startTransition(async () => {
      await dismissAgentCardAction(id);
      setBusyId(null);
    });
  };

  const onClearOne = (id: string) => {
    setBusyId(id);
    setFeedback(null);
    startTransition(async () => {
      await acknowledgeLowStockCardsAction([id]);
      setBusyId(null);
    });
  };

  const onClearLowStock = () => {
    setBusyId("lowstock");
    setFeedback(null);
    startTransition(async () => {
      await acknowledgeLowStockCardsAction(lowStock.map((c) => c.id));
      setBusyId(null);
    });
  };

  const onRunBrief = () => {
    setFeedback(null);
    startTransition(async () => {
      const res = await runDeskBriefAction();
      setFeedback(
        `${res.briefText}${res.cardsCreated > 0 ? ` (${res.cardsCreated} new)` : ""}`,
      );
    });
  };

  const desk = (
    <section
      className={
        compact
          ? "border-b border-[#e5e7ee] bg-[#edf0ff]/45 px-4 py-3 sm:px-5"
          : "card padded flex flex-col gap-3"
      }
      style={compact ? undefined : { marginBottom: 23 }}
    >
      <div className="between flex-nowrap gap-2">
        <h2 className="min-w-0">
          <ClipboardCheck size={18} style={{ color: "var(--blue)" }} />
          AI agent desk {cards.length > 0 && <em>{cards.length} to review</em>}
        </h2>

        {showBriefTrigger && (
          <button
            type="button"
            disabled={pending}
            onClick={onRunBrief}
            className="btn btn-sm shrink-0 max-sm:h-11 max-sm:w-11 max-sm:px-0"
            aria-label="Run check"
            title="Run check"
          >
            <RefreshCw size={14} className={pending && !busyId ? "animate-spin" : undefined} />
            {/* Phones show the icon only so the button shares the heading's line. */}
            <span className="max-sm:sr-only">{pending && !busyId ? "Checking..." : "Run check"}</span>
          </button>
        )}
      </div>

      {feedback && (
        <p className="rounded-[9px] border border-[#e5e7ee] bg-[#f7f8fa] px-3 py-2 text-[13px] font-medium text-[#141927]">
          {feedback}
        </p>
      )}

      {cards.length === 0 && (
        <p className="text-[13px]">Nothing to review. Run a check to scan orders and stock.</p>
      )}

      {visibleProposals.length > 0 && (
        <ul className="divide-y divide-[#e5e7ee] border-y border-[#e5e7ee]">
          {visibleProposals.map((card) => {
            const badge = TYPE_BADGE[card.type];
            const warnings = Array.isArray(card.payload.warnings)
              ? (card.payload.warnings as string[])
              : [];
            const isBusy = pending && busyId === card.id;
            return (
              <li
                key={card.id}
                className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`status ${badge.cls}`}>{badge.label}</span>
                    <strong className="text-[14px] text-[#141927]">{card.title}</strong>
                  </div>
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
                    <span>{card.summary}</span>
                    {card.orderId && (
                      <Link href={`/orders/${card.orderId}`} className="link">
                        View order
                      </Link>
                    )}
                    {card.conversationId && !compact && (
                      <Link href={`/inbox/${card.conversationId}`} className="link">
                        Open chat
                      </Link>
                    )}
                  </p>
                  {warnings.length > 0 && (
                    <div className="mt-1.5 flex flex-col gap-1">
                      {warnings.map((w, idx) => (
                        <p key={idx} className="inline-flex items-center gap-1 text-[13px] font-medium text-[#ab6206]">
                          <AlertTriangle size={12} className="shrink-0" />
                          {w}
                        </p>
                      ))}
                    </div>
                  )}
                </div>

                <div className="tools shrink-0">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => onApprove(card.id)}
                    className="btn primary btn-sm"
                  >
                    <Check size={14} />
                    {isBusy ? "Working..." : APPROVE_LABEL[card.type]}
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => onDismiss(card.id)}
                    className="btn btn-sm"
                    aria-label="Dismiss"
                  >
                    <X size={14} />
                    Dismiss
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {hiddenProposals > 0 && (
        <button type="button" className="link self-start py-2 text-[13px] font-semibold" onClick={() => setShowAll(true)}>
          Show {hiddenProposals} more
        </button>
      )}

      {lowStock.length > 0 && (
        <div className="flex flex-col">
          <div className="between gap-2">
            <span className="flex items-center gap-2">
              <span className="status Payment">Low stock</span>
              <small className="text-[13px] text-[#697184]">
                {lowStock.length} {lowStock.length === 1 ? "product" : "products"}
              </small>
            </span>
            <button
              type="button"
              disabled={pending}
              onClick={onClearLowStock}
              className="link min-h-11 px-1 text-[13px] font-semibold"
            >
              {pending && busyId === "lowstock" ? "Clearing..." : "Clear all"}
            </button>
          </div>
          <ul className="divide-y divide-[#e5e7ee] border-y border-[#e5e7ee]">
            {lowStock.slice(0, VISIBLE_LOW_STOCK).map((card) => {
              const { name, available } = lowStockParts(card);
              const productId = typeof card.payload.productId === "string" ? card.payload.productId : null;
              return (
                <li key={card.id} className="flex items-center gap-2">
                  {productId ? (
                    <Link href={`/catalogue/${productId}`} className="min-w-0 flex-1 truncate py-2.5 text-[14px] text-[#141927]">
                      {name}
                    </Link>
                  ) : (
                    <span className="min-w-0 flex-1 truncate py-2.5 text-[14px] text-[#141927]">{name}</span>
                  )}
                  {available !== null && (
                    <span className="font-tabular shrink-0 text-[13px] font-semibold text-[#ab6206]">
                      {available} left
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => onClearOne(card.id)}
                    aria-label={`Clear ${name}`}
                    className="grid h-11 w-11 shrink-0 place-items-center text-[#697184]"
                  >
                    <X size={16} />
                  </button>
                </li>
              );
            })}
          </ul>
          {lowStock.length > VISIBLE_LOW_STOCK && (
            <Link href="/catalogue?status=low" className="link self-start py-2 text-[13px] font-semibold">
              See all {lowStock.length} in catalogue
            </Link>
          )}
        </div>
      )}
    </section>
  );

  if (!compact) return desk;
  // Inside a chat: a one-line summary that opens the desk, so the messages stay in view.
  if (cards.length === 0) return null;
  return (
    <details className="chatDesk">
      <summary>
        <ClipboardCheck size={16} />
        AI suggestions <em>{cards.length}</em>
      </summary>
      {desk}
    </details>
  );
}
