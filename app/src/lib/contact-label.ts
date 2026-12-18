/**
 * Web chat and Telegram customers are keyed by an internal id ("web_…", "tg_…"),
 * not a phone number. Never show that id to a person: say where they came from.
 */
export function contactLabel(phone: string): string {
  if (phone.startsWith("web_")) return "Web chat visitor";
  if (phone.startsWith("tg_")) return "Telegram user";
  return phone;
}

/** Name shown for a customer, falling back to how they reached us. */
export function customerLabel(c: { name: string | null; phone: string }): string {
  return c.name ?? contactLabel(c.phone);
}

/** Names the app gives a customer who never told us theirs. Not evidence of anything. */
export function isPlaceholderName(name: string | null | undefined): boolean {
  return !!name && name.trim().toLowerCase() === "web visitor";
}
