"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { connectTelegram, disconnectTelegram, TelegramConnectError } from "@/lib/telegram-connect";
import { auth } from "@/lib/auth";
import { SlaSettingsError, updateSlaOverrides } from "@/lib/sla-settings";
import { prisma } from "@/lib/prisma";
import { SLA_FIELDS, type SlaKey } from "@/lib/ops-config";
import { removeStoreBanner, saveStoreBanner, saveStoreLook } from "@/lib/store-look";
import { suggestStoreCopy } from "@/lib/ai/store-copy";

export type FormState = { error: string | null; saved?: boolean };

export async function updateSlaSettingsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await auth();
  if (!session) throw new Error("Not signed in.");

  const overrides: Partial<Record<SlaKey, number | null>> = {};
  for (const { key } of SLA_FIELDS) {
    const raw = String(formData.get(key) ?? "").trim();
    overrides[key] = raw === "" ? null : Number(raw);
  }

  try {
    await updateSlaOverrides({ organizationId: session.user.organizationId, actor: { role: session.user.role }, overrides });
  } catch (err) {
    if (err instanceof SlaSettingsError) return { error: err.message };
    throw err;
  }

  revalidatePath("/operations");
  revalidatePath("/operations/settings");
  return { error: null, saved: true };
}

export async function updateCustomerMessagesAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await auth();
  if (!session) throw new Error("Not signed in.");
  if (session.user.role !== "OWNER") return { error: "Only an owner can change this." };

  const paymentInstructions = String(formData.get("paymentInstructions") ?? "").trim();
  if (paymentInstructions.length > 500) return { error: "Keep the payment details under 500 characters." };

  await prisma.organization.update({
    where: { id: session.user.organizationId },
    data: {
      notifyCustomerOnShip: formData.get("notifyOnShip") === "on",
      aiAutoReply: formData.get("aiAutoReply") === "on",
      paymentInstructions: paymentInstructions || null,
    },
  });

  revalidatePath("/operations/settings");
  return { error: null, saved: true };
}

export async function updateChatSlugAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await auth();
  if (!session) throw new Error("Not signed in.");
  if (session.user.role !== "OWNER") return { error: "Only an owner can change this." };

  const raw = String(formData.get("slug") ?? "").trim().toLowerCase();
  if (!raw) {
    await prisma.organization.update({
      where: { id: session.user.organizationId },
      data: { slug: null },
    });
    revalidatePath("/operations/settings");
    return { error: null, saved: true };
  }

  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(raw) || raw.length < 2 || raw.length > 48) {
    return { error: "Use 2–48 lowercase letters, numbers, and hyphens (e.g. adaeze)." };
  }

  const taken = await prisma.organization.findFirst({
    where: { slug: raw, id: { not: session.user.organizationId } },
    select: { id: true },
  });
  if (taken) return { error: "That chat URL is already taken by another business." };

  await prisma.organization.update({
    where: { id: session.user.organizationId },
    data: { slug: raw },
  });

  revalidatePath("/operations/settings");
  return { error: null, saved: true };
}

/** Where Telegram should send messages: the configured public URL, else the address this request came in on. */
async function publicBaseUrl(): Promise<string> {
  if (process.env.APP_URL) return process.env.APP_URL;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}

export async function connectTelegramAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await auth();
  if (!session) throw new Error("Not signed in.");
  if (session.user.role !== "OWNER") return { error: "Only an owner can connect Telegram." };
  try {
    await connectTelegram({
      organizationId: session.user.organizationId,
      token: String(formData.get("token") ?? ""),
      baseUrl: await publicBaseUrl(),
    });
  } catch (err) {
    if (err instanceof TelegramConnectError) return { error: err.message };
    throw err;
  }
  revalidatePath("/operations/settings");
  return { error: null, saved: true };
}

export async function disconnectTelegramAction(_prev: FormState, _formData: FormData): Promise<FormState> {
  void _formData;
  const session = await auth();
  if (!session) throw new Error("Not signed in.");
  if (session.user.role !== "OWNER") return { error: "Only an owner can disconnect Telegram." };
  await disconnectTelegram(session.user.organizationId);
  revalidatePath("/operations/settings");
  return { error: null, saved: true };
}

/** The store front: headline, line, featured products and button colour. */
export async function updateStoreLookAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await auth();
  if (!session) throw new Error("Not signed in.");
  const result = await saveStoreLook(session.user.organizationId, session.user.role, {
    headline: String(formData.get("storeHeadline") ?? ""),
    tagline: String(formData.get("storeTagline") ?? ""),
    accent: String(formData.get("storeAccent") ?? ""),
    heroProductIds: String(formData.get("storeHeroProductIds") ?? "").split(",").filter(Boolean),
  });
  if (result.error) return { error: result.error };
  revalidatePath("/operations/settings");
  revalidatePath("/setup");
  return { error: null, saved: true };
}

export async function uploadStoreBannerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await auth();
  if (!session) throw new Error("Not signed in.");
  const file = formData.get("banner");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a photo first." };
  const result = await saveStoreBanner(session.user.organizationId, session.user.role, {
    type: file.type,
    size: file.size,
    bytes: new Uint8Array(await file.arrayBuffer()),
  });
  if (result.error) return { error: result.error };
  revalidatePath("/operations/settings");
  return { error: null, saved: true };
}

export async function removeStoreBannerAction(_prev: FormState, _formData: FormData): Promise<FormState> {
  const session = await auth();
  if (!session) throw new Error("Not signed in.");
  const result = await removeStoreBanner(session.user.organizationId, session.user.role);
  if (result.error) return { error: result.error };
  revalidatePath("/operations/settings");
  return { error: null, saved: true };
}

/** Fills the form with an AI-written headline and line; nothing is saved until the owner saves. */
export async function suggestStoreCopyAction(): Promise<{ headline: string; tagline: string } | { error: string }> {
  const session = await auth();
  if (!session) throw new Error("Not signed in.");
  if (session.user.role !== "OWNER") return { error: "Only an owner can change the store front." };
  return suggestStoreCopy(session.user.organizationId);
}
