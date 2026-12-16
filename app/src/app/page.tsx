import Link from "next/link";
import {
  ArrowRight,
  Check,
  Inbox,
  PackageCheck,
  Play,
  Plus,
  ReceiptText,
} from "lucide-react";
import "./landing.css";
import {
  DispatchWordmark,
  LandingHeader,
  LandingWalkthrough,
} from "@/components/landing-walkthrough";

function FlareStar({ className = "flare" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 1.5L14.4 9.6L22.5 12L14.4 14.4L12 22.5L9.6 14.4L1.5 12L9.6 9.6L12 1.5Z" />
    </svg>
  );
}

const BELT_ITEMS = [
  "Every WhatsApp chat tracked",
  "Instant AI stock quotes",
  "Transfer receipts verified",
  "Zero missed wholesale orders",
];

const FEATURES = [
  {
    icon: Inbox,
    title: "AI Inbox & Staff Handoff",
    desc: "Every WhatsApp, Instagram, and Web chat lands in one queue. Let AI draft replies from live stock, or pause AI and jump in with one click.",
    cta: "Explore Inbox",
    href: "/login",
  },
  {
    icon: ReceiptText,
    title: "Orders, Invoices & Receipts",
    desc: "Convert approved quotes straight into ORD references, reserve inventory automatically, verify bank transfer slips with vision AI, and print clean invoices.",
    cta: "See Order Flow",
    href: "/login",
  },
  {
    icon: PackageCheck,
    title: "Live Catalogue & Ops Control",
    desc: "Keep SKUs, wholesale MOQs, low-stock alerts, and rider dispatches synced across your entire team with full role-based access.",
    cta: "Try Live Storefront",
    href: "/chat/adaeze",
  },
];

const PRICING = [
  {
    name: "Starter",
    price: "₦15,000",
    period: "/ month",
    desc: "For solo wholesale vendors moving off scattered chat threads.",
    bullets: [
      "Up to 300 orders / month",
      "1 WhatsApp / Web storefront",
      "AI catalogue matching & quotes",
      "Printable customer invoices",
    ],
    cta: "Start with Starter",
    href: "/login",
  },
  {
    name: "Growth",
    price: "₦39,000",
    period: "/ month",
    desc: "For busy fashion & goods distributors with staff teams.",
    bullets: [
      "Unlimited wholesale orders",
      "Vision AI bank receipt verification",
      "Multi-staff inbox & SLA alerts",
      "Daily AI Operations Brief",
    ],
    cta: "Launch Growth",
    href: "/login",
  },
  {
    name: "Wholesale Pro",
    price: "₦85,000",
    period: "/ month",
    desc: "For multi-branch wholesalers and high-volume supply hubs.",
    bullets: [
      "Everything in Growth",
      "Custom MCP & webhook integrations",
      "Dedicated onboarding & data import",
      "Priority WhatsApp Cloud support",
    ],
    cta: "Get Wholesale Pro",
    href: "/login",
  },
];

const FAQS = [
  {
    q: "Does Dispatch work with our existing WhatsApp number?",
    a: "Yes. Connect your WhatsApp Business Cloud number or share your Dispatch Web Storefront link so every buyer enquiry lands in one shared team inbox.",
  },
  {
    q: "How does transfer receipt verification work?",
    a: "When a buyer uploads a bank transfer screenshot in chat, Dispatch extracts the amount, sender, bank, and reference, flags duplicates, and lets staff approve and mark the order Paid in one tap.",
  },
  {
    q: "Can staff pause the AI when handling custom negotiations?",
    a: "Any team member can pause AI per conversation, edit or send manual replies, and hand the thread back to AI whenever they are ready.",
  },
  {
    q: "Are our customer lists and order ledgers isolated?",
    a: "Every merchant workspace runs with strict database row-level security (RLS) and role-based permissions for Owners, Managers, Staff, and Riders.",
  },
];

export default function LandingPage() {
  return (
    <div className="marketing">
      <LandingHeader />

      <main>
        {/* Hero */}
        <section className="bound splash" style={{ paddingBottom: "clamp(48px, 6vw, 84px)" }}>
          <div className="intro">
            <span className="whatsLabel">
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91C2.13 13.66 2.59 15.36 3.45 16.86L2.05 22L7.31 20.62C8.76 21.41 10.38 21.83 12.04 21.83C17.5 21.83 21.95 17.38 21.95 11.92C21.95 9.27 20.92 6.78 19.05 4.91C17.18 3.04 14.69 2 12.04 2ZM17.47 15.9C17.24 16.55 16.12 17.14 15.59 17.22C15.11 17.29 14.5 17.32 13.83 17.11C13.42 16.98 12.9 16.81 12.23 16.52C9.42 15.31 7.59 12.48 7.45 12.29C7.31 12.1 6.31 10.78 6.31 9.41C6.31 8.04 7.03 7.37 7.28 7.1C7.53 6.83 7.83 6.76 8.01 6.76C8.19 6.76 8.38 6.76 8.54 6.77C8.71 6.78 8.94 6.71 9.17 7.25C9.4 7.81 9.96 9.18 10.03 9.32C10.1 9.46 10.15 9.63 10.05 9.82C9.96 10.01 9.91 10.13 9.77 10.29C9.63 10.45 9.48 10.65 9.36 10.77C9.22 10.91 9.08 11.06 9.24 11.34C9.4 11.62 9.96 12.53 10.78 13.26C11.84 14.2 12.73 14.5 13.01 14.64C13.29 14.78 13.45 14.76 13.61 14.57C13.77 14.38 14.31 13.76 14.5 13.48C14.69 13.2 14.88 13.25 15.13 13.34C15.39 13.43 16.76 14.11 17.04 14.25C17.32 14.39 17.5 14.46 17.57 14.57C17.64 14.69 17.64 15.25 17.47 15.9Z" />
              </svg>
              Built for WhatsApp sellers
            </span>

            <h1>
              Chats come in.
              <br />
              <span>
                Orders{" "}
                <span className="scribble">
                  go out.
                  <svg viewBox="0 0 260 28" fill="none" preserveAspectRatio="none" aria-hidden="true">
                    <path
                      d="M4 20C58 7 154 5 255 15"
                      stroke="currentColor"
                      strokeWidth="12"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
              </span>
            </h1>

            <p>
              Every WhatsApp enquiry becomes a tracked order, with live stock matching,
              transfer receipt verification, and a clear owner from quote to dispatch.
            </p>

            <div className="siteActions row">
              <Link href="/login" className="pill">
                Sign in
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a href="#walkthrough" className="pill seeDemo">
                <Play className="h-4 w-4" />
                See how it works
              </a>
            </div>
          </div>

          <div className="parcel" aria-hidden="true">
            <img src="/parcel.webp" alt="Wholesale parcel ready for dispatch" />

            <svg className="flight" viewBox="0 0 500 470" fill="none">
              <path
                d="M48 395C118 446 392 438 438 118"
                stroke="currentColor"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray="9 11"
              />
              <path
                d="M417 132L439 111L452 138"
                stroke="currentColor"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>

            <div className="sparkPair">
              <FlareStar />
              <FlareStar />
            </div>

            <div className="pop request row">
              <span className="avatar">BN</span>
              <div>
                <b>12 × Ankara Two-Piece</b>
                <small>Blessing N. · WhatsApp</small>
              </div>
            </div>

            <div className="pop confirmed row">
              <span>
                <Check strokeWidth={2.8} />
              </span>
              <div>
                <b>ORD-1004 confirmed</b>
                <small>₦222,000 · Receipt verified</small>
              </div>
            </div>
          </div>
        </section>

        {/* Dark Ticker Belt */}
        <div className="belt">
          <div className="bound row">
            {BELT_ITEMS.map((item, i) => (
              <div key={item} className="row" style={{ gap: 18 }}>
                {i > 0 ? <FlareStar /> : null}
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Interactive Walkthrough */}
        <LandingWalkthrough />

        {/* Capabilities */}
        <section id="features" className="capabilities">
          <div className="bound">
            <span className="eyeline">What&apos;s inside</span>
            <h2>Everything between &ldquo;How much?&rdquo; and &ldquo;Delivered.&rdquo;</h2>

            <div className="featureShelf">
              {FEATURES.map((f) => {
                const Icon = f.icon;
                return (
                  <Link key={f.title} href={f.href}>
                    <Icon />
                    <h3>{f.title}</h3>
                    <p>{f.desc}</p>
                    <b>
                      {f.cta}
                      <ArrowRight className="h-4 w-4" />
                    </b>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing">
          <div className="bound">
            <span className="eyeline">Pricing</span>
            <h2>Simple plans that grow with your dispatch volume.</h2>

            <div className="rates">
              {PRICING.map((tier) => (
                <div key={tier.name}>
                  <h3>{tier.name}</h3>
                  <b>
                    {tier.price}{" "}
                    <span style={{ fontSize: 15, fontWeight: 500, color: "#62687b" }}>
                      {tier.period}
                    </span>
                  </b>
                  <p style={{ marginTop: 10 }}>{tier.desc}</p>

                  <div>
                    {tier.bullets.map((b) => (
                      <p key={b}>
                        <Check className="h-4 w-4 shrink-0 text-[#304fff]" />
                        <span>{b}</span>
                      </p>
                    ))}
                  </div>

                  <Link href={tier.href} className="pill">
                    {tier.cta}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq">
          <div className="bound questions">
            <div>
              <span className="eyeline">FAQ</span>
              <h2>Questions wholesale teams ask first.</h2>
            </div>

            <div>
              {FAQS.map((item) => (
                <details key={item.q}>
                  <summary>
                    <span>{item.q}</span>
                    <Plus />
                  </summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Outro */}
        <div className="outro">
          <FlareStar />
          <h2>Stop losing orders inside chat threads.</h2>
          <p style={{ maxWidth: "34ch", marginInline: "auto", marginTop: 16 }}>
            Sign in to your Dispatch workspace or test the live storefront right now.
          </p>
          <Link href="/login" className="pill inkPill" style={{ width: "fit-content" }}>
            Open Dispatch workspace
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </main>

      <footer className="bound row">
        <DispatchWordmark />
        <a href="#walkthrough">How it works</a>
        <a href="#features">Features</a>
        <a href="#pricing">Pricing</a>
        <Link href="/chat/adaeze">Live storefront</Link>
        <Link href="/login" className="footerAction" style={{ fontWeight: 600, color: "#141927" }}>
          Sign in →
        </Link>
      </footer>
    </div>
  );
}
