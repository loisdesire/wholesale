"use client";


import { useSubmitAction } from "@/lib/use-submit-action";
import { updateItemQuantityAction, updateOrderDetailsAction, type FormState } from "../actions";

const inputClass =
  "input";

/** Inline "change quantity" on a draft order line. The server re-prices the line. */
export function QuantityForm({
  orderId,
  orderItemId,
  quantity,
  moq,
}: {
  orderId: string;
  orderItemId: string;
  quantity: number;
  moq: number;
}) {
  const { state, pending, formProps } = useSubmitAction(
    updateItemQuantityAction.bind(null, orderId, orderItemId),
    { error: null } as FormState
  );
  // Inline display: .orderUI forms are one-column grids, which stacked Update under the input.
  return (
    <form {...formProps} className="flex items-center justify-end gap-2" style={{ display: "flex" }}>
      <input
        name="quantity"
        type="number"
        min={moq}
        step={1}
        defaultValue={quantity}
        key={quantity}
        aria-label="Quantity"
        className={`${inputClass} min-h-11 w-20 md:min-h-9 px-2 py-1 text-right font-tabular`}
        style={{ width: "5.5rem" }} // .orderUI sets every input to 100% width
      />
      <button type="submit" disabled={pending} className="btn btn-secondary btn-sm min-h-11 md:min-h-9">
        {pending ? "Saving…" : "Update"}
      </button>
      {state.error && (
        <span role="alert" className="max-w-48 text-xs text-status-attention-fg">
          {state.error}
        </span>
      )}
    </form>
  );
}

export function OrderDetailsForm({
  orderId,
  notes,
  deliveryAddress,
  dueAt,
  addressOptions,
  editable,
}: {
  orderId: string;
  notes: string | null;
  deliveryAddress: string | null;
  dueAt: Date | null;
  addressOptions: { id: string; label: string | null; text: string }[];
  editable: boolean;
}) {
  const { state, pending, formProps } = useSubmitAction(
    updateOrderDetailsAction.bind(null, orderId),
    { error: null } as FormState
  );

  if (!editable) {
    return (
      <dl className="grid gap-4 text-sm">
        <div>
          <dt className="text-xs text-text-muted">Delivery address</dt>
          <dd className="mt-1 whitespace-pre-wrap text-ink">{deliveryAddress ?? "Not set"}</dd>
        </div>
        <div>
          <dt className="text-xs text-text-muted">Notes</dt>
          <dd className="mt-1 whitespace-pre-wrap text-ink">{notes ?? "None"}</dd>
        </div>
        <div>
          <dt className="text-xs text-text-muted">Due</dt>
          <dd className="mt-1 text-ink">{dueAt ? dueAt.toLocaleDateString("en", { dateStyle: "medium" }) : "Not set"}</dd>
        </div>
      </dl>
    );
  }

  return (
    <form {...formProps} className="flex flex-col gap-4">
      <div className="grid gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="deliveryAddress" className="field-label">
            Delivery address
          </label>
          <textarea
            id="deliveryAddress"
            name="deliveryAddress"
            rows={2}
            defaultValue={deliveryAddress ?? ""}
            className={inputClass}
          />
          {addressOptions.length > 0 && (
            <p className="text-xs text-text-muted">
              Saved for this customer:{" "}
              {addressOptions.map((a) => a.label ?? a.text.slice(0, 30)).join(" · ")}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="notes" className="field-label">
            Notes
          </label>
          <textarea id="notes" name="notes" rows={2} defaultValue={notes ?? ""} className={inputClass} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="dueAt" className="field-label">
            Due date
          </label>
          <input
            id="dueAt"
            name="dueAt"
            type="date"
            defaultValue={dueAt ? dueAt.toISOString().slice(0, 10) : ""}
            className={inputClass}
          />
        </div>
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-status-attention-fg">
          {state.error}
        </p>
      )}
      <div>
        <button
          type="submit"
          disabled={pending}
          className="btn btn-secondary"
        >
          {pending ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}
