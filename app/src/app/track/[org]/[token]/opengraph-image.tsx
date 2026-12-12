import { ImageResponse } from "next/og";
import { OrderStatus } from "@prisma/client";
import { getTrackingView } from "@/lib/order-tracking";

// The picture shown when a customer's order link is shared. Business name, reference and progress
// only: no items, amounts or contact details, since a link can be forwarded.
export const alt = "Your order";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const dynamic = "force-dynamic";

function progress(status: OrderStatus, isPaid: boolean) {
  if (status === OrderStatus.CANCELLED) return "Cancelled";
  if (status === OrderStatus.FULFILLED) return "Shipped";
  if (status === OrderStatus.PARTIALLY_FULFILLED) return "Part shipped";
  if (isPaid) return "Paid, being prepared";
  if (status === OrderStatus.DRAFT) return "Order received";
  return "Confirmed, awaiting payment";
}

export default async function Image({ params }: { params: Promise<{ org: string; token: string }> }) {
  const { org, token } = await params;
  const view = await getTrackingView(org, token);
  const business = view?.businessName ?? "Your order";
  const reference = view ? `Order ${view.reference}` : "Order status";
  const line = view ? progress(view.status, view.isPaid) : "Follow your order";

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#0b1020", color: "#ffffff", padding: 80 }}>
        <div style={{ fontSize: 44, fontWeight: 700, color: "#d8f44a" }}>{business}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: 96, fontWeight: 800 }}>{reference}</div>
          <div style={{ fontSize: 48, color: "#aab3cf" }}>{line}</div>
        </div>
        <div style={{ fontSize: 30, color: "#aab3cf" }}>Tap to follow your order</div>
      </div>
    ),
    size,
  );
}
