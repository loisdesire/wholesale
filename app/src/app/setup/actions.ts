"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export type SetupState = { error: string | null; saved?: boolean };

async function ownerOrgId(): Promise<string | { error: string }> {
  const session = await auth();
  if (!session) throw new Error("Not signed in.");
  if (session.user.role !== "OWNER") return { error: "Only the owner can set this up." };
  return session.user.organizationId;
}

/** Step 1: the shop's name and its store link. */
export async function saveShopAction(_prev: SetupState, formData: FormData): Promise<SetupState> {
  const orgId = await ownerOrgId();
  if (typeof orgId !== "string") return orgId;

  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 2 || name.length > 80) return { error: "Enter a shop name between 2 and 80 characters." };

  const slug = String(formData.get("slug") ?? "").trim().toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length < 2 || slug.length > 48) {
    return { error: "Your store link can use 2 to 48 lowercase letters, numbers and hyphens." };
  }
  const taken = await prisma.organization.findFirst({ where: { slug, id: { not: orgId } }, select: { id: true } });
  if (taken) return { error: "That store link is taken. Try another." };

  await prisma.organization.update({ where: { id: orgId }, data: { name, slug } });
  revalidatePath("/setup");
  return { error: null, saved: true };
}

/** Step 2: the bank details the AI sends when an order is confirmed. */
export async function savePaymentAction(_prev: SetupState, formData: FormData): Promise<SetupState> {
  const orgId = await ownerOrgId();
  if (typeof orgId !== "string") return orgId;

  const paymentInstructions = String(formData.get("paymentInstructions") ?? "").trim();
  if (paymentInstructions.length > 500) return { error: "Keep the payment details under 500 characters." };

  await prisma.organization.update({ where: { id: orgId }, data: { paymentInstructions: paymentInstructions || null } });
  revalidatePath("/setup");
  return { error: null, saved: true };
}
