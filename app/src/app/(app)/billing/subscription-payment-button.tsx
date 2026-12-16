"use client";

import { useActionState, useState } from "react";
import type { Plan } from "@prisma/client";
import { getSubscriptionPaymentLinkAction, type SubscriptionLinkState } from "./actions";
import { PLAN_LIMITS } from "@/lib/plans";
import { formatMoney } from "@/lib/format";
import { ArrowUpRight } from "lucide-react";

/** Starts a Paystack payment for one period of the selected plan and shows the hosted page link. */
export function SubscriptionPaymentButton({ currentPlan }: { currentPlan: Plan }) {
  const [plan, setPlan] = useState<Plan>(currentPlan);
  const [state, formAction, pending] = useActionState<SubscriptionLinkState, FormData>(
    async () => getSubscriptionPaymentLinkAction(plan),
    { error: null }
  );

  return (
    <form action={formAction} style={{ marginTop: 20 }}>
      <div className="tools" style={{ marginTop: 0 }}>
        <label htmlFor="plan-select" style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 13, color: "var(--muted)", whiteSpace: "nowrap" }}>Pay for</span>
          <select
            id="plan-select"
            value={plan}
            onChange={(e) => setPlan(e.target.value as Plan)}
            style={{ width: "auto" }}
          >
            {(Object.keys(PLAN_LIMITS) as Plan[]).map((p) => (
              <option key={p} value={p}>
                {PLAN_LIMITS[p].label} ({formatMoney(PLAN_LIMITS[p].monthlyFeeCents)}/mo)
              </option>
            ))}
          </select>
        </label>
        <button type="submit" disabled={pending} className="btn primary">
          {pending ? "Starting..." : "Get Paystack link"}
        </button>
      </div>
      {state.error && (
        <p className="owed" role="alert" style={{ marginTop: 10, fontSize: 13 }}>
          {state.error}
        </p>
      )}
      {state.authorizationUrl && (
        <div className="seatInfo" style={{ marginTop: 14 }}>
          <small>Pay this to activate or renew. It covers one 30-day period:</small>
          <a
            href={state.authorizationUrl}
            target="_blank"
            rel="noreferrer"
            className="link"
            style={{ wordBreak: "break-all" }}
          >
            {state.authorizationUrl}
            <ArrowUpRight size={15} />
          </a>
        </div>
      )}
    </form>
  );
}
