import { CURRENCY } from "@/lib/locale";
import { OrderStatus } from "@prisma/client";
import { tenantDb } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { ensurePublicToken, trackingUrl } from "@/lib/order-tracking";
import { resolveUnitPriceCents } from "@/lib/pricing";
import type { CatalogueMatch } from "@/lib/ai/catalogue-search";

/**
 * What the AI is allowed to know about orders: open drafts in the current chat (so it never drafts
 * the same order twice) and the *current customer's own* orders (so it can answer "where is my
 * order?"). The customer id always comes from the conversation, never from anything the model
 * or the customer types, so one customer can never be shown another's order.
 */

export type DraftSummary = {
  id: string;
  reference: string;
  totalCents: number;
  items: { orderItemId: string; productId: string; quantity: number; label: string }[];
};

/** Open drafts raised in this conversation, newest first. */
export async function listOpenDrafts(organizationId: string, conversationId: string): Promise<DraftSummary[]> {
  const orders = await tenantDb(organizationId).order.findMany({
    where: { organizationId, conversationId, status: OrderStatus.DRAFT },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      reference: true,
      totalCents: true,
      items: { select: { id: true, productId: true, quantity: true, variantLabel: true, product: { select: { name: true } } } },
    },
  });
  return orders.map((o) => ({
    id: o.id,
    reference: o.reference,
    totalCents: o.totalCents,
    items: o.items.map((i) => ({
      orderItemId: i.id,
      productId: i.productId,
      quantity: i.quantity,
      label: `${i.product.name}${i.variantLabel ? ` (${i.variantLabel})` : ""}`,
    })),
  }));
}

/** Sums repeated lines for the same product, so [{p,2},{p,3}] and [{p,5}] compare equal. */
export function mergeItems(items: { productId: string; quantity: number }[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const i of items) m.set(i.productId, (m.get(i.productId) ?? 0) + i.quantity);
  return m;
}

export function sameItems(a: Map<string, number>, b: Map<string, number>): boolean {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) if (b.get(k) !== v) return false;
  return true;
}

export function sameProducts(a: Map<string, number>, b: Map<string, number>): boolean {
  if (a.size !== b.size) return false;
  for (const k of a.keys()) if (!b.has(k)) return false;
  return true;
}

/** Plain-text summary of open drafts, shown to the model at the start of every turn. */
export function describeDrafts(drafts: DraftSummary[]): string | null {
  if (drafts.length === 0) return null;
  const lines = drafts.map(
    (d) => `${d.reference}: ${d.items.map((i) => `${i.quantity} × ${i.label}`).join(", ")} — total ${formatMoney(d.totalCents)}`
  );
  return `Open draft orders already created in this chat (awaiting staff confirmation): ${lines.join(" | ")}. Do not create these again, and do not bring them up unless the customer asks about an order or is clearly agreeing to one. If the customer is just agreeing to one of them, tell them it is logged under its reference and the next step is payment, which we will share. Do not say a staff member must confirm it.`;
}

const STATUS_TEXT: Record<OrderStatus, string> = {
  DRAFT: "drafted, waiting for staff to confirm",
  CONFIRMED: "confirmed, waiting for payment",
  PAID: "paid, being prepared for shipping",
  PARTIALLY_FULFILLED: "partly shipped",
  FULFILLED: "shipped",
  CANCELLED: "cancelled",
};

export type CustomerOrderView = {
  reference: string;
  status: string;
  placedOn: string;
  total: string;
  items: string[];
  shipments: { shippedOn: string; units: number; carrier: string | null; trackingNumber: string | null }[];
  statusPage?: string;
};

/** The customer's own recent orders, in words the model can pass on. Never includes another customer's data. */
export async function getCustomerOrdersForAI(organizationId: string, customerId: string, limit = 5): Promise<CustomerOrderView[]> {
  const db = tenantDb(organizationId);
  const orders = await db.order.findMany({
    where: { organizationId, customerId },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      id: true,
      reference: true,
      status: true,
      totalCents: true,
      createdAt: true,
      items: { select: { quantity: true, variantLabel: true, product: { select: { name: true } } } },
      shipments: { select: { carrier: true, trackingReference: true, createdAt: true, items: { select: { quantity: true } } }, orderBy: { createdAt: "asc" } },
    },
  });

  const appUrlSet = Boolean((process.env.APP_URL ?? "").trim());
  const views: CustomerOrderView[] = [];
  for (const o of orders) {
    const view: CustomerOrderView = {
      reference: o.reference,
      status: STATUS_TEXT[o.status],
      placedOn: o.createdAt.toISOString().slice(0, 10),
      total: formatMoney(o.totalCents),
      items: o.items.map((i) => `${i.quantity} × ${i.product.name}${i.variantLabel ? ` (${i.variantLabel})` : ""}`),
      shipments: o.shipments.map((s) => ({
        shippedOn: s.createdAt.toISOString().slice(0, 10),
        units: s.items.reduce((n, x) => n + x.quantity, 0),
        carrier: s.carrier,
        trackingNumber: s.trackingReference,
      })),
    };
    // A link only helps in a chat if it is a full address; without APP_URL it would be a bare path.
    if (appUrlSet && o.status !== OrderStatus.DRAFT && o.status !== OrderStatus.CANCELLED) {
      view.statusPage = trackingUrl(organizationId, await ensurePublicToken(organizationId, o.id));
    }
    views.push(view);
  }
  return views;
}

const countOf = (n: number, unit: string) => `${n.toLocaleString("en")} ${unit}${n === 1 ? "" : "s"}`;

/** "1 to 9 pieces: ₦18,500 each" rows, so the model never has to work out which tier applies. */
function priceRows(m: CatalogueMatch, agreedPriceCents?: number | null): string[] {
  if (agreedPriceCents != null) return [`Any quantity: ${formatMoneyExact(agreedPriceCents)} each (price agreed with this customer)`];
  const lowest = Math.max(1, m.moq);
  const starts = [lowest, ...m.priceTiers.map((t) => t.minQuantity).filter((q) => q > lowest)].sort((a, b) => a - b);
  return starts.map((from, i) => {
    const next = starts[i + 1];
    const range = next === undefined ? `${countOf(from, m.unit)} or more` : next - 1 === from ? countOf(from, m.unit) : `${from} to ${countOf(next - 1, m.unit)}`;
    const outOfReach = from > m.stock && m.stock > 0 ? " (more than is in stock now)" : "";
    return `${range}: ${formatMoneyExact(resolveUnitPriceCents(m.priceCents, m.priceTiers, from, agreedPriceCents))} each${outOfReach}`;
  });
}

/** What the customer can have, and at what unit price, for the number they asked about. */
export function quoteForQuantity(m: CatalogueMatch, quantity: number, agreedPriceCents?: number | null): string {
  const priceAt = (q: number) => `${formatMoneyExact(resolveUnitPriceCents(m.priceCents, m.priceTiers, q, agreedPriceCents))} each`;
  const asked = countOf(quantity, m.unit);
  if (m.stock <= 0) return `Customer asked about ${asked}. Out of stock.`;
  if (m.stock < m.moq) return `Customer asked about ${asked}. Only ${countOf(m.stock, m.unit)} in stock, below the minimum order of ${m.moq}.`;
  if (quantity < m.moq) return `Customer asked about ${asked}. The minimum order is ${countOf(m.moq, m.unit)}, at ${priceAt(m.moq)}.`;
  if (quantity > m.stock) {
    return `Customer asked about ${asked}. NOT ENOUGH STOCK: only ${countOf(m.stock, m.unit)} available. If they take ${m.stock}, the price is ${priceAt(m.stock)}.`;
  }
  return `Customer asked about ${asked}. Enough stock. For that quantity the price is ${priceAt(quantity)}.`;
}

/**
 * The shape of a catalogue entry shown to the model. Money and stock are given as ready-made text
 * and the raw figures are withheld: with `priceCents: 350000` the model sometimes quoted ₦35,000
 * for a ₦3,500 item, with a bare tier list it quoted a tier the quantity didn't reach, and with a
 * bare `stock` number it sometimes reported the quantity asked for as the stock.
 */
export function catalogueEntryForModel(m: CatalogueMatch, options: { quantity?: number; agreedPriceCents?: number | null } = {}) {
  return {
    productId: m.productId,
    name: m.name,
    sku: m.sku,
    variant: m.variant,
    unit: m.unit,
    minimumOrder: m.moq,
    totalInStock: m.stock > 0 ? `${countOf(m.stock, m.unit)} in stock` : "out of stock",
    priceByQuantity: priceRows(m, options.agreedPriceCents),
    ...(options.quantity ? { forQuantityAsked: quoteForQuantity(m, options.quantity, options.agreedPriceCents) } : {}),
  };
}

/** Like formatMoney, but keeps kobo when there are any (₦1,250.50), so nothing is silently rounded. */
export function formatMoneyExact(cents: number): string {
  const whole = cents % 100 === 0;
  return new Intl.NumberFormat("en", { style: "currency", currency: CURRENCY, currencyDisplay: "narrowSymbol", minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 }).format(cents / 100);
}
