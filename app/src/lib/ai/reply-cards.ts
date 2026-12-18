import { tenantDb } from "@/lib/db";
import { getCatalogueEntriesByIds } from "@/lib/ai/catalogue-search";
import { formatMoneyExact, listOpenDrafts, type CustomerOrderView } from "@/lib/ai/order-context";
import { nameKey, optionText } from "@/lib/product-options";
import type { MessageCard, ProductCardItem } from "@/lib/message-cards";

/**
 * Cards for an AI reply, built from the database, never from the model's text. A card can only
 * show a product, price, stock figure or order that really exists right now.
 */

/** Product cards for these products, in the order given. Agreed prices win over the list price. */
export async function productsCard(
  organizationId: string,
  productIds: string[],
  agreedPriceCents: Map<string, number>
): Promise<MessageCard | null> {
  const ids = [...new Set(productIds)].slice(0, 6);
  if (ids.length === 0) return null;
  const db = tenantDb(organizationId);
  const [entries, products] = await Promise.all([
    getCatalogueEntriesByIds(organizationId, ids),
    db.product.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, variantAttributes: true, images: { orderBy: { position: "asc" }, take: 1, select: { id: true } } },
    }),
  ]);
  // A size or colour without its own photo shows the item's photo; its option only matters when
  // the item comes in more than one.
  const names = [...new Set(products.map((p) => p.name))];
  const siblings = await db.product.findMany({
    where: { name: { in: names, mode: "insensitive" }, active: true },
    select: { id: true, name: true, variantAttributes: true, images: { orderBy: { position: "asc" }, take: 1, select: { id: true } } },
  });
  const countByName = new Map<string, number>();
  const photoByName = new Map<string, string>();
  for (const s of siblings) {
    const k = nameKey(s.name);
    countByName.set(k, (countByName.get(k) ?? 0) + 1);
    if (s.images[0] && !photoByName.has(k)) photoByName.set(k, s.images[0].id);
  }
  const entryById = new Map(entries.map((e) => [e.productId, e]));
  const productById = new Map(products.map((p) => [p.id, p]));

  const items: ProductCardItem[] = [];
  for (const id of ids) {
    const e = entryById.get(id);
    const p = productById.get(id);
    if (!e || !p) continue;
    const k = nameKey(p.name);
    items.push({
      productId: id,
      name: p.name,
      option: (countByName.get(k) ?? 0) > 1 ? optionText(p.variantAttributes) : null,
      priceText: formatMoneyExact(agreedPriceCents.get(id) ?? e.priceCents),
      stockText: e.stock > 0 ? `${e.stock} in stock` : "Sold out",
      imageId: p.images[0]?.id ?? photoByName.get(k) ?? null,
    });
  }
  // Sizes or colours of one item are one card listing them, not a card each.
  const grouped: ProductCardItem[] = [];
  for (const item of items) {
    const same = grouped.find((g) => nameKey(g.name) === nameKey(item.name));
    if (!same) {
      grouped.push(item);
      continue;
    }
    const options = [same.option, item.option].filter(Boolean).join(", ");
    const prices = new Set([same.priceText, item.priceText]);
    const stock = (s: string) => Number(/^(\d+)/.exec(s)?.[1] ?? 0);
    const total = stock(same.stockText) + stock(item.stockText);
    Object.assign(same, {
      option: options || null,
      priceText: prices.size > 1 ? `From ${[...prices].map((x) => x.replace(/^From /, "")).sort((a, b) => priceValue(a) - priceValue(b))[0]}` : same.priceText,
      stockText: total > 0 ? `${total} in stock` : "Sold out",
      imageId: same.imageId ?? item.imageId,
      choose: true,
    });
  }
  // A card for several sizes lists every size the item comes in, with the stock across them all.
  const choose = grouped.filter((g) => g.choose);
  if (choose.length > 0) {
    const all = siblings.filter((s) => choose.some((g) => nameKey(g.name) === nameKey(s.name)));
    const stockById = new Map((await getCatalogueEntriesByIds(organizationId, all.map((s) => s.id))).map((e) => [e.productId, e.stock]));
    for (const g of choose) {
      const mine = all.filter((s) => nameKey(s.name) === nameKey(g.name));
      const total = mine.reduce((n, s) => n + Math.max(0, stockById.get(s.id) ?? 0), 0);
      g.option = optionSummary(mine.map((s) => s.variantAttributes)) ?? g.option;
      g.stockText = total > 0 ? `${total} in stock` : "Sold out";
    }
  }
  return grouped.length > 0 ? { kind: "products", items: grouped } : null;
}

/** The draft order this reply logged or changed, as it stands now. */
export async function draftOrderCard(organizationId: string, conversationId: string, orderId: string): Promise<MessageCard | null> {
  const draft = (await listOpenDrafts(organizationId, conversationId)).find((d) => d.id === orderId);
  if (!draft) return null;
  return {
    kind: "order",
    reference: draft.reference,
    status: "Logged",
    lines: draft.items.map((i) => `${i.quantity} × ${i.label}`),
    totalText: formatMoneyExact(draft.totalCents),
  };
}

/** Orders the reply talks about (by reference), from the customer's own order lookup. At most two. */
export function orderStatusCards(orders: CustomerOrderView[], replyText: string): MessageCard[] {
  return orders
    .filter((o) => replyText.includes(o.reference))
    .slice(0, 2)
    .map((o) => ({
      kind: "order" as const,
      reference: o.reference,
      status: o.status,
      lines: o.items,
      totalText: o.total,
      ...(o.statusPage ? { trackUrl: o.statusPage } : {}),
    }));
}


/** "₦32,000" or "From ₦32,000" as a number, for picking the lowest. */
function priceValue(text: string): number {
  return Number(text.replace(/[^\d.]/g, "")) || 0;
}

/**
 * A short line for an item's choices, e.g. "3 sizes, 2 colours", instead of listing every
 * size and colour pair. Only what actually varies is counted.
 */
export function optionSummary(attrsList: unknown[]): string | null {
  const values = new Map<string, Set<string>>();
  for (const attrs of attrsList) {
    if (!attrs || typeof attrs !== "object") continue;
    for (const [key, v] of Object.entries(attrs as Record<string, unknown>)) {
      if (typeof v !== "string" || !v.trim()) continue;
      const k = key.trim().toLowerCase();
      if (!values.has(k)) values.set(k, new Set());
      values.get(k)!.add(v.trim().toLowerCase());
    }
  }
  const parts = [...values.entries()]
    .filter(([, set]) => set.size > 1)
    .map(([key, set]) => `${set.size} ${key === "color" ? "colour" : key}s`);
  return parts.length > 0 ? parts.join(", ") : null;
}
