import { prisma } from "@/lib/prisma";
import { tenantDb } from "@/lib/db";
import { isAllowedImageType } from "@/lib/images";

/**
 * How a business's public store front looks: its own headline and line, the products (or banner
 * photo) at the top, and its button colour. Anything not set falls back to the shared default, so
 * a new shop never shows an empty hero.
 */
export const STORE_DEFAULTS = {
  headline: "Buy in bulk, pay less.",
  tagline: "Pick what you want, or ask us anything in chat.",
  accent: "#304fff",
} as const;

export const HEADLINE_MAX = 60;
export const TAGLINE_MAX = 120;
export const HERO_PRODUCTS_MAX = 3;
export const BANNER_MAX_BYTES = 3 * 1024 * 1024;

/** A few colours that all keep white button text readable. */
export const ACCENT_PRESETS = ["#304fff", "#0f766e", "#b4234a", "#7c3aed", "#c2410c", "#111827"] as const;

export type StoreLook = {
  headline: string;
  tagline: string;
  accent: string;
  heroProductIds: string[];
  /** Changes whenever the banner does, so browsers fetch the new one. Null when there is none. */
  bannerVersion: string | null;
};

const HEX = /^#[0-9a-f]{6}$/i;

/** WCAG relative luminance of a #rrggbb colour. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contrast of white text on this colour; buttons carry white text, so it must be at least 4.5. */
export function whiteTextContrast(hex: string): number {
  return 1.05 / (luminance(hex) + 0.05);
}

export function checkAccent(value: string): { ok: true; accent: string | null } | { ok: false; error: string } {
  const v = value.trim().toLowerCase();
  if (!v || v === STORE_DEFAULTS.accent) return { ok: true, accent: null };
  if (!HEX.test(v)) return { ok: false, error: "Pick a colour from the list or the colour picker." };
  if (whiteTextContrast(v) < 4.5) return { ok: false, error: "That colour is too light for white button text. Pick a darker one." };
  return { ok: true, accent: v };
}

/** One line of plain text: no line breaks, no doubled spaces. */
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

export async function getStoreLook(organizationId: string): Promise<StoreLook> {
  const [org, banner] = await Promise.all([
    prisma.organization.findUnique({
      where: { id: organizationId },
      select: { storeHeadline: true, storeTagline: true, storeAccent: true, storeHeroProductIds: true },
    }),
    tenantDb(organizationId).storeBanner.findUnique({ where: { organizationId }, select: { updatedAt: true } }),
  ]);
  return {
    headline: org?.storeHeadline || STORE_DEFAULTS.headline,
    tagline: org?.storeTagline || STORE_DEFAULTS.tagline,
    accent: org?.storeAccent || STORE_DEFAULTS.accent,
    heroProductIds: org?.storeHeroProductIds ?? [],
    bannerVersion: banner ? String(banner.updatedAt.getTime()) : null,
  };
}

/** What the owner typed, for the settings form (empty where they kept the default). */
export async function getStoreLookSettings(organizationId: string) {
  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { storeHeadline: true, storeTagline: true, storeAccent: true, storeHeroProductIds: true },
  });
  const banner = await tenantDb(organizationId).storeBanner.findUnique({ where: { organizationId }, select: { updatedAt: true } });
  return {
    headline: org?.storeHeadline ?? "",
    tagline: org?.storeTagline ?? "",
    accent: org?.storeAccent ?? STORE_DEFAULTS.accent,
    heroProductIds: org?.storeHeroProductIds ?? [],
    bannerVersion: banner ? String(banner.updatedAt.getTime()) : null,
  };
}

export type StoreLookInput = { headline: string; tagline: string; accent: string; heroProductIds: string[] };

/** Owner-only. Featured products must be this business's own active products. */
export async function saveStoreLook(
  organizationId: string,
  role: string,
  input: StoreLookInput,
): Promise<{ error: string | null }> {
  if (role !== "OWNER") return { error: "Only an owner can change the store front." };
  const headline = oneLine(input.headline);
  const tagline = oneLine(input.tagline);
  if (headline.length > HEADLINE_MAX) return { error: `Keep the headline under ${HEADLINE_MAX} characters.` };
  if (tagline.length > TAGLINE_MAX) return { error: `Keep the line under ${TAGLINE_MAX} characters.` };
  const accent = checkAccent(input.accent);
  if (!accent.ok) return { error: accent.error };

  const wanted = [...new Set(input.heroProductIds.filter(Boolean))].slice(0, HERO_PRODUCTS_MAX);
  const found = wanted.length
    ? await tenantDb(organizationId).product.findMany({ where: { id: { in: wanted }, organizationId, active: true }, select: { id: true } })
    : [];
  const valid = new Set(found.map((p) => p.id));

  await prisma.organization.update({
    where: { id: organizationId },
    data: {
      storeHeadline: headline || null,
      storeTagline: tagline || null,
      storeAccent: accent.accent,
      storeHeroProductIds: wanted.filter((id) => valid.has(id)),
    },
  });
  return { error: null };
}

/** Checks the file really is the image type it claims (first bytes), not just its label. */
function looksLike(mimeType: string, bytes: Uint8Array): boolean {
  const starts = (...b: number[]) => b.every((v, i) => bytes[i] === v);
  if (mimeType === "image/jpeg") return starts(0xff, 0xd8, 0xff);
  if (mimeType === "image/png") return starts(0x89, 0x50, 0x4e, 0x47);
  if (mimeType === "image/gif") return starts(0x47, 0x49, 0x46);
  if (mimeType === "image/webp") return starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45;
  return false;
}

export async function saveStoreBanner(
  organizationId: string,
  role: string,
  file: { type: string; size: number; bytes: Uint8Array },
): Promise<{ error: string | null }> {
  if (role !== "OWNER") return { error: "Only an owner can change the store front." };
  const mimeType = file.type.toLowerCase();
  if (!isAllowedImageType(mimeType) || !looksLike(mimeType, file.bytes)) return { error: "Use a JPG, PNG or WebP photo." };
  if (file.size > BANNER_MAX_BYTES) return { error: "That photo is over 3 MB. Use a smaller one." };
  const data = new Uint8Array(file.bytes);
  await tenantDb(organizationId).storeBanner.upsert({
    where: { organizationId },
    create: { organizationId, mimeType, data, sizeBytes: data.byteLength },
    update: { mimeType, data, sizeBytes: data.byteLength },
  });
  return { error: null };
}

export async function removeStoreBanner(organizationId: string, role: string): Promise<{ error: string | null }> {
  if (role !== "OWNER") return { error: "Only an owner can change the store front." };
  await tenantDb(organizationId).storeBanner.deleteMany({ where: { organizationId } });
  return { error: null };
}
