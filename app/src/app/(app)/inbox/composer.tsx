"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, Lock, Package, Paperclip, Send, ShoppingBag, X, PenLine, Zap } from "lucide-react";
import { formatMoney } from "@/lib/format";
import {
  discardDraftAction,
  draftReplyAction,
  sendDraftAction,
  sendReplyAction,
  type FormState,
  type SendDraftState,
} from "./actions";
import type { ReplyDraftView } from "./[id]/ai-assist-button";

export type ShareableProduct = {
  id: string;
  sku: string;
  name: string;
  priceCents: number;
};

const QUICK_REPLIES = [
  "Could you confirm the size and quantity?",
  "Please share your delivery address.",
  "Thanks! Your order is ready to ship.",
];

export function InboxComposer({
  conversationId,
  customerId,
  customerName,
  channelName,
  channelReady,
  aiReady,
  latestInboundId,
  draft,
  products,
}: {
  conversationId: string;
  customerId: string;
  customerName: string;
  channelName: string;
  channelReady: boolean;
  aiReady: boolean;
  latestInboundId: string | null;
  draft: ReplyDraftView | null;
  products: ShareableProduct[];
}) {
  const [text, setText] = useState("");
  const [privateNote, setPrivateNote] = useState(false);
  const [tools, setTools] = useState<"" | "quick" | "product">("");
  const [replyState, setReplyState] = useState<FormState>({ error: null });
  const [isSendingReply, setIsSendingReply] = useState(false);

  const [drafting, requestDraft, isDrafting] = useActionState<FormState>(
    draftReplyAction.bind(null, conversationId),
    { error: null },
  );
  const [sendingDraft, sendDraft, isSendingDraft] = useActionState<SendDraftState, FormData>(
    sendDraftAction.bind(null, conversationId),
    { error: null },
  );

  const onSendReply = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!text.trim() || isSendingReply) return;
    setIsSendingReply(true);
    setReplyState({ error: null });
    const formData = new FormData();
    formData.set("body", text);
    try {
      const res = await sendReplyAction(conversationId, { error: null }, formData);
      setReplyState(res);
      if (!res.error) {
        setText("");
        setTools("");
      }
    } finally {
      setIsSendingReply(false);
    }
  };

  const onSendDraft = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => sendDraft(data));
  };

  const discardFormId = `discard-${draft?.id ?? "none"}`;

  return (
    <>
      {draft && !privateNote && !tools && (
        <div className="draft">
          <div className="between">
            <strong>
              <PenLine size={15} />
              Suggested reply
            </strong>
            <div className="tools">
              {draft.orderReference && (
                <Link href={`/orders/${draft.orderId}`} className="link">
                  {draft.orderReference}
                </Link>
              )}
              <form id={discardFormId} action={discardDraftAction.bind(null, conversationId, draft.id)}>
                <button
                  type="submit"
                  disabled={isSendingDraft || isDrafting}
                  className="action"
                  aria-label="Discard draft"
                >
                  <X size={14} />
                  Discard
                </button>
              </form>
            </div>
          </div>

          <form key={draft.id} onSubmit={onSendDraft}>
            <input type="hidden" name="draftId" value={draft.id} />
            <input type="hidden" name="seenMessageId" value={latestInboundId ?? ""} />
            <textarea
              name="body"
              defaultValue={draft.body}
              rows={Math.min(6, Math.max(2, draft.body.split("\n").length))}
              required
              maxLength={4096}
            />

            {draft.photos.length > 0 && (
              <div className="tools" style={{ flexWrap: "wrap", marginTop: 8 }}>
                {draft.photos.map((p, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={i}
                    src={`data:${p.mimeType};base64,${p.base64}`}
                    alt={p.caption}
                    style={{ width: 48, height: 48, borderRadius: 8, objectFit: "cover", border: "1px solid var(--line)" }}
                  />
                ))}
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                  <input type="checkbox" name="includePhotos" defaultChecked />
                  Include {draft.photos.length === 1 ? "photo" : "photos"}
                </label>
              </div>
            )}

            {(draft.needsStaff || draft.outOfDate) && (
              <p style={{ color: "#ab6206", fontSize: 12, marginTop: 6 }}>
                {draft.outOfDate
                  ? "The customer sent a newer message after this draft was written."
                  : "This reply notes a staff member will follow up."}
              </p>
            )}

            <div className="between" style={{ marginTop: 8 }}>
              <button
                type="button"
                className="link"
                onClick={() => setText(draft.body)}
              >
                Use reply <ArrowRight size={14} />
              </button>
              <button
                type="submit"
                disabled={isSendingDraft || isDrafting || !channelReady}
                className="btn primary btn-sm"
              >
                <Send size={13} />
                {isSendingDraft ? "Sending..." : `Send on ${channelName}`}
              </button>
            </div>
          </form>
        </div>
      )}

      {drafting.error && (
        <p role="alert" style={{ padding: "8px 20px 0", fontSize: 12, color: "#b43442" }}>
          {drafting.error}
        </p>
      )}
      {sendingDraft.error && (
        <p role="alert" style={{ padding: "8px 20px 0", fontSize: 12, color: "#b43442" }}>
          {sendingDraft.error}
        </p>
      )}
      {sendingDraft.sent === false && sendingDraft.failureReason && (
        <p role="alert" style={{ padding: "8px 20px 0", fontSize: 12, color: "#ab6206" }}>
          Saved, but not delivered: {sendingDraft.failureReason}
        </p>
      )}

      <div className="replyMode">
        <button
          type="button"
          className={!privateNote ? "modeOn" : ""}
          onClick={() => {
            if (privateNote) {
              setText("");
              setPrivateNote(false);
            }
          }}
        >
          Reply
        </button>
        <button
          type="button"
          className={privateNote ? "modeNote" : ""}
          onClick={() => {
            if (!privateNote) {
              setPrivateNote(true);
              setText("");
              setTools("");
            }
          }}
        >
          <Lock size={13} />
          Internal note
        </button>
      </div>

      {!privateNote && !channelReady ? (
        <div className="composer">
          <p className="composerNotice">
            {channelName} is disconnected, so replies can&apos;t be sent.{" "}
            <Link href="/operations/settings" className="link">
              Reconnect
            </Link>
          </p>
        </div>
      ) : privateNote ? (
        <div className="composer">
          <div className="between noteWriting">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Private note for the team..."
              aria-label="Private note for the team"
            />
            <button
              type="button"
              className="btn primary"
              aria-label="Save internal note"
              disabled
              title="Add internal notes on the Customer profile"
            >
              <Send />
            </button>
          </div>
          <small>
            Add internal notes on the{" "}
            <Link href={`/customers/${customerId}`} className="link">
              customer profile
            </Link>{" "}
            so they never reach {customerName}.
          </small>
        </div>
      ) : (
        <form className="composer" onSubmit={onSendReply}>
          {tools === "quick" && (
            <div className="quickTools">
              {QUICK_REPLIES.map((txt) => (
                <button
                  type="button"
                  key={txt}
                  onClick={() => {
                    setText(txt);
                    setTools("");
                  }}
                >
                  {txt}
                </button>
              ))}
            </div>
          )}

          {tools === "product" && (
            <select
              aria-label="Product to share"
              value=""
              onChange={(e) => {
                const selected = products.find((p) => p.id === e.target.value);
                if (selected) {
                  const snippet = `${selected.name} (${selected.sku}) - ${formatMoney(selected.priceCents)}`;
                  setText((prev) => (prev.trim() ? `${prev.trim()}\n${snippet}` : snippet));
                }
                setTools("");
              }}
            >
              <option disabled value="">
                Select product...
              </option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}, {p.sku}, {formatMoney(p.priceCents)}
                </option>
              ))}
            </select>
          )}

          {replyState.error && (
            <p role="alert" style={{ fontSize: 12, color: "#b43442", margin: 0 }}>
              {replyState.error}
            </p>
          )}

          <div className="between">
            <label className="fileButton" title="Outbound image attachments coming soon">
              <Paperclip size={18} />
              <input aria-label="Attach image" type="file" accept="image/*" disabled />
            </label>
            <input
              name="body"
              value={text}
              placeholder="Write a reply..."
              onChange={(e) => setText(e.target.value)}
            />
            <button
              type="submit"
              className="btn primary"
              aria-label="Send reply"
              disabled={isSendingReply || !text.trim()}
            >
              <Send />
            </button>
          </div>

          <div className="chatActions">
            <button
              type="button"
              onClick={() => setTools(tools === "quick" ? "" : "quick")}
            >
              <Zap size={13} />
              Quick replies
            </button>
            <button
              type="button"
              onClick={() => setTools(tools === "product" ? "" : "product")}
            >
              <Package size={13} />
              Share product
            </button>
            {aiReady && !draft && (
              <button
                type="button"
                disabled={isDrafting || isSendingReply}
                onClick={() => startTransition(() => requestDraft())}
              >
                <PenLine size={13} />
                {isDrafting ? "Drafting..." : "Ask AI to draft"}
              </button>
            )}
            <Link
              href={`/orders/new?customerId=${customerId}&conversationId=${conversationId}`}
              className="link"
            >
              <ShoppingBag size={13} />
              Create order
            </Link>
          </div>
        </form>
      )}
    </>
  );
}
