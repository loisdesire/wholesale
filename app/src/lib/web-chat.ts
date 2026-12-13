import crypto from "node:crypto";
import { cookies } from "next/headers";
import { ConversationChannel, ConversationStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { tenantDb } from "@/lib/db";

const COOKIE_PREFIX = "wh_chat_";

function chatSecret(): string {
  return process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || "dev-web-chat-secret";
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

export type WebChatMessageView = {
  id: string;
  direction: "INBOUND" | "OUTBOUND";
  sender: "CUSTOMER" | "AI" | "STAFF";
  body: string;
  createdAt: string;
  attachments: { id: string; mimeType: string }[];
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
    })),
  };
}
