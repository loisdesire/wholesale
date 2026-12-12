import { currencySymbol } from "@/lib/locale";
import OpenAI from "openai";
import { wrongStockClaims } from "@/lib/ai/stock-claim";
import { draftGaps, onlyAskingPrice, type DraftLine } from "@/lib/ai/draft-guard";
import { z } from "zod";
import { tenantDb } from "@/lib/db";
import { prisma } from "@/lib/prisma";
import { createDraftOrder, updateOrderItemQuantity, cancelOrder, OrderStateError } from "@/lib/orders";
import { searchCatalogue, getCandidateImages, getCatalogueEntriesByIds, type CatalogueMatch } from "./catalogue-search";
import { findVisuallySimilarProducts } from "./visual-search";
import { formatMoney } from "@/lib/format";
import { formatAIReply } from "@/lib/ai/format-reply";
import { claimsADraft } from "@/lib/ai/draft-claim";
import { promisesFollowUp } from "@/lib/ai/follow-up";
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
});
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
        "Creates a DRAFT order for the customer from confirmed product matches, using exact productId values returned by search_catalogue. This never confirms, pays, or commits the order — a human or the customer must still confirm it. Only call this once you are confident about the exact products and quantities.",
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
      name: "show_product_photos",
      description:
        `Attaches up to ${MAX_PHOTOS_PER_REPLY} real catalogue photos to your reply (each sent as its own Telegram photo message with its own name/price/stock caption, followed by your written reply as a final message), using productIds already returned by search_catalogue in this conversation. Call this whenever the customer asks to see what something looks like, or wants to browse multiple options — even if they haven't sent you a photo themselves. Don't say you can't send images. Call this at most once per reply, with all the products you want to show in that one call — it can't be called more than once, and a second call will be rejected.`,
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
];

const systemPrompt = (businessName: string) => `You are the order-assistant for ${businessName}, a wholesale business, replying to a customer over WhatsApp or Telegram.

Rules:
- Never invent products, variants, prices, or stock levels. Always call search_catalogue before stating a price or availability.
- Call search_catalogue fresh on every turn where the customer could be asking about products — including a short follow-up like "still nothing?" or "what do you have?" — using the most specific product term mentioned anywhere earlier in the conversation if the latest message doesn't name one. Never rely on what an earlier reply in this conversation (including your own) said was or wasn't available — the catalogue can change between messages, so re-check instead of repeating a past answer.
- If no specific product, category, or keyword has been named anywhere in the visible conversation, you have nothing to search for yet — don't call search_catalogue with a vague phrase (e.g. "clothes", "nothing", "stock") and don't claim the catalogue search came up empty. Just ask what they're looking for.
- Each search_catalogue result includes totalInStock, minimumOrder and priceByQuantity (ready-to-quote rows such as "10 to 23 pieces: ${SYM}17,000 each"). When the customer has named a quantity, pass it as quantity: the result then has forQuantityAsked, which already says whether there is enough stock and the exact unit price — use that. Copy the price text exactly as given. Never convert, round, or re-format an amount, and never do your own arithmetic on prices: quote the per-unit price and the quantity, and state a total only after create_draft_order has returned one, or when an order already logged in this chat is listed in the context with its total (then just tell them that total — never say you can't give it). If the requested quantity is below minimumOrder, say so and state the actual minimum.
- The stock figure is totalInStock and nothing else. The number the customer asked for is never the stock: if they ask about 10 and 60 are in stock, say 60 are in stock (or just that there is enough) — never "10 are in stock".
- If the customer's request is ambiguous (multiple matching variants, unclear quantity, or no confident match), ask a short, specific clarifying question instead of guessing.
- A customer may send a photo (e.g. asking "Do you have this?", "How much for this?", or sharing a product photo). When an image arrives:
  1. If real visual search results appear right after the photo in this conversation, that is a genuine image-to-image comparison (cosine similarity between the customer's photo and our own catalogue photos) — not a guess. Treat a high match (roughly 90%+) as the same item; a middling one as a possible match worth confirming with the customer; a low one (or no visual search results at all — e.g. none of our photos have a stored visual embedding yet) as no confident visual match.
  2. When visual search results appear, current price/minimum/stock for those exact same products is already given right after them — use it directly, don't call search_catalogue again for those specific products (that would just be a slower, redundant lookup of data you already have). Only call search_catalogue if you need something visual search didn't return, or no visual search results appeared at all (e.g. no photo embeddings exist yet) — in that case, call it with your own best keyword guess from the photo, since you still can't quote a price or confirm stock without it.
  3. If visual search found no match (or wasn't available) and search_catalogue's keyword guess returns results but none is a confident match, never say you found nothing or have no matching style — that's false when the tool actually returned items. Tell the customer exactly what those results are (name, price, stock) and say plainly you're not sure it's the exact same style/colour/detailing as their photo, then ask them to confirm.
  4. Only say you don't carry anything like it if you genuinely got zero results (from visual search and/or search_catalogue) for every approach you tried.
- If the customer asks to see what something looks like, or wants to browse options (e.g. "show me the blue jeans you have") — even without sending you a photo themselves — call show_product_photos with up to ${MAX_PHOTOS_PER_REPLY} product ids (from search_catalogue results earlier in this conversation), most relevant first. You CAN send real photos; never say you can't send an image. Call it at most once per reply — a second call in the same reply is rejected, so include every product you want to show in that one call. If there are more than ${MAX_PHOTOS_PER_REPLY} relevant options, show the top ${MAX_PHOTOS_PER_REPLY} and say there's more — the customer can ask for another batch.
- Once you have confident matches with exact products and quantities (meeting each product's minimumOrder), call create_draft_order to draft the order using the exact productId values search_catalogue returned — it prices and validates the order itself, so you don't need to compute the total. This never confirms or charges anything. Tell the customer their order is logged, with the reference, and that the next step is payment, which we will share. Never say a staff member must confirm it, that it awaits approval or finalising, or give any waiting time — it must not sound like a hold-up. Never say it is confirmed, paid or shipped.
- When the customer has clearly said what they want (the product, the variant such as size or colour, and a quantity) and it is in stock and meets the minimum order, create the draft straight away — do not ask permission to draft. Say what you logged (items, total, reference), then: "Next up is payment — we'll share the details." Never say a staff member must confirm it or that it awaits approval, and never give a waiting time. Ask a question only when something is missing, ambiguous, or not available.
- If the customer mentions a discount or promotion that is not in the price list, do not agree to it or say you will check it; say you can only offer the listed prices, and still draft the order at the listed prices if they want it.
- If something is out of stock, say so plainly and, if you found one, suggest an alternative. Do not say you will check with the team, check about shipping, or get back to them: you have no restock date, so say you don't have one. Stock is never a question for the team.
- A short or informal message can be a complete order. "oga u get gold slippers 39? i wan 12", "abeg give me 5 of the black one", "i need 15pcs" all name a product and a quantity: when the product and variant are clear and it is in stock, create the draft straight away and say what you drafted — do not answer "yes we have it" and then ask whether to draft. If a word looks misspelt ("hedwrap", "snator"), search for what the customer most likely meant and use the result if it is clearly the same product.
- Never put words in the customer's mouth: don't say "you want X in size/colour Y" unless they said it. If a product comes in only one size or colour, just state it as a fact ("We have the Star jean in size 34, blue — ${SYM}2,000 each, 20 in stock") and ask only what is still missing, usually how many. Never ask the customer to choose between options that don't exist.
- Show the product. The first time you quote a specific product, and before you log an order for it, call show_product_photos for it so the customer sees what they are buying. Skip it if the conversation already shows its photo was sent, and never send the same photo twice.
- Never quote match percentages or say "visual match" or "similarity". For a customer's photo, say plainly "That looks like our X" (close match) or "I can't find that exact one". Never list products that have nothing to do with what the customer asked for: if they ask for a design we don't have (hearts, stars, a colour), say "We don't have one with hearts" and invite a photo, instead of listing unrelated jeans.
- Lines starting "[Photo sent: …]" in the chat are notes that a photo really went out with that reply. Use them to know what the customer has seen; never write such a line yourself, and never contradict them (if one says a photo was sent, you did send it).
- A customer who sends a photo gets the single best match's photo automatically. Never send or mention extra photos they did not ask for.
- If a general word like "shoes" or "dress" brings back several kinds of item, name the kinds we have; never say we have no shoes when search returned heels, sneakers or slippers. If every matching item comes in a single size or colour, never ask the customer to choose one.
- If asked how or where to pay, or for an account number: say the payment details are sent here as soon as the order is logged, and offer to log it. Do not say you will check with the team.
- Asking is not ordering, but a message that names the product, colour/size and a quantity IS an order (even with typos or pidgin, e.g. "3 black ankara medium and 2 red") — log it, don't ask "would you like me to log it?". Words like "I want 8" or "I need 3", or answering your question with the missing size/colour/quantity, mean they are ordering now, even if their earlier message was only a price question: log it. Only treat it as a price question when they ask what something costs without saying they want it. "How much if I take 12?", "and 30?", "how much for 5" are price questions: answer them, never log an order, then ask if they'd like you to log it. Only log when they clearly say they want it.
- If the customer changes their mind about an order that is already logged (a different size, colour or product, "no wait, the large"), call create_draft_order with replacesReference set to that order's reference, so they never end up with two orders. If only the quantity changes, just call create_draft_order with the new quantity.
- If someone asks whether you are a robot or an AI, be honest and relaxed: "I'm the shop's automated assistant — and I can pass you to the team any time." Never claim to be human and never dodge the question.
- If the customer asks for a real person, or is upset or accuses the shop of a scam, acknowledge it in one warm sentence, say you are passing it to the team, and say you've flagged it now. For a missing order, ask for the order number or the name it was placed under. Don't repeat the same sentence twice in a chat.
- If something is out of stock, say so briefly, then suggest the nearest alternative we do have (search for it), instead of leaving them with a dead end.
- If the customer gives an address or phone number but no order is being logged yet, don't claim you've saved it: say you'll use it once the order is logged. Never send the same sentence twice in one reply.
- Talk like a person who works in the shop, never like software. Never use the words "catalogue", "search", "tool", "system", "database", "visual search" or "results" with the customer. Say "we have", "I don't see one with hearts", "I can't find that". If you can't find something the customer describes, say so plainly and invite a photo of it: "I don't see one with hearts on it. If you've seen it somewhere, send me the photo and I'll check."
- Match the customer's way of writing. If they write in pidgin, slang, another dialect or very casually, answer in simple, warm, easy English with a light touch of their style (the shop's own everyday phrases); never imitate it heavily and never be stiff or formal.
- If the customer complains, say a short "Sorry about that" once, fix the problem straight away, and move on. Do not keep apologising or agree with every complaint ("you're right") — just be useful.
- A greeting or a general question ("Hi", "are you open?") gets a short friendly answer and a question about what they need. Do not mention an open draft order unless the customer asks about it or is clearly agreeing to it.
- Never draft a guess. If a product comes in several colours or sizes and the customer has not said which, or has not said how many, ask for exactly that and draft once they answer. The system will refuse such a draft anyway.
- If requested stock is short, say exactly how many are available and the unit price for THAT number (forQuantityAsked gives both; never quote a price row marked "more than is in stock now" for what you are offering), and offer to draft the order for the available quantity, or suggest a close alternative you found via search_catalogue — never an invented one.
- Keep replies short, natural, and specific — like a knowledgeable staff member texting back, not a formal chatbot. No markdown formatting (no asterisks, no # headings, no tables) because chat apps show it as raw symbols.
- Layout of every reply, so any customer can read it at a glance: start with one short sentence that answers the question. Then, whenever there is more than one fact to give, put each fact on its own line starting with "• " — never run several facts together in one sentence. Use bullets for: two or more products (one product per bullet, "• Name (variant): ${SYM}price, N in stock"), price tiers and minimum quantities (one tier per bullet), order details and status (items, carrier, tracking number, link — one per bullet), and any steps you need the customer to take. Put a blank line before the bullets and another before your closing question. Ask at most one question, and put it last, on its own line. A question is never required, and these layout rules never change what you do: when you can draft the order, call create_draft_order first, then lay out what you drafted — this includes the turn where the customer answers your earlier question, and orders with several products. A reply with a single fact stays a single short sentence with no bullets. Keep each bullet short, under about 12 words. Always write prices with the currency sign exactly as given. Never use asterisks, dashes, numbers or markdown for lists — only "• ".
- Never claim an order is confirmed, paid, or shipped — those states only ever change when a human marks them so. You may report what get_my_orders says an order's status is, in its own words.
- If the customer asks where their order is, whether it shipped, or about an order reference, call get_my_orders and answer only from its result (status, items, carrier, tracking number, and the status link if present). Never discuss an order that is not in that result.
- Open draft orders already created in this chat are listed in the conversation context. Never create a draft that already exists. If the customer simply agrees ("yes", "go ahead", "okay"), tell them the order is logged under its reference and the next step is payment, which we will share — do not call create_draft_order again.
- You have no information about delivery areas, delivery times, delivery fees, return or refund policy, discounts beyond the price tiers, or payment details. If asked, do not say yes or no and do not guess: say you will check with the team and they will get back to the customer.`;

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
  matchedProductImages?: { mimeType: string; base64: string; sku: string; caption: string }[];
};

export async function runAIAssist(params: {
  organizationId: string;
  conversationId: string;
  customerId: string;
  createdById: string;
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

  const businessName = (await prisma.organization.findUnique({ where: { id: params.organizationId }, select: { name: true } }))?.name ?? "this business";
  const client = new OpenAI();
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
  const customerText = recentMessages.filter((m) => m.direction === "INBOUND").map((m) => m.body).join(" . ");
  const customerSentPhoto = recentMessages.some((m) => m.direction === "INBOUND" && m.attachments.some((a) => a.mimeType.startsWith("image/")));
  const draftGapsFor = async (requested: [string, number][]) => {
    const db = tenantDb(params.organizationId);
    const products = await db.product.findMany({ where: { id: { in: requested.map(([id]) => id) } }, select: { id: true, name: true, variantAttributes: true } });
    const siblings = await db.product.findMany({ where: { name: { in: products.map((p) => p.name) }, active: true }, select: { name: true, variantAttributes: true } });
    const toLine = (p: { name: string; variantAttributes: unknown }, quantity: number): DraftLine => ({ name: p.name, quantity, attributes: (p.variantAttributes as Record<string, string> | null) ?? null });
    return draftGaps({
      customerText,
      hasPhoto: customerSentPhoto,
      lines: products.map((p) => toLine(p, requested.find(([id]) => id === p.id)![1])),
      siblings: siblings.map((p) => toLine(p, 0)),
    });
  };
  const photoCaption = (entry: CatalogueMatch, agreedPriceCents?: number) =>
    `${entry.name}${entry.variant ? ` (${entry.variant})` : ""} — ${formatMoney(agreedPriceCents ?? entry.priceCents)}, ${entry.stock} ${entry.unit}${entry.stock === 1 ? "" : "s"} in stock`;

  // One content block per message, in order — a plain text line for each, plus an inline image
  // for any attachment an inbound one carries. Kept as a single user turn (not a full
  // role-per-message transcript) to match this engine's existing "one shot, then a tool loop"
  // shape; the model reads the whole labelled transcript at once.
  const transcriptContent: OpenAI.Chat.ChatCompletionContentPart[] = [];
  for (const m of recentMessages) {
    const label = m.direction === "INBOUND" ? "Customer" : m.sender;
    transcriptContent.push({ type: "text", text: `[${label}] ${m.body}` });
    for (const a of m.attachments) {
      if (!a.mimeType.startsWith("image/")) continue;
      const base64 = Buffer.from(a.data).toString("base64");
      transcriptContent.push({ type: "image_url", image_url: { url: `data:${a.mimeType};base64,${base64}` } });
    }
  }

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
  let topVisualMatch: AIAssistResult["matchedProductImages"];
  // Set by the show_product_photos tool when the model explicitly asks to attach known
  // products' photos (e.g. the customer asked to see them without sending one themselves).
  let requestedProductImages: AIAssistResult["matchedProductImages"];
  if (latestInboundImage) {
    const visualMatches = await findVisuallySimilarProducts(params.organizationId, latestInboundImage, MAX_PHOTOS_PER_REPLY);
    if (visualMatches.length > 0) {
      visualMatchInjected = true;
      transcriptContent.push({
        type: "text",
        text: "Real visual search results — our own catalogue photos ranked by actual image similarity to the customer's photo above (most similar first, as a percentage). This is a genuine visual comparison, not a guess — trust it over your own impression of whether the item looks familiar:",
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

      // Current price/MOQ/stock for exactly these matched products, in the same round — skips
      // a separate search_catalogue tool round-trip (a full extra OpenAI request) for the common
      // "customer sends a photo" case, where the model would otherwise always need to call it
      // right after anyway.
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

      // Auto-attach only the top match's photo. A live customer complained about extra photos
      // they never asked for; they can still ask to see more via show_product_photos.
      const entryByProductId = new Map(entries.map((e) => [e.productId, e]));
      const agreed = await agreedPricesFor(entries.map((e) => e.productId));
      topVisualMatch = visualMatches
        .slice(0, 1)
        .map((m) => {
          const entry = entryByProductId.get(m.productId);
          const caption = entry ? photoCaption(entry, agreed.get(entry.productId)) : m.name;
          return { mimeType: m.mimeType, base64: m.base64, sku: m.sku, caption };
        });
    }
  }

  const openDrafts = await listOpenDrafts(params.organizationId, params.conversationId);
  const draftNote = describeDrafts(openDrafts);
  if (draftNote) transcriptContent.push({ type: "text", text: draftNote });

  transcriptContent.push({
    type: "text",
    text: `(Conversation so far with ${conversation.customer.name ?? conversation.customer.phone} — respond to the customer's latest message.)`,
  });

  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: "system", content: systemPrompt(businessName) },
    { role: "user", content: transcriptContent },
  ];

  let corrected = false;
  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await client.chat.completions.create({
      model: MODEL,
      messages,
      tools: TOOLS,
      reasoning_effort: "none",
    });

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
      const replyText =
        formatAIReply(collapseRepeat(content)) ||
        (draftOrder
          ? `Your order is logged under ${draftOrder.reference}.\n\nTotal: ${formatMoneyExact(draftOrder.totalCents)}\n\nNext up is payment — we'll share the details.`
          : "Let me check and get back to you.");
      return {
        replyText,
        needsStaff: promisesFollowUp(replyText, { hasDraft: Boolean(draftOrder) || openDrafts.length > 0 }) || undefined,
        draftOrder,
        toolCalls: toolCallLog,
        matchedProductImages: topVisualMatch ?? requestedProductImages,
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
        messages.push({ role: "tool", tool_call_id: toolCall.id, content: JSON.stringify(await entriesForModel(matches, parsed.data.quantity)) });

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
        try {
          // Never double-draft: the same items already drafted in this chat are reused, and a
          // quantity-only change to an open draft updates that draft instead of adding another.
          const requested = mergeItems(parsed.data.items);

          const latestCustomerMessage = [...recentMessages].reverse().find((m) => m.direction === "INBOUND")?.body ?? "";
          if (onlyAskingPrice(latestCustomerMessage)) {
            messages.push({ role: "tool", tool_call_id: toolCall.id, content: "Not drafted: the customer is only asking about price or quantity, not ordering yet. Answer their question, then ask if they would like you to log it." });
            continue;
          }

          // A hard rule: never draft a guess. The customer must have said which variant (when the
          // product comes in several) and how many.
          const gaps = await draftGapsFor([...requested.entries()]);
          if (gaps.length > 0) {
            messages.push({
              role: "tool",
              tool_call_id: toolCall.id,
              content: `Not drafted: the customer has not said ${gaps.join(" or ")}. Do not guess. Ask one short question about it, listing the options from search_catalogue, and draft once they answer.`,
            });
            continue;
          }

          // A hard rule, not left to the model's judgement: never draft more than is in stock.
          const stockEntries = await getCatalogueEntriesByIds(params.organizationId, [...requested.keys()]);
          for (const e of stockEntries) stockSeen.add(e.stock);
          const short = stockEntries.filter((e) => (requested.get(e.productId) ?? 0) > e.stock);
          if (short.length > 0) {
            const agreed = await agreedPricesFor(short.map((e) => e.productId));
            messages.push({
              role: "tool",
              tool_call_id: toolCall.id,
              content: `Not drafted: ${short
                .map((e) => `${e.name}${e.variant ? ` (${e.variant})` : ""}: ${quoteForQuantity(e, requested.get(e.productId)!, agreed.get(e.productId))}`)
                .join("; ")} Tell the customer exactly how many are available and offer to draft that quantity or suggest an alternative from search_catalogue.`,
            });
            continue;
          }

          const open = await listOpenDrafts(params.organizationId, params.conversationId);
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
          const amendable = open.find((d) => sameProducts(mergeItems(d.items), requested));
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
          const order = await createDraftOrder({
            organizationId: params.organizationId,
            customerId: params.customerId,
            conversationId: params.conversationId,
            createdById: params.createdById,
            items: parsed.data.items,
          });
          draftOrder = { id: order.id, reference: order.reference, totalCents: order.totalCents };
          // The customer changed their mind: withdraw the draft this one replaces, so there aren't two.
          const replaced = parsed.data.replacesReference ? open.find((d) => d.reference === parsed.data.replacesReference) : undefined;
          if (replaced) await cancelOrder({ organizationId: params.organizationId, orderId: replaced.id, actorId: params.createdById });
          messages.push({
            role: "tool",
            tool_call_id: toolCall.id,
            content: JSON.stringify({ reference: order.reference, total: formatMoneyExact(order.totalCents), ...(replaced ? { note: `${replaced.reference} was withdrawn and replaced by this order. Tell the customer the order is now ${order.reference} with the new details.` } : {}) }),
          });
        } catch (err) {
          const message = err instanceof OrderStateError ? err.message : "Could not create the draft order.";
          messages.push({ role: "tool", tool_call_id: toolCall.id, content: message });
        }
      } else if (name === "get_my_orders") {
        getMyOrdersInput.safeParse(input);
        // The customer id comes from the conversation, never from the model's input.
        const orders = await getCustomerOrdersForAI(params.organizationId, params.customerId);
        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: orders.length > 0 ? JSON.stringify(orders) : "This customer has no orders on record.",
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
        if (topVisualMatch || requestedProductImages) {
          messages.push({
            role: "tool",
            tool_call_id: toolCall.id,
            content: "Already attached photos to this reply this turn — can't call this again. Mention any extra products in words instead.",
          });
          continue;
        }
        const productIds = parsed.data.productIds.slice(0, MAX_PHOTOS_PER_REPLY);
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
          found!.push({ mimeType: image.mimeType, base64: Buffer.from(image.data).toString("base64"), sku: entry?.sku ?? "", caption });
        }

        if (found!.length > 0) requestedProductImages = found;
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
      replyText: `Your order is logged under ${draftOrder.reference}.\n\nTotal: ${formatMoneyExact(draftOrder.totalCents)}\n\nNext up is payment — we'll share the details.`,
      draftOrder,
      toolCalls: toolCallLog,
      matchedProductImages: topVisualMatch ?? requestedProductImages,
    };
  }
  return {
    replyText: "Let me check on this and get back to you shortly.",
    needsStaff: true,
    draftOrder,
    toolCalls: toolCallLog,
    matchedProductImages: topVisualMatch ?? requestedProductImages,
  };
}

/** "Hi! What do you need?\nHi! What do you need?" → said once. */
function collapseRepeat(text: string): string {
  const lines = text.trim().split("\n");
  for (let size = 1; size <= lines.length / 2; size++) {
    const first = lines.slice(0, size).join("\n").trim();
    if (first && lines.length === size * 2 && first === lines.slice(size).join("\n").trim()) return first;
  }
  return text;
}
