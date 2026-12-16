"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  CheckCheck,
  Menu,
  Package,
  X,
} from "lucide-react";

export function DispatchWordmark() {
  return (
    <span className="wordmark">
      <svg viewBox="0 0 34 34" aria-hidden="true">
        <path
          fill="var(--blue)"
          d="M2 9Q2 3 8 3H26Q32 3 32 9V22Q32 28 26 28H14L7 33V28Q2 27 2 22Z"
        />
        <path
          stroke="#deff5c"
          strokeWidth="3.4"
          d="m10 15 5 5 9-10"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      Dispatch
    </span>
  );
}

const NAV_LINKS = [
  ["how", "How it works"],
  ["features", "Features"],
  ["pricing", "Pricing"],
  ["faq", "FAQ"],
] as const;

export function LandingHeader() {
  const [menu, setMenu] = useState(false);

  return (
    <div className="topline">
      <div className="bound siteNav">
        <Link href="#home" aria-label="Dispatch home">
          <DispatchWordmark />
        </Link>
        <div className={`anchors ${menu ? "expanded" : ""}`}>
          {NAV_LINKS.map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              onClick={(e) => {
                e.preventDefault();
                setMenu(false);
                document.getElementById(id)?.scrollIntoView({
                  behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
                    ? "instant"
                    : "smooth",
                });
              }}
            >
              {label}
            </a>
          ))}
          <Link href="/login" className="mobileLogin" onClick={() => setMenu(false)}>
            Sign in
          </Link>
        </div>
        <div className="siteActions">
          <Link href="/login" className="demoText">
            Sign in
          </Link>
          <Link href="/login" className="pill ink">
            Get started <ArrowUpRight />
          </Link>
          <button
            type="button"
            aria-label="Toggle navigation"
            aria-expanded={menu}
            className="menuSite"
            onClick={() => setMenu((v) => !v)}
          >
            {menu ? <X /> : <Menu />}
          </button>
        </div>
      </div>
    </div>
  );
}

const STEPS = [
  [
    "Bring chats together",
    "See incoming WhatsApp messages in a shared inbox. Assign a teammate so every buyer has a person to follow up with.",
  ],
  [
    "Turn a message into an order",
    "Dispatch suggests catalogue matches, quantities and prices. Check the draft before you confirm it.",
  ],
  [
    "Track payment and delivery",
    "Reserve the right stock, record payment evidence and see which orders are ready to ship.",
  ],
] as const;

export function LandingWalkthrough() {
  const [step, setStep] = useState(0);

  return (
    <section id="how" className="bound flow">
      <div>
        <span className="eyeline">How it works</span>
        <h2>
          One conversation.
          <br />
          One clear order.
        </h2>
        {STEPS.map(([name, copy], i) => (
          <button
            key={name}
            type="button"
            aria-expanded={step === i}
            onClick={() => setStep(i)}
          >
            <span>0{i + 1}</span>
            <div>
              <b>{name}</b>
              {step === i && <p>{copy}</p>}
            </div>
          </button>
        ))}
      </div>
      <div className="flowDemo">
        <div key={step}>
          <div className="buyer">
            <span className="avatar">FA</span>
            <b>
              Funmilayo Adebayo
              <small>
                {
                  [
                    "WhatsApp · Just now",
                    "Draft · ORD-1004",
                    "Order · ORD-1004",
                  ][step]
                }
              </small>
            </b>
          </div>
          {step === 0 ? (
            <>
              <p className="chatQuote">
                Do you have the Ankara set in red? I need 12 in size M.
              </p>
              <div className="between">
                <small>Assigned to Lois</small>
                <span className="avatar">L</span>
              </div>
            </>
          ) : step === 1 ? (
            <>
              <div className="simple">
                <span className="goods">
                  <Package size={20} />
                </span>
                <strong>
                  Ankara Two-Piece Set
                  <small>Red / M · 12 × ₦18,500</small>
                </strong>
              </div>
              <div className="between">
                <p>Order total</p>
                <b>₦222,000</b>
              </div>
            </>
          ) : (
            <>
              {["12 sets reserved", "₦222,000 received", "Ready to ship"].map(
                (t) => (
                  <div key={t} className="simple">
                    <CheckCheck color="#008656" />
                    {t}
                  </div>
                ),
              )}
            </>
          )}
          <button type="button" onClick={() => setStep((step + 1) % 3)}>
            {["See the draft", "Confirm sample order", "Replay demo"][step]}{" "}
            <ArrowRight />
          </button>
        </div>
      </div>
    </section>
  );
}
