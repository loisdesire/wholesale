import { createHash } from "node:crypto";
import OpenAI from "openai";
import { z } from "zod";
import { tenantDb } from "@/lib/db";
import { formatMoney } from "@/lib/format";

const extractedReceiptSchema = z.object({
  isReceipt: z.boolean(),
  amountNaira: z.number().nonnegative().nullable(),
  senderName: z.string().nullable(),
  senderBank: z.string().nullable(),
  recipientName: z.string().nullable(),
  recipientAccount: z.string().nullable(),
  transactionReference: z.string().nullable(),
  transactionDate: z.string().nullable(),
  statusText: z.string().nullable(),
});

export type ExtractedReceipt = z.infer<typeof extractedReceiptSchema>;

export type ReceiptVerificationResult = {
  isReceipt: boolean;
  actionCardId?: string;
  duplicate?: boolean;
  amountCents?: number | null;
  matchedOrderId?: string | null;
  matchedOrderReference?: string | null;
  matchType?: "EXACT" | "PARTIAL" | "OVERPAYMENT" | "NO_OPEN_ORDER";
  warnings: string[];
  extracted?: ExtractedReceipt;
};

function getClient(): OpenAI | null {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  return new OpenAI({ apiKey: key });
}

function normalizeRef(ref: string | null | undefined): string | null {
  if (!ref) return null;
  const cleaned = ref.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  return cleaned.length >= 6 ? cleaned : null;
}

/**
 * Inspects an inbound customer image with Vision AI to determine if it is a bank transfer receipt,
 * cross-checks against duplicate references/hashes, merchant payment instructions, and open orders,
 * and creates a PENDING VERIFY_RECEIPT AgentActionCard for 1-click staff approval.
 * Never marks an order PAID automatically from a screenshot alone.
 */
export async function verifyTransferReceipt(params: {
  organizationId: string;
  conversationId: string;
  customerId: string;
  attachmentId: string;
  image: { mimeType: string; base64: string };
  orderReferenceHint?: string;
}): Promise<ReceiptVerificationResult> {
  const client = getClient();
  if (!client) {
    return { isReceipt: false, warnings: ["AI key not configured."] };
  }

  const rawBytes = Buffer.from(params.image.base64, "base64");
  const imageSha256 = createHash("sha256").update(rawBytes).digest("hex");

  const model = process.env.OPENAI_VISION_MODEL ?? "gpt-4o-mini";
  const completion = await client.chat.completions.create({
    model,
    temperature: 0,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content:
          "You extract bank transfer / payment receipt details from images. Return strict JSON with keys: " +
          "isReceipt (boolean: true ONLY if this is a bank transfer receipt, debit alert, POS slip, or payment confirmation screenshot; false if it is clothing, products, or anything else), " +
          "amountNaira (number or null, e.g. 120000 for ₦120,000.00), " +
          "senderName (string or null), senderBank (string or null), " +
          "recipientName (string or null), recipientAccount (string or null), " +
          "transactionReference (string or null: session ID, ref, or transaction ID), " +
          "transactionDate (string or null), statusText (string or null, e.g. Successful, Pending, Failed).",
      },
      {
        role: "user",
        content: [
          { type: "text", text: "Analyze this image and return the JSON fields." },
          {
            type: "image_url",
            image_url: { url: `data:${params.image.mimeType};base64,${params.image.base64}` },
          },
        ],
      },
    ],
  });

  const rawJson = completion.choices[0]?.message?.content ?? "{}";
  let parsed: ExtractedReceipt;
  try {
    parsed = extractedReceiptSchema.parse(JSON.parse(rawJson));
  } catch {
    return { isReceipt: false, warnings: ["Could not parse receipt fields."] };
  }

  if (!parsed.isReceipt) {
    return { isReceipt: false, warnings: [], extracted: parsed };
  }

  const db = tenantDb(params.organizationId);
  const warnings: string[] = [];
  const normRef = normalizeRef(parsed.transactionReference);
  const amountCents = parsed.amountNaira !== null ? Math.round(parsed.amountNaira * 100) : null;

  // 1. Duplicate receipt guard (same image hash or same transaction reference)
  const dedupeKeys = [`receipt:${imageSha256}`, ...(normRef ? [`txref:${normRef}`] : [])];
  const existingCard = await db.agentActionCard.findFirst({
    where: {
      organizationId: params.organizationId,
      type: "VERIFY_RECEIPT",
      dedupeKey: { in: dedupeKeys },
    },
    select: { id: true, status: true, createdAt: true },
  });
  const isDuplicate = Boolean(existingCard);
  if (isDuplicate) {
    warnings.push("Duplicate receipt detected: this screenshot or transaction reference was already submitted.");
  }

  // 2. Status check
  if (parsed.statusText && /pending|fail|declin|revers/i.test(parsed.statusText)) {
    warnings.push(`Receipt status reads "${parsed.statusText}" — do not ship until bank credit settles.`);
  }

  // 3. Recipient check against Organization.paymentInstructions
  const org = await db.organization.findFirst({
    where: { id: params.organizationId },
    select: { paymentInstructions: true },
  });
  if (org?.paymentInstructions && parsed.recipientAccount) {
    const digitsOnly = parsed.recipientAccount.replace(/\D/g, "");
    const instrDigits = org.paymentInstructions.replace(/\D/g, "");
    if (digitsOnly.length >= 6 && !instrDigits.includes(digitsOnly.slice(-6))) {
      warnings.push(`Recipient account (${parsed.recipientAccount}) does not match store payment instructions.`);
    }
  }

  // 4. Match against customer's unpaid open orders
  const openOrders = await db.order.findMany({
    where: {
      organizationId: params.organizationId,
      customerId: params.customerId,
      status: { in: ["CONFIRMED", "DRAFT", "PARTIALLY_FULFILLED"] },
    },
    include: { payments: { select: { amountCents: true } } },
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  const withBalance = openOrders.map((o) => {
    const paid = o.payments.reduce((s, p) => s + p.amountCents, 0);
    return { ...o, paidCents: paid, balanceCents: Math.max(0, o.totalCents - paid) };
  });

  let matched = params.orderReferenceHint
    ? withBalance.find((o) => o.reference.toUpperCase() === params.orderReferenceHint!.toUpperCase())
    : undefined;
  if (!matched && amountCents !== null) {
    matched =
      withBalance.find((o) => o.status === "CONFIRMED" && o.balanceCents === amountCents) ??
      withBalance.find((o) => o.balanceCents === amountCents) ??
      withBalance.find((o) => o.status === "CONFIRMED") ??
      withBalance[0];
  }

  let matchType: ReceiptVerificationResult["matchType"] = "NO_OPEN_ORDER";
  if (matched) {
    if (amountCents === null) {
      matchType = "PARTIAL";
      warnings.push("Transfer amount could not be read clearly from the image.");
    } else if (amountCents === matched.balanceCents) {
      matchType = "EXACT";
    } else if (amountCents < matched.balanceCents) {
      matchType = "PARTIAL";
      warnings.push(
        `Partial transfer: receipt is ${formatMoney(amountCents)}, order balance is ${formatMoney(matched.balanceCents)}.`,
      );
    } else {
      matchType = "OVERPAYMENT";
      warnings.push(
        `Amount (${formatMoney(amountCents)}) exceeds remaining balance (${formatMoney(matched.balanceCents)}).`,
      );
    }
  } else {
    warnings.push("No open unpaid order found for this customer.");
  }

  const amountLabel = amountCents !== null ? formatMoney(amountCents) : "Unknown amount";
  const title = isDuplicate
    ? `Duplicate receipt flagged (${amountLabel})`
    : `Verify transfer receipt: ${amountLabel}`;

  const summaryParts = [
    matched ? `${matched.reference} (${matchType === "EXACT" ? "Exact match" : matchType.toLowerCase()})` : "No open order",
    parsed.senderName ? `From ${parsed.senderName}` : null,
    parsed.transactionReference ? `Ref ${parsed.transactionReference}` : null,
  ].filter(Boolean);

  const card = await db.agentActionCard.create({
    data: {
      organizationId: params.organizationId,
      type: "VERIFY_RECEIPT",
      status: "PENDING",
      title,
      summary: summaryParts.join(" · "),
      conversationId: params.conversationId,
      orderId: matched?.id ?? null,
      customerId: params.customerId,
      dedupeKey: normRef ? `txref:${normRef}` : `receipt:${imageSha256}`,
      payload: {
        attachmentId: params.attachmentId,
        imageSha256,
        extracted: parsed,
        amountCents,
        orderId: matched?.id ?? null,
        orderReference: matched?.reference ?? null,
        orderBalanceCents: matched?.balanceCents ?? null,
        matchType,
        duplicate: isDuplicate,
        warnings,
      },
    },
    select: { id: true },
  });

  return {
    isReceipt: true,
    actionCardId: card.id,
    duplicate: isDuplicate,
    amountCents,
    matchedOrderId: matched?.id ?? null,
    matchedOrderReference: matched?.reference ?? null,
    matchType,
    warnings,
    extracted: parsed,
  };
}
