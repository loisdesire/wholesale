"use client";

import { useState } from "react";
import { Check, MessageSquareShare } from "lucide-react";

export function CopyChatLinkButton({ chatPath }: { chatPath: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      const url =
        /^https?:\/\//.test(chatPath) || typeof window === "undefined"
          ? chatPath
          : `${window.location.origin}${chatPath}`;
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="btn btn-secondary inline-flex items-center gap-1.5"
      title={`Copy customer chat link (${chatPath})`}
    >
      {copied ? <Check size={15} className="text-emerald-600" /> : <MessageSquareShare size={15} />}
      <span>{copied ? "Chat link copied" : "Share chat"}</span>
    </button>
  );
}
