import type { ConversationChannel } from "@prisma/client";

export function channelLabel(channel: ConversationChannel | string): string {
  if (channel === "TELEGRAM") return "Telegram";
  if (channel === "WEB") return "Web chat";
  return "WhatsApp";
}
