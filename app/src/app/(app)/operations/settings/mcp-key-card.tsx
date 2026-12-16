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
    <div className="integration">
      <div className="prefRow">
        <span className="bubble b2">
          <KeyRound size={20} />
        </span>
        <div>
          <strong>Store MCP Server</strong>
          <small>
            Connect external AI agents to <code>/api/mcp</code> using a Bearer key to query open orders, check stock,
            and run desk checks.
          </small>
        </div>
        <button type="button" disabled={pending} onClick={onRotate} className="action">
          <RefreshCw size={14} />
          {pending ? "Generating..." : hasKey ? "Rotate key" : "Generate key"}
        </button>
      </div>

      <span className={"status " + (hasKey || newKey ? "" : "offline")}>
        <i />
        {hasKey || newKey ? "Active key configured" : "No MCP key generated yet"}
      </span>

      {error && (
        <p role="alert" style={{ marginTop: 10, marginLeft: 45 }}>
          {error}
        </p>
      )}

      {newKey && (
        <div className="demoLink">
          <b>Copy this key now (it won&apos;t be shown again):</b>
          <p className="prefCode" style={{ marginTop: 8 }}>
            {newKey}
          </p>
          <div className="tools">
            <button type="button" onClick={onCopy} className="btn primary btn-sm">
              <Copy size={14} />
              {copied ? "Copied" : "Copy key"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
