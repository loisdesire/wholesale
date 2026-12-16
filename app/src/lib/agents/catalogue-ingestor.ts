import OpenAI from "openai";
import { z } from "zod";
import { tenantDb } from "@/lib/db";
import { transcribeAudio } from "@/lib/ai/transcribe";
import { formatMoney } from "@/lib/format";

const ingestedItemSchema = z.object({
  imageIndex: z.number().int().min(0),
  sku: z.string().min(1).max(40),
  name: z.string().min(1).max(120),
  priceNaira: z.number().positive(),
  moq: z.number().int().min(1).default(1),
  stock: z.number().int().min(0).default(10),
  description: z.string().max(400).default(""),
});

const ingestResponseSchema = z.object({
  items: z.array(ingestedItemSchema).min(1),
});

export async function stageCatalogueFromMedia(params: {
  organizationId: string;
  images: Array<{ mimeType: string; base64: string; filename?: string }>;
  noteText?: string;
  audio?: { mimeType: string; bytes: Buffer; filename: string };
}): Promise<{ actionCardId: string; itemCount: number; transcript: string | null }> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY is not configured.");
  if (params.images.length === 0) throw new Error("Upload at least one product photo.");
  if (params.images.length > 15) throw new Error("Maximum 15 photos per batch.");

  const transcript = params.audio
    ? await transcribeAudio(params.audio.bytes, params.audio.filename, params.audio.mimeType, params.organizationId)
    : null;

  const combinedInstructions = [
    params.noteText?.trim() ? `Seller note: ${params.noteText.trim()}` : null,
    transcript ? `Voice note transcript: ${transcript}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  const content: OpenAI.Chat.ChatCompletionContentPart[] = [
    {
      type: "text",
      text:
        `You are onboarding wholesale fashion/retail products for a Nigerian wholesale seller.\n` +
        `Below are ${params.images.length} product photos (indexed 0 to ${params.images.length - 1}).\n` +
        (combinedInstructions ? `${combinedInstructions}\n` : "No extra note was provided; infer clean product names, realistic SKU codes, and descriptions from the photos.\n") +
        `Return strict JSON: { "items": [{ "imageIndex": number, "sku": string, "name": string, "priceNaira": number, "moq": number, "stock": number, "description": string }] }.\n` +
        `Rules: Use short clean uppercase SKUs (e.g. ANK-201). If price/MOQ/stock are not mentioned for an item, use sensible defaults (priceNaira: 10000, moq: 5, stock: 20).`,
    },
  ];

  params.images.forEach((img, idx) => {
    content.push({ type: "text", text: `Image ${idx}:` });
    content.push({
      type: "image_url",
      image_url: { url: `data:${img.mimeType};base64,${img.base64}` },
    });
  });

  const client = new OpenAI({ apiKey });
  const completion = await client.chat.completions.create({
    model: process.env.OPENAI_VISION_MODEL ?? "gpt-4o-mini",
    temperature: 0.2,
    response_format: { type: "json_object" },
    messages: [{ role: "user", content }],
  });

  const raw = completion.choices[0]?.message?.content ?? "{}";
  const parsed = ingestResponseSchema.parse(JSON.parse(raw));

  const db = tenantDb(params.organizationId);
  const existingSkus = new Set(
    (
      await db.product.findMany({
        where: { organizationId: params.organizationId },
        select: { sku: true },
      })
    ).map((p) => p.sku.toUpperCase()),
  );

  const stagedItems = parsed.items.map((item, i) => {
    const img = params.images[item.imageIndex] ?? params.images[i] ?? params.images[0];
    let sku = item.sku.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
    if (!sku) sku = `SKU-${Date.now().toString().slice(-4)}-${i + 1}`;
    while (existingSkus.has(sku)) {
      sku = `${sku}-${i + 1}`;
    }
    existingSkus.add(sku);

    const priceCents = Math.round(item.priceNaira * 100);
    return {
      sku,
      name: item.name.trim(),
      priceCents,
      priceFormatted: formatMoney(priceCents),
      moq: item.moq,
      stock: item.stock,
      description: item.description.trim(),
      mimeType: img.mimeType,
      imageBase64: img.base64,
    };
  });

  const previewNames = stagedItems
    .slice(0, 3)
    .map((x) => `${x.name} (${x.priceFormatted})`)
    .join(", ");

  const card = await db.agentActionCard.create({
    data: {
      organizationId: params.organizationId,
      type: "CATALOGUE_INGEST",
      status: "PENDING",
      title: `Publish ${stagedItems.length} new product${stagedItems.length === 1 ? "" : "s"} to catalogue`,
      summary: stagedItems.length > 3 ? `${previewNames} +${stagedItems.length - 3} more` : previewNames,
      payload: {
        transcript,
        noteText: params.noteText?.trim() || null,
        items: stagedItems,
      },
    },
    select: { id: true },
  });

  return {
    actionCardId: card.id,
    itemCount: stagedItems.length,
    transcript,
  };
}
