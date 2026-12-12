import { ImageResponse } from "next/og";
import { BRAND_NAME } from "@/lib/brand";

// The picture WhatsApp, Telegram and others show when the site's address is shared.
export const alt = `${BRAND_NAME} — wholesale orders, organised`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#0b1020", color: "#ffffff", padding: 80 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div style={{ width: 56, height: 56, borderRadius: 14, background: "#d8f44a" }} />
          <div style={{ fontSize: 44, fontWeight: 700 }}>{BRAND_NAME}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05 }}>Turn chats into tracked wholesale orders</div>
          <div style={{ fontSize: 34, color: "#aab3cf" }}>Inbox, orders, stock and payments in one place</div>
        </div>
      </div>
    ),
    size,
  );
}
