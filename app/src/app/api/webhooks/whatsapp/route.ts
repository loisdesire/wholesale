import { NextRequest } from "next/server";
import crypto from "node:crypto";
import * as Sentry from "@sentry/nextjs";
import { resolveOrganizationForWhatsApp } from "@/lib/whatsapp-routing";
import { verifyWebhookSignature, parseWebhookPayload, parseStatusUpdates, fetchMediaBytes, WhatsAppMediaError } from "@/lib/whatsapp";
import { ingestInboundMessage, dispatchAIAssistReply } from "@/lib/inbox";
import { isAIConfigured } from "@/lib/ai/engine";
import { applyMessageStatus } from "@/lib/message-status";

function safeEqual(a: string, b: string | undefined): boolean {
  if (!b) return false;
  const ah = crypto.createHash("sha256").update(a).digest();
  const bh = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ah, bh);
}

/**
 * Meta's one-time webhook verification handshake, run when the webhook URL
 * is registered in the Meta app dashboard.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  if (mode === "subscribe" && challenge && token && safeEqual(token, process.env.WHATSAPP_VERIFY_TOKEN)) {
    return new Response(challenge, { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

export async function POST(req: NextRequest) {
  // Signature verification needs the exact raw bytes Meta sent — read as
  // text before any JSON parsing, and never re-serialize-then-check.
  const rawBody = await req.text();
  const signature = req.headers.get("x-hub-signature-256");

  if (!verifyWebhookSignature(rawBody, signature)) {
    return new Response("Invalid signature", { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  const messages = parseWebhookPayload(payload);
  const statusUpdates = parseStatusUpdates(payload);

  // Route each event to the organization that owns the WhatsApp number it's about.
  // One we can't attribute to exactly one organization is not stored (filing it under
  // a guess would leak one tenant's customer into another's inbox, or apply a status
  // to the wrong tenant's message); it is logged loudly, and acknowledged so Meta
  // doesn't retry it forever.
  const organizationCache = new Map<string, string | null>();
  async function resolve(phoneNumberId: string | undefined) {
    const key = phoneNumberId ?? "";
    if (!organizationCache.has(key)) {
      organizationCache.set(key, (await resolveOrganizationForWhatsApp(phoneNumberId))?.id ?? null);
    }
    return organizationCache.get(key) ?? null;
  }

  let unrouted = 0;
  for (const message of messages) {
    const organizationId = await resolve(message.phoneNumberId);
    if (!organizationId) {
      unrouted += 1;
      console.error(
        `WhatsApp webhook: message ${message.externalId} for phone number id "${message.phoneNumberId || "(none)"}" matches no organization — not stored.`
      );
      continue;
    }
    let attachment: { data: Buffer; mimeType: string } | undefined;
    if (message.media) {
      try {
        attachment = await fetchMediaBytes(message.media.mediaId);
      } catch (err) {
        // The message itself still gets saved below (with its caption or an "[image]"
        // placeholder) — a failed image download is never a reason to lose the message.
        const detail = err instanceof WhatsAppMediaError ? err.message : String(err);
        const warning = `WhatsApp webhook: could not download image for message ${message.externalId}: ${detail}`;
        console.error(warning);
        Sentry.captureMessage(warning, "warning");
      }
    }
    const created = await ingestInboundMessage(organizationId, message, attachment);
    // Same as Telegram: a new customer message gets an AI-drafted reply straight away (unless the
    // owner switched that off). Runs in the background so Meta gets its instant 200.
    if (created && isAIConfigured()) {
      dispatchAIAssistReply({ organizationId, conversationId: created.conversationId, triggeringMessageId: created.id }).catch((err) =>
        console.warn("WhatsApp webhook AI dispatch failed:", err)
      );
    }
  }

  let unroutedStatuses = 0;
  for (const update of statusUpdates) {
    const organizationId = await resolve(update.phoneNumberId);
    if (!organizationId) {
      unroutedStatuses += 1;
      console.error(
        `WhatsApp webhook: status update for ${update.externalId} ("${update.status}") on phone number id "${update.phoneNumberId || "(none)"}" matches no organization — not applied.`
      );
      continue;
    }
    await applyMessageStatus(organizationId, update);
  }

  if (unrouted > 0 || unroutedStatuses > 0) {
    // One summary capture per request, not one per unrouted item — keeps Sentry's own volume
    // proportionate while still surfacing it to someone who isn't tailing logs (see
    // docs/MONITORING_AND_BACKUPS.md's "alerting on the two webhook routes").
    Sentry.captureMessage(
      `WhatsApp webhook: ${unrouted} unrouted message(s), ${unroutedStatuses} unrouted status update(s) this request — see server logs for which phone_number_id(s).`,
      "warning"
    );
    return new Response(`OK (${unrouted} unrouted message(s), ${unroutedStatuses} unrouted status update(s) not applied)`, { status: 200 });
  }

  return new Response("OK", { status: 200 });
}
