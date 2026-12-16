"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Menu, Sparkles, X } from "lucide-react";

const STEPS = [
  {
    num: "01",
    title: "Buyer messages you on WhatsApp or Web",
    desc: "A retailer asks for sizes, bulk pricing, or sends a photo of a style they want to restock.",
    channel: "WhatsApp · Blessing Nwachukwu",
    quote:
      "Good morning! Do you still have the Ankara two-piece in red? I need 12 in size M.",
    badge: "Awaiting reply",
    resultLabel: "AI draft ready",
    resultValue: "15 in stock · ₦222,000",
    cta: "Open in Inbox",
    href: "/login",
  },
  {
    num: "02",
    title: "AI matches catalogue SKUs & drafts the quote",
    desc: "Dispatch checks live stock counts, wholesale MOQ tiers, and drafts an accurate reply in seconds.",
    channel: "Drafted by AI · Live Stock",
    quote:
      "We do! 15 in stock. 12 × ₦18,500 comes to ₦222,000. Shall I confirm it for you?",
    badge: "99% stock match",
    resultLabel: "Draft status",
    resultValue: "Ready for 1-tap send",
    cta: "Try live storefront",
    href: "/chat/adaeze",
  },
  {
    num: "03",
    title: "One click turns the thread into an order",
    desc: "Stock is reserved automatically, an order reference is issued, and the buyer gets a clean invoice.",
    channel: "Order ORD-1004 · Reserved",
    quote:
      "Ankara Two-Piece (Red, M) × 12 reserved for Blessing Nwachukwu. Payment link sent.",
    badge: "Confirmed",
    resultLabel: "Order total",
    resultValue: "₦222,000 · Invoice ready",
    cta: "Preview order flow",
    href: "/login",
  },
  {
    num: "04",
    title: "Transfer receipt verified & rider dispatched",
    desc: "Buyers upload bank transfer receipts right in chat. Vision AI extracts amount, sender, and reference for instant approval.",
    channel: "Receipt Check · GTBank",
    quote:
      "Transfer receipt verified: ₦222,000 matched against ORD-1004. Marked Paid and queued for dispatch.",
    badge: "Paid & Verified",
    resultLabel: "Fulfilment",
    resultValue: "Dispatched to rider",
    cta: "Sign in to workspace",
    href: "/login",
  },
];

export function DispatchWordmark() {
  return (
    <span className="wordmark">
      <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <rect width="36" height="36" rx="10" fill="#304fff" />
        <path
          d="M11 18.6L15.6 23.2L25.2 13.2"
          stroke="#ffffff"
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span>Dispatch</span>
    </span>
  );
}

export function LandingHeader() {
  const [open, setOpen] = useState(false);

  return (
    <header className="siteHead">
      <div className="bound siteNav row">
        <Link href="/" aria-label="Dispatch home">
          <DispatchWordmark />
        </Link>

        <nav className={`anchors row ${open ? "expanded" : ""}`}>
          <a href="#walkthrough" onClick={() => setOpen(false)}>
            How it works
          </a>
          <a href="#features" onClick={() => setOpen(false)}>
            What&apos;s inside
          </a>
          <a href="#pricing" onClick={() => setOpen(false)}>
            Pricing
          </a>
          <a href="#faq" onClick={() => setOpen(false)}>
            FAQ
          </a>
        </nav>

        <div className="siteActions row">
          <Link href="/chat/adaeze" className="demoText" style={{ fontSize: 14, fontWeight: 560, color: "#4f5669" }}>
            Live storefront
          </Link>
          <Link href="/login" className="pill inkPill">
            Sign in
          </Link>
          <button
            type="button"
            className="menuSite"
            aria-label={open ? "Close navigation" : "Open navigation"}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>
    </header>
  );
}

export function LandingWalkthrough() {
  const [active, setActive] = useState(0);
  const step = STEPS[active];

  return (
    <section id="walkthrough">
      <div className="bound flow">
        <div>
          <span className="eyeline">How it works</span>
          <h2>From WhatsApp ping to paid parcel.</h2>
          <div>
            {STEPS.map((s, idx) => (
              <button
                key={s.num}
                type="button"
                aria-expanded={active === idx}
                onClick={() => setActive(idx)}
              >
                <span>{s.num}</span>
                <div>
                  <b>{s.title}</b>
                  {active === idx ? <p>{s.desc}</p> : null}
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="flowDemo">
          <div>
            <div className="between" style={{ gap: 10 }}>
              <span style={{ fontSize: 12.5, fontWeight: 620, color: "#54596b" }}>
                {step.channel}
              </span>
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 640,
                  padding: "4px 10px",
                  borderRadius: 999,
                  background: "#eef1ff",
                  color: "#304fff",
                }}
              >
                {step.badge}
              </span>
            </div>

            <div className="chatQuote">{step.quote}</div>

            <div className="between" style={{ fontSize: 13.5 }}>
              <span style={{ color: "#62687b" }}>{step.resultLabel}</span>
              <strong style={{ color: "#141927", fontWeight: 680 }}>{step.resultValue}</strong>
            </div>

            <Link href={step.href} className="flowCta">
              <span className="row" style={{ gap: 8 }}>
                <Sparkles className="h-4 w-4" />
                {step.cta}
              </span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
