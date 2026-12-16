"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { AlertTriangle, Check, Sparkles, X } from "lucide-react";
import type { ActionCardRecord } from "@/lib/agents/action-cards";
import { approveAgentCardAction, dismissAgentCardAction, runDeskBriefAction } from "@/app/(app)/agent-actions";

const TYPE_BADGE: Record<ActionCardRecord["type"], { label: string; cls: string }> = {
  VERIFY_RECEIPT: { label: "Receipt Check", cls: "bg-status-progress-bg text-status-progress-fg" },
  PAYMENT_REMINDER: { label: "Payment Nudge", cls: "bg-accent-soft text-accent" },
  CONFIRM_DRAFT_ORDER: { label: "Draft Order", cls: "bg-accent-soft text-accent" },
  CATALOGUE_INGEST: { label: "Catalogue Batch", cls: "bg-status-done-bg text-status-done-fg" },
  LOW_STOCK_ALERT: { label: "Low Stock", cls: "bg-status-attention-bg text-status-attention-fg" },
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
      setFeedback(`${res.briefText}${res.cardsCreated > 0 ? ` (${res.cardsCreated} new action card${res.cardsCreated === 1 ? "" : "s"})` : ""}`);
    });
  };

  return (
    <section
      className={
        compact
          ? "border-b border-line bg-accent-soft/35 px-4 py-3 sm:px-5"
          : "card flex flex-col gap-3 p-5"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles size={15} className="text-accent" />
          <h2 className="text-sm font-semibold text-ink">
            AI Agent Desk {cards.length > 0 ? `(${cards.length} pending)` : ""}
          </h2>
        </div>

        {showBriefTrigger && (
          <button
            type="button"
            disabled={pending}
            onClick={onRunBrief}
            className="btn btn-secondary btn-sm"
          >
            <Sparkles size={13} />
            {pending && !busyId ? "Scanning..." : "Run AI Desk Check"}
          </button>
        )}
      </div>

      {feedback && (
        <p className="rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-ink">
          {feedback}
        </p>
      )}

      {cards.length === 0 ? (
        <p className="text-xs text-text-muted">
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
                className="flex flex-col justify-between gap-3 rounded-xl border border-line bg-surface p-3.5 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}>
                      {badge.label}
                    </span>
                    <p className="text-sm font-semibold text-ink">{card.title}</p>
                  </div>
                  <p className="mt-1 text-xs text-text-muted">{card.summary}</p>
                  {warnings.length > 0 && (
                    <div className="mt-1.5 flex flex-col gap-1">
                      {warnings.map((w, idx) => (
                        <p key={idx} className="inline-flex items-center gap-1 text-xs font-medium text-status-attention-fg">
                          <AlertTriangle size={12} className="shrink-0" />
                          {w}
                        </p>
                      ))}
                    </div>
                  )}
                  <div className="mt-1.5 flex flex-wrap gap-3 text-[11px]">
                    {card.orderId && (
                      <Link href={`/orders/${card.orderId}`} className="font-medium text-accent hover:underline">
                        View order
                      </Link>
                    )}
                    {card.conversationId && !compact && (
                      <Link href={`/inbox/${card.conversationId}`} className="font-medium text-accent hover:underline">
                        Open chat
                      </Link>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => onApprove(card.id)}
                    className="btn btn-primary btn-sm"
                  >
                    <Check size={13} />
                    {isBusy ? "Working..." : APPROVE_LABEL[card.type]}
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => onDismiss(card.id)}
                    className="btn btn-secondary btn-sm"
                    aria-label="Dismiss action card"
                  >
                    <X size={13} />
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
