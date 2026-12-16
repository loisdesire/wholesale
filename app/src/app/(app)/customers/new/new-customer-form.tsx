"use client";

import Link from "next/link";
import { useSubmitAction } from "@/lib/use-submit-action";
import { createCustomerAction, type FormState } from "../actions";

export function NewCustomerForm() {
  const { state, pending, formProps } = useSubmitAction(
    createCustomerAction,
    { error: null } as FormState
  );
  return (
    <form
      {...formProps}
      className="card padded crmFormCard"
      style={{ maxWidth: 640 }}
    >
      <div className="formGrid2">
        <label htmlFor="name" className="fieldLabel">
          Name
          <input id="name" name="name" type="text" />
        </label>
        <label htmlFor="phone" className="fieldLabel">
          Phone
          <input
            id="phone"
            name="phone"
            type="text"
            required
            placeholder="0803 123 4567"
          />
        </label>
      </div>
      <label htmlFor="email" className="fieldLabel">
        Email (optional)
        <input id="email" name="email" type="email" />
      </label>
      <label htmlFor="notes" className="fieldLabel">
        Notes (optional)
        <textarea id="notes" name="notes" rows={3} />
      </label>
      {state.error && (
        <p role="alert" className="owed">
          {state.error}{" "}
          {state.existingId && (
            <Link href={`/customers/${state.existingId}`} className="link">
              Open their record
            </Link>
          )}
        </p>
      )}
      <div className="tools" style={{ marginTop: 6 }}>
        <Link href="/customers" className="btn">
          Cancel
        </Link>
        <button type="submit" disabled={pending} className="btn primary">
          {pending ? "Saving..." : "Save customer"}
        </button>
      </div>
    </form>
  );
}
