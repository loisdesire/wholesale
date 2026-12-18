"use client";


import { useSubmitAction } from "@/lib/use-submit-action";
import { addOrderItemAction } from "../actions";
import { ProductPickField, type FinderProduct } from "@/components/dispatch/orders/product-finder";

export function AddItemForm({ orderId, products }: { orderId: string; products: FinderProduct[] }) {
  const { state, pending, formProps } = useSubmitAction(addOrderItemAction.bind(null, orderId), {
    error: null,
  }, { resetOnSuccess: true });

  return (
    <form {...formProps} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-0 basis-full flex-col gap-1.5">
          <span className="field-label">Product</span>
          <ProductPickField name="productId" products={products} />
        </div>
        <div className="flex w-24 flex-col gap-1.5">
          <label htmlFor="quantity" className="field-label">
            Qty
          </label>
          <input
            id="quantity"
            name="quantity"
            type="number"
            min="1"
            step="1"
            defaultValue={1}
            className="input"
          />
        </div>
        <button
          type="submit"
          disabled={pending}
          className="btn btn-primary"
        >
          {pending ? "Adding…" : "Add"}
        </button>
      </div>
      {state.error && <p className="text-sm text-status-attention-fg">{state.error}</p>}
    </form>
  );
}
