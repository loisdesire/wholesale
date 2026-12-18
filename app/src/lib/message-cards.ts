import { z } from "zod";

/**
 * Tappable cards shown under a chat message in the store chat.
 *
 * Every figure on a card comes from the database at the moment the reply is built (catalogue
 * entries, the draft order, the payment settings), never from the model's own text. The model
 * only decides *which* products to show and, through a "Choices:" line, which quick answers to
 * offer. Stored on `Message.cards`; anything that fails to parse is dropped, never rendered.
 */

const productItem = z.object({
  productId: z.string().min(1),
  name: z.string().min(1),
  option: z.string().nullable(),
  priceText: z.string(),
  stockText: z.string(),
  imageId: z.string().nullable(),
  /** Several sizes or colours of one item: the customer picks one before it goes in the bag. */
  choose: z.boolean().optional(),
});

const productsCard = z.object({ kind: z.literal("products"), items: z.array(productItem).min(1).max(6) });

const orderCard = z.object({
  kind: z.literal("order"),
  reference: z.string().min(1),
  status: z.string(),
  lines: z.array(z.string()).max(20),
  totalText: z.string(),
  trackUrl: z.string().optional(),
});

const paymentCard = z.object({
  kind: z.literal("payment"),
  reference: z.string().min(1),
  amountText: z.string(),
  details: z.string().optional(),
  payUrl: z.string().optional(),
});

const choicesCard = z.object({ kind: z.literal("choices"), options: z.array(z.string().min(1).max(40)).min(2).max(4) });

const card = z.discriminatedUnion("kind", [productsCard, orderCard, paymentCard, choicesCard]);

export type MessageCard = z.infer<typeof card>;
export type ProductCardItem = z.infer<typeof productItem>;

/** Cards read back from the database or an API: invalid ones are dropped, never shown. */
export function parseCards(value: unknown): MessageCard[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((c) => {
    const parsed = card.safeParse(c);
    return parsed.success ? [parsed.data] : [];
  });
}

// On its own line, or tacked on after a sentence ("Which one? Choices: A | B").
const CHOICES_LINE = /(?:^|(?<=[.?!]))[ \t]*(?:choices|options|quick replies)\s*:\s*(.+)$/im;

/**
 * The model may end a reply with "Choices: M | L | XL" to offer quick answers. The line is taken
 * out of the text either way (a customer on Telegram should never see it). Options that are too
 * long, repeated, or carry a price are dropped: a tap must only ever say what a person would type.
 */
export function takeChoices(text: string): { text: string; options: string[] } {
  const m = CHOICES_LINE.exec(text);
  if (!m) return { text, options: [] };
  // Every "Choices:" line goes, not just the first (a repeated reply carries two).
  const rest = text.replace(new RegExp(CHOICES_LINE.source, "gim"), "").replace(/\n{3,}/g, "\n\n").trim();
  const seen = new Set<string>();
  const options = m[1]
    .split(m[1].includes("|") ? /\s*\|\s*/ : /\s*[;,]\s*/)
    .map((o) => o.trim().replace(/^["'“]|["'”.]$/g, "").trim())
    .filter((o) => o.length > 0 && o.length <= 40 && !/[₦$]|\d{4,}/.test(o))
    .filter((o) => {
      const k = o.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 4);
  return { text: rest, options: options.length >= 2 ? options : [] };
}

/** One line for the staff inbox and the AI's memory of the chat: what the cards showed. */
/**
 * WhatsApp has no buttons here yet, so quick answers the reply doesn't already name are added as
 * one plain line ("S, M or L") rather than lost.
 */
export function withChoicesLine(text: string, cards: MessageCard[] | undefined): string {
  const choices = cards?.find((c) => c.kind === "choices");
  if (!choices || choices.kind !== "choices") return text;
  const lower = text.toLowerCase();
  const named = (o: string) => new RegExp(`(^|[^a-z0-9])${o.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`).test(lower);
  if (choices.options.every(named)) return text;
  const list = choices.options.length === 2 ? choices.options.join(" or ") : `${choices.options.slice(0, -1).join(", ")} or ${choices.options.at(-1)}`;
  return `${text}\n${list}`;
}

export function describeCards(cards: MessageCard[]): string {
  return cards
    .map((c) => {
      if (c.kind === "products") return `Products shown: ${c.items.map((i) => (i.option ? `${i.name} (${i.option})` : i.name)).join("; ")}`;
      if (c.kind === "order") return `Order card: ${c.reference}, ${c.totalText}`;
      if (c.kind === "payment") return `Payment card: ${c.reference}, ${c.amountText}${c.payUrl ? `, pay link ${c.payUrl}` : ""}${c.details ? `\n${c.details}` : ""}`;
      return `Quick answers offered: ${c.options.join(" | ")}`;
    })
    .join("\n");
}
