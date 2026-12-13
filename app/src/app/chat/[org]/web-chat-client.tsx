"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, Reply, Send, User, X } from "lucide-react";
import type { WebChatMessageView } from "@/lib/web-chat";

function renderBodyWithLinks(text: string) {
  // Strip internal "[Photo sent: ...]" prefix if attachments are rendered visually,
  // or keep it concise if there are no attachments.
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  const parts = text.split(urlRegex);
  return parts.map((part, idx) =>
    /^https?:\/\//.test(part) ? (
      <a
        key={idx}
        href={part}
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-2 break-all"
      >
        {part}
      </a>
    ) : (
      <span key={idx}>{part}</span>
    )
  );
}

function cleanDisplayBody(body: string, hasAttachments: boolean): string {
  if (hasAttachments) {
    return body.replace(/^\[Photo sent:[^\]]*\]\n?/, "").trim();
  }
  return body;
}

export function WebChatClient({
  orgId,
  businessName,
}: {
  orgId: string;
  businessName: string;
}) {
  const [messages, setMessages] = useState<WebChatMessageView[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<string | null>(null);

  const [showDetails, setShowDetails] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");

  const listEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch(`/api/chat/${orgId}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as {
          customerName?: string | null;
          messages: WebChatMessageView[];
        };
        if (!active) return;
        setMessages(data.messages ?? []);
        if (data.customerName && data.customerName !== "Web Visitor" && !name) {
          setName(data.customerName);
        }
      } finally {
        if (active) setLoadingInitial(false);
      }
    }
    load();

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, 3500);

    return () => {
      active = false;
      clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgId]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, sending]);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function handleSend(e?: React.FormEvent) {
    e?.preventDefault();
    const trimmed = text.trim();
    if ((!trimmed && !file) || sending) return;

    setError(null);
    setSending(true);

    const form = new FormData();
    if (trimmed) form.append("text", trimmed);
    if (name.trim()) form.append("name", name.trim());
    if (phone.trim()) form.append("phone", phone.trim());
    if (replyTo) form.append("replyTo", replyTo);
    if (file) form.append("file", file);

    setText("");
    setFile(null);
    setReplyTo(null);

    try {
      const res = await fetch(`/api/chat/${orgId}`, {
        method: "POST",
        body: form,
      });
      const data = (await res.json()) as {
        error?: string;
        messages?: WebChatMessageView[];
      };
      if (!res.ok) {
        setError(data.error ?? "Could not send your message. Please try again.");
        setText(trimmed);
        return;
      }
      if (data.messages) setMessages(data.messages);
    } catch {
      setError("Network error — please check your connection and try again.");
      setText(trimmed);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="mx-auto flex h-dvh w-full max-w-2xl flex-col bg-paper sm:border-x sm:border-line">
      {/* Header */}
      <header className="flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3">
        <div className="min-w-0">
          <h1 className="truncate font-display text-base font-semibold text-ink sm:text-lg">
            {businessName}
          </h1>
          <p className="flex items-center gap-1.5 text-xs text-text-muted">
            <span className="inline-block size-2 rounded-full bg-emerald-600" />
            Order assistant · Ask prices, send photos, or place an order
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowDetails((v) => !v)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-line bg-paper px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface"
        >
          <User className="size-3.5 text-text-muted" />
          <span>{name.trim() ? name.trim().split(/\s+/)[0] : "Your info"}</span>
        </button>
      </header>

      {/* Optional customer details drawer */}
      {showDetails && (
        <div className="border-b border-line bg-surface/80 px-4 py-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name (optional)"
              className="input text-sm"
            />
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Phone / WhatsApp for updates (optional)"
              className="input text-sm"
            />
          </div>
          <p className="mt-1.5 text-xs text-text-muted">
            Saved on your next message so the team knows who to contact for delivery.
          </p>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-4">
        {loadingInitial ? (
          <p className="py-12 text-center text-sm text-text-muted">Loading conversation…</p>
        ) : messages.length === 0 ? (
          <div className="mx-auto my-8 max-w-md rounded-2xl border border-line bg-surface p-5 text-center">
            <p className="font-medium text-ink">Welcome to {businessName}</p>
            <p className="mt-1.5 text-sm text-text-muted">
              Ask what we have in stock, check wholesale prices, or tap the photo icon to send a picture of what you want.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {["What do you have?", "Show me your best sellers"].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => setText(prompt)}
                  className="rounded-full border border-line bg-paper px-3 py-1 text-xs font-medium text-ink hover:bg-surface"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {messages.map((m) => {
              const inbound = m.direction === "INBOUND";
              const displayBody = cleanDisplayBody(m.body, m.attachments.length > 0);
              const replySnippet = (displayBody || m.body).slice(0, 80);

              return (
                <li
                  key={m.id}
                  className={`flex flex-col ${inbound ? "items-end" : "items-start"}`}
                >
                  <div
                    className={`group relative max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm shadow-2xs ${
                      inbound
                        ? "bg-accent text-white"
                        : "border border-line bg-surface text-ink"
                    }`}
                  >
                    {!inbound && (
                      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                        {m.sender === "STAFF" ? `${businessName} Team` : "Assistant"}
                      </p>
                    )}

                    {m.attachments.length > 0 && (
                      <div className="mb-2 flex flex-col gap-2">
                        {m.attachments.map((att) => (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            key={att.id}
                            src={`/api/chat/${orgId}/attachments/${att.id}`}
                            alt="Product photo"
                            className="max-h-64 w-auto rounded-lg object-cover"
                          />
                        ))}
                      </div>
                    )}

                    {displayBody && (
                      <p className="whitespace-pre-wrap leading-relaxed">
                        {renderBodyWithLinks(displayBody)}
                      </p>
                    )}

                    {!inbound && (
                      <button
                        type="button"
                        onClick={() => setReplyTo(replySnippet)}
                        aria-label="Reply to this message"
                        className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-text-muted opacity-70 hover:opacity-100"
                      >
                        <Reply className="size-3" /> Reply
                      </button>
                    )}
                  </div>
                </li>
              );
            })}

            {sending && (
              <li className="flex items-start">
                <div className="rounded-2xl border border-line bg-surface px-3.5 py-2 text-sm text-text-muted">
                  Typing…
                </div>
              </li>
            )}
          </ul>
        )}
        <div ref={listEndRef} />
      </div>

      {/* Composer */}
      <footer className="border-t border-line bg-surface px-3 py-3 sm:px-4">
        {error && (
          <p role="alert" className="mb-2 text-xs text-status-attention-fg">
            {error}
          </p>
        )}

        {replyTo && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-line bg-paper px-3 py-1.5 text-xs text-text-muted">
            <span className="truncate">Replying to: {replyTo}</span>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              aria-label="Cancel reply"
              className="text-text-muted hover:text-ink"
            >
              <X className="size-3.5" />
            </button>
          </div>
        )}

        {previewUrl && (
          <div className="mb-2 flex items-center gap-2">
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt="Selected upload"
                className="h-16 w-16 rounded-lg border border-line object-cover"
              />
              <button
                type="button"
                onClick={() => setFile(null)}
                aria-label="Remove photo"
                className="absolute -right-1.5 -top-1.5 rounded-full bg-ink p-0.5 text-paper"
              >
                <X className="size-3" />
              </button>
            </div>
            <span className="text-xs text-text-muted">Photo ready to send</span>
          </div>
        )}

        <form onSubmit={handleSend} className="flex items-end gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const picked = e.target.files?.[0];
              if (picked) setFile(picked);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={sending}
            aria-label="Attach a photo"
            className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-line bg-paper text-ink hover:bg-surface disabled:opacity-50"
          >
            <ImagePlus className="size-4" />
          </button>

          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            rows={1}
            placeholder="Message or ask about a product…"
            disabled={sending}
            className="input min-h-[40px] flex-1 resize-none py-2 text-sm"
          />

          <button
            type="submit"
            disabled={sending || (!text.trim() && !file)}
            aria-label="Send message"
            className="btn btn-primary flex size-10 shrink-0 items-center justify-center rounded-xl p-0 disabled:opacity-50"
          >
            <Send className="size-4" />
          </button>
        </form>
      </footer>
    </div>
  );
}
