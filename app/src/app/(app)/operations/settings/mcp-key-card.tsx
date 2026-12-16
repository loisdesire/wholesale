"use client";

import { useState, useTransition } from "react";
import { Copy, KeyRound, RefreshCw } from "lucide-react";
import { rotateMcpKeyAction } from "@/app/(app)/agent-actions";

export function McpKeyCard({ hasKey }: { hasKey: boolean }) {
  const [pending, startTransition] = useTransition();
  const [newKey, setNewKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onRotate = () => {
    setError(null);
    startTransition(async () => {
      const res = await rotateMcpKeyAction();
      if (res.error) setError(res.error);
      else setNewKey(res.key);
    });
  };

  const onCopy = async () => {
    if (!newKey) return;
    await navigator.clipboard.writeText(newKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <section className="card flex flex-col gap-3 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="section-title flex items-center gap-2">
            <KeyRound size={16} className="text-accent" />
            Store MCP Server (Claude Duet / Meta Muse / Gemini)
          </h2>
          <p className="mt-1 text-sm text-text-muted">
            Connect external AI agents to <code className="rounded bg-paper px-1.5 py-0.5 text-xs">/api/mcp</code> using a
            Bearer key to query open orders, check stock, and run desk checks.
          </p>
        </div>
        <button type="button" disabled={pending} onClick={onRotate} className="btn btn-secondary btn-sm shrink-0">
          <RefreshCw size={13} />
          {pending ? "Generating..." : hasKey ? "Rotate MCP key" : "Generate MCP key"}
        </button>
      </div>

      {error && <p className="text-xs font-medium text-status-attention-fg">{error}</p>}

      {newKey ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent/30 bg-accent-soft/50 px-3.5 py-2.5">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-accent">Copy this key now (it won&apos;t be shown again):</p>
            <p className="truncate font-mono text-xs text-ink">{newKey}</p>
          </div>
          <button type="button" onClick={onCopy} className="btn btn-primary btn-sm">
            <Copy size={13} />
            {copied ? "Copied" : "Copy key"}
          </button>
        </div>
      ) : (
        <p className="text-xs text-text-muted">
          Status: <span className="font-medium text-ink">{hasKey ? "Active key configured" : "No MCP key generated yet"}</span>
        </p>
      )}
    </section>
  );
}
