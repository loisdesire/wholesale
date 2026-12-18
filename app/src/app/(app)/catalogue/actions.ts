"use server";

import { MAX_PRICE_CENTS, MAX_PRICE_NAIRA, MAX_QUANTITY, PRICE_TOO_BIG, QUANTITY_TOO_BIG } from "@/lib/limits";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma, StockMovementReason } from "@prisma/client";
import { auth } from "@/lib/auth";
import { tenantDb, transaction } from "@/lib/db";
import { recordStockMovement, InsufficientStockError, StockInvariantError } from "@/lib/stock";
import { recordAudit } from "@/lib/audit";
import { isAllowedImageType } from "@/lib/images";
import { parseProductsCsv, commitProductsImport, type ImportRowResult } from "@/lib/csv";
import { embedImage, isVisualSearchConfigured } from "@/lib/ai/voyage";
import { describeProductImage } from "@/lib/ai/product-description";

// Best-effort: a photo upload should never fail just because Voyage is down or unconfigured —
// the photo still saves, just without a visual-search vector (skipped by visual search, not
// treated as a non-match). See src/lib/ai/visual-search.ts.
async function tryEmbedImage(mimeType: string, base64: string, contextText?: string): Promise<number[]> {
  if (!isVisualSearchConfigured()) return [];
  try {
    return await embedImage(mimeType, base64, "document", contextText);
  } catch (err) {
    console.warn("Voyage embedding failed for uploaded product image:", err);
    return [];
  }
}

// Same best-effort pattern: a photo upload never fails just because OpenAI is down or
// unconfigured. See src/lib/ai/product-description.ts.
async function tryDescribeImage(mimeType: string, base64: string): Promise<string | null> {
  try {
    return await describeProductImage(mimeType, base64);
  } catch (err) {
    console.warn("Visual description generation failed for uploaded product image:", err);
    return null;
  }
}

export type FormState = { error: string | null; saved?: boolean };

// Reasons staff can record by hand, and which way each one moves stock. Only a
// manual adjustment can go either way; the rest have one meaningful direction.
const MANUAL_REASON_DIRECTION = {
  [StockMovementReason.PURCHASE_RECEIVED]: "in",
  [StockMovementReason.RETURN]: "in",
  [StockMovementReason.DAMAGE]: "out", // available -> damaged (set aside)
  [StockMovementReason.DAMAGE_WRITTEN_OFF]: "out", // damaged stock discarded
  [StockMovementReason.MANUAL_ADJUSTMENT]: "either",
} as const;

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const productSchema = z.object({
  sku: z.string().trim().min(1, "SKU is required").max(64),
  name: z.string().trim().min(1, "Name is required").max(200),
  priceNaira: z.coerce.number().positive("Price must be greater than zero").max(MAX_PRICE_NAIRA, PRICE_TOO_BIG),
  costNaira: z.union([z.coerce.number().positive().max(MAX_PRICE_NAIRA, PRICE_TOO_BIG), z.literal("")]).optional(),
  moq: z.coerce.number().int().positive().max(MAX_QUANTITY, QUANTITY_TOO_BIG).default(1),
  unit: z.string().trim().min(1).max(40).default("piece"),
  active: z.coerce.boolean().default(true),
});

const attributesSchema = z.record(z.string().min(1).max(60), z.string().min(1).max(120));

function parseAttributesJson(raw: FormDataEntryValue | null): Record<string, string> | null {
  if (typeof raw !== "string" || raw.trim() === "") return null;
  try {
    const parsed = JSON.parse(raw);
    const result = attributesSchema.safeParse(parsed);
    if (!result.success || Object.keys(result.data).length === 0) return null;
    return result.data;
  } catch {
    return null;
  }
}

const priceTierSchema = z.array(
  z.object({
    minQuantity: z.number().int().positive(),
    priceNaira: z.number().positive(),
  })
);

/** A plain message when a bulk price tier is out of range, otherwise null. */
function priceTierLimitError(tiers: { minQuantity: number; priceCents: number }[]): string | null {
  if (tiers.some((t) => t.priceCents > MAX_PRICE_CENTS)) return PRICE_TOO_BIG;
  if (tiers.some((t) => t.minQuantity > MAX_QUANTITY)) return QUANTITY_TOO_BIG;
  return null;
}

function parsePriceTiersJson(raw: FormDataEntryValue | null): { minQuantity: number; priceCents: number }[] {
  if (typeof raw !== "string" || raw.trim() === "") return [];
  try {
    const parsed = priceTierSchema.parse(JSON.parse(raw));
    return parsed.map((t) => ({ minQuantity: t.minQuantity, priceCents: Math.round(t.priceNaira * 100) }));
  } catch {
    return [];
  }
}

async function requireSession() {
  const session = await auth();
  if (!session) throw new Error("Not signed in.");
  return session;
}

export async function createProductAction(
  _prevState: FormState,
  formData: FormData
): Promise<FormState> {
  const session = await requireSession();

  const parsed = productSchema.safeParse({
    sku: formData.get("sku"),
    name: formData.get("name"),
    priceNaira: formData.get("priceNaira"),
    costNaira: formData.get("costNaira") || undefined,
    moq: formData.get("moq") || undefined,
    unit: formData.get("unit") || undefined,
    active: formData.get("active") === "on",
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid product details." };
  }

  const openingStockRaw = formData.get("openingStock");
  const openingStock =
    typeof openingStockRaw === "string" && openingStockRaw.trim() !== ""
      ? Number(openingStockRaw)
      : 0;
  if (!Number.isInteger(openingStock) || openingStock < 0) {
    return { error: "Opening stock must be a whole number of zero or more." };
  }
  if (openingStock > MAX_QUANTITY) return { error: QUANTITY_TOO_BIG };

  const { sku, name, priceNaira, costNaira, moq, unit, active } = parsed.data;
  const variantAttributes = parseAttributesJson(formData.get("attributesJson"));
  const priceTiers = parsePriceTiersJson(formData.get("priceTiersJson"));
  const tierError = priceTierLimitError(priceTiers);
  if (tierError) return { error: tierError };
  const priceCents = Math.round(priceNaira * 100);
  const costCents = costNaira === "" || costNaira === undefined ? null : Math.round(costNaira * 100);

  // "ANK-1" and "ank-1" are the same SKU to a person scanning or typing one in, so they are the same here.
  const skuClash = await tenantDb(session.user.organizationId).product.findFirst({
    where: { organizationId: session.user.organizationId, sku: { equals: sku, mode: "insensitive" } },
    select: { sku: true },
  });
  if (skuClash) {
    return { error: `SKU "${skuClash.sku}" is already in use (SKUs are not case-sensitive).` };
  }

  let productId: string;
  try {
    const product = await tenantDb(session.user.organizationId).product.create({
      data: {
        organizationId: session.user.organizationId,
        sku,
        name,
        variantAttributes: variantAttributes ?? undefined,
        priceCents,
        costCents,
        moq,
        unit,
        active,
        priceTiers: priceTiers.length > 0 ? { create: priceTiers } : undefined,
      },
    });
    productId = product.id;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { error: `SKU "${sku}" is already in use.` };
    }
    throw err;
  }

  await recordAudit({
    organizationId: session.user.organizationId,
    entity: "Product",
    entityId: productId,
    action: "PRODUCT_CREATED",
    actorId: session.user.id,
    after: { sku, name, priceCents, active, openingStock },
  }, tenantDb(session.user.organizationId));

  if (openingStock > 0) {
    await recordStockMovement({
      organizationId: session.user.organizationId,
      productId,
      quantityDelta: openingStock,
      reason: StockMovementReason.INITIAL_STOCK,
      reference: "OPENING-BALANCE",
      createdById: session.user.id,
    });
  }

  // Best-effort: the product itself is already created at this point, so a bad photo
  // shouldn't fail the whole submission — the photo can always be added from the product
  // page afterward, same as uploadProductImageAction below.
  const imageFile = formData.get("image");
  if (imageFile instanceof File && imageFile.size > 0 && isAllowedImageType(imageFile.type) && imageFile.size <= MAX_IMAGE_BYTES) {
    const data = new Uint8Array(await imageFile.arrayBuffer());
    const base64 = Buffer.from(data).toString("base64");
    const visualDescription = await tryDescribeImage(imageFile.type, base64);
    const contextParts = [
      name,
      variantAttributes ? Object.values(variantAttributes).join(" ") : "",
      visualDescription ?? "",
    ].filter(Boolean);
    const embedding = await tryEmbedImage(imageFile.type, base64, contextParts.join(" — "));
    await tenantDb(session.user.organizationId).productImage.create({
      data: { productId, mimeType: imageFile.type.toLowerCase(), data, sizeBytes: data.byteLength, position: 0, embedding },
    });
    if (visualDescription) {
      await tenantDb(session.user.organizationId).product.update({
        where: { id: productId },
        data: { visualDescription },
      });
    }
  } else {
    // A new size or colour of an existing item shows that item's photos until it gets its own.
    const copyFrom = formData.get("copyPhotosFrom");
    if (typeof copyFrom === "string" && copyFrom) {
      const db = tenantDb(session.user.organizationId);
      const source = await db.product.findFirst({
        where: { id: copyFrom, organizationId: session.user.organizationId },
        select: { visualDescription: true, images: { orderBy: { position: "asc" }, take: 8 } },
      });
      if (source) {
        for (const img of source.images) {
          await db.productImage.create({
            data: { productId, mimeType: img.mimeType, data: img.data, sizeBytes: img.sizeBytes, position: img.position, embedding: img.embedding },
          });
        }
        if (source.visualDescription) {
          await db.product.update({ where: { id: productId }, data: { visualDescription: source.visualDescription } });
        }
      }
    }
  }

  revalidatePath("/catalogue");
  // The setup flow adds several products in a row without leaving the page.
  if (formData.get("stay") === "1") {
    revalidatePath("/setup");
    return { error: null, saved: true };
  }
  redirect(`/catalogue/${productId}`);
}

export async function updateProductAction(
  productId: string,
  _prevState: FormState,
  formData: FormData
): Promise<FormState> {
  const session = await requireSession();

  const parsed = productSchema.safeParse({
    sku: formData.get("sku"),
    name: formData.get("name"),
    priceNaira: formData.get("priceNaira"),
    costNaira: formData.get("costNaira") || undefined,
    moq: formData.get("moq") || undefined,
    unit: formData.get("unit") || undefined,
    active: formData.get("active") === "on",
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid product details." };
  }
  const { sku, name, priceNaira, costNaira, moq, unit, active } = parsed.data;
  const variantAttributes = parseAttributesJson(formData.get("attributesJson"));
  const priceTiers = parsePriceTiersJson(formData.get("priceTiersJson"));
  const tierError = priceTierLimitError(priceTiers);
  if (tierError) return { error: tierError };
  const priceCents = Math.round(priceNaira * 100);
  const costCents = costNaira === "" || costNaira === undefined ? null : Math.round(costNaira * 100);

  const existing = await tenantDb(session.user.organizationId).product.findFirst({
    where: { id: productId, organizationId: session.user.organizationId },
  });
  if (!existing) {
    return { error: "Product not found." };
  }

  const skuClash = await tenantDb(session.user.organizationId).product.findFirst({
    where: { organizationId: session.user.organizationId, sku: { equals: sku, mode: "insensitive" }, id: { not: productId } },
    select: { sku: true },
  });
  if (skuClash) {
    return { error: `SKU "${skuClash.sku}" is already in use (SKUs are not case-sensitive).` };
  }

  try {
    await transaction(session.user.organizationId, async (tx) => {
      await tx.product.update({
        where: { id: productId },
        data: {
          sku,
          name,
          variantAttributes: variantAttributes ?? Prisma.JsonNull,
          priceCents,
          costCents,
          moq,
          unit,
          active,
        },
      });
      await tx.priceTier.deleteMany({ where: { productId } });
      if (priceTiers.length > 0) {
        await tx.priceTier.createMany({
          data: priceTiers.map((t) => ({ productId, ...t })),
        });
      }
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { error: `SKU "${sku}" is already in use.` };
    }
    throw err;
  }

  await recordAudit({
    organizationId: session.user.organizationId,
    entity: "Product",
    entityId: productId,
    action: "PRODUCT_UPDATED",
    actorId: session.user.id,
    before: { sku: existing.sku, name: existing.name, priceCents: existing.priceCents, active: existing.active },
    after: { sku, name, priceCents, active },
  }, tenantDb(session.user.organizationId));

  revalidatePath("/catalogue");
  revalidatePath(`/catalogue/${productId}`);
  return { error: null };
}

const movementSchema = z.object({
  reason: z.enum([
    StockMovementReason.PURCHASE_RECEIVED,
    StockMovementReason.MANUAL_ADJUSTMENT,
    StockMovementReason.DAMAGE,
    StockMovementReason.DAMAGE_WRITTEN_OFF,
    StockMovementReason.RETURN,
  ]),
  quantity: z.coerce.number().int("Quantity must be a whole number").max(MAX_QUANTITY, QUANTITY_TOO_BIG),
  note: z.string().trim().max(500).optional(),
});

export async function recordStockMovementAction(
  productId: string,
  _prevState: FormState,
  formData: FormData
): Promise<FormState> {
  const session = await requireSession();

  const direction = formData.get("direction");
  const parsed = movementSchema.safeParse({
    reason: formData.get("reason"),
    quantity: formData.get("quantity"),
    note: formData.get("note") || undefined,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid movement." };
  }
  if (parsed.data.quantity <= 0) {
    return { error: "Quantity must be greater than zero." };
  }

  const product = await tenantDb(session.user.organizationId).product.findFirst({
    where: { id: productId, organizationId: session.user.organizationId },
  });
  if (!product) {
    return { error: "Product not found." };
  }

  const fixedDirection = MANUAL_REASON_DIRECTION[parsed.data.reason];
  const goesOut = fixedDirection === "either" ? direction === "out" : fixedDirection === "out";
  const signedQuantity = goesOut ? -parsed.data.quantity : parsed.data.quantity;

  try {
    await recordStockMovement({
      organizationId: session.user.organizationId,
      productId,
      quantityDelta: signedQuantity,
      reason: parsed.data.reason,
      note: parsed.data.note,
      createdById: session.user.id,
    });
  } catch (err) {
    if (err instanceof InsufficientStockError || err instanceof StockInvariantError) {
      return { error: err.message };
    }
    throw err;
  }

  revalidatePath(`/catalogue/${productId}`);
  revalidatePath("/catalogue");
  return { error: null };
}

export type ProductImageState = { error: string | null };

/** Photos kept per product: colours and angles. The shop's gallery shows up to this many. */
const MAX_PRODUCT_PHOTOS = 8;

export async function uploadProductImageAction(
  productId: string,
  _prevState: ProductImageState,
  formData: FormData
): Promise<ProductImageState> {
  const session = await requireSession();
  const organizationId = session.user.organizationId;

  // Several photos can be picked at once; each is checked before any is saved.
  const files = formData.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) {
    return { error: "Choose an image file." };
  }
  for (const file of files) {
    if (!isAllowedImageType(file.type)) {
      return { error: "Use a JPEG, PNG, WebP or GIF image." };
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return { error: `Image is too large (max ${MAX_IMAGE_BYTES / (1024 * 1024)}MB).` };
    }
  }

  const db = tenantDb(organizationId);
  const product = await db.product.findFirst({ where: { id: productId, organizationId } });
  if (!product) return { error: "Product not found." };

  const existing = await db.productImage.count({ where: { productId } });
  if (existing + files.length > MAX_PRODUCT_PHOTOS) {
    const left = Math.max(0, MAX_PRODUCT_PHOTOS - existing);
    return {
      error: left === 0
        ? `This product already has ${MAX_PRODUCT_PHOTOS} photos. Remove one first.`
        : `You can add ${left} more ${left === 1 ? "photo" : "photos"} (${MAX_PRODUCT_PHOTOS} max).`,
    };
  }

  const variantText = product.variantAttributes
    ? Object.values(product.variantAttributes as Record<string, string>).join(" ")
    : "";
  let visualDescriptionSoFar = product.visualDescription;

  for (const file of files) {
    const maxPosition = await db.productImage.aggregate({ where: { productId }, _max: { position: true } });
    const isFirstPhoto = maxPosition._max.position == null;
    const data = new Uint8Array(await file.arrayBuffer());
    const base64 = Buffer.from(data).toString("base64");
    const visualDescription = isFirstPhoto ? await tryDescribeImage(file.type, base64) : null;
    const contextParts = [product.name, variantText, visualDescription ?? visualDescriptionSoFar ?? ""].filter(Boolean);
    const embedding = await tryEmbedImage(file.type, base64, contextParts.join(" — "));
    if (visualDescription) {
      visualDescriptionSoFar = visualDescription;
      await db.product.update({ where: { id: productId }, data: { visualDescription } });
    }

    await db.productImage.create({
      data: {
        productId,
        mimeType: file.type.toLowerCase(),
        data,
        sizeBytes: data.byteLength,
        position: (maxPosition._max.position ?? -1) + 1,
        embedding,
      },
    });
  }

  revalidatePath(`/catalogue/${productId}`);
  revalidatePath("/catalogue");
  return { error: null };
}

export async function deleteProductImageAction(productId: string, imageId: string): Promise<ProductImageState> {
  const session = await requireSession();
  const organizationId = session.user.organizationId;

  const db = tenantDb(organizationId);
  const product = await db.product.findFirst({ where: { id: productId, organizationId } });
  if (!product) return { error: "Product not found." };

  const image = await db.productImage.findFirst({ where: { id: imageId, productId } });
  if (!image) return { error: "Image not found." };

  await db.productImage.delete({ where: { id: imageId } });

  revalidatePath(`/catalogue/${productId}`);
  revalidatePath("/catalogue");
  return { error: null };
}

export type ImportPreviewState = {
  error: string | null;
  rows?: ImportRowResult[];
  csvText?: string;
};

export async function previewImportAction(
  _prevState: ImportPreviewState,
  formData: FormData
): Promise<ImportPreviewState> {
  const session = await requireSession();

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { error: "Choose a CSV file." };
  }
  const csvText = await file.text();

  const { rows, fileError } = await parseProductsCsv(session.user.organizationId, csvText);
  if (fileError) return { error: fileError };

  return { error: null, rows, csvText };
}

export type ImportCommitState = { error: string | null; created?: number; updated?: number };

export async function commitImportAction(
  _prevState: ImportCommitState,
  formData: FormData
): Promise<ImportCommitState> {
  const session = await requireSession();

  const csvText = formData.get("csvText");
  if (typeof csvText !== "string" || csvText.trim() === "") {
    return { error: "CSV data is missing. Choose the file again." };
  }

  // Re-parse against current catalogue state rather than trusting the
  // preview the client already saw — a SKU could have changed since preview.
  const { rows, fileError } = await parseProductsCsv(session.user.organizationId, csvText);
  if (fileError) return { error: fileError };

  const result = await commitProductsImport({
    organizationId: session.user.organizationId,
    actorId: session.user.id,
    rows,
  });

  await recordAudit({
    organizationId: session.user.organizationId,
    entity: "Product",
    entityId: "bulk-import",
    action: "CATALOGUE_IMPORTED",
    actorId: session.user.id,
    after: { created: result.created, updated: result.updated },
  }, tenantDb(session.user.organizationId));

  revalidatePath("/catalogue");
  return { error: null, created: result.created, updated: result.updated };
}
