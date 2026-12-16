"use client";

import { startTransition, useActionState, type FormEvent } from "react";
import Link from "next/link";
import { Send, Sparkles, X } from "lucide-react";
import { useSubmitAction } from "@/lib/use-submit-action";
import {
  discardDraftAction,
  draftReplyAction,
  sendDraftAction,
  sendReplyAction,
  type FormState,
  type SendDraftState,
} from "./actions";
import type { ReplyDraftView } from "./[id]/ai-assist-button";

export function InboxComposer({
  conversationId,
  customerName,
  channelName,
  channelReady,
  aiReady,
  latestInboundId,
  draft,
}: {
  conversationId: string;
  customerName: string;
  channelName: string;
  channelReady: boolean;
  aiReady: boolean;
  latestInboundId: string | null;
  draft: ReplyDraftView | null;
}) {
  const { state, pending, formProps } = useSubmitAction(
    sendReplyAction.bind(null, conversationId),
    { error: null },
    { resetOnSuccess: true }
  );

  const [drafting, requestDraft, isDrafting] = useActionState<FormState>(
    draftReplyAction.bind(null, conversationId),
    { error: null }
  );
  const [sendingDraft, sendDraft, isSendingDraft] = useActionState<SendDraftState, FormData>(
    sendDraftAction.bind(null, conversationId),
    { error: null }
  );

  const onSendDraft = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => sendDraft(data));
  };

  const discardFormId = `discard-${draft?.id ?? "none"}`;

  return (
    <div className="border-t border-line bg-surface px-4 py-3 sm:px-5 sm:py-4">
      {drafting.error && (
        <p role="alert" className="mb-2 text-xs font-medium text-status-attention-fg">
          {drafting.error}
        </p>
      )}
      {sendingDraft.error && (
        <p role="alert" className="mb-2 text-xs font-medium text-status-attention-fg">
          {sendingDraft.error}
        </p>
      )}
      {sendingDraft.sent === false && sendingDraft.failureReason && (
        <p role="alert" className="mb-2 text-xs font-medium text-status-attention-fg">
          Saved, but not delivered: {sendingDraft.failureReason}
        </p>
      )}

      {draft ? (
        <div className="rounded-2xl border border-accent/30 bg-accent-soft/50 p-3.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent">
              <Sparkles size={13} />
              AI Draft (review before sending)
            </span>
            <div className="flex items-center gap-2">
              {draft.orderReference && (
                <Link
                  href={`/orders/${draft.orderId}`}
                  className="rounded-md bg-surface px-2 py-0.5 font-mono text-[11px] font-medium text-ink ring-1 ring-inset ring-line hover:bg-paper"
                >
                  {draft.orderReference}
                </Link>
              )}
              <form id={discardFormId} action={discardDraftAction.bind(null, conversationId, draft.id)}>
                <button
                  type="submit"
                  disabled={isSendingDraft || isDrafting}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs text-text-muted hover:bg-surface hover:text-ink"
                  aria-label="Discard draft"
                >
                  <X size={13} />
                  Discard
                </button>
              </form>
            </div>
          </div>

          <form key={draft.id} onSubmit={onSendDraft} className="flex flex-col gap-2.5">
            <input type="hidden" name="draftId" value={draft.id} />
            <input type="hidden" name="seenMessageId" value={latestInboundId ?? ""} />
            <textarea
              name="body"
              defaultValue={draft.body}
              rows={Math.min(8, Math.max(2, draft.body.split("\n").length + 1))}
              required
              maxLength={4096}
              className="w-full resize-none rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
            />

            {draft.photos.length > 0 && (
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex gap-2">
                  {draft.photos.map((p, i) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={i}
                      src={`data:${p.mimeType};base64,${p.base64}`}
                      alt={p.caption}
                      className="h-14 w-14 rounded-lg border border-line object-cover"
                    />
                  ))}
                </div>
                <label className="flex items-center gap-1.5 text-xs text-ink">
                  <input type="checkbox" name="includePhotos" defaultChecked className="size-3.5" />
                  Include {draft.photos.length === 1 ? "photo" : "photos"}
                </label>
              </div>
            )}

            {(draft.needsStaff || draft.outOfDate) && (
              <p className="text-xs text-status-attention-fg">
                {draft.outOfDate
                  ? "The customer sent a newer message after this draft was written."
                  : "This reply notes a staff member will follow up."}
              </p>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="submit"
                disabled={isSendingDraft || isDrafting || !channelReady}
                className="btn btn-primary btn-sm"
              >
                <Send size={13} />
                {isSendingDraft ? "Sending..." : `Send on ${channelName}`}
              </button>
            </div>
          </form>
        </div>
      ) : !channelReady ? (
        <p className="flex items-center gap-2 rounded-xl bg-paper px-3.5 py-3 text-sm text-text-muted">
          <Send size={15} className="shrink-0" />
          {channelName} isn&apos;t connected yet, so replies can&apos;t be sent.
        </p>
      ) : (
        <div className="rounded-2xl border border-line bg-surface p-3 shadow-xs transition-colors focus-within:border-accent/50">
          <form {...formProps} className="flex flex-col gap-2">
            <textarea
              name="body"
              rows={2}
              placeholder={`Write a reply to ${customerName}...`}
              required
              className="w-full resize-none border-0 bg-transparent px-1 py-0.5 text-sm text-ink placeholder:text-text-muted focus:outline-none"
            />
            {state.error && (
              <p role="alert" className="px-1 text-xs font-medium text-status-attention-fg">
                {state.error}
              </p>
            )}
            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                {aiReady && (
                  <button
                    type="button"
                    disabled={isDrafting || pending}
                    onClick={() => startTransition(() => requestDraft())}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent transition-colors hover:bg-accent/15 disabled:opacity-50"
                  >
                    <Sparkles size={13} />
                    {isDrafting ? "Drafting..." : "Ask AI to draft"}
                  </button>
                )}
              </div>
              <button type="submit" disabled={pending || isDrafting} className="btn btn-primary btn-sm">
                <Send size={13} />
                {pending ? "Sending..." : `Send on ${channelName}`}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
