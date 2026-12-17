"use client";

import { useActionState, type ReactNode } from "react";
import {
  confirmOrderAction,
  markPaidAction,
  markFulfilledAction,
  cancelOrderAction,
  type FormState,
} from "../actions";
import { listInWords } from "@/lib/format";
import { MoreHorizontal } from "lucide-react";
import { PaymentLinkButton } from "./payment-link-button";

function ActionButton({
  action,
  label,
  pendingLabel,
  variant = "primary",
  confirmMessage,
}: {
  action: (prevState: FormState) => Promise<FormState>;
  label: string;
  pendingLabel: string;
  /** "menu" is a plain row inside the More menu; "menuDanger" the same in red. */
  variant?: "primary" | "menu" | "menuDanger";
  /** Ask "are you sure?" before running: for actions that move money or can't be undone. */
  confirmMessage?: string;
}) {
  const [state, formAction, pending] = useActionState(action, { error: null });

  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (confirmMessage && !window.confirm(confirmMessage)) e.preventDefault();
      }}
      className={variant === "primary" ? "orderPrimary" : "orderMenuItem"}
    >
      <button
        type="submit"
        disabled={pending}
        className={variant === "primary" ? "btn btn-primary" : variant === "menuDanger" ? "danger" : ""}
      >
        {pending ? pendingLabel : label}
      </button>
      {state.error && (
        <p role="alert" className="text-sm text-status-attention-fg">
          {state.error}
        </p>
      )}
    </form>
  );
}

/** Secondary actions (invoice, cancel) behind one "More" button so the main action stands alone. */
function More({ children }: { children: ReactNode }) {
  return (
    <details className="orderMore">
      <summary className="btn">
        <MoreHorizontal size={16} />
        More
      </summary>
      <div className="orderMoreMenu">{children}</div>
    </details>
  );
}

export function OrderActions({
  orderId,
  status,
  isOwner,
  duplicateOf,
  extra,
}: {
  orderId: string;
  status: string;
  isOwner: boolean;
  /** References of orders this one looks like a repeat of. */
  duplicateOf: string[];
  /** Goes first in the More menu (the invoice button). */
  extra?: ReactNode;
}) {
  const cancel = (
    <ActionButton
      action={cancelOrderAction.bind(null, orderId)}
      label="Cancel order"
      pendingLabel="Cancelling…"
      variant="menuDanger"
      confirmMessage="Cancel this order?"
    />
  );

  if (status === "DRAFT") {
    const repeat = duplicateOf.length > 0;
    return (
      <div className="orderActs">
        <ActionButton
          action={confirmOrderAction.bind(null, orderId, repeat)}
          label={repeat ? "Confirm anyway" : "Confirm order"}
          pendingLabel="Confirming…"
          confirmMessage={repeat ? `This looks like a repeat of ${listInWords(duplicateOf)}. Confirm it anyway?` : undefined}
        />
        <More>
          {extra}
          {cancel}
        </More>
      </div>
    );
  }

  if (status === "CONFIRMED") {
    return (
      <div className="orderActs">
        <ActionButton action={markPaidAction.bind(null, orderId)} label="Mark as paid" pendingLabel="Saving…" />
        <More>
          <PaymentLinkButton orderId={orderId} />
          {extra}
          {cancel}
        </More>
      </div>
    );
  }

  if (status === "PAID") {
    return (
      <div className="orderActs">
        <ActionButton
          action={markFulfilledAction.bind(null, orderId)}
          label="Ship everything"
          pendingLabel="Saving…"
        />
        <More>
          {extra}
          {isOwner ? (
            <ActionButton
              action={cancelOrderAction.bind(null, orderId)}
              label="Cancel and refund"
              pendingLabel="Cancelling…"
              variant="menuDanger"
              confirmMessage="Cancel this paid order? The full amount becomes a refund."
            />
          ) : (
            <p className="orderMenuNote">Only an owner can cancel a paid order.</p>
          )}
        </More>
      </div>
    );
  }

  if (status === "PARTIALLY_FULFILLED") {
    return (
      <div className="orderActs">
        <ActionButton
          action={markFulfilledAction.bind(null, orderId)}
          label="Ship the rest"
          pendingLabel="Saving…"
        />
        {extra && <More>{extra}</More>}
      </div>
    );
  }

  return extra ?? null;
}
