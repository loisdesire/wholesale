"use client";

import { useSubmitAction } from "@/lib/use-submit-action";
import { updateCustomerMessagesAction, type FormState } from "./actions";

/** Owner settings for what customers are sent: payment details, shipping messages and AI replies. */
export function CustomerMessagesForm({
  notifyOnShip,
  aiAutoReply,
  paymentInstructions,
}: {
  notifyOnShip: boolean;
  aiAutoReply: boolean;
  paymentInstructions: string;
}) {
  const { state, pending, formProps } = useSubmitAction(updateCustomerMessagesAction, { error: null } as FormState, {
    resetOnSuccess: false,
  });

  return (
    <form {...formProps}>
      <label className="prefCheckRow">
        <input type="checkbox" name="notifyOnShip" defaultChecked={notifyOnShip} />
        <span>
          <strong>Message the customer when an order ships</strong>
          <small>
            Sent in their existing WhatsApp or Telegram chat, with a link to follow the order. If it can&apos;t be sent,
            the shipment still goes through and you can copy the link from the order page.
          </small>
        </span>
      </label>

      <label className="prefCheckRow">
        <input type="checkbox" name="aiAutoReply" defaultChecked={aiAutoReply} />
        <span>
          <strong>Let the AI reply to new customer messages straight away</strong>
          <small>
            Applies to WhatsApp and Telegram. It answers from your catalogue and can only draft orders, never confirm
            them. Turn it off to check every reply first: press &quot;Draft a reply&quot; on a chat, edit it if
            needed, then send.
          </small>
        </span>
      </label>

      <label>
        Payment details
        <textarea
          name="paymentInstructions"
          defaultValue={paymentInstructions}
          rows={3}
          maxLength={500}
          placeholder={"Bank name\nAccount number\nAccount name"}
        />
        <small>Sent to the customer as soon as you confirm their order.</small>
      </label>

      <div className="tools">
        <button type="submit" disabled={pending} className="btn primary">
          {pending ? "Saving..." : "Save changes"}
        </button>
        {state.error && <span role="alert">{state.error}</span>}
        {state.saved && !state.error && <span className="prefSaved">Saved.</span>}
      </div>
    </form>
  );
}
