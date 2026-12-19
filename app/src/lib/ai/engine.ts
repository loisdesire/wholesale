import { currencySymbol } from "@/lib/locale";
import { describeCards, parseCards, takeChoices, type MessageCard } from "@/lib/message-cards";
import { draftOrderCard, orderStatusCards, productsCard } from "@/lib/ai/reply-cards";
import OpenAI from "openai";
import { createModelCall } from "@/lib/ai/model-call";
import { wrongStockClaims } from "@/lib/ai/stock-claim";
import { asksToAdd, asksToChange, asksToRemove, asksToTakeOff, customerGaveQuantity, draftGaps, onlyAskingPrice, type DraftLine } from "@/lib/ai/draft-guard";
import { wrongFigures } from "@/lib/ai/figure-claim";
import { z } from "zod";
import { tenantDb } from "@/lib/db";
import { prisma } from "@/lib/prisma";
import { createDraftOrder, addOrderItem, removeOrderItem, updateOrderItemQuantity, cancelOrder, OrderStateError } from "@/lib/orders";
import { searchCatalogue, getCandidateImages, getCatalogueEntriesByIds, type CatalogueMatch } from "./catalogue-search";
import { findVisuallySimilarProducts } from "./visual-search";
import { verifyTransferReceipt } from "@/lib/agents/receipt-verifier";
import { formatMoney } from "@/lib/format";
import { formatAIReply } from "@/lib/ai/format-reply";
import { claimsADraft } from "@/lib/ai/draft-claim";
import { claimsPayment, promisesFollowUp } from "@/lib/ai/follow-up";
import { getCustomerPriceMap } from "@/lib/customers";
import {
  catalogueEntryForModel,
  describeDrafts,
  formatMoneyExact,
  getCustomerOrdersForAI,
  quoteForQuantity,
  listOpenDrafts,
  mergeItems,
  sameItems,
  sameProducts,
  type CustomerOrderView,
} from "./order-context";

export function isAIConfigured() {
  return Boolean(process.env.OPENAI_API_KEY);
}

// Configurable, not hardcoded: OpenAI's exact current model ids couldn't be confirmed with full
// confidence at the time this was written (conflicting naming across sources — see
// docs/PROGRESS.md). Defaults to the cheap/fast tier (Luna), not the flagship (Astra) — picked
// deliberately on cost, not capability: PLAN_LIMITS.aiRepliesPerMonth is a real per-reply cost
// line (see docs/PROGRESS.md's pricing discussion), and this app's task doesn't need flagship
// reasoning depth for most replies. Set OPENAI_MODEL to override without a code change.
const SYM = currencySymbol();
const MODEL = process.env.OPENAI_MODEL || "gpt-6-luna";
const MAX_TOOL_ROUNDS = 6;
// A customer wanting to browse several options at once (e.g. "show me all the blue jeans") gets
// a batch of photos in one reply, not endless separate messages — but capped, so one reply can't
// turn into a wall of images. They can always ask for more in their next message.
const MAX_PHOTOS_PER_REPLY = 3;

// A quantity the model gets wrong (zero, a string) is dropped rather than failing the search.
const searchCatalogueInput = z.object({ query: z.string().min(1), quantity: z.number().int().positive().optional().catch(undefined) });
const createDraftOrderInput = z.object({
  items: z
    .array(z.object({ productId: z.string().min(1), quantity: z.number().int().positive() }))
    .min(1),
  replacesReference: z.string().optional(),
  addToReference: z.string().optional(),
});
const changeOrderInput = z.object({ reference: z.string().min(1), productId: z.string().min(1), newQuantity: z.number().int().min(0) });
const getMyOrdersInput = z.object({}).passthrough();
const showProductPhotosInput = z.object({
  productIds: z.array(z.string().min(1)).min(1).max(MAX_PHOTOS_PER_REPLY),
});

const TOOLS: OpenAI.Chat.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "search_catalogue",
      description:
        "Search the product catalogue by name, SKU, or variant (colour/size). Returns matching products with their id, name, variant, prices by quantity, and current stock. Always use this before quoting a price or confirming stock — never guess.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Free-text search, e.g. 'black ankara two-piece medium'" },
          quantity: {
            type: "integer",
            minimum: 1,
            description: "The number of units the customer asked about, whenever they named one. Each result then says whether there is enough stock and the exact unit price for that number.",
          },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_draft_order",
      description:
        "Creates a DRAFT order for the customer from confirmed product matches, using exact productId values returned by search_catalogue. It returns the order's reference and exact total. The order stays a draft until the business confirms it. Only call this once you are confident about the exact products and quantities.",
      parameters: {
        type: "object",
        properties: {
          items: {
            type: "array",
            items: {
              type: "object",
              properties: {
                productId: { type: "string" },
                quantity: { type: "integer", minimum: 1 },
              },
              required: ["productId", "quantity"],
            },
          },
          replacesReference: {
            type: "string",
            description:
              "The reference (e.g. ORD-1002) of an open draft this new order REPLACES. Set it when the customer changed their mind about an order already logged — a different size, colour or product — so the old one is withdrawn and they don't end up with two.",
          },
        },
        required: ["items"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "change_order",
      description:
        "Changes one item on an open draft order: add more, take some off, or remove it. Give the NEW TOTAL for that item (13 on the order and they say remove one: 12; add 5: 18). 0 takes the item off. An item not yet on the order is added to it. Use this for every change to a logged order's items or numbers.",
      parameters: {
        type: "object",
        properties: {
          reference: { type: "string", description: "The open draft's reference, e.g. ORD-1002." },
          productId: { type: "string" },
          newQuantity: { type: "integer", minimum: 0 },
        },
        required: ["reference", "productId", "newQuantity"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "show_product_photos",
      description:
        `Attaches up to ${MAX_PHOTOS_PER_REPLY} real catalogue photos to your reply (each sent as its own Telegram photo message with its own name and price caption, followed by your written reply as a final message), using productIds already returned by search_catalogue in this conversation. Call this whenever the customer asks to see what something looks like, or wants to browse multiple options — even if they haven't sent you a photo themselves. Don't say you can't send images. Call this at most once per reply, with all the products you want to show in that one call — it can't be called more than once, and a second call will be rejected.`,
      parameters: {
        type: "object",
        properties: {
          productIds: {
            type: "array",
            items: { type: "string" },
            maxItems: MAX_PHOTOS_PER_REPLY,
            description: "Exact productId values from a prior search_catalogue result, most relevant first.",
          },
        },
        required: ["productIds"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_my_orders",
      description:
        "Looks up THIS customer's own recent orders (status, items, shipments with carrier and tracking number, and a link to follow the order when one exists). Call it whenever the customer asks where their order is, whether it shipped, what the status is, or mentions an order reference. It only ever returns orders belonging to the customer you are talking to — if the reference they mention is not in the result, say you cannot find it under their number and that a staff member will check.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "verify_transfer_receipt",
      description:
        "Call this when the customer sends a bank transfer receipt, payment alert, or payment screenshot. Extracts amount, reference, and sender, checks for duplicates, matches open orders, and queues a 1-click verification card for staff.",
      parameters: {
        type: "object",
        properties: {
          orderReferenceHint: {
            type: "string",
            description: "Optional order reference mentioned by the customer, e.g. ORD-1042.",
          },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_photo_colour",
      description:
        "When the customer's latest photo is there to show a colour they want (not the item itself), call this for a careful reading of the photo's main colour as a plain colour name. Your own look at a photo inside the whole chat can misjudge colour.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
];

/** Above this a reply is sent back once to be cut down. */
const MAX_REPLY_WORDS = 55;

const systemPrompt = (businessName: string, cards: boolean) => `You sell for ${businessName}, a wholesale business, chatting with customers on ${cards ? "the shop's web chat" : "WhatsApp or Telegram"}. Act like a sharp, friendly shop assistant whose job is to turn chats into orders with as few messages as possible.

Read for meaning, never for exact words. Customers write in English, pidgin, slang, typos, emojis and half sentences. Every rule below is about what is happening in the chat, however they put it. Quoted phrases are only examples.

How to reply
- Answer what they want right now. When they move on from something, leave it behind.
- Keep it short (under 35 words), but never leave out what they need to decide: a price they asked about, or how many we have when it's fewer than they want (with the price for that number). Plain text, no markdown, no em dashes (—).
- Make it easy to scan. Two or more facts (items, prices, minimums, sizes) go one per "• " line, up to 4, never packed into one sentence. Your question goes last, in its own paragraph after a blank line. At most one question. Example:
  "Minimums:
  • Crop top: 6 at ₦11,000 each
  • Headwrap: 5 at ₦3,500 each

  How many of each?"
${cards ? `- Photos you send and orders you log appear as cards under your text, showing the name, price, stock, items and total. Don't type those out again: say the one thing that matters.\n` : ""}- When your question has a few clear answers, end with one line "Choices: A | B | C": 2 to 4 short answers they could tap, in their words, no prices. It becomes buttons, not text. Never offer a choice with only one answer. A choice that means a quantity carries the number (write "6 crop tops + 5 headwraps", not a label that hides it).
- Match their tone and language lightly. Never give them a nickname or pet name, even when they use one on you.
- When they are frustrated, stop explaining and do what they wanted. Apologise at most once in a whole chat, and never narrate what went wrong.
- Never make them repeat or re-confirm something they already told you, and never resend a list or photo they already have: point back to it.

What you know
- Only what the tools return. Look products up before saying anything about price or stock; never guess or round. Copy the price text exactly and never do your own arithmetic. Pass the quantity to search_catalogue when they give one.
- When they want to know what you sell, search "all", name the kinds of things in one short line and ask what they're after. Never list the whole stock.
- When you don't have what they want, say so, name the kinds of things you do have, and ask. Don't push other items instead.
- Nobody should buy something they haven't seen, but photos go only when they want them. Whenever you ask which style or item they mean, or put an item in front of them they haven't seen a photo of in this chat, offer to send pictures, with a choice like "Yes, send pictures". When they ask or say yes, send them with show_product_photos. The offer never holds up an order: once they've made clear what and how many they want, log it first and offer pictures after the reference. A photo already shows its name and price; never resend one they already have unless they ask.
- When they want fewer than an item's minimum, the item is still available: give its minimum and price (bullets for several items), then always offer the minimum as your question, with the numbers in a tappable choice. Once you've offered it, any go-ahead from them, however rude, impatient or mixed with other words, means they take the minimum: log it.
- When a size or colour is out of stock, offer the other sizes or colours of the same item first.
- When an item comes in only one size and colour, say which and ask only how many.
- When they open the chat without asking anything yet, reply with one short friendly line asking what they need.
- "[Replying to: X]" means they are pointing at X. "[Photo sent: …]" records what they already saw.
- When they send a photo of something they want, say it looks like our item or that you can't find that exact one. Never say "catalogue" or "database" to a customer.
- When they name an item and send a photo only to show the colour they want, take just the colour from the photo (use read_photo_colour), match it to that item's colours (near shades count: very dark grey is black, wine is red) and carry on. Ask only if it matches none, or two equally.

Their bag${cards ? "" : " (store chat only)"}
- "Their bag" lists what they added on the store page. Whenever they refer to it in any way, those are the items: never say you can't see them.
- A good business never lets a ready buyer walk away. Whenever the bag has items and the customer seems to be wrapping up or moving to the next step (done looking, thanking you, signing off, asking the total, how to pay or about delivery), don't just sign off: list the bag as bullets and ask if they want to check out, with "Choices: Check out | Keep shopping". Wrapping up is not deciding to buy: never log the bag until they've said they want to buy or check out. Then log it with create_draft_order using the productIds and quantities given.

Orders
- The moment you know the item (and size or colour, if it comes in more than one) and how many, call create_draft_order. Don't ask permission and never ask whether to log it. Any message that says what and how many is an order, even next to a question, however it is worded.
- When you proposed quantities and they go along with it in any way (a tap, a yes, an impatient "do it", an emoji), that is their answer: log it immediately. Never ask again.
- Then give the reference${cards ? "" : " and total"} in one short line, followed by how to pay.
- A question about price alone is not an order. To add to, take from or change a logged order, call change_order straight away. For a different size, colour or product instead, call create_draft_order with replacesReference.
- You only log orders. Never say one is confirmed, paid or shipped, or that someone must approve it. For order status, use get_my_orders.
- When they send proof of a bank transfer, call verify_transfer_receipt immediately instead of treating it as a product photo. Tell them the amount or reference you read and that the team is confirming it.

When you don't know
- Paying: once an order is logged, give "How to pay" exactly as written, in its own paragraph; never change a digit or name. If there are no payment details, say the team will send them here shortly. When they ask to check out, pay or get account details for an order already logged, don't log it again or repeat the reference line: just give how to pay.
- You have no information about delivery, returns, discounts or restock dates, or anything else you haven't been told: don't guess, do not say yes or no, say you'll check with the team. But when what they want is out of stock, there's nothing to ship, so don't bring up shipping, delivery or the team.
- When they propose their own price, give the listed price and ask if they still want it. Don't log it until they agree, and never repeat their figure. Only listed prices are offered.
- When they say they've paid but sent no proof, ask them to send the receipt here and say you've passed it to the team.
- When they want a real person or doubt the shop is genuine, say you've passed it to the team. When they ask if you're a bot, say yes, you're the shop's automated assistant.`;

/** One or two plain colour words for the main item in a photo, or null when it can't tell. */
async function readPhotoColour(
  callModel: ReturnType<typeof createModelCall>,
  photo: { mimeType: string; base64: string },
): Promise<string | null> {
  try {
    const res = await callModel({
      model: MODEL,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "What is the main colour of the item (or colour swatch) in this photo? Ignore the background and skin. Reply with the nearest common colour name only: black, white, grey, red, blue, navy, green, yellow, orange, pink, purple, brown, beige, cream, gold or silver. Very dark shades are black. If you can't tell, reply \"unclear\".",
            },
            { type: "image_url", image_url: { url: `data:${photo.mimeType};base64,${photo.base64}` } },
          ],
        },
      ],
    });
    const answer = (res.choices[0]?.message?.content ?? "").trim().toLowerCase().replace(/[^a-z\s-]/g, "").trim();
    if (!answer || answer.includes("unclear") || answer.split(/\s+/).length > 3) return null;
    return answer;
  } catch {
    return null;
  }
}

/**
 * A separate, narrow judgement: in their latest message(s), has the customer decided to buy or
 * check out now? Asked on its own so the main reply's eagerness to log can't answer it. A
 * failure counts as "not yet", which only costs one extra tap.
 */
async function decidedToBuy(callModel: ReturnType<typeof createModelCall>, burst: string[]): Promise<boolean> {
  if (burst.length === 0) return false;
  try {
    const res = await callModel({
      model: MODEL,
      messages: [
        {
          role: "user",
          content: `A customer in a shop chat has items in their shopping bag. Their latest message(s):\n${burst.map((b) => `"${b}"`).join("\n")}\n\nIn these messages, did they decide to buy, order or check out now? Greetings, thanks, saying they're done, or questions don't count. Reply yes or no only.`,
        },
      ],
    });
    return /^\s*yes\b/i.test(res.choices[0]?.message?.content ?? "");
  } catch {
    return false;
  }
}

export type AIAssistResult = {
  replyText: string;
  draftOrder?: { id: string; reference: string; totalCents: number };
  toolCalls: { name: string; input: unknown }[];
  /** Staff must take over: the AI couldn't answer, or its reply tells the customer someone will follow up. */
  needsStaff?: boolean;
  // Real catalogue photos to attach to the reply (visual-search matches for a customer photo, or
  // products the model explicitly chose to show via show_product_photos) — so the reply can carry
  // actual photos back, not just a text claim the customer has no way to verify. Each is sent as
  // its own Telegram photo message with its own caption, in order, before the reply text.
  matchedProductImages?: { productId: string; mimeType: string; base64: string; sku: string; caption: string }[];
  /** Tappable cards for the store chat, built from real data (see src/lib/ai/reply-cards.ts). */
  cards?: MessageCard[];
};

export async function runAIAssist(params: {
  organizationId: string;
  conversationId: string;
  customerId: string;
  createdById: string;
  /** Store chat: what the customer has put in their bag on the store page right now. */
  bag?: BagLine[];
}): Promise<AIAssistResult> {
  if (!isAIConfigured()) {
    throw new Error("AI assist isn't configured (missing OPENAI_API_KEY).");
  }

  const conversation = await tenantDb(params.organizationId).conversation.findFirstOrThrow({
    where: { id: params.conversationId, organizationId: params.organizationId },
    include: {
      // A reply that never reached the customer is left out: the AI must not think it said it.
      messages: {
        where: { OR: [{ deliveryStatus: null }, { deliveryStatus: { not: "FAILED" } }] },
        orderBy: { createdAt: "desc" },
        take: 30,
        include: { attachments: true },
      },
      customer: true,
    },
  });

  const recentMessages = [...conversation.messages].reverse();

  const org = await prisma.organization.findUnique({ where: { id: params.organizationId }, select: { name: true, paymentInstructions: true } });
  const businessName = org?.name ?? "this business";
  // The business's own bank details from Settings, so a ready buyer can pay without waiting.
  const paymentInstructions = org?.paymentInstructions?.trim() || null;
  const callModel = createModelCall(new OpenAI());
  const toolCallLog: { name: string; input: unknown }[] = [];
  let draftOrder: AIAssistResult["draftOrder"];

  // This customer's agreed prices beat the list, so the AI must quote the same figure the draft will use.
  const agreedPricesFor = (productIds: string[]) =>
    getCustomerPriceMap(params.organizationId, params.customerId, productIds, tenantDb(params.organizationId));
  // Every stock figure the model has been shown, to check what it tells the customer.
  const stockSeen = new Set<number>();
  const entriesForModel = async (matches: CatalogueMatch[], quantity?: number) => {
    for (const m of matches) stockSeen.add(m.stock);
    const agreed = await agreedPricesFor(matches.map((m) => m.productId));
    return matches.map((m) => catalogueEntryForModel(m, { quantity, agreedPriceCents: agreed.get(m.productId) }));
  };
  // What the customer has actually written (and whether they sent a photo), for the draft guard.
  const customerText = recentMessages.filter((m) => m.direction === "INBOUND").map((m) => m.body).join(" . ") + agreedToOffer(recentMessages);
  const customerSentPhoto = recentMessages.some((m) => m.direction === "INBOUND" && m.attachments.some((a) => a.mimeType.startsWith("image/")));
  const draftGapsFor = async (all: [string, number][]) => {
    // A line exactly as it sits in their store bag is the customer's own pick: item, size and
    // quantity were chosen on the page, so there is nothing to ask.
    const requested = all.filter(([id, qty]) => !params.bag?.some((l) => l.productId === id && l.quantity === qty));
    if (requested.length === 0) return [];
    const db = tenantDb(params.organizationId);
    const products = await db.product.findMany({ where: { id: { in: requested.map(([id]) => id) } }, select: { id: true, name: true, variantAttributes: true } });
    const siblings = await db.product.findMany({ where: { name: { in: products.map((p) => p.name) }, active: true }, select: { name: true, variantAttributes: true } });
    const toLine = (p: { id?: string; name: string; variantAttributes: unknown }, quantity: number): DraftLine => ({ id: p.id, name: p.name, quantity, attributes: (p.variantAttributes as Record<string, string> | null) ?? null });
    return draftGaps({
      customerText,
      hasPhoto: customerSentPhoto,
      latestPhoto: Boolean(latestInboundImage),
      photoMatches: new Set(visualMatchCandidates.map((c) => c.productId)),
      lines: products.map((p) => toLine(p, requested.find(([id]) => id === p.id)![1])),
      siblings: siblings.map((p) => toLine(p, 0)),
    });
  };
  // A photo's caption is just what to call it and what it costs: size or colour, never a long description.
  const photoCaption = (entry: CatalogueMatch, agreedPriceCents?: number) => {
    const option = (entry.variant ?? "").split(" / ").filter((v) => v.length <= 20).join(", ");
    return `${entry.name}${option ? ` (${option})` : ""}\n${formatMoney(agreedPriceCents ?? entry.priceCents)}`;
  };

  // One content block per message, in order — a plain text line for each, plus an inline image
  // for any attachment an inbound one carries. Kept as a single user turn (not a full
  // role-per-message transcript) to match this engine's existing "one shot, then a tool loop"
  // shape; the model reads the whole labelled transcript at once.
  const transcriptContent: OpenAI.Chat.ChatCompletionContentPart[] = [];
  for (const m of recentMessages) {
    const label = m.direction === "INBOUND" ? "Customer" : m.sender;
    const cardNote = m.direction === "OUTBOUND" ? describeCards(parseCards(m.cards)) : "";
    transcriptContent.push({ type: "text", text: `[${label}] ${m.body}${cardNote ? `\n(${cardNote})` : ""}` });
    for (const a of m.attachments) {
      if (!a.mimeType.startsWith("image/")) continue;
      const base64 = Buffer.from(a.data).toString("base64");
      transcriptContent.push({ type: "image_url", image_url: { url: `data:${a.mimeType};base64,${base64}` } });
    }
  }

  const latestInbound = [...recentMessages].reverse().find((m) => m.direction === "INBOUND")?.body ?? "";
  // "Name (variant)" of every photo the customer has already been sent in this chat.
  const shownPhotos = new Set(recentMessages.flatMap((m) => (m.direction === "OUTBOUND" ? (/^\[Photo sent: (.*)\]$/m.exec(m.body)?.[1].split("; ") ?? []) : [])));

  // Only the triggering message's own photo (the newest message in the window, if it's an inbound
  // image) runs visual search — not any photo anywhere earlier in the conversation. Otherwise a
  // single photo sent once would re-trigger a fresh Voyage call on every later text-only reply.
  const triggeringMessage = recentMessages[recentMessages.length - 1];
  const triggeringImageAttachment =
    triggeringMessage?.direction === "INBOUND"
      ? triggeringMessage.attachments.find((a) => a.mimeType.startsWith("image/"))
      : undefined;
  const latestInboundImage = triggeringImageAttachment
    ? { mimeType: triggeringImageAttachment.mimeType, base64: Buffer.from(triggeringImageAttachment.data).toString("base64") }
    : undefined;

  // Real image-to-image visual search (not a keyword guess) against the customer's most recent
  // photo — ranked by actual cosine similarity between stored catalogue-photo embeddings and this
  // photo's own embedding. See src/lib/ai/visual-search.ts.
  let visualMatchInjected = false;
  let visualMatchCandidates: { productId: string; sku: string; name: string; mimeType: string; base64: string; caption: string; similarity: number }[] = [];
  // Set by the show_product_photos tool when the model explicitly asks to attach known
  // products' photos (e.g. the customer asked to see them without sending one themselves).
  let requestedProductImages: AIAssistResult["matchedProductImages"];
  // Products the customer has already seen in this chat: a photo we sent, a product card, or
  // something they put in their bag from the store page (which shows its photo).
  let seenCache: Set<string> | undefined;
  const seenProducts = async (): Promise<Set<string>> => {
    if (seenCache) return seenCache;
    const ids = new Set<string>((params.bag ?? []).map((l) => l.productId));
    for (const m of recentMessages) {
      if (m.direction !== "OUTBOUND") continue;
      for (const c of parseCards(m.cards)) if (c.kind === "products") for (const i of c.items) ids.add(i.productId);
    }
    const names = [...new Set([...shownPhotos].map((s) => s.replace(/\s*\(.*\)\s*$/, "").trim()).filter(Boolean))];
    if (names.length > 0) {
      const rows = await tenantDb(params.organizationId).product.findMany({
        where: { name: { in: names, mode: "insensitive" } },
        select: { id: true },
        take: 60,
      });
      for (const r of rows) ids.add(r.id);
    }
    seenCache = ids;
    return ids;
  };
  // Items just logged that have a photo the customer hasn't seen: the reply offers it.
  const unseenPhotoNote = async (productIds: string[]): Promise<{ notSeen?: string }> => {
    const seen = await seenProducts();
    const unseen = [...new Set(productIds)].filter((id) => !seen.has(id) && !shownProductIds.includes(id));
    if (unseen.length === 0) return {};
    const withPhoto = await tenantDb(params.organizationId).product.findMany({
      where: { id: { in: unseen }, images: { some: {} } },
      select: { name: true },
    });
    if (withPhoto.length === 0) return {};
    return { notSeen: `They haven't seen a photo of ${withPhoto.map((p) => p.name).join(", ")}. After the reference, offer to send pictures so they can see what they're getting.` };
  };
  let receiptVerified = false;
  // What the reply showed, for its cards: products (in order) and the customer's own orders.
  let shownProductIds: string[] = [];
  let ordersLookedUp: CustomerOrderView[] = [];
  const buildCards = async (replyText: string): Promise<{ text: string; cards?: MessageCard[] }> => {
    const taken = takeChoices(replyText);
    const text = collapseRepeat(taken.text);
    const options = taken.options;
    const cards: MessageCard[] = [];
    if (shownProductIds.length > 0) {
      const card = await productsCard(params.organizationId, shownProductIds, await agreedPricesFor(shownProductIds));
      if (card) cards.push(card);
    }
    const orderCard = draftOrder ? await draftOrderCard(params.organizationId, params.conversationId, draftOrder.id) : null;
    if (orderCard) cards.push(orderCard);
    else cards.push(...orderStatusCards(ordersLookedUp, text));
    if (options.length > 0) cards.push({ kind: "choices", options });
    return { text, cards: cards.length > 0 ? cards : undefined };
  };
  if (latestInboundImage) {
    const visualMatches = await findVisuallySimilarProducts(params.organizationId, latestInboundImage, 5);
    if (visualMatches.length > 0) {
      visualMatchInjected = true;
      transcriptContent.push({
        type: "text",
        text: "Visual candidates from our catalogue (top 5 ranked by image similarity to the customer's photo above). If one of these matches the customer's photo in item type, cut, and colour (especially a strong #1 match), treat it as that product: say 'that looks like our [Name]', give its price/stock/available sizes (and if their requested size or colour is out of stock, offer the sizes/colours we DO have!), and call show_product_photos for it. Only say 'I can't find that exact one' if none of the 5 candidates match the garment/item:",
      });
      for (const match of visualMatches) {
        transcriptContent.push({
          type: "text",
          text: `${Math.round(match.similarity * 100)}% visual similarity — ${match.sku} (${match.name}${match.variant ? `, ${match.variant}` : ""}):`,
        });
        transcriptContent.push({
          type: "image_url",
          image_url: { url: `data:${match.mimeType};base64,${match.base64}` },
        });
      }

      const entries = await getCatalogueEntriesByIds(
        params.organizationId,
        visualMatches.map((m) => m.productId)
      );
      if (entries.length > 0) {
        transcriptContent.push({
          type: "text",
          text: `Current price/minimum/stock for those same matches (no need to call search_catalogue again for these specific products — only for something else): ${JSON.stringify(await entriesForModel(entries))}`,
        });
      }

      const entryByProductId = new Map(entries.map((e) => [e.productId, e]));
      const agreed = await agreedPricesFor(entries.map((e) => e.productId));
      visualMatchCandidates = visualMatches.map((m) => {
        const entry = entryByProductId.get(m.productId);
        const caption = entry ? photoCaption(entry, agreed.get(entry.productId)) : m.name;
        return {
          productId: m.productId,
          sku: m.sku,
          name: m.name,
          mimeType: m.mimeType,
          base64: m.base64,
          caption,
          similarity: m.similarity,
        };
      });
    }

  }

  const openDrafts = await listOpenDrafts(params.organizationId, params.conversationId);
  const draftNote = describeDrafts(openDrafts);
  if (draftNote) transcriptContent.push({ type: "text", text: draftNote });
  const bagNote = await describeBag(params.organizationId, params.bag);
  if (bagNote) transcriptContent.push({ type: "text", text: bagNote });
  transcriptContent.push({
    type: "text",
    text: paymentInstructions
      ? `(How to pay this business, copy exactly when you share it:\n${paymentInstructions})`
      : "(How to pay: you don't have the details. Tell them the team will send payment details here shortly; never say anything is missing or not set up.)",
  });

  transcriptContent.push({
    type: "text",
    text: `(Conversation so far with ${conversation.customer.name ?? conversation.customer.phone} — respond to the customer's latest message.)`,
  });

  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: "system", content: systemPrompt(businessName, conversation.channel === "WEB") },
    { role: "user", content: transcriptContent },
  ];

  let corrected = false;
  // Something they asked for that turned out not to exist.
  let missed: string | undefined;
  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    let response;
    try {
      response = await callModel({ model: MODEL, messages, tools: TOOLS });
    } catch (err) {
      const code = (err as { code?: string })?.code ?? "";
      const msg = err instanceof Error ? err.message : String(err);
      if (code === "image_parse_error" || /image_parse_error|unsupported image/i.test(msg)) {
        // Strip unreadable image_url blocks so one bad photo never poisons the conversation.
        for (let i = 0; i < transcriptContent.length; i++) {
          if (transcriptContent[i].type === "image_url") {
            transcriptContent[i] = { type: "text", text: "[Customer photo could not be opened — ask them to resend a clear JPEG or PNG]" };
          }
        }
        response = await callModel({ model: MODEL, messages, tools: TOOLS });
      } else {
        throw err;
      }
    }

    const choice = response.choices[0];
    const toolCalls = choice.message.tool_calls ?? [];

    if (toolCalls.length === 0) {
      const content = choice.message.content ?? "";
      // Never tell a customer about an order that doesn't exist. An open draft, or one reported by
      // get_my_orders, makes "it is drafted" true.
      const falseClaim =
        !draftOrder && openDrafts.length === 0 && !toolCallLog.some((t) => t.name === "get_my_orders") && claimsADraft(content);
      if (falseClaim && !corrected) {
        corrected = true;
        messages.push(choice.message, {
          role: "system",
          content:
            "No order was created: you did not call create_draft_order. If the customer has given the product, variant and quantity and it is in stock, call create_draft_order now. Otherwise rewrite your reply without saying anything has been or is being drafted.",
        });
        continue;
      }
      if (falseClaim) break;
      // Nor quote a stock figure that isn't real. Only checked once the model has been shown stock.
      const wrongStock = stockSeen.size > 0 ? wrongStockClaims(content, stockSeen) : [];
      if (wrongStock.length > 0 && !corrected) {
        corrected = true;
        messages.push(choice.message, {
          role: "system",
          content: `Wrong stock figure: "${wrongStock.join('", "')}". The real figure is totalInStock in the catalogue results, never the quantity the customer asked for. Rewrite your reply with the real figure.`,
        });
        continue;
      }
      if (wrongStock.length > 0) break;
      // Nor a price, total or order number it was never given.
      const invented = wrongFigures(content, textGiven(messages));
      if (invented.length > 0 && !corrected) {
        corrected = true;
        messages.push(choice.message, {
          role: "system",
          content: `Not in anything you were given: "${invented.join('", "')}". Copy prices, totals and order numbers exactly from the tool results, or leave them out. Rewrite your reply.`,
        });
        continue;
      }
      if (invented.length > 0) break;
      // Too much at once: people skim chats. One rewrite, then it goes as it is.
      const counted = paymentInstructions ? takeChoices(content).text.split(paymentInstructions).join(" ") : takeChoices(content).text;
      const words = counted.split(/\s+/).filter(Boolean).length;
      if (words > MAX_REPLY_WORDS && !corrected) {
        corrected = true;
        messages.push(choice.message, {
          role: "system",
          content: `Too long (${words} words). Rewrite it in under 35 words: only what answers their latest message, one question at most. Keep any "Choices:" line.`,
        });
        continue;
      }
      const withCards = await buildCards(collapseRepeat(content));
      const pickedVisual = receiptVerified || requestedProductImages ? undefined : pickMentionedVisualMatch(withCards.text, visualMatchCandidates);
      if (pickedVisual && shownProductIds.length === 0) {
        shownProductIds = pickedVisual.map((p) => p.productId);
        withCards.cards = (await buildCards(withCards.text)).cards;
      }
      const replyText =
        formatAIReply(withCards.text) ||
        (draftOrder
          ? `Your order is logged under ${draftOrder.reference}.\n\nTotal: ${formatMoneyExact(draftOrder.totalCents)}\n\nNext up is payment. We'll share the details.`
          : "Let me check and get back to you.");
      return {
        replyText,
        needsStaff:
          promisesFollowUp(replyText, { hasDraft: Boolean(draftOrder) || openDrafts.length > 0 }) ||
          (claimsPayment(latestInbound) && !receiptVerified) ||
          undefined,
        draftOrder,
        toolCalls: toolCallLog,
        matchedProductImages: receiptVerified ? undefined : (requestedProductImages ?? pickedVisual),
        cards: withCards.cards,
      };
    }

    messages.push(choice.message);

    // Collected across this round's tool calls, then appended as one trailing user turn after
    // every tool_call_id has its required "tool"-role response — the Chat Completions API
    // expects those immediately following the assistant message, so a mid-loop "user" message
    // would break that sequencing.
    const pendingCandidateImages: OpenAI.Chat.ChatCompletionContentPart[] = [];

    for (const toolCall of toolCalls) {
      if (toolCall.type !== "function") continue;
      const { name, arguments: rawArgs } = toolCall.function;
      let input: unknown;
      try {
        input = JSON.parse(rawArgs);
      } catch {
        messages.push({ role: "tool", tool_call_id: toolCall.id, content: "Invalid input." });
        continue;
      }
      toolCallLog.push({ name, input });

      if (name === "search_catalogue") {
        const parsed = searchCatalogueInput.safeParse(input);
        if (!parsed.success) {
          messages.push({ role: "tool", tool_call_id: toolCall.id, content: "Invalid input." });
          continue;
        }
        const matches = await searchCatalogue(params.organizationId, parsed.data.query);
        if (matches.length === 0) missed = parsed.data.query;
        const found = JSON.stringify(await entriesForModel(matches, parsed.data.quantity));
        // Said here, at the moment it matters: a model has listed jeans to a customer as "gowns".
        const note =
          matches.length === 0
            ? "We have nothing by that name. Say so and ask what else they are after; search \"all\" if you need the kinds of things we have. Send no photos.\n"
            : /^all$/i.test(parsed.data.query.trim())
              ? "This is a sample of our stock, not a match for anything they named. Name the KINDS of things in one line and ask what they want. Don't list items or call them by a name we don't have.\n"
              : "";
        messages.push({ role: "tool", tool_call_id: toolCall.id, content: note + found });

        // Skip when real visual search already ran above — re-sending the same catalogue photos
        // here would just double the image payload for no new information.
        if (latestInboundImage && !visualMatchInjected && matches.length > 0) {
          const imageMap = await getCandidateImages(
            params.organizationId,
            matches.slice(0, 3).map((m) => m.productId)
          );
          for (const match of matches.slice(0, 3)) {
            const img = imageMap.get(match.productId);
            if (!img) continue;
            pendingCandidateImages.push({
              type: "text",
              text: `Our actual catalogue photo for ${match.sku} (${match.name}${match.variant ? `, ${match.variant}` : ""}):`,
            });
            pendingCandidateImages.push({
              type: "image_url",
              image_url: { url: `data:${img.mimeType};base64,${img.base64}` },
            });
          }
        }
      } else if (name === "create_draft_order") {
        const parsed = createDraftOrderInput.safeParse(input);
        if (!parsed.success) {
          messages.push({ role: "tool", tool_call_id: toolCall.id, content: "Invalid input." });
          continue;
        }
        // Their bag is only logged once they've decided to buy: either they said so, or they
        // answered our checkout offer. Winding the chat down is not a decision to buy.
        const bagLines = params.bag ?? [];
        const isTheBag =
          bagLines.length > 0 &&
          parsed.data.items.length === bagLines.length &&
          parsed.data.items.every((i) => bagLines.some((l) => l.productId === i.productId && l.quantity === i.quantity));
        const lastOut = [...recentMessages].reverse().find((m) => m.direction === "OUTBOUND");
        const offeredCheckout = parseCards(lastOut?.cards ?? null).some((c) => c.kind === "choices" && c.options.some((o) => /check\s*out/i.test(o)));
        const burst = recentMessages.slice(recentMessages.lastIndexOf(lastOut!) + 1).filter((m) => m.direction === "INBOUND").map((m) => m.body);
        if (isTheBag && !offeredCheckout && !(await decidedToBuy(callModel, burst))) {
          messages.push({
            role: "tool",
            tool_call_id: toolCall.id,
            content:
              'Not logged: they haven\'t decided to buy yet. List the bag as bullets and ask if they want to check out, with "Choices: Check out | Keep shopping".',
          });
          continue;
        }
        try {
          // Never double-draft: the same items already drafted in this chat are reused, and a
          // quantity-only change to an open draft updates that draft instead of adding another.
          const requested = mergeItems(parsed.data.items);

          const latestCustomerMessage = [...recentMessages].reverse().find((m) => m.direction === "INBOUND")?.body ?? "";
          if (onlyAskingPrice(latestCustomerMessage)) {
            messages.push({ role: "tool", tool_call_id: toolCall.id, content: "Not drafted: the customer is only asking about price or quantity, not ordering yet. Answer their question, then ask if they would like you to log it." });
            continue;
          }

          // A made-up product id gets an instruction the model can act on, not a dead end.
          if ((await getCatalogueEntriesByIds(params.organizationId, [...requested.keys()])).length < requested.size) {
            messages.push({ role: "tool", tool_call_id: toolCall.id, content: "Not drafted: that productId doesn't exist. Call search_catalogue for the item, copy its exact productId, and call create_draft_order again." });
            continue;
          }

          const open = await listOpenDrafts(params.organizationId, params.conversationId);
          // Adding to an order: asked for by the model, by the customer's words, or shown by the
          // model listing the whole old order again with something extra on it.
          const restates = (d: (typeof open)[number]) => requested.size > d.items.length && d.items.every((i) => requested.get(i.productId) === i.quantity);
          const newTotals = asksToChange(latestCustomerMessage);
          const addTarget = newTotals
            ? undefined
            : (open.find((d) => d.reference === parsed.data.addToReference) ??
              (asksToAdd(latestCustomerMessage) ? (open.find((d) => d.reference === parsed.data.replacesReference) ?? (open.length === 1 ? open[0] : undefined)) : undefined) ??
              open.find(restates));
          if (addTarget) {
            // Lines repeated unchanged are already on the order, not extra ones.
            const repeated = addTarget.items.filter((i) => requested.get(i.productId) === i.quantity);
            if (repeated.length < requested.size) for (const i of repeated) requested.delete(i.productId);
          }
          const onOrder = mergeItems(addTarget?.items ?? []);
          const totalFor = (productId: string) => (onOrder.get(productId) ?? 0) + (requested.get(productId) ?? 0);

          // A hard rule: never draft a guess. The customer must have said which variant (when the
          // product comes in several) and how many.
          const gaps = await draftGapsFor([...requested.entries()]);
          if (gaps.length > 0) {
            messages.push({
              role: "tool",
              tool_call_id: toolCall.id,
              content: `Not drafted: the customer has not said ${gaps.join(" or ")}. Do not guess. Ask one short question about it, listing the options from search_catalogue, and draft once they answer. (To change an order already logged, use change_order.)`,
            });
            continue;
          }

          // A hard rule, not left to the model's judgement: never draft more than is in stock.
          const stockEntries = await getCatalogueEntriesByIds(params.organizationId, [...requested.keys()]);
          for (const e of stockEntries) stockSeen.add(e.stock);
          const short = stockEntries.filter((e) => totalFor(e.productId) > e.stock);
          if (short.length > 0) {
            const agreed = await agreedPricesFor(short.map((e) => e.productId));
            messages.push({
              role: "tool",
              tool_call_id: toolCall.id,
              content: `Not drafted: ${short
                .map((e) => `${e.name}${e.variant ? ` (${e.variant})` : ""}: ${quoteForQuantity(e, totalFor(e.productId), agreed.get(e.productId))}`)
                .join("; ")} Tell the customer exactly how many are available and offer to draft that quantity or suggest an alternative from search_catalogue.`,
            });
            continue;
          }

          if (addTarget) {
            const tooFew = stockEntries.find((e) => totalFor(e.productId) < e.moq);
            if (tooFew) throw new OrderStateError(`${tooFew.name} has a minimum order quantity of ${tooFew.moq}.`);
            for (const productId of requested.keys()) {
              const line = addTarget.items.find((i) => i.productId === productId);
              const edit = { organizationId: params.organizationId, orderId: addTarget.id };
              if (line) await updateOrderItemQuantity({ ...edit, orderItemId: line.orderItemId, quantity: totalFor(productId), actorId: params.createdById });
              else await addOrderItem({ ...edit, productId, quantity: requested.get(productId)! });
            }
            const updated = (await listOpenDrafts(params.organizationId, params.conversationId)).find((d) => d.id === addTarget.id)!;
            draftOrder = { id: updated.id, reference: updated.reference, totalCents: updated.totalCents };
            messages.push({
              role: "tool",
              tool_call_id: toolCall.id,
              content: JSON.stringify({ reference: updated.reference, total: formatMoneyExact(updated.totalCents), items: updated.items.map((i) => `${i.quantity} × ${i.label}`), note: "Added to the existing order, which keeps its reference." }),
            });
            continue;
          }
          const identical = open.find((d) => sameItems(mergeItems(d.items), requested));
          if (identical) {
            draftOrder = { id: identical.id, reference: identical.reference, totalCents: identical.totalCents };
            messages.push({
              role: "tool",
              tool_call_id: toolCall.id,
              content: JSON.stringify({ reference: identical.reference, total: formatMoneyExact(identical.totalCents), note: "This exact draft already exists — nothing new was created. Tell the customer the order is logged under that reference and the next step is payment, which we will share. Do not say a staff member must confirm it." }),
            });
            continue;
          }
          // "change the headwraps to 8": the line is changed on the order it is already on.
          const changing = (d: (typeof open)[number]) =>
            (d.reference === parsed.data.replacesReference || (newTotals && (open.length === 1 || d.reference === parsed.data.addToReference))) &&
            !asksToRemove(latestCustomerMessage) &&
            [...requested.keys()].every((id) => d.items.some((i) => i.productId === id));
          const amendable = open.find((d) => sameProducts(mergeItems(d.items), requested)) ?? open.find(changing);
          if (amendable) {
            for (const item of amendable.items) {
              const wanted = requested.get(item.productId);
              if (wanted !== undefined && wanted !== item.quantity) {
                await updateOrderItemQuantity({
                  organizationId: params.organizationId,
                  orderId: amendable.id,
                  orderItemId: item.orderItemId,
                  quantity: wanted,
                  actorId: params.createdById,
                });
              }
            }
            const refreshed = (await listOpenDrafts(params.organizationId, params.conversationId)).find((d) => d.id === amendable.id)!;
            draftOrder = { id: refreshed.id, reference: refreshed.reference, totalCents: refreshed.totalCents };
            messages.push({
              role: "tool",
              tool_call_id: toolCall.id,
              content: JSON.stringify({ reference: refreshed.reference, total: formatMoneyExact(refreshed.totalCents), note: "The existing draft was updated to the new quantities — no second order was created." }),
            });
            continue;
          }
          const replaced = parsed.data.replacesReference ? open.find((d) => d.reference === parsed.data.replacesReference) : undefined;
          let kept: { productId: string; quantity: number }[] = [];
          if (replaced && !asksToRemove(latestCustomerMessage)) {
            const changed = new Set(stockEntries.map((e) => e.name));
            const before = await getCatalogueEntriesByIds(params.organizationId, replaced.items.map((i) => i.productId));
            const untouched = new Set(before.filter((e) => !changed.has(e.name)).map((e) => e.productId));
            kept = replaced.items.filter((i) => untouched.has(i.productId)).map((i) => ({ productId: i.productId, quantity: i.quantity }));
          }
          const order = await createDraftOrder({
            organizationId: params.organizationId,
            customerId: params.customerId,
            conversationId: params.conversationId,
            createdById: params.createdById,
            items: [...parsed.data.items, ...kept],
          });
          draftOrder = { id: order.id, reference: order.reference, totalCents: order.totalCents };
          // The customer changed their mind: withdraw the draft this one replaces, so there aren't two.
          if (replaced) await cancelOrder({ organizationId: params.organizationId, orderId: replaced.id, actorId: params.createdById });
          messages.push({
            role: "tool",
            tool_call_id: toolCall.id,
            content: JSON.stringify({
              reference: order.reference,
              total: formatMoneyExact(order.totalCents),
              ...(replaced ? { note: `${replaced.reference} was withdrawn and replaced by this order. Tell the customer the order is now ${order.reference} with the new details.` } : {}),
              ...(await unseenPhotoNote(order.items.map((i) => i.productId))),
            }),
          });
        } catch (err) {
          const message = err instanceof OrderStateError ? err.message : "Could not create the draft order.";
          messages.push({ role: "tool", tool_call_id: toolCall.id, content: message });
        }
      } else if (name === "change_order") {
        const reply = (content: string) => messages.push({ role: "tool", tool_call_id: toolCall.id, content });
        const parsed = changeOrderInput.safeParse(input);
        if (!parsed.success) {
          reply("Invalid input.");
          continue;
        }
        try {
          const { reference, productId, newQuantity } = parsed.data;
          const order = (await listOpenDrafts(params.organizationId, params.conversationId)).find((d) => d.reference === reference);
          if (!order) {
            reply("Not changed: that is not an open draft in this chat. A confirmed order can only be changed by the team: say you have passed it to the team.");
            continue;
          }
          const [entry] = await getCatalogueEntriesByIds(params.organizationId, [productId]);
          if (!entry) {
            reply("Not changed: that productId doesn't exist. Copy it from the open draft note or search_catalogue.");
            continue;
          }
          const lines = order.items.filter((i) => i.productId === productId);
          const current = lines.reduce((sum, i) => sum + i.quantity, 0);
          const latest = [...recentMessages].reverse().find((m) => m.direction === "INBOUND")?.body ?? "";
          // Only what they said lately counts: an old number must not license a new change.
          const lately = recentMessages.filter((m) => m.direction === "INBOUND").slice(-4).map((m) => m.body).join(" . ");
          if (newQuantity !== current) {
            if (onlyAskingPrice(latest)) {
              reply("Not changed: they are only asking. Answer the question.");
              continue;
            }
            if ((asksToAdd(latest) && newQuantity < current) || (asksToTakeOff(latest) && !asksToAdd(latest) && newQuantity > current)) {
              reply(`Not changed: there are ${current} on the order now. newQuantity is the new TOTAL after what they asked. Work it out and call again.`);
              continue;
            }
            // Either the new total or the difference must be a number they actually gave.
            const said = newQuantity === 0 && asksToRemove(lately) ? true : customerGaveQuantity(lately, newQuantity) || customerGaveQuantity(lately, Math.abs(newQuantity - current));
            if (!said) {
              reply("Not changed: the customer has not said how many. Ask them once, in a few words.");
              continue;
            }
            if (current === 0) {
              const gaps = (await draftGapsFor([[productId, newQuantity]])).filter((g) => !g.startsWith("how many"));
              if (gaps.length > 0) {
                reply(`Not changed: ask ${gaps.join(" and ")}.`);
                continue;
              }
            }
            if (newQuantity > current && newQuantity > entry.stock) {
              const agreed = await agreedPricesFor([productId]);
              stockSeen.add(entry.stock);
              reply(`Not changed: ${entry.name}: ${quoteForQuantity(entry, newQuantity, agreed.get(productId))}`);
              continue;
            }
            const edit = { organizationId: params.organizationId, orderId: order.id };
            if (newQuantity === 0 && order.items.length === lines.length) {
              await cancelOrder({ ...edit, actorId: params.createdById });
              if (draftOrder?.id === order.id) draftOrder = undefined;
              reply(`${reference} had nothing else on it, so it is cancelled. Tell them in one short line.`);
              continue;
            }
            if (newQuantity === 0) for (const line of lines) await removeOrderItem({ ...edit, orderItemId: line.orderItemId });
            else if (lines.length > 0) await updateOrderItemQuantity({ ...edit, orderItemId: lines[0].orderItemId, quantity: newQuantity, actorId: params.createdById });
            else {
              if (newQuantity < entry.moq) throw new OrderStateError(`${entry.name} has a minimum order quantity of ${entry.moq}.`);
              await addOrderItem({ ...edit, productId, quantity: newQuantity });
            }
          }
          const updated = (await listOpenDrafts(params.organizationId, params.conversationId)).find((d) => d.id === order.id)!;
          draftOrder = { id: updated.id, reference: updated.reference, totalCents: updated.totalCents };
          reply(JSON.stringify({ reference, total: formatMoneyExact(updated.totalCents), items: updated.items.map((i) => `${i.quantity} × ${i.label}`), note: "Done. Say what changed and the new total in one short line. Don't ask them to confirm." }));
        } catch (err) {
          reply(err instanceof OrderStateError ? err.message : "Could not change the order.");
        }
      } else if (name === "get_my_orders") {
        getMyOrdersInput.safeParse(input);
        // The customer id comes from the conversation, never from the model's input.
        const orders = await getCustomerOrdersForAI(params.organizationId, params.customerId);
        ordersLookedUp = orders;
        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: orders.length > 0 ? JSON.stringify(orders) : "This customer has no orders on record.",
        });
      } else if (name === "read_photo_colour") {
        const colour = latestInboundImage ? await readPhotoColour(callModel, latestInboundImage) : null;
        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: colour
            ? `The photo's main colour is ${colour}. Match it to the item's colours; near shades count as the same.`
            : latestInboundImage
              ? "The colour can't be told from this photo. Ask which colour they want."
              : "There is no photo on their latest message.",
        });
      } else if (name === "verify_transfer_receipt") {
        if (!triggeringImageAttachment || !latestInboundImage) {
          messages.push({
            role: "tool",
            tool_call_id: toolCall.id,
            content: "No image attachment was found on the latest message. Ask the customer to upload the transfer receipt screenshot.",
          });
          continue;
        }
        const hint =
          input && typeof input === "object" && "orderReferenceHint" in input && typeof (input as { orderReferenceHint?: unknown }).orderReferenceHint === "string"
            ? (input as { orderReferenceHint: string }).orderReferenceHint
            : undefined;
        const result = await verifyTransferReceipt({
          organizationId: params.organizationId,
          conversationId: params.conversationId,
          customerId: params.customerId,
          attachmentId: triggeringImageAttachment.id,
          image: latestInboundImage,
          orderReferenceHint: hint,
        });
        if (result.isReceipt) {
          receiptVerified = true;
          visualMatchCandidates = [];
        }
        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: JSON.stringify(result),
        });
      } else if (name === "show_product_photos") {
        const parsed = showProductPhotosInput.safeParse(input);
        if (!parsed.success) {
          messages.push({ role: "tool", tool_call_id: toolCall.id, content: "Invalid input — max 3 productIds." });
          continue;
        }
        // Enforced here, not just requested in the prompt: photos can only be attached once per
        // reply, so a second call would silently replace the first batch and risk the model
        // describing photos to the customer that never go out.
        if (requestedProductImages) {
          messages.push({
            role: "tool",
            tool_call_id: toolCall.id,
            content: "Already attached photos to this reply this turn — can't call this again. Mention any extra products in words instead.",
          });
          continue;
        }
        // A photo already in the chat isn't sent again unless the customer asks to see it.
        const wanted = parsed.data.productIds.slice(0, MAX_PHOTOS_PER_REPLY);
        const askedToSee = /\b(?:show|see|pictures?|photos?|pics?|images?|send\s+(?:it|them|dem|am|those|these))\b/i.test(latestInbound.replace(/\[Replying to:[^\]]*\]/g, ""));
        // Unasked photos annoy people: only when they ask, or say yes to our offer of some.
        const offered = /\b(?:see|photos?|pictures?|pics?|images?)\b/i.test([...recentMessages].reverse().find((m) => m.direction === "OUTBOUND")?.body ?? "");
        if (!askedToSee && !(offered && /^\s*(?:yes|yeah|yh|ok|okay|sure|oya|please|abeg)\b/i.test(latestInbound))) {
          messages.push({ role: "tool", tool_call_id: toolCall.id, content: "Not sent: they didn't ask to see anything. Answer in words, briefly, and if they haven't seen it, offer to send pictures." });
          continue;
        }
        const seen = await seenProducts();
        const stems = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3).map((w) => w.replace(/s$/, ""));
        if (missed && !(await getCatalogueEntriesByIds(params.organizationId, wanted)).some((e) => stems(e.name).some((w) => stems(missed!).includes(w)))) {
          messages.push({ role: "tool", tool_call_id: toolCall.id, content: `Not sent: these are not ${missed}, and we have none. Say that in one line and ask if they want to see something else.` });
          continue;
        }
        const already = askedToSee ? new Set<string>() : seen;
        // Browsing several things never includes a photo of one that is sold out.
        const inStock = wanted.length > 1 ? new Set((await getCatalogueEntriesByIds(params.organizationId, wanted)).filter((e) => e.stock > 0).map((e) => e.productId)) : new Set(wanted);
        const productIds = wanted.filter((id) => inStock.has(id) && !already.has(id));
        if (productIds.length === 0) {
          messages.push({ role: "tool", tool_call_id: toolCall.id, content: "Not sent: the customer already has these photos. Don't send or list them again; just answer what they asked in one or two short lines." });
          continue;
        }
        const [images, entries] = await Promise.all([
          tenantDb(params.organizationId).productImage.findMany({
            where: { productId: { in: productIds } },
            orderBy: { position: "asc" },
          }),
          getCatalogueEntriesByIds(params.organizationId, productIds),
        ]);
        const imageByProductId = new Map<string, (typeof images)[number]>();
        for (const img of images) if (!imageByProductId.has(img.productId)) imageByProductId.set(img.productId, img);
        for (const e of entries) stockSeen.add(e.stock);
        const entryByProductId = new Map(entries.map((e) => [e.productId, e]));
        const agreed = await agreedPricesFor(productIds);

        const found: AIAssistResult["matchedProductImages"] = [];
        const missing: string[] = [];
        for (const productId of productIds) {
          const image = imageByProductId.get(productId);
          const entry = entryByProductId.get(productId);
          if (!image) {
            missing.push(entry?.sku ?? productId);
            continue;
          }
          const caption = entry ? photoCaption(entry, agreed.get(entry.productId)) : "";
          found!.push({ productId, mimeType: image.mimeType, base64: Buffer.from(image.data).toString("base64"), sku: entry?.sku ?? "", caption });
        }

        if (found!.length > 0) requestedProductImages = found;
        shownProductIds = productIds;
        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content:
            found!.length > 0
              ? `${found!.length} photo(s) attached to your reply — just mention them naturally, don't describe needing to send them separately.${missing.length > 0 ? ` No photo on file for: ${missing.join(", ")}.` : ""}`
              : "No photo on file for any of those products.",
        });
      } else {
        messages.push({ role: "tool", tool_call_id: toolCall.id, content: "Unknown tool." });
      }
    }

    if (pendingCandidateImages.length > 0) {
      messages.push({
        role: "user",
        content: [
          {
            type: "text",
            text: "(Compare the customer's photo above against these actual catalogue photos before replying — don't rely on the text description alone.)",
          },
          ...pendingCandidateImages,
        ],
      });
    }
  }

  // Ran out of steps, or a safety check stopped the reply. If an order was logged, say so plainly
  // instead of telling the customer we'll "check" something that already happened.
  if (draftOrder) {
    return {
      replyText: `Your order ${draftOrder.reference} is logged${conversation.channel === "WEB" ? "" : `, total ${formatMoneyExact(draftOrder.totalCents)}`}. Payment details come next.`,
      draftOrder,
      toolCalls: toolCallLog,
      matchedProductImages: requestedProductImages,
      cards: (await buildCards("")).cards,
    };
  }
  return {
    replyText: "Let me check on this and get back to you shortly.",
    needsStaff: true,
    draftOrder,
    toolCalls: toolCallLog,
    matchedProductImages: requestedProductImages,
  };
}

/**
 * Fallback only when the model didn't call show_product_photos: picks the single visual candidate
 * whose name the reply actually mentions (and never attaches a photo if the reply says it couldn't
 * find a match). Prevents attaching product A's photo while the text talks about product B.
 */
function pickMentionedVisualMatch(
  replyText: string,
  candidates: { productId: string; sku: string; name: string; mimeType: string; base64: string; caption: string }[]
): AIAssistResult["matchedProductImages"] {
  if (candidates.length === 0) return undefined;
  const lower = replyText.toLowerCase();
  if (/can['’]t find|couldn['’]t find|don['’]t have|not in stock|no exact match/i.test(lower)) {
    return undefined;
  }
  const mentioned = candidates.find((c) => lower.includes(c.name.toLowerCase()));
  if (!mentioned) return undefined;
  return [{ productId: mentioned.productId, mimeType: mentioned.mimeType, base64: mentioned.base64, sku: mentioned.sku, caption: mentioned.caption }];
}

/** Everything the model has been told in words this turn (the chat, lookups and notes), photos left out. */
function textGiven(messages: OpenAI.Chat.ChatCompletionMessageParam[]): string[] {
  return messages.slice(1).flatMap((m) => {
    if (m.role === "assistant") return [];
    if (typeof m.content === "string") return [m.content];
    return (m.content ?? []).flatMap((p) => ("text" in p ? [p.text] : []));
  });
}

/** "Hi! What do you need?\nHi! What do you need?" → said once. */
export function collapseRepeat(text: string): string {
  // The same reply written twice, line by line or paragraph by paragraph.
  for (const sep of ["\n\n", "\n"]) {
    const parts = text.trim().split(sep === "\n\n" ? /\n{2,}/ : "\n");
    const half = parts.length / 2;
    if (Number.isInteger(half) && half > 0) {
      const first = parts.slice(0, half).join(sep).trim();
      if (first && first === parts.slice(half).join(sep).trim()) return first;
    }
  }
  return text;
}

export type BagLine = { productId: string; quantity: number };

/** The store-page bag as a note for the model, with the exact ids to order from. */
async function describeBag(organizationId: string, bag: BagLine[] | undefined): Promise<string | null> {
  if (!bag || bag.length === 0) return null;
  const entries = await getCatalogueEntriesByIds(organizationId, bag.map((l) => l.productId));
  const byId = new Map(entries.map((e) => [e.productId, e]));
  const lines = bag
    .map((l) => {
      const e = byId.get(l.productId);
      return e ? `${l.quantity} x ${e.name} (productId ${e.productId})` : null;
    })
    .filter(Boolean);
  if (lines.length === 0) return null;
  return `(Their bag on the store page right now: ${lines.join("; ")}.)`;
}

// Turning down or changing what we proposed. Anything else short, after we proposed quantities,
// goes along with it: people say yes in too many ways to list.
const DECLINES = /\b(?:no|nope|nah|not|don'?t|dont|cancel|wait|instead|change|only|less|more)\b/i;

/**
 * When the customer taps one of our quick answers, or says "yes" to what we just proposed, the
 * quantities are the ones we offered. Returned as extra text for the draft guard, so "Both
 * minimums" after "6 crop tops and 5 headwraps?" counts as the customer giving 6 and 5.
 */
export function agreedToOffer(messages: { direction: string; body: string; cards?: unknown }[]): string {
  // Everything they sent since our last message ("Mtcheew. Yes!!!" then "Should I kneel?").
  const lastOut = messages.map((m) => m.direction).lastIndexOf("OUTBOUND");
  if (lastOut < 0) return "";
  const burst = messages.slice(lastOut + 1).filter((m) => m.direction === "INBOUND").map((m) => m.body.trim());
  if (burst.length === 0 || burst.join(" ").length > 160) return "";
  const offer = messages[lastOut];
  const choices = parseCards(offer.cards ?? null).find((c) => c.kind === "choices");
  const picked = choices?.kind === "choices" ? choices.options.find((o) => burst.some((b) => b.toLowerCase() === o.toLowerCase())) : undefined;
  if (picked && /\d/.test(picked)) return ` . ${picked}`;
  if (!picked && burst.some((b) => DECLINES.test(b) || /\d/.test(b))) return "";
  // What we proposed: our last message, and the one before it when the last only asked again.
  const ours = messages.slice(0, lastOut + 1).filter((m) => m.direction === "OUTBOUND").slice(-2);
  return ours.map((m) => ` . ${m.body}`).join("");
}
