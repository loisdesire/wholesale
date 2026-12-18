import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";

/**
 * Self-serve Telegram: a business pastes the token BotFather gave it, and the app checks it with
 * Telegram and points the bot's webhook here. Each business's webhook URL names its organization
 * and carries a secret derived from that organization and its token, so a message is only ever
 * filed under the business whose bot received it, and the token itself never sits in a URL.
 */

export class TelegramConnectError extends Error {}

const TOKEN_SHAPE = /^\d{5,15}:[A-Za-z0-9_-]{30,64}$/;

function signingSecret(): string {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET or NEXTAUTH_SECRET must be configured in production.");
  }
  return "dev-telegram-webhook-secret";
}

/** The secret Telegram sends back in X-Telegram-Bot-Api-Secret-Token for this business's bot. */
export function telegramWebhookSecret(organizationId: string, botToken: string): string {
  return crypto.createHmac("sha256", signingSecret()).update(`tg:${organizationId}:${botToken}`).digest("base64url");
}

/** True when the header Telegram sent matches what this business's bot was registered with. */
export function verifyTelegramWebhookSecret(organizationId: string, botToken: string, provided: string | null): boolean {
  if (!provided) return false;
  const a = crypto.createHash("sha256").update(provided).digest();
  const b = crypto.createHash("sha256").update(telegramWebhookSecret(organizationId, botToken)).digest();
  return crypto.timingSafeEqual(a, b);
}

async function telegramCall<T>(token: string, method: string, body?: Record<string, unknown>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });
  } catch {
    throw new TelegramConnectError("Couldn't reach Telegram. Check your connection and try again.");
  }
  const json = (await res.json().catch(() => null)) as { ok?: boolean; result?: T; description?: string } | null;
  if (res.status === 401 || res.status === 404) {
    throw new TelegramConnectError("Telegram didn't accept that token. Copy it again from BotFather.");
  }
  if (!res.ok || !json?.ok) {
    throw new TelegramConnectError(`Telegram said: ${json?.description ?? `error ${res.status}`}`);
  }
  return json.result as T;
}

export async function connectTelegram(params: {
  organizationId: string;
  token: string;
  /** Public https origin of this app, e.g. https://app.example.com. */
  baseUrl: string;
}): Promise<{ username: string }> {
  const token = params.token.trim();
  if (!TOKEN_SHAPE.test(token)) {
    throw new TelegramConnectError("That doesn't look like a bot token. It looks like 123456789:AA...");
  }
  if (!/^https:\/\//.test(params.baseUrl) || /localhost|127\.0\.0\.1/.test(params.baseUrl)) {
    throw new TelegramConnectError("Telegram can only connect on the live site (it needs a public https address).");
  }

  const taken = await prisma.organization.findFirst({
    where: { telegramBotToken: token, id: { not: params.organizationId } },
    select: { id: true },
  });
  if (taken) throw new TelegramConnectError("That bot is already connected to another business.");

  const me = await telegramCall<{ username?: string; is_bot?: boolean }>(token, "getMe");
  if (!me.is_bot || !me.username) throw new TelegramConnectError("That token isn't for a bot.");

  await telegramCall(token, "setWebhook", {
    url: `${params.baseUrl.replace(/\/$/, "")}/api/webhooks/telegram?org=${encodeURIComponent(params.organizationId)}`,
    secret_token: telegramWebhookSecret(params.organizationId, token),
    allowed_updates: ["message"],
    drop_pending_updates: true,
  });

  await prisma.organization.update({
    where: { id: params.organizationId },
    data: { telegramBotToken: token, telegramBotUsername: me.username },
  });
  return { username: me.username };
}

export async function disconnectTelegram(organizationId: string): Promise<void> {
  const org = await prisma.organization.findUnique({ where: { id: organizationId }, select: { telegramBotToken: true } });
  if (org?.telegramBotToken) {
    // Best effort: stop Telegram sending here. The token is forgotten either way.
    await telegramCall(org.telegramBotToken, "deleteWebhook").catch(() => {});
  }
  await prisma.organization.update({
    where: { id: organizationId },
    data: { telegramBotToken: null, telegramBotUsername: null },
  });
}
