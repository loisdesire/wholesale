"use client";

import { useActionState } from "react";
import { useSubmitAction } from "@/lib/use-submit-action";
import { extendTrialAction, markSubscriptionActiveAction, type FormState } from "./actions";
import type { SubscriptionStatus } from "@prisma/client";

/**
 * The only two edits a platform admin can make (see platform-admin.ts). Everything
 * else about an organization stays read-only here by design.
 */
export function AdminRowActions({ organizationId, status }: { organizationId: string; status: SubscriptionStatus }) {
  if (status === "TRIALING") return <ExtendTrialForm organizationId={organizationId} />;
  if (status === "PAST_DUE") return <MarkActiveButton organizationId={organizationId} />;
  return <small style={{ textAlign: "right" }}>No action</small>;
}

function ExtendTrialForm({ organizationId }: { organizationId: string }) {
  const { state, pending, formProps } = useSubmitAction(
    extendTrialAction.bind(null, organizationId),
    { error: null } as FormState,
    { resetOnSuccess: false }
  );

  return (
    <form {...formProps} style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-end" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <input
          type="number"
          name="days"
          min={1}
          max={90}
          defaultValue={7}
          style={{ width: 58, padding: "5px 8px", textAlign: "right", fontSize: 12 }}
        />
        <small>days</small>
        <button type="submit" disabled={pending} className="btn btn-sm">
          {pending ? "Extending..." : "Extend trial"}
        </button>
      </div>
      {state.error && (
        <small className="owed" role="alert">
          {state.error}
        </small>
      )}
      {state.saved && !state.error && (
        <small style={{ color: "#087a62", fontWeight: 580 }}>Extended.</small>
      )}
    </form>
  );
}

function MarkActiveButton({ organizationId }: { organizationId: string }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    async () => markSubscriptionActiveAction(organizationId),
    { error: null }
  );

  return (
    <form action={formAction} style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-end" }}>
      <button type="submit" disabled={pending} className="btn btn-sm">
        {pending ? "Updating..." : "Mark active"}
      </button>
      {state.error && (
        <small className="owed" role="alert">
          {state.error}
        </small>
      )}
    </form>
  );
}
