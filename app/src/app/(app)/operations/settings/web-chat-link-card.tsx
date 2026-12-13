"use client";

import { useActionState, useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import { updateChatSlugAction, type FormState } from "./actions";

export function WebChatLinkCard({
  chatPath,
  currentSlug,
}: {
  chatPath: string;
  currentSlug: string;
}) {
  const [copied, setCopied] = useState(false);
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    updateChatSlugAction,
    { error: null }
  );

  function fullUrl() {
    if (/^https?:\/\//.test(chatPath)) return chatPath;
    if (typeof window !== "undefined") return `${window.location.origin}${chatPath}`;
    return chatPath;
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(fullUrl());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors in restricted contexts
    }
  }

  return (
    <section className="card p-5">
      <h2 className="section-title">Public Web Chat Link</h2>
      <p className="mt-1 text-sm text-text-muted">
        Share this link on Instagram, WhatsApp status, or your storefront so buyers can chat with your assistant, send product photos, and place orders directly in their browser — no Meta verification required.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <code className="flex-1 truncate rounded-lg border border-line bg-paper px-3 py-2 text-xs text-ink">
          {chatPath}
        </code>
        <button type="button" onClick={handleCopy} className="btn btn-secondary inline-flex items-center gap-1.5 text-xs">
          {copied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
          {copied ? "Copied" : "Copy link"}
        </button>
        <a
          href={chatPath}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-primary inline-flex items-center gap-1.5 text-xs"
        >
          <ExternalLink className="size-3.5" />
          Open chat
        </a>
      </div>

      <form action={formAction} className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-4">
        <label className="flex flex-1 flex-col gap-1 text-xs text-text-muted">
          <span>Custom chat handle</span>
          <div className="flex items-center rounded-lg border border-line bg-paper px-2.5">
            <span className="text-text-muted">/chat/</span>
            <input
              type="text"
              name="slug"
              defaultValue={currentSlug}
              placeholder="adaeze"
              className="w-full bg-transparent py-1.5 pl-0.5 text-sm text-ink outline-none"
            />
          </div>
        </label>
        <button type="submit" disabled={pending} className="btn btn-secondary text-xs">
          {pending ? "Saving…" : "Save handle"}
        </button>
        {state.error && <p className="w-full text-xs text-status-attention-fg">{state.error}</p>}
        {state.saved && !state.error && <p className="w-full text-xs text-emerald-700">Chat handle saved.</p>}
      </form>
    </section>
  );
}
