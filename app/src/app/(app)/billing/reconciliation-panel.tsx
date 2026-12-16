"use client";

import { useActionState } from "react";
import { runReconciliationAction, type ReconciliationState } from "./actions";
import { formatMoney } from "@/lib/format";

/** Runs a read-only comparison of Paystack's own records against what this app recorded. */
export function ReconciliationPanel() {
  const [state, formAction, pending] = useActionState<ReconciliationState, FormData>(
    async () => runReconciliationAction(),
    { error: null }
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <form action={formAction}>
        <div>
          <button type="submit" disabled={pending} className="btn">
            {pending ? "Checking against Paystack..." : "Compare charges (last 30 days)"}
          </button>
        </div>
      </form>
      {state.error && (
        <p className="owed" role="alert">
          {state.error}
        </p>
      )}
      {state.result && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <p>
            Checked {state.result.paystackTransactionsChecked} successful Paystack transaction
            {state.result.paystackTransactionsChecked === 1 ? "" : "s"} from the last {state.result.sinceDays} days
            across the platform, {state.result.matchingThisOrganization} of which belong to this organization. This
            check is read-only.
          </p>
          {state.result.discrepancies.length === 0 ? (
            <p className="empty">
              No discrepancies. Everything Paystack says it charged matches what is recorded here.
            </p>
          ) : (
            <div>
              {state.result.discrepancies.map((d) => (
                <div className="paymentLine" key={d.reference}>
                  <span>
                    <b>{d.reference}</b>
                    <small>
                      {d.kind === "MISSING_LOCALLY"
                        ? d.note
                        : "Paystack and our own record disagree on the amount."}
                    </small>
                  </span>
                  <span>
                    Paystack:{" "}
                    {formatMoney(d.kind === "MISSING_LOCALLY" ? d.amountCents : d.paystackAmountCents)}
                  </span>
                  <b>
                    {d.kind === "MISSING_LOCALLY"
                      ? "Nothing recorded"
                      : formatMoney(d.recordedAmountCents)}
                  </b>
                  <span className="owed">
                    {d.kind === "MISSING_LOCALLY" ? "Missing record" : "Amount mismatch"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
