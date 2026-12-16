"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSubmitAction } from "@/lib/use-submit-action";
import { mergeCustomersAction, type FormState } from "../../actions";

export function CompareWithSelect({
  customerId,
  selectedId,
  options,
}: {
  customerId: string;
  selectedId: string;
  options: { id: string; label: string }[];
}) {
  const router = useRouter();
  return (
    <label className="fieldLabel">
      Compare with
      <select
        value={selectedId}
        onChange={(e) =>
          router.push(`/customers/${customerId}/merge?with=${e.target.value}`)
        }
      >
        {options.map((opt) => (
          <option key={opt.id} value={opt.id}>
            {opt.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function MergeForm({
  cancelHref,
  sourceId,
  targetId,
  sourceLabel,
  targetLabel,
}: {
  cancelHref: string;
  sourceId: string;
  targetId: string;
  sourceLabel: string;
  targetLabel: string;
}) {
  const [sure, setSure] = useState(false);
  const { state, pending, formProps } = useSubmitAction(
    mergeCustomersAction.bind(null, sourceId, targetId),
    { error: null } as FormState
  );
  return (
    <form
      {...formProps}
      onSubmit={(e) => {
        if (
          !window.confirm(
            `Merge ${sourceLabel} into ${targetLabel}? You can undo this afterwards.`
          )
        ) {
          e.preventDefault();
          return;
        }
        formProps.onSubmit(e);
      }}
    >
      <label htmlFor="note" className="fieldLabel">
        Why these are the same person (kept in the history)
        <input
          id="note"
          name="note"
          placeholder="e.g. confirmed by phone, two lines"
        />
      </label>
      <label className="verifyBuyer">
        <input
          type="checkbox"
          checked={sure}
          onChange={(e) => setSure(e.target.checked)}
        />
        I&apos;ve confirmed these records belong to the same buyer.
      </label>
      {state.error && (
        <p role="alert" className="owed">
          {state.error}
        </p>
      )}
      <div className="tools" style={{ marginTop: 6 }}>
        <Link href={cancelHref} className="btn">
          Cancel
        </Link>
        <button
          type="submit"
          disabled={!sure || pending}
          className="btn primary"
        >
          {pending ? "Merging..." : "Merge profiles"}
        </button>
      </div>
    </form>
  );
}
