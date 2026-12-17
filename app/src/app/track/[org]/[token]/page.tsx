import type { Metadata } from "next";
import { OrderStatus } from "@prisma/client";
import { Check, Store } from "lucide-react";
import { getTrackingView } from "@/lib/order-tracking";
import { formatDateTime } from "@/lib/format";
import "./track.css";

// Customer-facing and reached by a private link: never cache, never index.
export const dynamic = "force-dynamic";
// The preview shown when the link is shared names the business and the order, nothing more.
export async function generateMetadata({
  params,
}: PageProps<"/track/[org]/[token]">): Promise<Metadata> {
  const { org, token } = await params;
  const view = await getTrackingView(org, token);
  const title = view
    ? `Order ${view.reference} from ${view.businessName}`
    : "Your order";
  const description = view
    ? `Follow your order from ${view.businessName}.`
    : "Follow your order.";
  return {
    title: { absolute: title },
    description,
    openGraph: { title, description, type: "website" },
    twitter: { card: "summary_large_image", title, description },
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

type Step = { label: string; done: boolean };

function stepsFor(status: OrderStatus, isPaid: boolean): Step[] {
  const shipped =
    status === OrderStatus.PARTIALLY_FULFILLED ||
    status === OrderStatus.FULFILLED;
  return [
    { label: "Order confirmed", done: status !== OrderStatus.DRAFT },
    { label: "Payment received", done: isPaid },
    {
      label:
        status === OrderStatus.PARTIALLY_FULFILLED ? "Part shipped" : "Shipped",
      done: shipped,
    },
  ];
}

export default async function TrackPage({
  params,
}: PageProps<"/track/[org]/[token]">) {
  const { org, token } = await params;
  const view = await getTrackingView(org, token);

  if (!view) {
    return (
      <main className="trackPage">
        <div className="trackWrap" style={{ paddingTop: "12vh" }}>
          <div className="trackCard">
            <h1>We can’t find that order</h1>
            <p className="trackMeta" style={{ marginTop: 8 }}>
              The link may be incomplete. Ask the business to send it again.
            </p>
          </div>
        </div>
      </main>
    );
  }

  const cancelled = view.status === OrderStatus.CANCELLED;
  const steps = stepsFor(view.status, view.isPaid);

  return (
    <main className="trackPage">
      <div className="trackWrap">
        <header className="trackHead">
          <p className="trackEyebrow">
            <Store size={14} />
            {view.businessName}
          </p>
          <h1>Order {view.reference}</h1>
          <p className="trackMeta">Placed {formatDateTime(view.createdAt)}</p>
        </header>

        {cancelled ? (
          <section className="trackCard">
            <p style={{ fontWeight: 600, margin: 0 }}>
              This order was cancelled.
            </p>
            <p className="trackMeta" style={{ marginTop: 6 }}>
              Please contact {view.businessName} if you have a question.
            </p>
          </section>
        ) : (
          <ol className="trackCard trackSteps" aria-label="Order progress">
            {steps.map((s) => (
              <li key={s.label}>
                <span
                  aria-hidden="true"
                  className={`trackDot ${s.done ? "done" : ""}`}
                >
                  {s.done ? <Check size={14} strokeWidth={2.8} /> : null}
                </span>
                <span className={`trackStepLabel ${s.done ? "done" : ""}`}>
                  {s.label}
                </span>
              </li>
            ))}
          </ol>
        )}

        <section className="trackCard">
          <h2>Items</h2>
          <ul className="trackList">
            {view.items.map((i, n) => (
              <li key={n}>
                <span>
                  {i.name}
                  {i.variantLabel ? (
                    <span className="trackMuted"> ({i.variantLabel})</span>
                  ) : null}
                </span>
                <span className="trackMuted" style={{ flexShrink: 0 }}>
                  {i.shipped > 0
                    ? `${i.shipped} of ${i.quantity} shipped`
                    : `× ${i.quantity}`}
                </span>
              </li>
            ))}
          </ul>
        </section>

        {view.shipments.length > 0 ? (
          <section className="trackCard">
            <h2>Shipments</h2>
            <ul className="trackList">
              {view.shipments.map((s) => (
                <li
                  key={s.reference}
                  style={{ flexDirection: "column", alignItems: "flex-start", gap: 4 }}
                >
                  <p style={{ fontWeight: 600, margin: 0 }}>
                    {s.units} item{s.units === 1 ? "" : "s"},{" "}
                    {formatDateTime(s.shippedAt)}
                  </p>
                  {s.carrier || s.trackingReference ? (
                    <p className="trackMuted" style={{ margin: 0 }}>
                      {[
                        s.carrier,
                        s.trackingReference
                          ? `Tracking ${s.trackingReference}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <p className="trackFoot">
          Questions? Reply to the business in the same chat.
        </p>
      </div>
    </main>
  );
}
