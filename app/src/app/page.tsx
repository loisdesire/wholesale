import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  MessageCircle,
  Play,
  Plus,
  Sparkles,
  Store,
  Users,
} from "lucide-react";
import "./landing.css";
import {
  DispatchWordmark,
  LandingHeader,
  LandingWalkthrough,
} from "@/components/landing-walkthrough";

function Star() {
  return (
    <svg className="flare" viewBox="0 0 44 44" aria-hidden="true">
      <path
        d="M22 0C25 16 28 19 44 22C28 25 25 28 22 44C19 28 16 25 0 22C16 19 19 16 22 0"
        fill="currentColor"
      />
    </svg>
  );
}

function Parcel() {
  return (
    <div className="parcel">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/parcel.webp"
        alt="Dispatch parcel sealed with blue tape, with a floating chat bubble"
        fetchPriority="high"
      />
      <svg
        className="flight"
        viewBox="0 0 540 520"
        fill="none"
        aria-hidden="true"
      >
        <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M47 166 Q9 230 39 250 C72 273 74 213 32 229 C-7 248 3 319 50 348"
            strokeDasharray="5 7"
            strokeWidth="2.5"
          />
          <path d="M31 348L53 352L49 330" strokeWidth="3" />
          <path d="M62 90L35 83M71 71L50 49M89 58L84 33" strokeWidth="5" />
        </g>
      </svg>
      <div className="sparkPair">
        <Star />
        <Star />
      </div>
      <div className="pop request">
        <span className="avatar">FA</span>
        <span>
          <b>Funmilayo</b>
          <small>I’ll take 12 in red, please!</small>
        </span>
      </div>
      <div className="pop confirmed">
        <span>
          <Check strokeWidth={3} />
        </span>
        <div>
          <b>Order confirmed</b>
          <small>₦222,000 · 12 items</small>
        </div>
      </div>
    </div>
  );
}

const FEATURES = [
  {
    icon: Store,
    title: "A shop link worth sharing",
    copy: "Give buyers a visual catalogue where they can check prices and request a quote.",
    href: "/chat/adaeze",
    label: "Browse a sample shop",
  },
  {
    icon: Sparkles,
    title: "A second pair of eyes",
    copy: "Spot unpaid orders, messages waiting on replies and products running low.",
    href: "/login",
    label: "Visit the AI desk",
  },
  {
    icon: Users,
    title: "A history for every buyer",
    copy: "See orders, payment balances and notes together before you reply.",
    href: "/login",
    label: "See customer profiles",
  },
];

const PLANS = [
  { name: "Starter", price: 15000, seats: 2, orders: 100, replies: 300 },
  { name: "Growth", price: 35000, seats: 5, orders: 500, replies: 1500 },
  { name: "Scale", price: 75000, seats: 20, orders: 2000, replies: 6000 },
];

const FAQ = [
  [
    "Do my buyers need an app?",
    "No. Buyers can keep messaging you on WhatsApp or use your shared storefront link in their browser.",
  ],
  [
    "Does AI confirm orders automatically?",
    "No. AI can help match items and draft replies. Your team checks the details and confirms the order. You can pause assistance for individual chats.",
  ],
  [
    "Can my team work in the same inbox?",
    "Yes. Assign a conversation to one person and keep messages and order details together when someone else takes over.",
  ],
  [
    "Can I try Dispatch with sample data?",
    "Yes. Choose Explore demo to open a sample workspace. No live messages or payments are sent, and changes reset when you refresh.",
  ],
] as const;

const FOOTER_LINKS = [
  ["#how", "How it works"],
  ["#features", "Features"],
  ["#pricing", "Pricing"],
  ["#faq", "FAQ"],
] as const;

export default function LandingPage() {
  return (
    <div className="marketing" id="home">
      <LandingHeader />

      <div className="bound splash">
        <div className="intro">
          <div className="whatsLabel">
            <MessageCircle size={16} strokeWidth={2.5} />
            Built for WhatsApp sellers
          </div>
          <h1>
            Chats come in.
            <br />
            <span>
              Orders{" "}
              <span className="scribble">
                go out.
                <svg
                  aria-hidden="true"
                  viewBox="0 0 280 21"
                  preserveAspectRatio="none"
                >
                  <path
                    d="M2 17 Q108 -8 271 5 Q286 8 274 13 Q130 8 8 21Z"
                    fill="currentColor"
                  />
                </svg>
              </span>
            </span>
          </h1>
          <p>
            Turn WhatsApp conversations into orders, track payments, and keep
            stock in sync. All in one workspace for your team.
          </p>
          <div className="siteActions">
            <Link href="/login" className="pill electric">
              Get started <ArrowRight />
            </Link>
            <Link href="/login" className="pill seeDemo">
              <Play fill="currentColor" /> Explore demo
            </Link>
          </div>
        </div>
        <Parcel />
      </div>

      <div className="belt">
        <div className="bound">
          {[
            "Shared inbox",
            "AI order drafts",
            "Inventory",
            "Payments",
            "Fulfilment",
          ].map((title, i) => (
            <React.Fragment key={title}>
              {i > 0 && <Star />}
              <span>{title}</span>
            </React.Fragment>
          ))}
        </div>
      </div>

      <LandingWalkthrough />

      <section id="features" className="capabilities">
        <div className="bound">
          <span className="eyeline">Features</span>
          <h2>Keep the whole shop in sync.</h2>
          <div className="featureShelf">
            {FEATURES.map(({ icon: Icon, title, copy, href, label }) => (
              <Link key={title} href={href}>
                <Icon />
                <h3>{title}</h3>
                <p>{copy}</p>
                <b>
                  {label} <ArrowUpRight size={16} />
                </b>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section id="pricing" className="bound pricing">
        <span className="eyeline">Pricing</span>
        <h2>Room to grow.</h2>
        <p>
          Preview plans in Nigerian naira. Prices and limits are illustrative.
        </p>
        <div className="rates">
          {PLANS.map((p, i) => (
            <div key={p.name}>
              <h3>{p.name}</h3>
              <div>
                <b>₦{p.price.toLocaleString("en-US")}</b> / month
              </div>
              {[
                `${p.seats} staff seats`,
                `${p.orders.toLocaleString()} orders per month`,
                `${p.replies.toLocaleString()} AI replies per month`,
              ].map((t) => (
                <p key={t}>
                  <Check size={16} />
                  {t}
                </p>
              ))}
              <Link
                href="/login"
                className={`pill ${i === 1 ? "electric" : "ink"}`}
              >
                Try {p.name} <ArrowRight />
              </Link>
            </div>
          ))}
        </div>
      </section>

      <section id="faq" className="bound questions">
        <h2>Good to know.</h2>
        <div>
          {FAQ.map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <Plus />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>

      <div className="outro">
        <Star />
        <h2>Ready for your next order?</h2>
        <Link href="/login" className="pill ink">
          Get started <ArrowRight />
        </Link>
      </div>

      <footer className="bound">
        <DispatchWordmark />
        {FOOTER_LINKS.map(([href, label]) => (
          <a key={href} href={href}>
            {label}
          </a>
        ))}
        <Link href="/login">
          Open workspace <ArrowUpRight />
        </Link>
      </footer>
    </div>
  );
}
