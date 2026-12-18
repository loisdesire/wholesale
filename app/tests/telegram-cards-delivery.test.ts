import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mockCreate = vi.fn();
vi.mock("openai", () => ({
  default: vi.fn().mockImplementation(function MockOpenAI(this: { chat: { completions: { create: typeof mockCreate } } }) {
    this.chat = { completions: { create: mockCreate } };
  }),
}));

const sendText = vi.fn();
vi.mock("@/lib/whatsapp", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/whatsapp")>()),
  sendWhatsAppTextMessage: (...args: unknown[]) => sendText(...args),
}));

import { prisma } from "@/lib/prisma";
import { dispatchAIAssistReply, ingestInboundMessage } from "@/lib/inbox";
import { parseCards } from "@/lib/message-cards";

const says = (content: string) => ({ choices: [{ message: { role: "assistant", content, tool_calls: undefined } }] });

describe("quick answers outside the store chat", () => {
  let organizationId: string;
  let n = 0;

  beforeAll(async () => {
    organizationId = (await prisma.organization.create({ data: { name: "Telegram Cards Org", telegramBotToken: "test-token" } })).id;
    await prisma.user.create({
      data: { memberships: { create: { organizationId, role: "OWNER" } }, email: "tg-cards@example.com", passwordHash: "x", name: "Owner" },
    });
  });
  beforeEach(() => {
    mockCreate.mockReset();
    sendText.mockReset();
    process.env.OPENAI_API_KEY = "test-key";
  });
  afterEach(() => vi.unstubAllGlobals());
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("Telegram: the answers become tap buttons and are remembered on the message", async () => {
    n += 1;
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, result: { message_id: 900 + n } })));
    vi.stubGlobal("fetch", fetchMock);
    const inbound = await ingestInboundMessage(organizationId, {
      externalId: `tg-in-${n}`,
      from: `tg_7000${n}`,
      channel: "TELEGRAM",
      timestamp: new Date(),
      body: "I want the gown",
    });
    mockCreate.mockResolvedValue(says("Which size?\nChoices: S | M | L"));

    const result = await dispatchAIAssistReply({ organizationId, conversationId: inbound!.conversationId });
    expect(result).toMatchObject({ sent: true, replyText: "Which size?" });

    const sendCall = fetchMock.mock.calls.map((c) => c as unknown as [string, { body: string }]).find(([url]) => url.endsWith("/sendMessage"));
    expect(JSON.parse(sendCall![1].body)).toMatchObject({
      text: "Which size?",
      reply_markup: { keyboard: [[{ text: "S" }, { text: "M" }, { text: "L" }]], one_time_keyboard: true },
    });
    const saved = await prisma.message.findFirstOrThrow({ where: { conversationId: inbound!.conversationId, direction: "OUTBOUND" } });
    expect(saved.body).toBe("Which size?");
    expect(parseCards(saved.cards)).toEqual([{ kind: "choices", options: ["S", "M", "L"] }]);
  });

  it("WhatsApp: the answers are written out instead of lost", async () => {
    n += 1;
    sendText.mockResolvedValue({ messageId: `wa-${n}` });
    const inbound = await ingestInboundMessage(organizationId, {
      externalId: `wa-in-${n}`,
      from: `+15550199${n}`,
      timestamp: new Date(),
      body: "I want the gown",
    });
    mockCreate.mockResolvedValue(says("Which size?\nChoices: S | M | L"));

    await dispatchAIAssistReply({ organizationId, conversationId: inbound!.conversationId });
    expect(sendText.mock.calls[0][1]).toBe("Which size?\nS, M or L");
    const saved = await prisma.message.findFirstOrThrow({ where: { conversationId: inbound!.conversationId, direction: "OUTBOUND" } });
    expect(saved.body).toBe("Which size?\nS, M or L");
  });
});
