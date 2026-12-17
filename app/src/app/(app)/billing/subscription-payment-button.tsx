"use client";

import { useActionState } from "react";
import type { Plan } from "@prisma/client";
import { getSubscriptionPaymentLinkAction, type SubscriptionLinkState } from "./actions";
import { ArrowUpRight } from "lucide-react";

/** Starts a Paystack payment for one 30-day period of this plan and shows the hosted page link. */
export function SubscriptionPaymentButton({
  plan,
  label,
  primary = false,
}: {
  plan: Plan;
  label: string;
  primary?: boolean;
}) {
  const [state, formAction, pending] = useActionState<SubscriptionLinkState, FormData>(
    async () => getSubscriptionPaymentLinkAction(plan),
    { error: null }
  );

  return (
    <form action={formAction} className="planPay">
      <button type="submit" disabled={pending} className={primary ? "btn primary" : "btn"}>
        {pending ? "Starting..." : label}
      </button>
      {state.error && (
        <p className="owed" role="alert">
          {state.error}
        </p>
      )}
      {state.authorizationUrl && (
        <a href={state.authorizationUrl} target="_blank" rel="noreferrer" className="link">
          Open the Paystack payment page
          <ArrowUpRight size={15} />
        </a>
      )}
    </form>
  );
}
