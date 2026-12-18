import crypto from "node:crypto";
import { parseCards, type MessageCard } from "@/lib/message-cards";
import { nameKey } from "@/lib/product-options";
import { cookies } from "next/headers";
import { ConversationChannel, ConversationStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { tenantDb } from "@/lib/db";

const COOKIE_PREFIX = "wh_chat_";

function chatSecret(): string {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET or NEXTAUTH_SECRET must be configured in production.");
  }
  return "dev-web-chat-secret";
}

function signVisitorId(orgId: string, visitorId: string): string {
  const sig = crypto.createHmac("sha256", chatSecret()).update(`${orgId}:${visitorId}`).digest("base64url");
  return `${visitorId}.${sig}`;
}

function verifyVisitorToken(orgId: string, token: string | undefined): string | null {
  if (!token) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const visitorId = token.slice(0, dot);
  if (!/^web_[a-f0-9]{16,32}$/.test(visitorId)) return null;
  const expected = signVisitorId(orgId, visitorId);
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return null;
  return crypto.timingSafeEqual(a, b) ? visitorId : null;
}

export async function getWebChatOrg(orgParam: string) {
  return prisma.organization.findFirst({
    where: { OR: [{ slug: orgParam }, { id: orgParam }] },
    select: { id: true, name: true, slug: true },
  });
}

export async function readVisitorId(orgId: string): Promise<string | null> {
  const store = await cookies();
  const raw = store.get(`${COOKIE_PREFIX}${orgId}`)?.value;
  return verifyVisitorToken(orgId, raw);
}

export function createVisitorCookie(orgId: string): {
  visitorId: string;
  cookieName: string;
  cookieValue: string;
} {
  const visitorId = `web_${crypto.randomBytes(12).toString("hex")}`;
  return {
    visitorId,
    cookieName: `${COOKIE_PREFIX}${orgId}`,
    cookieValue: signVisitorId(orgId, visitorId),
  };
}

export function webChatUrl(slugOrId: string): string {
  const path = `/chat/${slugOrId}`;
  const base = (process.env.APP_URL ?? "").replace(/\/+$/, "");
  return base ? `${base}${path}` : path;
}

import { getStockBreakdownByProduct } from "@/lib/stock";

export type WebChatProductView = {
  id: string;
  name: string;
  sku: string;
  variant: string | null;
  /** Size, colour and the like, keyed by attribute name, for the sheet's option rows. */
  attrs: Record<string, string>;
  priceCents: number;
  currency: string;
  moq: number;
  unit: string;
  stock: number;
  imageId: string | null;
  /** Every photo, first one first: colours and angles for the product sheet's gallery. */
  imageIds: string[];
};

/** `featuredIds`: products the owner put at the top of the store, loaded even past the first 40. */
export async function loadPublicCatalogue(organizationId: string, featuredIds: string[] = []): Promise<WebChatProductView[]> {
  const db = tenantDb(organizationId);
  const firstPage = await db.product.findMany({
    where: { organizationId, active: true },
    orderBy: { name: "asc" },
    take: 40,
    include: {
      images: { orderBy: { position: "asc" }, take: 8, select: { id: true } },
    },
  });
  const missing = featuredIds.filter((id) => !firstPage.some((p) => p.id === id)).slice(0, 3);
  const extra = missing.length
    ? await db.product.findMany({
        where: { organizationId, active: true, id: { in: missing } },
        include: { images: { orderBy: { position: "asc" }, take: 8, select: { id: true } } },
      })
    : [];
  const products = [...firstPage, ...extra];
  if (products.length === 0) return [];

  const stockMap = await getStockBreakdownByProduct(
    organizationId,
    { productIds: products.map((p) => p.id) },
    db
  );

  // A size or colour without its own photo shows the item's photo.
  const photosByName = new Map<string, string[]>();
  for (const p of products) {
    const k = nameKey(p.name);
    if (p.images.length && !photosByName.has(k)) photosByName.set(k, p.images.map((img) => img.id));
  }

  return products
    .map((p) => {
      const attrs = p.variantAttributes as Record<string, string> | null;
      const photos = p.images.length ? p.images.map((img) => img.id) : (photosByName.get(nameKey(p.name)) ?? []);
      const variant = attrs ? Object.values(attrs).filter(Boolean).join(", ") : null;
      return {
        id: p.id,
        name: p.name,
        sku: p.sku,
        variant,
        attrs: Object.fromEntries(
          Object.entries(attrs ?? {}).filter(([k, v]) => k.trim() && typeof v === "string" && v.trim())
        ),
        priceCents: p.priceCents,
        currency: p.currency,
        moq: p.moq,
        unit: p.unit,
        stock: stockMap.get(p.id)?.available ?? 0,
        imageId: photos[0] ?? null,
        imageIds: photos,
      };
    })
    .filter((p) => p.stock > 0);
}

export type WebChatMessageView = {
  id: string;
  direction: "INBOUND" | "OUTBOUND";
  sender: "CUSTOMER" | "AI" | "STAFF";
  body: string;
  createdAt: string;
  attachments: { id: string; mimeType: string }[];
  cards: MessageCard[];
};

export async function loadVisitorMessages(organizationId: string, visitorId: string): Promise<{
  conversationId: string | null;
  customerName: string | null;
  messages: WebChatMessageView[];
}> {
  const db = tenantDb(organizationId);
  const customer = await db.customer.findUnique({
    where: { organizationId_phoneKey: { organizationId, phoneKey: visitorId } },
    select: { id: true, name: true },
  });
  if (!customer) return { conversationId: null, customerName: null, messages: [] };

  const conversation = await db.conversation.findFirst({
    where: {
      organizationId,
      customerId: customer.id,
      channel: ConversationChannel.WEB,
      status: { not: ConversationStatus.RESOLVED },
    },
    orderBy: { lastMessageAt: "desc" },
    include: {
      messages: {
        orderBy: { createdAt: "asc" },
        take: 100,
        include: { attachments: { select: { id: true, mimeType: true } } },
      },
    },
  });

  if (!conversation) return { conversationId: null, customerName: customer.name, messages: [] };

  return {
    conversationId: conversation.id,
    customerName: customer.name,
    messages: conversation.messages.map((m) => ({
      id: m.id,
      direction: m.direction,
      sender: m.sender,
      body: m.body,
      createdAt: m.createdAt.toISOString(),
      attachments: m.attachments,
      cards: parseCards(m.cards),
    })),
  };
}
