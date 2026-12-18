import { NextRequest, NextResponse } from "next/server";
import { ConversationChannel } from "@prisma/client";
import { tenantDb } from "@/lib/db";
import { MAX_QUANTITY } from "@/lib/limits";
import { isAllowedImageType } from "@/lib/images";
import { ingestInboundMessage, dispatchAIAssistReply } from "@/lib/inbox";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";
import {
  createVisitorCookie,
  getWebChatOrg,
  loadVisitorMessages,
  readVisitorId,
} from "@/lib/web-chat";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

function attachVisitorCookie(
  res: NextResponse,
  cookie: { cookieName: string; cookieValue: string } | null
) {
  if (!cookie) return res;
  res.cookies.set(cookie.cookieName, cookie.cookieValue, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: COOKIE_MAX_AGE,
  });
  return res;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ org: string }> }
) {
  const { org: orgId } = await params;
  const org = await getWebChatOrg(orgId);
  if (!org) {
    return NextResponse.json({ error: "Store not found." }, { status: 404 });
  }

  let visitorId = await readVisitorId(org.id);
  let newCookie: { cookieName: string; cookieValue: string } | null = null;
  if (!visitorId) {
    const created = createVisitorCookie(org.id);
    visitorId = created.visitorId;
    newCookie = created;
  }

  const state = await loadVisitorMessages(org.id, visitorId);
  return attachVisitorCookie(
    NextResponse.json({
      businessName: org.name,
      customerName: state.customerName,
      messages: state.messages,
    }),
    newCookie
  );
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ org: string }> }
) {
  const { org: orgId } = await params;
  const org = await getWebChatOrg(orgId);
  if (!org) {
    return NextResponse.json({ error: "Store not found." }, { status: 404 });
  }

  let visitorId = await readVisitorId(org.id);
  let newCookie: { cookieName: string; cookieValue: string } | null = null;
  if (!visitorId) {
    const created = createVisitorCookie(org.id);
    visitorId = created.visitorId;
    newCookie = created;
  }

  const ip = clientIpFromHeaders(req.headers);
  const limits = [
    checkRateLimit(`chat:visitor:min:${org.id}:${visitorId}`, 15, 60_000),
    checkRateLimit(`chat:visitor:hr:${org.id}:${visitorId}`, 60, 3_600_000),
    ...(ip !== "unknown" ? [checkRateLimit(`chat:ip:min:${ip}`, 30, 60_000)] : []),
  ];
  const blocked = limits.find((r) => !r.allowed);
  if (blocked && !blocked.allowed) {
    return attachVisitorCookie(
      NextResponse.json(
        { error: "You're sending messages too fast. Please wait a moment and try again." },
        { status: 429, headers: { "Retry-After": String(blocked.retryAfterSeconds) } }
      ),
      newCookie
    );
  }

  let text = "";
  let contactName: string | undefined;
  let contactPhone: string | undefined;
  let replyTo: string | undefined;
  let bag: { productId: string; quantity: number }[] | undefined;
  let attachment: { data: Buffer; mimeType: string } | undefined;

  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    text = String(form.get("text") ?? "").trim();
    const rawName = String(form.get("name") ?? "").trim();
    const rawPhone = String(form.get("phone") ?? "").trim();
    const rawReplyTo = String(form.get("replyTo") ?? "").trim();
    if (rawName) contactName = rawName.slice(0, 80);
    if (rawPhone) contactPhone = rawPhone.slice(0, 30);
    if (rawReplyTo) replyTo = rawReplyTo.slice(0, 200);
    bag = parseBag(form.get("bag"));

    const file = form.get("file");
    if (file instanceof File && file.size > 0) {
      if (!isAllowedImageType(file.type)) {
        return NextResponse.json({ error: "Please upload a JPEG, PNG, WebP, or GIF image." }, { status: 400 });
      }
      if (file.size > MAX_IMAGE_BYTES) {
        return NextResponse.json({ error: "Image must be 5 MB or smaller." }, { status: 400 });
      }
      const bytes = Buffer.from(await file.arrayBuffer());
      attachment = { data: bytes, mimeType: file.type };
    }
  } else {
    const json = (await req.json().catch(() => null)) as {
      text?: string;
      name?: string;
      phone?: string;
      replyTo?: string;
    } | null;
    if (!json) {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }
    text = String(json.text ?? "").trim();
    if (json.name?.trim()) contactName = json.name.trim().slice(0, 80);
    if (json.phone?.trim()) contactPhone = json.phone.trim().slice(0, 30);
    if (json.replyTo?.trim()) replyTo = json.replyTo.trim().slice(0, 200);
  }

  if (!text && !attachment) {
    return NextResponse.json({ error: "Type a message or attach a photo." }, { status: 400 });
  }

  const body = text || "[photo]";
  const externalId = `web_in_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

  const created = await ingestInboundMessage(
    org.id,
    {
      externalId,
      from: visitorId,
      contactName: contactName || "Web Visitor",
      timestamp: new Date(),
      body,
      channel: ConversationChannel.WEB,
      replyTo,
    },
    attachment
  );

  // If the visitor shared their name or phone number, store it on their customer record
  // for staff follow-up without merging/exposing any other customer's history.
  if (created && (contactName || contactPhone)) {
    const db = tenantDb(org.id);
    const existingCustomer = await db.customer.findUnique({
      where: { organizationId_phoneKey: { organizationId: org.id, phoneKey: visitorId } },
      select: { id: true, name: true, notes: true },
    });
    if (existingCustomer) {
      const phoneNote = contactPhone ? `Web chat phone: ${contactPhone}` : null;
      const nextNotes =
        phoneNote && !existingCustomer.notes?.includes(phoneNote)
          ? [existingCustomer.notes, phoneNote].filter(Boolean).join("\n")
          : existingCustomer.notes;
      await db.customer.update({
        where: { id: existingCustomer.id },
        data: {
          ...(contactName ? { name: contactName } : {}),
          ...(nextNotes !== existingCustomer.notes ? { notes: nextNotes } : {}),
        },
      });
    }
  }

  let draftOrderReference: string | undefined;
  if (created) {
    try {
      const ai = await dispatchAIAssistReply({
        organizationId: org.id,
        conversationId: created.conversationId,
        triggeringMessageId: created.id,
        bag,
      });
      draftOrderReference = ai?.draftOrderReference;
    } catch (err) {
      console.error("[Web Chat] AI reply error:", err);
    }
  }

  const state = await loadVisitorMessages(org.id, visitorId);
  return attachVisitorCookie(
    NextResponse.json({
      businessName: org.name,
      customerName: state.customerName,
      messages: state.messages,
      draftOrderReference,
    }),
    newCookie
  );
}

/** The visitor's store-page bag, sent with each message: [{ productId, quantity }]. Untrusted, so
 * only well-formed lines are kept; the engine looks every id up in this business's own products. */
function parseBag(raw: FormDataEntryValue | null): { productId: string; quantity: number }[] | undefined {
  if (typeof raw !== "string" || raw.length > 4000) return undefined;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return undefined;
    const lines = parsed
      .filter(
        (l): l is { productId: string; quantity: number } =>
          !!l &&
          typeof l.productId === "string" &&
          l.productId.length <= 40 &&
          Number.isInteger(l.quantity) &&
          l.quantity > 0 &&
          l.quantity <= MAX_QUANTITY,
      )
      .slice(0, 30)
      .map((l) => ({ productId: l.productId, quantity: l.quantity }));
    return lines.length > 0 ? lines : undefined;
  } catch {
    return undefined;
  }
}
