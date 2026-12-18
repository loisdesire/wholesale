import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  connectTelegram,
  disconnectTelegram,
  telegramWebhookSecret,
  TelegramConnectError,
  verifyTelegramWebhookSecret,
} from "@/lib/telegram-connect";
import { POST } from "@/app/api/webhooks/telegram/route";

const TOKEN = "123456789:AAH-test_token_for_connect_flow_abcdefg";
const BASE = "https://app.example.test";

function mockTelegram(overrides: Partial<Record<string, { status?: number; body: unknown }>> = {}) {
  const calls: { method: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = url.split("/").pop()!;
      calls.push({ method, body: JSON.parse(String(init?.body ?? "{}")) });
      const o = overrides[method];
      const body = o?.body ?? (method === "getMe" ? { ok: true, result: { is_bot: true, username: "shop_test_bot" } } : { ok: true, result: true });
      return new Response(JSON.stringify(body), { status: o?.status ?? 200 });
    })
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

function update(text = "Hello") {
  return {
    update_id: Math.floor(Math.random() * 1e9),
    message: { message_id: 1, from: { id: 555, first_name: "Ada" }, chat: { id: 555, type: "private" }, date: Math.floor(Date.now() / 1000), text },
  };
}

function webhook(orgId: string, secret: string | null) {
  return new Request(`${BASE}/api/webhooks/telegram?org=${orgId}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(secret ? { "x-telegram-bot-api-secret-token": secret } : {}) },
    body: JSON.stringify(update()),
  });
}

describe("self-serve Telegram connect", () => {
  it("checks the token with Telegram, registers this business's own webhook, and saves the bot", async () => {
    const org = await prisma.organization.create({ data: { name: "TG Connect Shop" } });
    const calls = mockTelegram();
    const { username } = await connectTelegram({ organizationId: org.id, token: TOKEN, baseUrl: BASE });
    expect(username).toBe("shop_test_bot");

    const hook = calls.find((c) => c.method === "setWebhook")!;
    expect(hook.body.url).toBe(`${BASE}/api/webhooks/telegram?org=${org.id}`);
    expect(String(hook.body.url)).not.toContain(TOKEN);
    expect(hook.body.secret_token).toBe(telegramWebhookSecret(org.id, TOKEN));

    const saved = await prisma.organization.findUniqueOrThrow({ where: { id: org.id } });
    expect(saved.telegramBotUsername).toBe("shop_test_bot");

    await disconnectTelegram(org.id);
    const cleared = await prisma.organization.findUniqueOrThrow({ where: { id: org.id } });
    expect(cleared.telegramBotToken).toBeNull();
  });

  it("refuses a malformed token, a local address, a rejected token and a bot another business owns", async () => {
    const org = await prisma.organization.create({ data: { name: "TG Refuse Shop" } });
    mockTelegram();
    await expect(connectTelegram({ organizationId: org.id, token: "not-a-token", baseUrl: BASE })).rejects.toThrow(TelegramConnectError);
    await expect(connectTelegram({ organizationId: org.id, token: TOKEN, baseUrl: "http://localhost:3000" })).rejects.toThrow(/live site/);

    mockTelegram({ getMe: { status: 401, body: { ok: false, description: "Unauthorized" } } });
    await expect(connectTelegram({ organizationId: org.id, token: TOKEN, baseUrl: BASE })).rejects.toThrow(/didn't accept/);

    const other = await prisma.organization.create({ data: { name: "TG Owner Shop", telegramBotToken: TOKEN.replace("abcdefg", "zzzzzzz") } });
    mockTelegram();
    await expect(
      connectTelegram({ organizationId: org.id, token: other.telegramBotToken!, baseUrl: BASE })
    ).rejects.toThrow(/another business/);
  });

  it("the webhook only accepts a message carrying that business's own secret", async () => {
    const token = TOKEN.replace("abcdefg", "hookhoo");
    const org = await prisma.organization.create({ data: { name: "TG Hook Shop", telegramBotToken: token, telegramBotUsername: "hook_bot" } });
    const other = await prisma.organization.create({ data: { name: "TG Other Shop", telegramBotToken: TOKEN.replace("abcdefg", "otherbo") } });
    mockTelegram();

    expect(verifyTelegramWebhookSecret(org.id, token, telegramWebhookSecret(org.id, token))).toBe(true);
    // Another business's valid secret doesn't open this one's door.
    const wrong = await POST(webhook(org.id, telegramWebhookSecret(other.id, other.telegramBotToken!)) as never);
    expect(wrong.status).toBe(401);
    const missing = await POST(webhook(org.id, null) as never);
    expect(missing.status).toBe(401);

    const ok = await POST(webhook(org.id, telegramWebhookSecret(org.id, token)) as never);
    expect(ok.status).toBe(200);
    const json = await ok.json();
    expect(json.messageId).toBeTruthy();
  });
});
