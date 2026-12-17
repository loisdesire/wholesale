"use client";

import { useState } from "react";
import { Mail, NotebookPen, Pencil, Plus, X } from "lucide-react";
import { currencySymbol } from "@/lib/locale";
import { useSubmitAction } from "@/lib/use-submit-action";
import {
  addAddressAction,
  setPriceAction,
  updateCustomerAction,
  type FormState,
} from "../actions";

function Feedback({ error, done }: { error: string | null; done: boolean }) {
  if (error) {
    return (
      <p role="alert" className="owed">
        {error}
      </p>
    );
  }
  return done ? <small style={{ color: "#068151" }}>Saved.</small> : null;
}

export function EditCustomerForm({
  customerId,
  name,
  email,
  notes,
  onCancel,
}: {
  customerId: string;
  name: string | null;
  email: string | null;
  notes: string | null;
  onCancel?: () => void;
}) {
  const { state, pending, formProps } = useSubmitAction(
    updateCustomerAction.bind(null, customerId),
    { error: null } as FormState
  );
  return (
    <form {...formProps}>
      <label className="fieldLabel">
        Name
        <input name="name" defaultValue={name ?? ""} />
      </label>
      <label className="fieldLabel">
        Email
        <input name="email" type="email" defaultValue={email ?? ""} />
      </label>
      <label className="fieldLabel">
        Notes
        <textarea name="notes" rows={3} defaultValue={notes ?? ""} />
      </label>
      <div className="tools">
        <button type="submit" disabled={pending} className="btn primary btn-sm">
          {pending ? "Saving..." : "Save changes"}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="btn btn-sm">
            Cancel
          </button>
        )}
        <Feedback error={state.error} done={Boolean(state.saved) && !pending} />
      </div>
    </form>
  );
}

export function NotesTabForm({
  customerId,
  name,
  email,
  initialNotes,
}: {
  customerId: string;
  name: string | null;
  email: string | null;
  initialNotes: string | null;
}) {
  const [note, setNote] = useState(initialNotes ?? "");
  const { state, pending, formProps } = useSubmitAction(
    updateCustomerAction.bind(null, customerId),
    { error: null } as FormState
  );

  return (
    <>
      <form {...formProps}>
        <input type="hidden" name="name" value={name ?? ""} />
        <input type="hidden" name="email" value={email ?? ""} />
        <textarea
          aria-label="Internal note"
          name="notes"
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Write an internal note about this buyer..."
        />
        <div className="tools">
          <button type="submit" className="btn primary" disabled={pending}>
            {pending ? "Saving..." : "Save note"}
          </button>
          <Feedback error={state.error} done={Boolean(state.saved) && !pending} />
        </div>
      </form>
      {initialNotes && <p className="privateNote">{initialNotes}</p>}
    </>
  );
}

export function AddAddressForm({ customerId }: { customerId: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const { state, pending, formProps } = useSubmitAction(
    addAddressAction.bind(null, customerId),
    { error: null } as FormState,
    { resetOnSuccess: true }
  );
  if (!open) {
    return (
      <button type="button" className="link addAddressOpen" onClick={() => setOpen(true)}>
        <Plus />
        Add address
      </button>
    );
  }
  return (
    <form
      {...formProps}
      className="addAddressForm"
      onSubmit={(e) => {
        formProps.onSubmit(e);
        setText("");
      }}
    >
      <input
        name="label"
        placeholder="Label (e.g. Shop, optional)"
        aria-label="Address label"
      />
      <input
        name="text"
        required
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Add a delivery address"
        aria-label="New delivery address"
      />
      <div className="addAddressActions">
        <button type="submit" className="btn primary" disabled={pending || !text.trim()}>
          {pending ? "Saving..." : "Save address"}
        </button>
        <button type="button" className="btn" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
      {state.error && <Feedback error={state.error} done={false} />}
    </form>
  );
}

export function AgreedPriceForm({
  customerId,
  products,
}: {
  customerId: string;
  products: { id: string; label: string; priceNaira: number }[];
}) {
  const [selectedId, setSelectedId] = useState(products[0]?.id ?? "");
  const selected = products.find((p) => p.id === selectedId);
  const { state, pending, formProps } = useSubmitAction(
    setPriceAction.bind(null, customerId),
    { error: null } as FormState,
    { resetOnSuccess: true }
  );
  return (
    <form {...formProps}>
      <select
        name="productId"
        aria-label="Product"
        value={selectedId}
        onChange={(e) => setSelectedId(e.target.value)}
      >
        {products.length === 0 && (
          <option value="" disabled>
            No active products
          </option>
        )}
        {products.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>
      <input
        name="priceNaira"
        type="number"
        min="1"
        step="any"
        required
        placeholder={
          selected
            ? `Standard: ${currencySymbol()}${selected.priceNaira.toLocaleString("en")}`
            : `Agreed price ${currencySymbol()}`
        }
        aria-label="Agreed price"
      />
      <div className="tools">
        <button
          type="submit"
          disabled={pending || products.length === 0}
          className="btn primary"
        >
          {pending ? "Saving..." : "Save price"}
        </button>
        {state.error && <Feedback error={state.error} done={false} />}
      </div>
    </form>
  );
}

export function ContactCardDetails({
  customerId,
  name,
  email,
  notes,
}: {
  customerId: string;
  name: string | null;
  email: string | null;
  notes: string | null;
}) {
  const [editing, setEditing] = useState(false);

  return (
    <>
      <div className="between">
        <h2>Contact</h2>
        <button
          type="button"
          className="link"
          onClick={() => setEditing((v) => !v)}
        >
          {editing ? (
            <>
              <X />
              Close
            </>
          ) : (
            <>
              <Pencil />
              Edit
            </>
          )}
        </button>
      </div>
      {editing ? (
        <EditCustomerForm
          customerId={customerId}
          name={name}
          email={email}
          notes={notes}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          {email && (
            <p>
              <Mail />
              {email}
            </p>
          )}
          {notes && (
            <p>
              <NotebookPen />
              {notes}
            </p>
          )}
        </>
      )}
    </>
  );
}
