"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpDown,
  Check,
  ChevronLeft,
  ChevronRight,
  Heart,
  ImagePlus,
  MessageCircle,
  Minus,
  Package,
  Plus,
  Reply,
  Search,
  Send,
  ShoppingBag,
  Store,
  Trash2,
  User,
  X,
} from "lucide-react";
import { formatMoney } from "@/lib/format";
import { nameKey, sortOptionValues } from "@/lib/product-options";
import type { WebChatMessageView, WebChatProductView } from "@/lib/web-chat";
import { ChatCards } from "./chat-cards";
import "./storefront.css";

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
        className="break-all"
      >
        {part}
      </a>
    ) : (
      <span key={idx}>{part}</span>
    ),
  );
}

/** "[Photo sent: …]" is the app's own note of what was shown; the customer never sees it. */
function cleanDisplayBody(body: string, hasAttachments: boolean): string {
  const cleaned = body.replace(/^\[Photo sent:[^\]]*\]\n?/, "").trim();
  return hasAttachments || cleaned ? cleaned : body;
}

/** "[Replying to: X]\nY" becomes a quote (X) shown above the text (Y), like WhatsApp. */
function splitReplyQuote(body: string): { quote: string | null; text: string } {
  const m = body.match(/^\[Replying to: ([^\]]*)\]\n?/);
  return m ? { quote: m[1].trim(), text: body.slice(m[0].length) } : { quote: null, text: body };
}

function ProductPhoto({
  orgId,
  item,
}: {
  orgId: string;
  item: WebChatProductView;
}) {
  if (item.imageId) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        className="goods"
        src={`/api/chat/${orgId}/product-images/${item.imageId}`}
        alt={item.name}
      />
    );
  }
  return (
    <span className="goods">
      <Package />
    </span>
  );
}

/**
 * The product sheet's photos: a large one (tap for full size) and thumbnails to switch between
 * colours and angles. The full-size view renders inside the sheet's <dialog> so it sits on top.
 */
function DetailGallery({ orgId, item }: { orgId: string; item: WebChatProductView }) {
  const ids = item.imageIds.length ? item.imageIds : item.imageId ? [item.imageId] : [];
  const [index, setIndex] = useState(0);
  const [full, setFull] = useState(false);
  const [shownFor, setShownFor] = useState(item.id);
  // Another product (or variant) opened in the same sheet: start from its first photo.
  if (shownFor !== item.id) {
    setShownFor(item.id);
    setIndex(0);
    setFull(false);
  }

  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setFull(false);
      }
      if (e.key === "ArrowRight") setIndex((i) => (i + 1) % ids.length);
      if (e.key === "ArrowLeft") setIndex((i) => (i - 1 + ids.length) % ids.length);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [full, ids.length]);

  if (ids.length === 0) return <ProductPhoto orgId={orgId} item={item} />;
  const src = (id: string) => `/api/chat/${orgId}/product-images/${id}`;
  const step = (d: number) => setIndex((i) => (i + d + ids.length) % ids.length);

  return (
    <>
      <button type="button" className="galleryMain" onClick={() => setFull(true)} aria-label={`${item.name}, view full size`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- served by the app's own image route */}
        <img className="goods" src={src(ids[index])} alt={item.name} />
      </button>
      {ids.length > 1 && (
        <div className="galleryThumbs">
          {ids.map((id, i) => (
            <button
              type="button"
              key={id}
              aria-label={`Photo ${i + 1} of ${ids.length}`}
              aria-pressed={i === index}
              onClick={() => setIndex(i)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- see above */}
              <img src={src(id)} alt="" />
            </button>
          ))}
        </div>
      )}
      {full && (
        <div className="galleryFull" role="dialog" aria-modal="true" aria-label={item.name} onClick={() => setFull(false)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- see above */}
          <img src={src(ids[index])} alt={item.name} onClick={(e) => e.stopPropagation()} />
          <button type="button" className="galleryClose" aria-label="Close" onClick={() => setFull(false)}>
            <X />
          </button>
          {ids.length > 1 && (
            <>
              <button
                type="button"
                className="galleryPrev"
                aria-label="Previous photo"
                onClick={(e) => {
                  e.stopPropagation();
                  step(-1);
                }}
              >
                <ChevronLeft />
              </button>
              <button
                type="button"
                className="galleryNext"
                aria-label="Next photo"
                onClick={(e) => {
                  e.stopPropagation();
                  step(1);
                }}
              >
                <ChevronRight />
              </button>
              <span className="galleryCount">
                {index + 1} of {ids.length}
              </span>
            </>
          )}
        </div>
      )}
    </>
  );
}

function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  return (
    <dialog
      className="buySheet"
      ref={ref}
      aria-labelledby="sheetTitle"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (
          ref.current &&
          e.target === ref.current &&
          e.clientX < ref.current.getBoundingClientRect().left
        ) {
          close();
        }
      }}
    >
      <div className="between sheetTitle">
        <h2 id="sheetTitle">{title}</h2>
        <button type="button" aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}

/** "40 pieces", "1 piece", "12 boxes"; short units like "kg" stay as they are. */
/** "colour" / "color" -> "Colour", "size" -> "Size". */
function attrLabel(key: string) {
  const k = key.trim().toLowerCase();
  if (k === "color" || k === "colour") return "Colour";
  return k.charAt(0).toUpperCase() + k.slice(1);
}

function unitCount(n: number, unit: string | null | undefined) {
  const u = unit || "piece";
  if (n === 1 || u.length <= 2 || !/^[a-z]+$/i.test(u)) return `${n} ${u}`;
  return `${n} ${/(s|x|ch|sh)$/i.test(u) ? `${u}es` : `${u}s`}`;
}

function Stepper({
  p,
  qty,
  set,
}: {
  p: WebChatProductView;
  qty: number;
  set: (n: number) => void;
}) {
  return (
    <div className="buyStep">
      <button
        type="button"
        aria-label={`Decrease ${p.name}`}
        disabled={qty <= p.moq}
        onClick={() => set(qty - 1)}
      >
        <Minus />
      </button>
      <b>{qty}</b>
      <button
        type="button"
        aria-label={`Increase ${p.name}`}
        disabled={qty >= p.stock}
        onClick={() => set(qty + 1)}
      >
        <Plus />
      </button>
    </div>
  );
}

type SheetMode =
  | ""
  | "Product details"
  | "Your bag"
  | "Review quote"
  | "Quote sent"
  | "Shopping assistant";

export function WebChatClient({
  orgId,
  businessName,
  catalogue,
  look,
}: {
  orgId: string;
  businessName: string;
  catalogue: WebChatProductView[];
  /** The business's own store front (src/lib/store-look.ts). */
  look: { headline: string; tagline: string; accent: string; heroProductIds: string[]; bannerSrc: string | null };
}) {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("");
  const [available, setAvailable] = useState(false);
  const [saved, setSaved] = useState<string[]>([]);
  const [favorites, setFavorites] = useState(false);

  const [mode, setMode] = useState<SheetMode>("");
  const [product, setProduct] = useState<WebChatProductView | null>(null);
  const [qty, setQty] = useState(1);
  const [bag, setBag] = useState<Record<string, number>>({});
  const [city, setCity] = useState("");
  const [note, setNote] = useState("");

  // Live web-chat state
  const [messages, setMessages] = useState<WebChatMessageView[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const previewUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");

  const anchorRef = useRef<HTMLElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);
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
    if (threadRef.current) {
      threadRef.current.scrollTop = threadRef.current.scrollHeight;
    }
  }, [messages.length, sending, mode]);

  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  // The shop's own products, not a stock photo: a spice trader's store shouldn't show dresses.
  const catalogueById = useMemo(() => new Map(catalogue.map((p) => [p.id, p])), [catalogue]);
  // The owner's featured products first, then the newest photos to fill up to three.
  const heroPhotos = useMemo(() => {
    const withPhoto = catalogue.filter((p) => p.imageId);
    const chosen = look.heroProductIds.map((id) => withPhoto.find((p) => p.id === id)).filter((p): p is WebChatProductView => Boolean(p));
    return chosen.length > 0 ? chosen : withPhoto.slice(0, 3);
  }, [catalogue, look.heroProductIds]);

  const list = useMemo(() => {
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const filtered = catalogue.filter((p) => {
      if (favorites && !saved.includes(p.id)) return false;
      if (available && p.stock < p.moq) return false;
      if (words.length === 0) return true;
      const haystack = [p.name, p.sku, p.variant ?? ""].join(" ").toLowerCase();
      return words.every((w) => haystack.includes(w));
    });
    if (sort === "low") filtered.sort((a, b) => a.priceCents - b.priceCents);
    if (sort === "high") filtered.sort((a, b) => b.priceCents - a.priceCents);
    if (sort === "name") filtered.sort((a, b) => a.name.localeCompare(b.name));
    // One card per item: its other sizes and colours are picked inside the product sheet.
    const seen = new Set<string>();
    return filtered.filter((p) => {
      const k = nameKey(p.name);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [catalogue, search, sort, available, favorites, saved]);

  // Every option of each item, for "3 options", "from" prices and the in-bag count.
  const optionsOf = useMemo(() => {
    const m = new Map<string, WebChatProductView[]>();
    for (const p of catalogue) {
      const k = nameKey(p.name);
      m.set(k, [...(m.get(k) ?? []), p]);
    }
    return m;
  }, [catalogue]);

  const bagLines = useMemo(() => {
    const lines = catalogue
      .filter(
        (p) =>
          Number.isInteger(bag[p.id]) &&
          bag[p.id] >= p.moq &&
          bag[p.id] <= p.stock,
      )
      .map((p) => ({
        p,
        qty: bag[p.id],
        amountCents: p.priceCents * bag[p.id],
      }));
    const count = lines.reduce((n, l) => n + l.qty, 0);
    const totalCents = lines.reduce((n, l) => n + l.amountCents, 0);
    const currency = lines[0]?.p.currency ?? catalogue[0]?.currency ?? "NGN";
    return { lines, count, totalCents, currency };
  }, [catalogue, bag]);

  function updateBag(p: WebChatProductView, n: number) {
    setBag((prev) => {
      const next = { ...prev };
      if (n <= 0) {
        delete next[p.id];
      } else {
        next[p.id] = n;
      }
      return next;
    });
  }

  // Other variants of the open product (same name), for the size/colour picker.
  const siblings = product ? catalogue.filter((p) => nameKey(p.name) === nameKey(product.name)) : [];

  // Size, colour, etc. across those variants: one row each, sizes in S, M, L order.
  const optionGroups: { key: string; label: string; values: string[] }[] = [];
  for (const p of siblings) {
    for (const [key, value] of Object.entries(p.attrs)) {
      let g = optionGroups.find((x) => x.key === key);
      if (!g) {
        g = { key, label: attrLabel(key), values: [] };
        optionGroups.push(g);
      }
      if (!g.values.includes(value)) g.values.push(value);
    }
  }
  for (const g of optionGroups) g.values = sortOptionValues(g.values);

  // Prefer the variant that keeps every other choice; otherwise any with this value.
  function pickOption(key: string, value: string) {
    if (!product) return;
    const want = { ...product.attrs, [key]: value };
    const exact = siblings.find((p) =>
      Object.entries(want).every(([k, v]) => p.attrs[k] === v)
    );
    const next = exact ?? siblings.find((p) => p.attrs[key] === value);
    if (next && next.id !== product.id) openDetails(next);
  }

  function openDetails(p: WebChatProductView) {
    setProduct(p);
    setQty(bag[p.id] || p.moq);
    setMode("Product details");
  }

  function resetFilters() {
    setSearch("");
    setAvailable(false);
    setFavorites(false);
    setSort("");
  }

  function renderHeart(p: WebChatProductView) {
    const on = saved.includes(p.id);
    return (
      <button
        type="button"
        className="saveStyle"
        aria-pressed={on}
        aria-label={`${on ? "Unsave " : "Save "}${p.name}`}
        onClick={() =>
          setSaved((prev) =>
            on ? prev.filter((id) => id !== p.id) : [...prev, p.id],
          )
        }
      >
        <Heart fill={on ? "currentColor" : "none"} />
      </button>
    );
  }

  async function submitMessage(
    messageText: string,
    attachedFile: File | null,
    replySnippet: string | null,
  ): Promise<boolean> {
    const trimmed = messageText.trim();
    if ((!trimmed && !attachedFile) || sending) return false;

    setError(null);
    setSending(true);

    const form = new FormData();
    if (trimmed) form.append("text", trimmed);
    if (name.trim()) form.append("name", name.trim());
    if (phone.trim()) form.append("phone", phone.trim());
    if (replySnippet) form.append("replyTo", replySnippet);
    const bagLines = Object.entries(bag)
      .filter(([, qty]) => qty > 0)
      .map(([productId, quantity]) => ({ productId, quantity }));
    if (bagLines.length > 0) form.append("bag", JSON.stringify(bagLines));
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
        return false;
      }
      if (data.messages) setMessages(data.messages);
      return true;
    } catch {
      setError("Network error. Please check your connection and try again.");
      setText(trimmed);
      return false;
    } finally {
      setSending(false);
    }
  }

  function askAboutProduct(p: WebChatProductView) {
    const label = p.variant ? `${p.name} (${p.variant})` : p.name;
    setMode("Shopping assistant");
    void submitMessage(
      `Hi! I'd like to ask about ${label} (SKU ${p.sku}) - how much and is it ready to order?`,
      null,
      null,
    );
  }

  async function submitQuoteRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!city.trim() || bagLines.count === 0 || sending) return;
    const summaryLines = bagLines.lines
      .map(
        ({ p, qty: q, amountCents }) =>
          `- ${p.name}${p.variant ? ` (${p.variant})` : ""} x ${q} = ${formatMoney(amountCents, p.currency)}`,
      )
      .join("\n");
    const quoteMsg = [
      `Quote request from storefront:`,
      summaryLines,
      `Subtotal: ${formatMoney(bagLines.totalCents, bagLines.currency)} (${bagLines.count} ${bagLines.count === 1 ? "unit" : "units"})`,
      `Delivery city: ${city.trim()}`,
      note.trim() ? `Notes: ${note.trim()}` : null,
    ]
      .filter(Boolean)
      .join("\n");

    const ok = await submitMessage(quoteMsg, null, null);
    if (ok) {
      setMode("Quote sent");
    }
  }

  const scrollToBrowse = () =>
    anchorRef.current?.scrollIntoView({ block: "start" });

  const complete = mode === "Quote sent";

  return (
    <div className="boutique" style={{ "--blue": look.accent } as React.CSSProperties}>
      <div className="buyerNav">
        <div className="buyWidth">
          <button
            type="button"
            className="merchant"
            onClick={() => {
              resetFilters();
              window.scrollTo(0, 0);
            }}
          >
            <span>
              <Store />
            </span>
            {businessName}
          </button>

          <label className="buyerSearch">
            <Search />
            <input
              type="search"
              aria-label="Search products"
              placeholder="Search products"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") scrollToBrowse();
              }}
            />
          </label>

          <button
            type="button"
            className="savedNav"
            aria-label="Saved styles"
            aria-pressed={favorites}
            onClick={() => {
              setSearch("");
              setAvailable(false);
              setSort("");
              setFavorites((v) => !v);
              window.scrollTo(0, 0);
            }}
          >
            <Heart fill={favorites ? "currentColor" : "none"} />
            <span>Saved</span>
            {saved.length || ""}
          </button>

          <button
            type="button"
            className="openBag"
            onClick={() => setMode("Your bag")}
          >
            <ShoppingBag />
            <span>Bag</span>
            <b>{bagLines.count}</b>
          </button>
        </div>
      </div>

      <div className="buyWidth">
        {!favorites && !search && (
          <section className={look.bannerSrc ? "buyHero hasBanner" : "buyHero"}>
            {look.bannerSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="heroBanner" src={look.bannerSrc} alt="" />
            ) : heroPhotos.length > 0 && (
              <div className="heroPhotos" aria-hidden="true">
                {heroPhotos.map((p) => (
                  <ProductPhoto key={p.id} orgId={orgId} item={p} />
                ))}
              </div>
            )}
            <div className="heroCopy">
              <h1>{look.headline}</h1>
              <p>{look.tagline}</p>
              <button type="button" onClick={scrollToBrowse}>
                Shop collection <ArrowDown />
              </button>
            </div>
          </section>
        )}

        <section className="browseStyles" ref={anchorRef}>
          <div className="between">
            <h2>
              {favorites
                ? "Saved styles"
                : search
                  ? "Search results"
                  : "Shop collection"}{" "}
              <small>{list.length}</small>
            </h2>
            <label className="sortStyles">
              <ArrowUpDown />
              <select
                value={sort}
                aria-label="Sort styles"
                onChange={(e) => setSort(e.target.value)}
              >
                <option value="">Featured</option>
                <option value="low">Price: low to high</option>
                <option value="high">Price: high to low</option>
                <option value="name">Name A-Z</option>
              </select>
            </label>
          </div>

          <div className="buyFilters">
            <button
              type="button"
              aria-pressed={!available}
              onClick={() => setAvailable(false)}
            >
              All products
            </button>
            <label>
              <input
                type="checkbox"
                checked={available}
                onChange={(e) => setAvailable(e.target.checked)}
              />
              In stock only
            </label>
          </div>

          <div className="styleGrid">
            {list.map((p) => {
              const options = optionsOf.get(nameKey(p.name)) ?? [p];
              const many = options.length > 1;
              const fromCents = Math.min(...options.map((o) => o.priceCents));
              const inBag = options.reduce((n, o) => n + (bag[o.id] ?? 0), 0);
              return (
              <div className="styleCard" key={p.id}>
                <button
                  type="button"
                  className="openStyle"
                  onClick={() => openDetails(p)}
                >
                  <ProductPhoto orgId={orgId} item={p} />
                  <strong>{p.name}</strong>
                  {many ? <small>{options.length} options</small> : p.moq > 1 && <small>Min. {p.moq}</small>}
                </button>
                {renderHeart(p)}
                <div className="between">
                  <b>
                    {many && fromCents < p.priceCents ? "From " : ""}
                    {formatMoney(many ? fromCents : p.priceCents, p.currency)}
                  </b>
                  {!many && p.stock < p.moq ? (
                    <small>Sold out</small>
                  ) : inBag ? (
                    <button
                      type="button"
                      className="inBag"
                      onClick={() => setMode("Your bag")}
                    >
                      <Check />
                      {inBag} in bag
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="addStyle"
                      aria-label={`Add ${p.name}`}
                      // A minimum above 1 used to drop that many in the bag with no warning; show the
                      // product sheet so the buyer sees the minimum and quantity before adding.
                      onClick={() => (p.moq > 1 || many ? openDetails(p) : updateBag(p, 1))}
                    >
                      <Plus />
                    </button>
                  )}
                </div>
              </div>
              );
            })}
          </div>

          {!list.length && (
            <div className="noStyles">
              <h2>
                {favorites && !saved.length
                  ? "No saved styles yet"
                  : "No matching styles"}
              </h2>
              <p>
                {favorites && !saved.length
                  ? "Tap the heart on a style to keep it here."
                  : "Try another search or filter."}
              </p>
              <button type="button" className="link" onClick={resetFilters}>
                Browse all styles
              </button>
            </div>
          )}
        </section>

        <div className="storeFoot">
          <span>Powered by Dispatch</span>
          <button
            type="button"
            className="link"
            onClick={() => setMode("Shopping assistant")}
          >
            Chat with {businessName} <ArrowRight size={15} />
          </button>
        </div>
      </div>

      <button
        type="button"
        className="chatFab"
        onClick={() => setMode("Shopping assistant")}
        aria-label="Chat with shop"
      >
        <MessageCircle />
        <span>Chat with us</span>
      </button>

      {mode && (
        <Sheet key={mode} title={mode} close={() => setMode("")}>
          {mode === "Product details" && product && (
            <>
              <div className="detailPhoto">
                <DetailGallery orgId={orgId} item={product} />
                {renderHeart(product)}
              </div>
              <div className="detailHead">
                <small className="detailSku">SKU {product.sku}</small>
                <h2>{product.name}</h2>
                <b className="unitPrice">
                  {formatMoney(product.priceCents, product.currency)}{" "}
                  <small>per {product.unit || "piece"}</small>
                </b>
              </div>

              {/* One row per attribute (Size, Colour). A single value still shows, already selected. */}
              {optionGroups.length > 0 ? (
                <div className="detailOptions">
                  {optionGroups.map((g) => (
                    <div key={g.key} className="optionGroup">
                      <span>{g.label}</span>
                      <div className="styleOptions" role="group" aria-label={g.label}>
                        {g.values.map((v) => (
                          <button
                            type="button"
                            key={v}
                            aria-pressed={product.attrs[g.key] === v}
                            onClick={() => pickOption(g.key, v)}
                          >
                            {v}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                siblings.length > 1 && (
                  <div className="optionGroup">
                    <span>Options</span>
                    <div className="styleOptions" role="group" aria-label="Options">
                      {siblings.map((p) => (
                        <button
                          type="button"
                          key={p.id}
                          aria-pressed={product.id === p.id}
                          onClick={() => openDetails(p)}
                        >
                          {p.variant || formatMoney(p.priceCents, p.currency)}
                        </button>
                      ))}
                    </div>
                  </div>
                )
              )}

              <div className="detailFacts">
                <div className="between">
                  <span>Available stock</span>
                  <b>{unitCount(product.stock, product.unit)}</b>
                </div>
                {product.stock >= product.moq && (
                  <div className="between">
                    <span>
                      Quantity
                      <small>Minimum {unitCount(product.moq, product.unit)}</small>
                    </span>
                    <Stepper p={product} qty={qty} set={setQty} />
                  </div>
                )}
              </div>

              {product.stock >= product.moq && (
                <div className="between detailTotal">
                  <span>Order total</span>
                  <b>{formatMoney(product.priceCents * qty, product.currency)}</b>
                </div>
              )}

              <button
                type="button"
                className="buyAction"
                disabled={product.stock < product.moq}
                onClick={() => {
                  updateBag(product, qty);
                  setMode("Your bag");
                }}
              >
                {product.stock < product.moq ? "Unavailable" : bag[product.id] ? "Update bag" : "Add to bag"}
              </button>
              <button
                type="button"
                className="buySecondary"
                onClick={() => askAboutProduct(product)}
              >
                <MessageCircle />
                Ask about this item
              </button>

              <small className="detailNote">Delivery and final pricing are confirmed by the shop.</small>
            </>
          )}

          {(mode === "Your bag" ||
            mode === "Review quote" ||
            mode === "Quote sent") && (
            <>
              {complete && (
                <div className="quoteDone">
                  <Check />
                  <h2>Quote request sent</h2>
                  <p>
                    {businessName} has received your request in chat and will
                    confirm delivery and payment details.
                  </p>
                </div>
              )}

              {bagLines.lines.map(({ p, qty: lineQty, amountCents }) => (
                <div className="bagLine" key={p.id}>
                  <ProductPhoto orgId={orgId} item={p} />
                  <div>
                    <b>{p.name}</b>
                    <small className="bagMeta">
                      {lineQty} × {formatMoney(p.priceCents, p.currency)}
                    </small>
                    {p.variant && <small className="bagMeta">{p.variant}</small>}
                    {mode === "Your bag" && (
                      <span className="bagStep">
                        <Stepper
                          p={p}
                          qty={lineQty}
                          set={(n) => updateBag(p, n)}
                        />
                        {p.moq > 1 && <small>Min. {p.moq}</small>}
                      </span>
                    )}
                  </div>
                  <div>
                    <b>{formatMoney(amountCents, p.currency)}</b>
                    {mode === "Your bag" && (
                      <button
                        type="button"
                        aria-label={`Remove ${p.name}`}
                        onClick={() => updateBag(p, 0)}
                      >
                        <Trash2 />
                      </button>
                    )}
                  </div>
                </div>
              ))}

              {!bagLines.count ? (
                <div className="noStyles">
                  <ShoppingBag />
                  <h2>Your bag is empty</h2>
                  <button
                    type="button"
                    className="buyLink"
                    onClick={() => setMode("")}
                  >
                    Continue shopping
                  </button>
                </div>
              ) : (
                <>
                  <div className="between">
                    <b>
                      Subtotal ({bagLines.count}{" "}
                      {bagLines.count === 1 ? "unit" : "units"})
                    </b>
                    <b>{formatMoney(bagLines.totalCents, bagLines.currency)}</b>
                  </div>
                  <small>
                    Delivery and final pricing are confirmed by the shop.
                  </small>

                  {mode === "Your bag" ? (
                    <>
                      <button
                        type="button"
                        className="buyAction"
                        onClick={() => setMode("Review quote")}
                      >
                        Request quote <ArrowRight />
                      </button>
                      <button
                        type="button"
                        className="buyLink"
                        onClick={() => setMode("")}
                      >
                        Continue shopping
                      </button>
                    </>
                  ) : complete ? (
                    <>
                      <b>Delivery city: {city}</b>
                      {note && <p>{note}</p>}
                      <button
                        type="button"
                        className="buyAction"
                        onClick={() => {
                          setBag({});
                          setCity("");
                          setNote("");
                          setMode("Shopping assistant");
                        }}
                      >
                        View in chat <ArrowRight />
                      </button>
                      <button
                        type="button"
                        className="buyLink"
                        onClick={() => {
                          setBag({});
                          setCity("");
                          setNote("");
                          setMode("");
                          resetFilters();
                        }}
                      >
                        Continue shopping
                      </button>
                    </>
                  ) : (
                    <form onSubmit={submitQuoteRequest}>
                      <label>
                        Your name (optional)
                        <input
                          type="text"
                          maxLength={80}
                          placeholder="e.g. Funmilayo Adebayo"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                        />
                      </label>
                      <label>
                        Phone / WhatsApp (optional)
                        <input
                          type="tel"
                          maxLength={40}
                          placeholder="e.g. +234 800 000 0000"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                        />
                      </label>
                      <label>
                        Delivery city
                        <input
                          required
                          maxLength={70}
                          placeholder="e.g. Lagos"
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                        />
                      </label>
                      <label>
                        Notes (optional)
                        <textarea
                          maxLength={400}
                          placeholder="Ask about bulk pricing or delivery timing"
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                        />
                      </label>
                      {error && <small role="alert">{error}</small>}
                      <button
                        type="submit"
                        className="buyAction"
                        disabled={!city.trim() || sending}
                      >
                        {sending ? "Sending request..." : "Send quote request"}
                      </button>
                      <button
                        type="button"
                        className="buyLink"
                        onClick={() => setMode("Your bag")}
                      >
                        Edit bag
                      </button>
                    </form>
                  )}
                </>
              )}
            </>
          )}

          {mode === "Shopping assistant" && (
            <>
              <div className="between" style={{ fontSize: 13 }}>
                <small>{businessName}</small>
                <button
                  type="button"
                  className="link"
                  style={{ fontSize: 13 }}
                  onClick={() => setShowDetails((v) => !v)}
                >
                  <User size={14} />
                  {name.trim() ? name.trim().split(/\s+/)[0] : "Your details"}
                </button>
              </div>

              {showDetails && (
                <div
                  style={{
                    display: "grid",
                    gap: 8,
                    padding: 12,
                    background: "#f6f7fa",
                    borderRadius: 12,
                  }}
                >
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name (optional)"
                    style={{
                      border: "1px solid #dbe0eb",
                      borderRadius: 9,
                      padding: "9px 11px",
                      fontSize: 13,
                      background: "white",
                    }}
                  />
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Phone / WhatsApp (optional)"
                    style={{
                      border: "1px solid #dbe0eb",
                      borderRadius: 9,
                      padding: "9px 11px",
                      fontSize: 13,
                      background: "white",
                    }}
                  />
                </div>
              )}

              <div className="buyerThread" ref={threadRef}>
                <span className="bubble">
                  <Store />
                </span>
                <p className="botBubble">
                  Welcome to {businessName}. Ask about stock, bulk pricing,
                  delivery, or attach a photo or transfer receipt.
                </p>

                {loadingInitial ? (
                  <small>Loading conversation...</small>
                ) : messages.length === 0 ? (
                  <div className="styleOptions">
                    {["Bulk discounts", "Delivery options"].map((t) => (
                      <button
                        type="button"
                        key={t}
                        onClick={() => void submitMessage(t, null, null)}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                ) : (
                  messages.map((m, index) => {
                    const inbound = m.direction === "INBOUND";
                    const cards = inbound ? [] : (m.cards ?? []);
                    const newest = index === messages.length - 1;
                    const displayBody = cleanDisplayBody(
                      m.body,
                      m.attachments.length > 0,
                    );
                    const quoted = splitReplyQuote(displayBody);
                    const replySnippet = (quoted.text || displayBody || m.body).slice(0, 80);

                    return (
                      <React.Fragment key={m.id}>
                      <SwipeToReply
                        className={inbound ? "userBubble" : "botBubble"}
                        onReply={() => setReplyTo(replySnippet)}
                      >
                        {!inbound && (
                          <small style={{ marginBottom: 4 }}>
                            {m.sender === "STAFF"
                              ? `${businessName} Team`
                              : "Assistant"}
                          </small>
                        )}
                        {m.attachments.length > 0 && (
                          <div
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              gap: 8,
                              marginBottom: displayBody ? 8 : 0,
                            }}
                          >
                            {m.attachments.map((att) => (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                key={att.id}
                                src={`/api/chat/${orgId}/attachments/${att.id}`}
                                alt="Attachment"
                                style={{
                                  maxHeight: 220,
                                  width: "100%",
                                  borderRadius: 10,
                                  objectFit: "cover",
                                }}
                              />
                            ))}
                          </div>
                        )}
                        {quoted.quote && (
                          <span className="replyQuote">{quoted.quote}</span>
                        )}
                        {quoted.text && (
                          <p style={{ whiteSpace: "pre-wrap" }}>
                            {renderBodyWithLinks(quoted.text)}
                          </p>
                        )}
                      </SwipeToReply>
                      {cards.length > 0 && (
                        <ChatCards
                          cards={cards}
                          orgId={orgId}
                          findProduct={(id) => catalogueById.get(id)}
                          bagQty={(id) => bag[id] ?? 0}
                          onOpen={(p) => openDetails(p)}
                          onAdd={(p) => updateBag(p, Math.max(bag[p.id] ?? 0, p.moq))}
                          onChoice={(o) => void submitMessage(o, null, null)}
                          choicesActive={newest && !sending}
                        />
                      )}
                      </React.Fragment>
                    );
                  })
                )}

                {sending && (
                  <div className="botBubble">Checking stock...</div>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitMessage(text, file, replyTo);
                }}
              >
                {error && <small role="alert">{error}</small>}

                {replyTo && (
                  <div
                    className="between"
                    style={{
                      background: "#f5f6fa",
                      borderRadius: 10,
                      padding: "8px 12px",
                      fontSize: 13,
                    }}
                  >
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                      Replying to: {replyTo}
                    </span>
                    <button
                      type="button"
                      aria-label="Cancel reply"
                      onClick={() => setReplyTo(null)}
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}

                {previewUrl && (
                  <div
                    className="between"
                    style={{
                      background: "#f5f6fa",
                      borderRadius: 12,
                      padding: 8,
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={previewUrl}
                      alt="Selected upload"
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: 8,
                        objectFit: "cover",
                      }}
                    />
                    <small style={{ flex: 1 }}>Photo or receipt attached</small>
                    <button
                      type="button"
                      aria-label="Remove photo"
                      onClick={() => setFile(null)}
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}

                <div className="buyerSearch">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: "none" }}
                    onChange={(e) => {
                      const picked = e.target.files?.[0];
                      if (picked) setFile(picked);
                      e.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    aria-label="Attach photo or receipt"
                    disabled={sending}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <ImagePlus />
                  </button>
                  <input
                    aria-label="Message"
                    placeholder="Ask about a product or send receipt..."
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    disabled={sending}
                  />
                  <button
                    type="submit"
                    aria-label="Send"
                    disabled={sending || (!text.trim() && !file)}
                  >
                    <Send />
                  </button>
                </div>
              </form>
            </>
          )}
        </Sheet>
      )}
    </div>
  );
}

/**
 * A chat bubble you swipe right to reply to, like WhatsApp. With a mouse, a small reply arrow shows
 * on hover instead; it takes no space in the bubble.
 */
function SwipeToReply({ className, onReply, children }: { className: string; onReply: () => void; children: React.ReactNode }) {
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; y: number; horizontal: boolean | null } | null>(null);
  const TRIGGER = 56;
  return (
    <div
      className={`${className} swipeReply`}
      style={dx ? { transform: `translateX(${dx}px)`, transition: "none" } : undefined}
      onTouchStart={(e) => {
        const t = e.touches[0];
        start.current = { x: t.clientX, y: t.clientY, horizontal: null };
      }}
      onTouchMove={(e) => {
        const s = start.current;
        if (!s) return;
        const t = e.touches[0];
        const mx = t.clientX - s.x;
        const my = t.clientY - s.y;
        if (s.horizontal === null && (Math.abs(mx) > 8 || Math.abs(my) > 8)) s.horizontal = Math.abs(mx) > Math.abs(my);
        if (s.horizontal) setDx(Math.max(0, Math.min(80, mx)));
      }}
      onTouchEnd={() => {
        if (dx >= TRIGGER) {
          onReply();
          navigator.vibrate?.(10);
        }
        start.current = null;
        setDx(0);
      }}
      onTouchCancel={() => {
        start.current = null;
        setDx(0);
      }}
    >
      <span className="swipeReplyIcon" style={{ opacity: Math.min(1, dx / TRIGGER) }} aria-hidden>
        <Reply size={16} />
      </span>
      {children}
      <button type="button" className="hoverReply" onClick={onReply} aria-label="Reply to this message">
        <Reply size={15} />
      </button>
    </div>
  );
}
