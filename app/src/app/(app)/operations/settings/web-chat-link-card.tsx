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
    <div className="prefDivider">
      <h3>Public web chat link</h3>
      <p>
        Share this link on Instagram, WhatsApp status, or your storefront so buyers can chat with your assistant, send
        product photos, and place orders directly in their browser, no Meta verification required.
      </p>
      <div className="prefCodeRow" style={{ marginTop: 12 }}>
        <code className="prefCode">{chatPath}</code>
        <button type="button" onClick={handleCopy} className="btn btn-sm">
          {copied ? <Check size={15} /> : <Copy size={15} />}
          {copied ? "Copied" : "Copy link"}
        </button>
        <a
          href={chatPath}
          target="_blank"
          rel="noopener noreferrer"
          className="btn primary btn-sm"
        >
          <ExternalLink size={15} />
          Open chat
        </a>
      </div>

      <form action={formAction} style={{ marginTop: 18 }}>
        <label>
          Custom chat handle
          <div className="prefSlugInput">
            <span>/chat/</span>
            <input
              type="text"
              name="slug"
              defaultValue={currentSlug}
              placeholder="adaeze"
            />
          </div>
        </label>
        <div className="tools">
          <button type="submit" disabled={pending} className="btn">
            {pending ? "Saving..." : "Save handle"}
          </button>
          {state.error && <p role="alert">{state.error}</p>}
          {state.saved && !state.error && <span className="prefSaved">Chat handle saved.</span>}
        </div>
      </form>
    </div>
  );
}
