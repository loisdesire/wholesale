import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { resolveOrganizationForTelegram } from "@/lib/telegram-routing";
import { verifyTelegramWebhookSecret } from "@/lib/telegram-connect";
import { prisma } from "@/lib/prisma";
import { parseTelegramUpdate, fetchTelegramFileBytes, sendTelegramChatAction, TelegramMediaError } from "@/lib/telegram";
import { ingestInboundMessage, dispatchAIAssistReply } from "@/lib/inbox";
import { isAIConfigured } from "@/lib/ai/engine";
import { transcribeAudio } from "@/lib/ai/transcribe";
import { ConversationChannel } from "@prisma/client";

/**
 * Health-check / verify endpoint for Telegram webhook testing.
 */
export async function GET() {
  return Response.json({
    ok: true,
    provider: "telegram",
    status: "active",
    timestamp: new Date().toISOString(),
  });
}

/**
 * Inbound webhook handler for Telegram Bot updates.
 */
export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  const message = parseTelegramUpdate(body);
  if (!message) {
    // Acknowledge non-message updates (e.g. channel posts, poll answers)
    return Response.json({ ok: true, ignored: true });
  }

  const { searchParams } = new URL(req.url);
  const organization = searchParams.has("org")
    ? await organizationFromConnectedBot(searchParams.get("org"), req.headers.get("x-telegram-bot-api-secret-token"))
    : await organizationFromLegacySetup(req, searchParams);
  if (organization === "forbidden") {
    return new Response("Invalid webhook secret", { status: 401 });
  }
  if (!organization) {
    console.warn("Telegram webhook: Message matches no organization (unrouted) — not stored.");
    return Response.json({ ok: true, ignored: true, error: "unrouted" });
  }

  let attachment: { data: Buffer; mimeType: string } | undefined;
  if (message.media) {
    try {
      attachment = await fetchTelegramFileBytes(message.media.fileId, organization.telegramBotToken);
    } catch (err) {
      const detail = err instanceof TelegramMediaError ? err.message : String(err);
      console.warn(`Telegram webhook: Could not download media ${message.media.fileId}: ${detail}`);
    }

    if (attachment && (message.media.mimeType.startsWith("audio/") || message.body.startsWith("[voice note"))) {
      const transcript = await transcribeAudio(attachment.data, "voice.ogg", message.media.mimeType, organization.id);
      if (transcript) {
        message.body = transcript;
      }
    }
  }

  const created = await ingestInboundMessage(
    organization.id,
    {
      ...message,
      channel: ConversationChannel.TELEGRAM,
    },
    attachment
  );

  if (created && isAIConfigured()) {
    // The webhook response below is instant, but the customer's actual reply only shows up once
    // this background dispatch resolves — which can take a while (catalogue search, possibly an
    // image-comparison round-trip too). Re-send Telegram's "typing…" indicator for the duration
    // so the chat doesn't look dead in the meantime.
    sendTelegramChatAction(message.from, organization.telegramBotToken).catch(() => {});
    const typingInterval = setInterval(() => {
      sendTelegramChatAction(message.from, organization.telegramBotToken).catch(() => {});
    }, 4000);
    dispatchAIAssistReply({
      organizationId: organization.id,
      conversationId: created.conversationId,
      triggeringMessageId: created.id,
    })
      .catch((err) => console.warn("Telegram webhook AI dispatch failed:", err))
      .finally(() => clearInterval(typingInterval));
  }

  return Response.json({
    ok: true,
    messageId: created?.id ?? null,
  });
}

/** A bot connected from Settings: its webhook names the business and carries that business's secret. */
async function organizationFromConnectedBot(organizationId: string | null, secret: string | null) {
  if (!organizationId) return null;
  const organization = await prisma.organization.findUnique({ where: { id: organizationId } });
  if (!organization?.telegramBotToken) return null;
  return verifyTelegramWebhookSecret(organization.id, organization.telegramBotToken, secret) ? organization : "forbidden";
}

/** Bots set up by hand before Settings could connect them (token or shared secret in the URL). */
async function organizationFromLegacySetup(req: NextRequest, searchParams: URLSearchParams) {
  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const headerSecret = req.headers.get("x-telegram-bot-api-secret-token");
  if (webhookSecret) {
    const provided = headerSecret ?? searchParams.get("secret") ?? "";
    const a = crypto.createHash("sha256").update(provided).digest();
    const b = crypto.createHash("sha256").update(webhookSecret).digest();
    if (!provided || !crypto.timingSafeEqual(a, b)) {
      return "forbidden";
    }
  }

  const token =
    searchParams.get("token") ||
    searchParams.get("secret") ||
    headerSecret ||
    (webhookSecret ? process.env.TELEGRAM_BOT_TOKEN : undefined);

  return resolveOrganizationForTelegram(token);
}
