type Tone = "neutral" | "progress" | "success" | "attention" | "return";

const TONE_CLASSES: Record<Tone, string> = {
  neutral: "Neutral bg-[#eaecf1] text-[#485064]",
  progress: "Waiting bg-[#eef1ff] text-[#3656d9]",
  success: "bg-[#e3f7ed] text-[#068151]",
  attention: "Payment bg-[#fff3df] text-[#ab6206]",
  return: "Return bg-[#faedff] text-[#9445bb]",
};

const CONVERSATION_STATUS: Record<string, { label: string; tone: Tone }> = {
  NEW: { label: "New", tone: "neutral" },
  AI_HANDLING: { label: "AI handling", tone: "progress" },
  AWAITING_STAFF: { label: "Awaiting staff", tone: "attention" },
  RESOLVED: { label: "Resolved", tone: "success" },
};

const ORDER_STATUS: Record<string, { label: string; tone: Tone }> = {
  DRAFT: { label: "Draft", tone: "neutral" },
  CONFIRMED: { label: "Confirmed", tone: "progress" },
  PAID: { label: "Paid", tone: "success" },
  PARTIALLY_FULFILLED: { label: "Partly shipped", tone: "progress" },
  FULFILLED: { label: "Fulfilled", tone: "success" },
  CANCELLED: { label: "Cancelled", tone: "attention" },
};

const RETURN_STATUS: Record<string, { label: string; tone: Tone }> = {
  REQUESTED: { label: "Awaiting decision", tone: "attention" },
  APPROVED: { label: "Approved", tone: "progress" },
  REJECTED: { label: "Rejected", tone: "neutral" },
  RECEIVED: { label: "Goods received", tone: "return" },
};

const REFUND_STATUS: Record<string, { label: string; tone: Tone }> = {
  NONE: { label: "No refund due", tone: "neutral" },
  PENDING: { label: "Refund to pay", tone: "attention" },
  REFUNDED: { label: "Refunded", tone: "success" },
};

const SUBSCRIPTION_STATUS: Record<string, { label: string; tone: Tone }> = {
  TRIALING: { label: "Trialing", tone: "progress" },
  ACTIVE: { label: "Active", tone: "success" },
  PAST_DUE: { label: "Past due", tone: "attention" },
  CANCELED: { label: "Canceled", tone: "neutral" },
};

const SEVERITY: Record<string, { label: string; tone: Tone }> = {
  critical: { label: "Critical", tone: "attention" },
  warning: { label: "Warning", tone: "progress" },
  info: { label: "Info", tone: "neutral" },
};

export function SeverityBadge({ severity }: { severity: string }) {
  const entry = SEVERITY[severity] ?? { label: severity, tone: "neutral" as Tone };
  return <Badge {...entry} />;
}

function Badge({ label, tone }: { label: string; tone: Tone }) {
  return (
    <span
      className={`status inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-[9px] py-[5px] text-[12px] font-[550] ${TONE_CLASSES[tone]}`}
    >
      <i aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

export function ConversationStatusBadge({ status }: { status: string }) {
  const entry = CONVERSATION_STATUS[status] ?? { label: status, tone: "neutral" as Tone };
  return <Badge {...entry} />;
}

export function OrderStatusBadge({ status }: { status: string }) {
  const entry = ORDER_STATUS[status] ?? { label: status, tone: "neutral" as Tone };
  return <Badge {...entry} />;
}

export function ReturnStatusBadge({ status }: { status: string }) {
  const entry = RETURN_STATUS[status] ?? { label: status, tone: "neutral" as Tone };
  return <Badge {...entry} />;
}

export function RefundStatusBadge({ status }: { status: string }) {
  const entry = REFUND_STATUS[status] ?? { label: status, tone: "neutral" as Tone };
  return <Badge {...entry} />;
}

export function SubscriptionStatusBadge({ status }: { status: string }) {
  const entry = SUBSCRIPTION_STATUS[status] ?? { label: status, tone: "neutral" as Tone };
  return <Badge {...entry} />;
}
