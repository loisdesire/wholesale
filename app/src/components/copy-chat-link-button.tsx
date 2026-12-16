"use client";

import { useState } from "react";
import { Check, Link2 } from "lucide-react";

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
      className="btn"
      title={`Copy customer chat link (${chatPath})`}
    >
      {copied ? <Check size={16} /> : <Link2 size={16} />}
      <span>{copied ? "Chat link copied" : "Share chat"}</span>
    </button>
  );
}
