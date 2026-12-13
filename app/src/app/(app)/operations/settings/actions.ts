"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { SlaSettingsError, updateSlaOverrides } from "@/lib/sla-settings";
import { prisma } from "@/lib/prisma";
import { SLA_FIELDS, type SlaKey } from "@/lib/ops-config";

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
