"use client";

import { useState } from "react";
import { useSubmitAction } from "@/lib/use-submit-action";
import { recordStockMovementAction } from "../actions";

const REASON_OPTIONS = [
  { value: "PURCHASE_RECEIVED", label: "Purchase received", direction: "in" },
  { value: "RETURN", label: "Customer return", direction: "in" },
  { value: "DAMAGE", label: "Set aside as damaged", direction: "out" },
  { value: "DAMAGE_WRITTEN_OFF", label: "Write off damaged stock", direction: "out" },
  { value: "MANUAL_ADJUSTMENT", label: "Manual adjustment (count correction)", direction: "either" },
] as const;

export function StockMovementForm({
  productId,
  available = 0,
}: {
  productId: string;
  available?: number;
}) {
  const { state, pending, formProps } = useSubmitAction(
    recordStockMovementAction.bind(null, productId),
    { error: null },
    { resetOnSuccess: true },
  );

  const [reason, setReason] = useState<string>(REASON_OPTIONS[0].value);
  const [manualDir, setManualDir] = useState<"in" | "out">("in");
  const [qty, setQty] = useState("");

  const fixedDirection = REASON_OPTIONS.find((r) => r.value === reason)?.direction;
  const effectiveDir = fixedDirection === "either" ? manualDir : fixedDirection;
  const parsedQty = Number(qty);
  const delta = Number.isFinite(parsedQty) && parsedQty > 0 ? (effectiveDir === "out" ? -parsedQty : parsedQty) : 0;
  const after = available + delta;

  return (
    <form {...formProps} className="productEditor">
      <div className="skuFields">
        <label>
          Adjustment
          <select
            id="reason"
            name="reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          >
            {REASON_OPTIONS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </label>

        {fixedDirection === "either" ? (
          <label>
            Direction
            <select
              id="direction"
              name="direction"
              value={manualDir}
              onChange={(e) => setManualDir(e.target.value === "out" ? "out" : "in")}
            >
              <option value="in">Add to stock</option>
              <option value="out">Remove from stock</option>
            </select>
          </label>
        ) : (
          <label>
            Direction
            <input
              type="text"
              disabled
              value={fixedDirection === "in" ? "Adds to available stock" : "Removes from available stock"}
            />
          </label>
        )}

        <label>
          Quantity
          <input
            id="quantity"
            name="quantity"
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            required
            value={qty}
            onChange={(e) => setQty(e.target.value)}
          />
        </label>

        <label>
          Note (optional)
          <input
            id="note"
            name="note"
            type="text"
            placeholder="e.g. supplier invoice #, reason"
          />
        </label>
      </div>

      <div className="between text-sm">
        <span className="text-text-muted">Available</span>
        <b className="font-tabular text-ink">
          {available} → {qty ? after : available}
        </b>
      </div>

      {state.error && <p role="alert">{state.error}</p>}

      <button type="submit" disabled={pending} className="btn primary">
        {pending ? "Applying..." : "Apply adjustment"}
      </button>
    </form>
  );
}
