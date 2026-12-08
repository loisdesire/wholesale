"use client";

import { startTransition, useActionState, type FormEvent } from "react";
import Link from "next/link";
import { discardDraftAction, draftReplyAction, sendDraftAction, type FormState, type SendDraftState } from "../actions";

export type ReplyDraftView = {
  id: string;
  body: string;
  photos: { mimeType: string; base64: string; caption: string }[];
  needsStaff: boolean;
  orderId: string | null;
  orderReference: string | null;
  /** The customer has written since this was drafted. */
  outOfDate: boolean;
};

export function AIAssist({
  conversationId,
  channelName,
  latestInboundId,
  draft,
}: {
  conversationId: string;
  channelName: string;
  latestInboundId: string | null;
  draft: ReplyDraftView | null;
}) {
  const [drafting, requestDraft, isDrafting] = useActionState<FormState>(draftReplyAction.bind(null, conversationId), { error: null });
  // Held here, not in the draft's own form, so the outcome stays visible once the draft is gone.
  const [sending, send, isSending] = useActionState<SendDraftState, FormData>(sendDraftAction.bind(null, conversationId), { error: null });
  const busy = isDrafting || isSending;

  // Submitted by hand so a refused send keeps what the person typed (see useSubmitAction).
  const onSend = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => send(data));
  };

  const discardFormId = `discard-${draft?.id}`;

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-accent/20 bg-accent-soft p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-ink">AI assist</p>
          <p className="text-xs text-text-muted">Writes a reply for you to check. Nothing is sent until you press Send.</p>
        </div>
        <form action={requestDraft}>
          <button type="submit" disabled={busy} className="btn btn-secondary btn-sm">
            {isDrafting ? "Writing…" : draft ? "Write again" : "Draft a reply"}
          </button>
        </form>
      </div>

      {drafting.error && <p role="alert" className="text-sm text-status-attention-fg">{drafting.error}</p>}

      {draft ? (
        <form key={draft.id} onSubmit={onSend} className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-3.5">
          <input type="hidden" name="draftId" value={draft.id} />
          <input type="hidden" name="seenMessageId" value={latestInboundId ?? ""} />
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-text-muted">Draft — not sent yet</span>
            <textarea name="body" defaultValue={draft.body} rows={Math.min(14, draft.body.split("\n").length + 2)} required maxLength={4096} className="input field-sizing-content" />
          </label>

          {draft.photos.length > 0 && (
            <div className="flex flex-col gap-2">
              <ul className="flex flex-wrap gap-2">
                {draft.photos.map((p, i) => (
                  <li key={i} className="w-24">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`data:${p.mimeType};base64,${p.base64}`} alt={p.caption} className="h-24 w-24 rounded-lg border border-line object-cover" />
                    <p className="mt-1 text-[11px] leading-snug text-text-muted">{p.caption}</p>
                  </li>
                ))}
              </ul>
              <label className="flex items-center gap-2 text-sm text-ink">
                <input type="checkbox" name="includePhotos" defaultChecked className="size-4" />
                Send {draft.photos.length === 1 ? "this photo" : "these photos"} too
              </label>
            </div>
          )}

          {draft.orderReference && (
            <p className="text-xs text-text-muted">
              The AI drafted order{" "}
              <Link href={`/orders/${draft.orderId}`} className="font-tabular text-ink underline underline-offset-2">
                {draft.orderReference}
              </Link>
              . It still needs confirming, and discarding this message doesn&apos;t cancel it.
            </p>
          )}
          {draft.needsStaff && (
            <p role="alert" className="text-sm text-status-attention-fg">
              This message says someone will follow up. Answer it yourself here, or send it and follow up.
            </p>
          )}
          {draft.outOfDate && (
            <p role="alert" className="text-sm text-status-attention-fg">
              The customer has written since this draft. Check it still fits, or press Write again.
            </p>
          )}
          {sending.error && <p role="alert" className="text-sm text-status-attention-fg">{sending.error}</p>}

          <div className="flex flex-wrap justify-end gap-2">
            <button type="submit" form={discardFormId} disabled={busy} className="btn btn-secondary">
              Discard
            </button>
            <button type="submit" disabled={busy} className="btn btn-primary">
              {isSending ? "Sending…" : `Send on ${channelName}`}
            </button>
          </div>
        </form>
      ) : sending.sent !== undefined ? (
        <p role="status" className={`text-sm ${sending.sent ? "text-ink" : "text-status-attention-fg"}`}>
          {sending.sent ? "Sent to the customer." : `Not delivered, but saved in the chat. ${sending.failureReason ?? ""}`}
        </p>
      ) : (
        sending.error && <p role="alert" className="text-sm text-status-attention-fg">{sending.error}</p>
      )}

      {/* Its own form: the Discard button sits beside Send but must never submit the message. */}
      {draft && <form id={discardFormId} action={discardDraftAction.bind(null, conversationId, draft.id)} />}
    </div>
  );
}
