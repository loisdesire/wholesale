"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, ImagePlus, Package, Plus, Reply, Search, ShoppingBag, User, X } from "lucide-react";
import { formatMoney } from "@/lib/format";
import type { WebChatMessageView, WebChatProductView } from "@/lib/web-chat";

function renderBodyWithLinks(text: string) {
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
  catalogue,
}: {
  orgId: string;
  businessName: string;
  catalogue: WebChatProductView[];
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
  const [showStockDrawer, setShowStockDrawer] = useState(false);
  const [stockSearch, setStockSearch] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");

  const listEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filteredCatalogue = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    if (!q) return catalogue;
    return catalogue.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.variant ?? "").toLowerCase().includes(q)
    );
  }, [catalogue, stockSearch]);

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

  async function submitMessage(messageText: string, attachedFile: File | null, replySnippet: string | null) {
    const trimmed = messageText.trim();
    if ((!trimmed && !attachedFile) || sending) return;

    setError(null);
    setSending(true);

    const form = new FormData();
    if (trimmed) form.append("text", trimmed);
    if (name.trim()) form.append("name", name.trim());
    if (phone.trim()) form.append("phone", phone.trim());
    if (replySnippet) form.append("replyTo", replySnippet);
    if (attachedFile) form.append("file", attachedFile);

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

  function handleSend(e?: React.FormEvent) {
    e?.preventDefault();
    submitMessage(text, file, replyTo);
  }

  function handleInquireProduct(p: WebChatProductView) {
    setShowStockDrawer(false);
    const label = p.variant ? `${p.name} (${p.variant})` : p.name;
    submitMessage(`Hi! I'd like to ask about ${label} — how much and is it ready to order?`, null, null);
  }

  const monogram = businessName.trim().charAt(0).toUpperCase() || "S";

  const cataloguePanel = (
    <div className="flex h-full flex-col bg-surface">
      <div className="flex items-center justify-between border-b border-line px-5 py-4">
        <div className="flex items-center gap-2">
          <h2 className="font-display text-sm font-semibold text-ink">In Stock Now</h2>
          <span className="rounded-full bg-paper px-2 py-0.5 font-tabular text-xs font-medium text-text-muted">
            {catalogue.length}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setShowStockDrawer(false)}
          aria-label="Close catalogue"
          className="rounded-lg p-1 text-text-muted hover:bg-paper hover:text-ink lg:hidden"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="border-b border-line px-4 py-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-text-muted" />
          <input
            type="search"
            value={stockSearch}
            onChange={(e) => setStockSearch(e.target.value)}
            placeholder="Search styles, sizes, colours…"
            className="w-full rounded-xl border border-line bg-paper/70 py-2 pl-8 pr-3 text-xs text-ink outline-none transition-colors focus:border-accent focus:bg-surface"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {filteredCatalogue.length === 0 ? (
          <p className="py-10 text-center text-xs text-text-muted">
            {catalogue.length === 0 ? "No items in stock right now." : "No items match your search."}
          </p>
        ) : (
          <ul className="flex flex-col gap-2.5">
            {filteredCatalogue.map((p) => (
              <li
                key={p.id}
                className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-2.5 transition-colors hover:border-line-strong"
              >
                {p.imageId ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`/api/chat/${orgId}/product-images/${p.imageId}`}
                    alt={p.name}
                    className="size-14 shrink-0 rounded-xl border border-line object-cover"
                  />
                ) : (
                  <div className="flex size-14 shrink-0 items-center justify-center rounded-xl border border-dashed border-line bg-paper text-text-muted">
                    <Package className="size-5" />
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">{p.name}</p>
                  {p.variant && (
                    <p className="truncate text-xs text-text-muted">{p.variant}</p>
                  )}
                  <p className="mt-0.5 font-tabular text-xs font-medium text-ink">
                    {formatMoney(p.priceCents, p.currency)}{" "}
                    <span className="font-normal text-text-muted">· {p.stock} left</span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleInquireProduct(p)}
                  disabled={sending}
                  title={`Ask about ${p.name}`}
                  aria-label={`Ask about ${p.name}`}
                  className="flex size-8 shrink-0 items-center justify-center rounded-full border border-line bg-paper text-ink transition-colors hover:border-ink hover:bg-ink hover:text-white disabled:opacity-40"
                >
                  <Plus className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-dvh w-full bg-paper">
      {/* Desktop Left Catalogue Pane */}
      <aside className="hidden w-80 shrink-0 border-r border-line lg:block xl:w-96">
        {cataloguePanel}
      </aside>

      {/* Mobile Slide-Over Catalogue Drawer */}
      {showStockDrawer && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-ink/30 backdrop-blur-[1px]"
            onClick={() => setShowStockDrawer(false)}
          />
          <div className="relative z-10 h-full w-80 max-w-[85vw] shadow-pop">
            {cataloguePanel}
          </div>
        </div>
      )}

      {/* Main Chat Canvas */}
      <div className="flex min-w-0 flex-1 flex-col bg-paper">
        {/* Minimal Sleek Header */}
        <header className="flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-ink font-display text-sm font-bold text-white">
              {monogram}
            </span>
            <div className="min-w-0">
              <h1 className="truncate font-display text-base font-semibold text-ink sm:text-lg">
                {businessName}
              </h1>
              <p className="flex items-center gap-1.5 text-xs text-text-muted">
                <span className="inline-block size-2 rounded-full bg-accent" />
                Online · Replies instantly
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setShowStockDrawer(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-paper px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-surface lg:hidden"
            >
              <ShoppingBag className="size-3.5 text-accent" />
              <span>Stock ({catalogue.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setShowDetails((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-paper"
            >
              <User className="size-3.5 text-text-muted" />
              <span>{name.trim() ? name.trim().split(/\s+/)[0] : "Your details"}</span>
            </button>
          </div>
        </header>

        {/* Optional Customer Details Drawer */}
        {showDetails && (
          <div className="border-b border-line bg-surface/95 px-4 py-3 sm:px-6">
            <div className="mx-auto grid max-w-3xl gap-2.5 sm:grid-cols-2">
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
          </div>
        )}

        {/* Chat Stream */}
        <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
          <div className="mx-auto flex max-w-3xl flex-col gap-4">
            {loadingInitial ? (
              <p className="py-16 text-center text-sm text-text-muted">Loading conversation…</p>
            ) : messages.length === 0 ? (
              <div className="mx-auto my-6 max-w-md rounded-2xl border border-line bg-surface p-6 shadow-card">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                  Assistant
                </p>
                <p className="mt-2 text-sm leading-relaxed text-ink">
                  Welcome to {businessName}. Tap any item {catalogue.length > 0 ? "in stock " : ""}to check availability, send a photo of what you&apos;re looking for, or ask about bulk pricing.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {["What do you have?", "Do you offer bulk discounts?"].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => submitMessage(prompt, null, null)}
                      className="rounded-full border border-line bg-paper px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-line-strong hover:bg-surface"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <ul className="flex flex-col gap-4">
                {messages.map((m) => {
                  const inbound = m.direction === "INBOUND";
                  const displayBody = cleanDisplayBody(m.body, m.attachments.length > 0);
                  const replySnippet = (displayBody || m.body).slice(0, 80);

                  return (
                    <li
                      key={m.id}
                      className={`flex flex-col ${inbound ? "items-end" : "items-start"}`}
                    >
                      {!inbound && (
                        <span className="mb-1 px-1 text-[11px] font-medium text-text-muted">
                          {m.sender === "STAFF" ? `${businessName} Team` : "Assistant"}
                        </span>
                      )}

                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm sm:max-w-lg ${
                          inbound
                            ? "rounded-br-md bg-ink text-white shadow-card"
                            : "rounded-bl-md border border-line bg-surface text-ink shadow-card"
                        }`}
                      >
                        {m.attachments.length > 0 && (
                          <div className="mb-2.5 flex flex-col gap-2">
                            {m.attachments.map((att) => (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                key={att.id}
                                src={`/api/chat/${orgId}/attachments/${att.id}`}
                                alt="Product photo"
                                className="max-h-64 w-full rounded-xl object-cover"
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
                            className="mt-2 inline-flex items-center gap-1 text-[11px] text-text-muted transition-colors hover:text-ink"
                          >
                            <Reply className="size-3" /> Reply
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}

                {sending && (
                  <li className="flex flex-col items-start">
                    <span className="mb-1 px-1 text-[11px] font-medium text-text-muted">
                      Assistant
                    </span>
                    <div className="rounded-2xl rounded-bl-md border border-line bg-surface px-4 py-3 text-sm text-text-muted shadow-card">
                      Checking stock…
                    </div>
                  </li>
                )}
              </ul>
            )}
            <div ref={listEndRef} />
          </div>
        </div>

        {/* Floating Pill Composer */}
        <footer className="px-4 pb-4 pt-2 sm:px-8 sm:pb-6">
          <div className="mx-auto max-w-3xl">
            {error && (
              <p role="alert" className="mb-2 px-2 text-xs text-status-attention-fg">
                {error}
              </p>
            )}

            {replyTo && (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs text-text-muted shadow-card">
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
              <div className="mb-2.5 flex items-center gap-3 rounded-2xl border border-line bg-surface p-2.5 shadow-card">
                <div className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewUrl}
                    alt="Selected upload"
                    className="h-14 w-14 rounded-xl border border-line object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setFile(null)}
                    aria-label="Remove photo"
                    className="absolute -right-1.5 -top-1.5 rounded-full bg-ink p-0.5 text-white"
                  >
                    <X className="size-3" />
                  </button>
                </div>
                <span className="text-xs text-text-muted">Photo attached — add a question or tap send</span>
              </div>
            )}

            <form
              onSubmit={handleSend}
              className="flex items-center gap-2 rounded-full border border-line bg-surface p-1.5 pl-2.5 shadow-card focus-within:border-line-strong"
            >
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
                className="flex size-9 shrink-0 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-paper hover:text-ink disabled:opacity-40"
              >
                <ImagePlus className="size-4" />
              </button>

              <input
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Message or tap an item to inquire…"
                disabled={sending}
                className="min-w-0 flex-1 bg-transparent py-2 text-sm text-ink outline-none placeholder:text-text-muted"
              />

              <button
                type="submit"
                disabled={sending || (!text.trim() && !file)}
                aria-label="Send message"
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-white transition-colors hover:bg-accent-2 disabled:bg-line-strong disabled:text-white"
              >
                <ArrowUp className="size-4" />
              </button>
            </form>
          </div>
        </footer>
      </div>
    </div>
  );
}
