"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { AlertTriangle, Check, Sparkles, X } from "lucide-react";
import type { ActionCardRecord } from "@/lib/agents/action-cards";
import { approveAgentCardAction, dismissAgentCardAction, runDeskBriefAction } from "@/app/(app)/agent-actions";

const TYPE_BADGE: Record<ActionCardRecord["type"], { label: string; cls: string }> = {
  VERIFY_RECEIPT: { label: "Receipt Check", cls: "Waiting" },
  PAYMENT_REMINDER: { label: "Payment Nudge", cls: "Payment" },
  CONFIRM_DRAFT_ORDER: { label: "Draft Order", cls: "Waiting" },
  CATALOGUE_INGEST: { label: "Catalogue Batch", cls: "" },
  LOW_STOCK_ALERT: { label: "Low Stock", cls: "Payment" },
};

const APPROVE_LABEL: Record<ActionCardRecord["type"], string> = {
  VERIFY_RECEIPT: "Approve & Mark Paid",
  PAYMENT_REMINDER: "Send Reminder",
  CONFIRM_DRAFT_ORDER: "Confirm Order",
  CATALOGUE_INGEST: "Publish to Catalogue",
  LOW_STOCK_ALERT: "Acknowledge",
};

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

  if (cards.length === 0 && !showBriefTrigger) return null;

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

  const onRunBrief = () => {
    setFeedback(null);
    startTransition(async () => {
      const res = await runDeskBriefAction();
      setFeedback(
        `${res.briefText}${res.cardsCreated > 0 ? ` (${res.cardsCreated} new action card${res.cardsCreated === 1 ? "" : "s"})` : ""}`,
      );
    });
  };

  return (
    <section
      className={
        compact
          ? "border-b border-[#e5e7ee] bg-[#edf0ff]/45 px-4 py-3 sm:px-5"
          : "card padded flex flex-col gap-3"
      }
      style={compact ? undefined : { marginBottom: 23 }}
    >
      <div className="between" style={{ flexWrap: "wrap" }}>
        <h2>
          <Sparkles size={18} style={{ color: "var(--blue)" }} />
          AI agent desk {cards.length > 0 && <em>{cards.length} pending</em>}
        </h2>

        {showBriefTrigger && (
          <button
            type="button"
            disabled={pending}
            onClick={onRunBrief}
            className="btn btn-sm"
          >
            <Sparkles size={14} />
            {pending && !busyId ? "Scanning..." : "Run AI Desk Check"}
          </button>
        )}
      </div>

      {feedback && (
        <p className="rounded-[9px] border border-[#e5e7ee] bg-[#f7f8fa] px-3 py-2 text-[13px] font-medium text-[#141927]">
          {feedback}
        </p>
      )}

      {cards.length === 0 ? (
        <p className="text-[13px]">
          No pending agent proposals. Click &ldquo;Run AI Desk Check&rdquo; to scan unpaid orders, stale drafts, and low stock.
        </p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {cards.map((card) => {
            const badge = TYPE_BADGE[card.type];
            const warnings = Array.isArray(card.payload.warnings)
              ? (card.payload.warnings as string[])
              : [];
            const isBusy = pending && busyId === card.id;
            return (
              <li
                key={card.id}
                className="flex flex-col justify-between gap-3 rounded-[11px] border border-[#e5e7ee] bg-white p-3.5 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`status ${badge.cls}`}>
                      <i aria-hidden="true" />
                      {badge.label}
                    </span>
                    <strong className="text-[14px] text-[#141927]">{card.title}</strong>
                  </div>
                  <p className="mt-1 text-[13px]">{card.summary}</p>
                  {warnings.length > 0 && (
                    <div className="mt-1.5 flex flex-col gap-1">
                      {warnings.map((w, idx) => (
                        <p key={idx} className="inline-flex items-center gap-1 text-[12px] font-medium text-[#ab6206]">
                          <AlertTriangle size={12} className="shrink-0" />
                          {w}
                        </p>
                      ))}
                    </div>
                  )}
                  <div className="mt-2 flex flex-wrap gap-3 text-[12px]">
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
                  </div>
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
                    aria-label="Dismiss action card"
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
    </section>
  );
}
